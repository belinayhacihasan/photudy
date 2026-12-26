//! Çökme bekçisi, gerçek süreç + gerçek `gsettings`/`kwriteconfig6` ile ama YALITILMIŞ ayar dizininde.
//! Kullanıcının ayarı yalnızca okunur ve sonda değişmediği denetlenir.
//!
//! Bu ikili üç rol oynar: argümansız test, `owner` (ölecek/duracak Photudy), `--focus-guard` (bekçi).

use std::io::{BufRead, BufReader, Write};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, Command, Stdio};
use std::sync::Arc;
use std::time::{Duration, Instant};
use std::{env, fs, thread};

use photudy_lib::{AppPolicy, FocusManager, FocusOptions, FocusRule, RealSystem};

const GS: &str = "org.gnome.system.proxy";
/// Dondurulacak kendi sürecimizin adı (argv0).
const DUMMY: &str = "zz-odak-deneme";

fn main() {
    let args: Vec<String> = env::args().skip(1).collect();
    match args.first().map(String::as_str) {
        Some("--focus-guard" | "--remind") => photudy_lib::run(), // `main.rs` ile aynı yol
        Some("owner") => owner(Path::new(&args[1])),
        _ => {
            let real = (read(None, "gsettings", &["list-recursively", GS]), kde(None, "ProxyType"));
            sigkill_restores_everything();
            clean_stop_leaves_no_process();
            live_second_photudy_is_untouched();
            power_loss_is_undone_at_next_login();
            assert_eq!(real, (read(None, "gsettings", &["list-recursively", GS]), kde(None, "ProxyType")));
            println!("çökme bekçisi: 4 senaryo tamam");
        }
    }
}

/// Odak modunu açar, `hazır` der; stdin'den satır gelince normal kapatır.
fn owner(failsafe: &Path) {
    let focus = FocusManager::new(Arc::new(RealSystem), failsafe.into());
    let value = DUMMY.to_string();
    focus.set_rules(&[FocusRule { id: 1, rule_type: "app".into(), value, mode: "block".into(), enabled: true }]);
    let status = focus
        .start(FocusOptions {
            enable_dnd: false, // D-Bus gerçek masaüstüne gider: burada denenmez
            enable_site_proxy: true,
            apply_system_proxy: true,
            enable_app_guard: true,
            app_policy: AppPolicy::Pause,
        })
        .unwrap();
    assert!(status.system_proxy_applied && status.warnings.is_empty(), "{:?}", status.warnings);
    println!("hazır");
    let _ = std::io::stdin().read_line(&mut String::new());
    focus.stop().unwrap();
    println!("durdu");
    let _ = std::io::stdin().read_line(&mut String::new());
}

struct Sandbox {
    dir: tempfile::TempDir,
    failsafe: PathBuf,
}

impl Sandbox {
    fn new() -> Self {
        let dir = tempfile::tempdir().unwrap();
        fs::create_dir(dir.path().join("config")).unwrap();
        let sandbox = Self { failsafe: dir.path().join("focus_failsafe.json"), dir };
        // Kullanıcının odak öncesi ayarı.
        for (schema, key, value) in [
            (".http", "host", "'okul.proxy'"),
            (".http", "port", "3128"),
            ("", "ignore-hosts", "['ev.local']"),
            ("", "mode", "'auto'"),
        ] {
            read(Some(&sandbox), "gsettings", &["set", &format!("{GS}{schema}"), key, value]).unwrap();
        }
        assert!(sandbox.dir.path().join("config/glib-2.0/settings/keyfile").exists(), "GSettings yalıtılmadı");
        sandbox
    }

    fn command(&self, program: impl AsRef<std::ffi::OsStr>) -> Command {
        let mut cmd = Command::new(program);
        cmd.env("GSETTINGS_BACKEND", "keyfile")
            .env("XDG_CONFIG_HOME", self.dir.path().join("config"))
            .env("XDG_DATA_HOME", self.dir.path().join("data"))
            .env("DBUS_SESSION_BUS_ADDRESS", "unix:path=/nonexistent");
        cmd
    }

    fn settings(&self) -> (String, [Result<String, String>; 3]) {
        let keys = ["ProxyType", "httpProxy", "httpsProxy"];
        (read(Some(self), "gsettings", &["list-recursively", GS]).unwrap(), keys.map(|k| kde(Some(self), k)))
    }

    fn mode(&self) -> String {
        read(Some(self), "gsettings", &["get", GS, "mode"]).unwrap()
    }

    /// Kendi süreç grubunda bir Photudy; odak modu açılınca döner.
    fn start_owner(&self) -> Owner {
        let mut child = self
            .command(env::current_exe().unwrap())
            .arg("owner")
            .arg(&self.failsafe)
            .process_group(0)
            .stdin(Stdio::piped())
            .stdout(Stdio::piped())
            .spawn()
            .unwrap();
        let mut owner =
            Owner { stdin: child.stdin.take().unwrap(), out: BufReader::new(child.stdout.take().unwrap()), child };
        owner.expect("hazır");
        assert_eq!(self.mode(), "'manual'");
        owner
    }

    /// Bu kum havuzunun bekçileri (pid, oturum kimliği).
    fn guards(&self) -> Vec<(i32, i32)> {
        let path = self.failsafe.to_str().unwrap();
        pids()
            .filter(|pid| {
                let cmdline = fs::read(format!("/proc/{pid}/cmdline")).unwrap_or_default();
                let cmdline = String::from_utf8_lossy(&cmdline).into_owned();
                cmdline.contains("--focus-guard") && cmdline.contains(path)
            })
            .filter_map(|pid| Some((pid, stat(pid)?[3].parse().unwrap())))
            .collect()
    }
}

struct Owner {
    child: Child,
    stdin: ChildStdin,
    out: BufReader<std::process::ChildStdout>,
}

impl Owner {
    fn pid(&self) -> i32 {
        self.child.id() as i32
    }

    fn expect(&mut self, word: &str) {
        let mut line = String::new();
        self.out.read_line(&mut line).unwrap();
        assert_eq!(line.trim(), word);
    }
}

impl Drop for Owner {
    fn drop(&mut self) {
        let _ = self.child.kill();
        let _ = self.child.wait();
    }
}

/// `sandbox` yoksa gerçek ortam: yalnızca okuma için.
fn read(sandbox: Option<&Sandbox>, program: &str, args: &[&str]) -> Result<String, String> {
    let mut cmd = sandbox.map_or_else(|| Command::new(program), |s| s.command(program));
    let out = cmd.args(args).output().map_err(|e| e.to_string())?;
    if !out.status.success() {
        return Err(String::from_utf8_lossy(&out.stderr).into_owned());
    }
    Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
}

fn kde(sandbox: Option<&Sandbox>, key: &str) -> Result<String, String> {
    read(sandbox, "kreadconfig6", &["--file", "kioslaverc", "--group", "Proxy Settings", "--key", key])
}

fn pids() -> impl Iterator<Item = i32> {
    fs::read_dir("/proc").unwrap().filter_map(|e| e.ok()?.file_name().to_str()?.parse().ok())
}

/// `/proc/<pid>/stat` alanları, durum harfinden başlayarak (0: durum, 1: ppid, 3: oturum, 19: başlangıç).
fn stat(pid: i32) -> Option<Vec<String>> {
    let text = fs::read_to_string(format!("/proc/{pid}/stat")).ok()?;
    Some(text.rsplit_once(')')?.1.split_whitespace().map(str::to_string).collect())
}

fn kill(pid: i32, signal: i32) {
    assert_eq!(unsafe { libc::kill(pid, signal) }, 0);
}

fn wait_for(what: &str, limit: Duration, done: impl Fn() -> bool) -> Duration {
    let start = Instant::now();
    while !done() {
        assert!(start.elapsed() < limit, "zaman aşımı: {what}");
        thread::sleep(Duration::from_millis(10));
    }
    start.elapsed()
}

fn sigkill_restores_everything() {
    let sandbox = Sandbox::new();
    let before = sandbox.settings();
    let mut dummy = Command::new("sleep").arg0(DUMMY).arg("120").spawn().unwrap();
    let dummy_state = || stat(dummy.id() as i32).unwrap()[0].clone();
    let owner = sandbox.start_owner();
    assert_ne!(sandbox.settings(), before);
    wait_for("dondurma", Duration::from_secs(3), || dummy_state() == "T");

    let guards = sandbox.guards();
    assert_eq!(guards.len(), 1);
    assert_eq!(guards[0].0, guards[0].1, "bekçi ayrı oturumda olmalı");
    // systemd birimi kapanışı / Ctrl+C bekçiyi öldürmez.
    for signal in [libc::SIGTERM, libc::SIGINT, libc::SIGHUP] {
        kill(guards[0].0, signal);
    }

    // Tüm süreç grubu; sahip toplanmadığı için zombi kalır (en zor durum).
    kill(-owner.pid(), libc::SIGKILL);
    let took = wait_for("geri alma", Duration::from_secs(10), || !sandbox.failsafe.exists());
    println!("SIGKILL sonrası geri alma: {} ms", took.as_millis());
    assert_eq!(sandbox.settings(), before);
    wait_for("süreç devamı", Duration::from_secs(1), || dummy_state() != "T");
    wait_for("bekçi çıkışı", Duration::from_secs(2), || sandbox.guards().is_empty());
    dummy.kill().unwrap();
    dummy.wait().unwrap();
}

fn clean_stop_leaves_no_process() {
    let sandbox = Sandbox::new();
    let before = sandbox.settings();
    let mut owner = sandbox.start_owner();
    writeln!(owner.stdin).unwrap();
    owner.expect("durdu");
    // Photudy hâlâ açık: ne bekçi ne zombi çocuk kalmış olmalı.
    let pid = owner.pid().to_string();
    assert_eq!(pids().filter(|p| stat(*p).is_some_and(|s| s[1] == pid)).count(), 0);
    assert!(sandbox.guards().is_empty() && !sandbox.failsafe.exists());
    assert_eq!(sandbox.settings(), before);
}

fn live_second_photudy_is_untouched() {
    let sandbox = Sandbox::new();
    let owner = sandbox.start_owner();
    // Dosyayı canlı başka bir Photudy (bu süreç; adı `photudy…`) devralmış olsun.
    let mut state: serde_json::Value = serde_json::from_slice(&fs::read(&sandbox.failsafe).unwrap()).unwrap();
    let me = std::process::id() as i32;
    state["owner_pid"] = me.into();
    state["owner_start"] = stat(me).unwrap()[19].parse::<u64>().unwrap().into();
    let taken = serde_json::to_vec(&state).unwrap();
    fs::write(&sandbox.failsafe, &taken).unwrap();
    let during = sandbox.settings();
    kill(owner.pid(), libc::SIGKILL);
    wait_for("bekçi çıkışı", Duration::from_secs(15), || sandbox.guards().is_empty());
    assert_eq!(fs::read(&sandbox.failsafe).unwrap(), taken);
    assert_eq!(sandbox.settings(), during);
}

/// Güç kesintisi: bekçi de ölür. Oturum açılışındaki `--remind` ayarları geri alır, canlı oturuma dokunmaz.
fn power_loss_is_undone_at_next_login() {
    let sandbox = Sandbox::new();
    let before = sandbox.settings();
    let remind = || {
        let mut cmd = sandbox.command(env::current_exe().unwrap());
        assert!(cmd.arg("--remind").env("PHOTUDY_DATA_DIR", sandbox.dir.path()).status().unwrap().success());
    };
    let owner = sandbox.start_owner();
    let during = sandbox.settings();
    remind();
    assert!(sandbox.failsafe.exists() && sandbox.settings() == during);
    kill(sandbox.guards()[0].0, libc::SIGKILL);
    drop(owner);
    assert_eq!(sandbox.settings(), during);
    remind();
    assert_eq!(sandbox.settings(), before);
    assert!(!sandbox.failsafe.exists());
}
