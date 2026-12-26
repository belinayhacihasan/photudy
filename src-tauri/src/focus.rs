//! OS odak modu: bildirim engelleme, lokal filtreleyici proxy, `/proc` uygulama koruması.
//!
//! Sisteme dokunan her şey `System` arkasında: testler gerçek KDE ayarına, DND'ye veya
//! süreçlere erişemez. Kalıcı her değişiklik yapılmadan ÖNCE `focus_failsafe.json`'a yazılır;
//! `stop`, `Drop`, açılış kurtarması ve çökme bekçisi aynı `restore` yolunu kullanır.

use std::collections::{HashMap, HashSet};
use std::io::{self, Read, Write};
use std::net::{Shutdown, SocketAddr, TcpListener, TcpStream, ToSocketAddrs};
use std::os::unix::process::CommandExt;
use std::path::{Path, PathBuf};
use std::process::{Child, Command, Stdio};
use std::sync::atomic::{AtomicBool, AtomicU64, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Mutex, MutexGuard, PoisonError, RwLock};
use std::thread::{self, JoinHandle};
use std::time::Duration;
use std::{fs, process};

use serde::{Deserialize, Serialize};

use crate::pomodoro::FocusRule;
use crate::remind::Texts;

const PROXY_PORT: u16 = 18420;
const SCAN_EVERY: Duration = Duration::from_secs(2);
/// `photudy --focus-guard <fail-safe dosyası>`: çökme bekçisi kipi.
pub const GUARD_ARG: &str = "--focus-guard";
/// Durumda gösterilen / bellekte tutulan en çok engellenen site.
const SITES_SHOWN: usize = 20;
const SITES_KEPT: usize = 256;

fn lock<T>(m: &Mutex<T>) -> MutexGuard<'_, T> {
    // Zehirli kilit geri almayı engellememeli.
    m.lock().unwrap_or_else(PoisonError::into_inner)
}

// ---------------------------------------------------------------- kurallar

pub fn normalize_domain(input: &str) -> Result<String, String> {
    let lower = input.trim().to_ascii_lowercase();
    let rest = lower.split_once("://").map_or(lower.as_str(), |(_, r)| r);
    let authority = rest.split(['/', '?', '#']).next().unwrap_or_default();
    let host = authority.rsplit('@').next().unwrap_or_default();
    let host = host.split(':').next().unwrap_or_default();
    let host = host.trim_start_matches("*.").trim_matches('.');
    let host = host.strip_prefix("www.").unwrap_or(host);
    let valid = host.contains('.')
        && host.split('.').all(|label| {
            !label.is_empty() && label.bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_')
        });
    if !valid {
        return Err("Geçerli bir alan adı girin (örn. wikipedia.org; Türkçe karakterli adlar için punycode)".into());
    }
    Ok(host.to_string())
}

pub fn normalize_app(input: &str) -> Result<String, String> {
    let name = input.trim().rsplit('/').next().unwrap_or_default().to_lowercase();
    let name = name.strip_suffix(".desktop").unwrap_or(&name);
    if name.is_empty() {
        return Err("Uygulama adı boş olamaz".into());
    }
    Ok(name.to_string())
}

#[derive(Debug, Default, Clone)]
pub struct Rules {
    site_allow: Vec<String>,
    site_block: Vec<String>,
    app_allow: Vec<String>,
    app_block: Vec<String>,
}

impl Rules {
    pub fn new(rules: &[FocusRule]) -> Self {
        let mut out = Self::default();
        for r in rules.iter().filter(|r| r.enabled) {
            let list = match (r.rule_type.as_str(), r.mode.as_str()) {
                ("site", "allow") => &mut out.site_allow,
                ("site", _) => &mut out.site_block,
                (_, "allow") => &mut out.app_allow,
                _ => &mut out.app_block,
            };
            list.push(r.value.clone());
        }
        out
    }

    /// `allow` kuralı varsa allowlist; `block` her durumda üstün. Loopback hep açık.
    pub fn site_allowed(&self, host: &str) -> bool {
        let host = host.trim_end_matches('.').to_ascii_lowercase();
        if is_loopback(&host) {
            return true;
        }
        let hit = |domain: &String| {
            host.strip_suffix(domain.as_str()).is_some_and(|rest| rest.is_empty() || rest.ends_with('.'))
        };
        !self.site_block.iter().any(hit) && (self.site_allow.is_empty() || self.site_allow.iter().any(hit))
    }

    fn mode(&self) -> &'static str {
        if !self.site_allow.is_empty() || !self.app_allow.is_empty() {
            "allowlist"
        } else if !self.site_block.is_empty() || !self.app_block.is_empty() {
            "blocklist"
        } else {
            "none"
        }
    }
}

fn is_loopback(host: &str) -> bool {
    matches!(host, "localhost" | "127.0.0.1" | "::1")
}

// ---------------------------------------------------------------- süreçler

#[derive(Debug, Clone, Default)]
pub struct Proc {
    pub pid: i32,
    pub ppid: i32,
    pub uid: u32,
    pub comm: String,
    pub argv0: String,
    /// systemd `app-*` biriminden uygulama adı (grafik uygulama belirtisi).
    pub app: Option<String>,
    pub autostart: bool,
    pub state: char,
    /// `/proc/<pid>/stat` başlangıç zamanı: PID yeniden kullanımını ayırt eder.
    pub start: u64,
}

fn unescape_unit(s: &str) -> String {
    let mut out = String::new();
    let mut rest = s;
    while let Some(i) = rest.find("\\x") {
        out.push_str(&rest[..i]);
        match rest.get(i + 2..i + 4).and_then(|h| u8::from_str_radix(h, 16).ok()) {
            Some(b) => {
                out.push(b as char);
                rest = &rest[i + 4..];
            }
            None => {
                out.push_str("\\x");
                rest = &rest[i + 2..];
            }
        }
    }
    out.push_str(rest);
    out
}

fn app_from_cgroup(cgroup: &str) -> (Option<String>, bool) {
    let Some(unit) = cgroup
        .trim()
        .rsplit('/')
        .find(|s| s.starts_with("app-") && (s.ends_with(".scope") || s.ends_with(".service")))
    else {
        return (None, false);
    };
    let autostart = unit.ends_with("@autostart.service");
    let is_scope = unit.ends_with(".scope");
    let mut name = unit[4..].rsplit_once('.').map_or("", |(n, _)| n);
    if let Some((n, _)) = name.split_once('@') {
        name = n;
    } else if is_scope {
        if let Some((n, id)) = name.rsplit_once('-') {
            if id.bytes().all(|b| b.is_ascii_digit()) {
                name = n;
            }
        }
    }
    for prefix in ["flatpak-", "gnome-", "KDE-"] {
        name = name.strip_prefix(prefix).unwrap_or(name);
    }
    (Some(unescape_unit(name)), autostart)
}

fn read_proc(pid: i32) -> Option<Proc> {
    let dir = PathBuf::from(format!("/proc/{pid}"));
    let stat = fs::read_to_string(dir.join("stat")).ok()?;
    let (head, tail) = stat.rsplit_once(')')?;
    let fields: Vec<&str> = tail.split_whitespace().collect();
    let status = fs::read_to_string(dir.join("status")).ok()?;
    let cmdline = fs::read(dir.join("cmdline")).unwrap_or_default();
    let argv0 = String::from_utf8_lossy(cmdline.split(|b| *b == 0).next().unwrap_or_default()).into_owned();
    let argv0 = argv0.split(" --").next().unwrap_or_default();
    let (app, autostart) = app_from_cgroup(&fs::read_to_string(dir.join("cgroup")).unwrap_or_default());
    Some(Proc {
        pid,
        ppid: fields.get(1)?.parse().ok()?,
        uid: status.lines().find_map(|l| l.strip_prefix("Uid:"))?.split_whitespace().next()?.parse().ok()?,
        comm: head.split_once('(')?.1.to_string(),
        argv0: argv0.rsplit('/').next().unwrap_or_default().to_string(),
        app,
        autostart,
        state: fields.first()?.chars().next()?,
        start: fields.get(19)?.parse().ok()?,
    })
}

impl Proc {
    fn names(&self) -> impl Iterator<Item = String> + '_ {
        let app = self.app.as_deref();
        [Some(self.comm.as_str()), Some(self.argv0.as_str()), app, app.and_then(|a| a.rsplit('.').next())]
            .into_iter()
            .flatten()
            .filter(|n| !n.is_empty())
            .map(str::to_lowercase)
    }

    fn matches(&self, rules: &[String]) -> bool {
        // comm 15 bayta kırpılır: uzun adlarda önek yeter.
        self.names().any(|n| rules.iter().any(|r| *r == n || (n.len() == 15 && r.starts_with(&n))))
    }

    fn display_name(&self) -> String {
        match &self.app {
            Some(a) => a.clone(),
            None if !self.argv0.is_empty() => self.argv0.clone(),
            None => self.comm.clone(),
        }
    }
}

/// Masaüstü, sistem, kabuk, terminal ve geliştirme süreçleri: asla ihlal sayılmaz/durdurulmaz.
fn is_protected_name(name: &str) -> bool {
    const EXACT: &[&str] = &[
        "sh", "bash", "zsh", "fish", "dash", "node", "claude", "codex", "sshd", "ssh-agent", "gpg-agent", "screen",
        "foot", "kitty", "alacritty", "konsole", "yakuake", "ptyxis", "krunner", "sway", "hyprland", "xorg",
        "xwayland", "wireplumber", "pulseaudio", "ksmserver", "ksecretd", "kactivitymanagerd", "agent",
    ];
    const PREFIX: &[&str] = &[
        "photudy", "plasma", "kwin", "systemd", "dbus", "pipewire", "xdg-", "kded", "kwallet", "kglobalaccel",
        "polkit", "t3", "fcitx", "ibus", "maliit", "gnome-shell", "gnome-session", "gnome-terminal", "sddm",
        "startplasma", "org_kde", "baloo", "wezterm", "tmux", "webkit", "gsd-", "at-spi",
    ];
    let name = name.to_lowercase();
    EXACT.contains(&name.as_str()) || PREFIX.iter().any(|p| name.starts_with(p))
}

/// Korunan PID'ler: adı korunanlar, başka kullanıcılar, Photudy'nin ataları ve torunları.
fn protected_pids(procs: &[Proc], me: i32, uid: u32) -> HashSet<i32> {
    let parent: HashMap<i32, i32> = procs.iter().map(|p| (p.pid, p.ppid)).collect();
    let chain = |from: i32| std::iter::successors(Some(from), |p| parent.get(p).copied().filter(|n| *n > 0)).take(64);
    let ancestors: HashSet<i32> = chain(me).collect();
    procs
        .iter()
        .filter(|p| {
            p.uid != uid
                || p.pid <= 1
                || p.names().any(|n| is_protected_name(&n))
                || ancestors.contains(&p.pid)
                || chain(p.pid).any(|a| a == me)
        })
        .map(|p| p.pid)
        .collect()
}

fn violations<'a>(procs: &'a [Proc], rules: &Rules, me: i32, uid: u32) -> Vec<&'a Proc> {
    let protected = protected_pids(procs, me, uid);
    procs
        .iter()
        .filter(|p| !protected.contains(&p.pid))
        .filter(|p| {
            // Allowlist yalnızca grafik uygulamalara; arka plan servisleri hedef değil.
            p.matches(&rules.app_block)
                || (!rules.app_allow.is_empty() && p.app.is_some() && !p.autostart && !p.matches(&rules.app_allow))
        })
        .collect()
}

#[derive(Debug, Serialize, PartialEq)]
pub struct RunningApp {
    pub name: String,
    pub processes: usize,
}

fn user_apps(procs: &[Proc], me: i32, uid: u32) -> Vec<RunningApp> {
    let protected = protected_pids(procs, me, uid);
    let mut count = std::collections::BTreeMap::new();
    for p in procs.iter().filter(|p| !protected.contains(&p.pid) && !p.autostart) {
        if let Some(app) = &p.app {
            *count.entry(app.to_lowercase()).or_insert(0) += 1;
        }
    }
    count.into_iter().map(|(name, processes)| RunningApp { name, processes }).collect()
}

// ---------------------------------------------------------------- sistem adaptörü

/// Düşünce etkisini geri alan nesne.
pub type Guard = Box<dyn Send>;

pub trait System: Send + Sync {
    /// Komut çalıştırır; başarılıysa kırpılmış stdout.
    fn run(&self, program: &str, args: &[&str]) -> Result<String, String>;
    /// freedesktop `Inhibit`; dönen nesne düşünce engel kalkar.
    fn inhibit(&self) -> Result<Guard, String>;
    /// Çökme bekçisini başlatır; dönen nesne düşünce bekçi kapanır.
    fn watch(&self, failsafe: &Path) -> Result<Guard, String>;
    fn desktop(&self) -> String;
    fn processes(&self) -> Vec<Proc>;
    fn process(&self, pid: i32) -> Option<Proc>;
    fn signal(&self, pid: i32, signal: i32) -> bool;
}

pub struct RealSystem;

/// Biz ölünce stdin borusu kapanır, bekçi uyanır. Normal bitişte iz bırakmadan öldürülür.
struct Watcher(Child);

impl Drop for Watcher {
    fn drop(&mut self) {
        let _ = self.0.kill();
        let _ = self.0.wait();
    }
}

/// Bağlantı açık kaldıkça engel sürer; süreç çökerse KDE soket kapanınca kendisi kaldırır.
struct Inhibitor {
    conn: zbus::blocking::Connection,
    cookie: u32,
}

impl Inhibitor {
    const NAME: &'static str = "org.freedesktop.Notifications";
    const PATH: &'static str = "/org/freedesktop/Notifications";
}

impl Drop for Inhibitor {
    fn drop(&mut self) {
        let _ = self.conn.call_method(Some(Self::NAME), Self::PATH, Some(Self::NAME), "UnInhibit", &(self.cookie,));
    }
}

impl System for RealSystem {
    fn run(&self, program: &str, args: &[&str]) -> Result<String, String> {
        let out = Command::new(program).args(args).output().map_err(|e| format!("{program}: {e}"))?;
        if !out.status.success() {
            return Err(format!("{program}: {}", String::from_utf8_lossy(&out.stderr).trim()));
        }
        Ok(String::from_utf8_lossy(&out.stdout).trim().to_string())
    }

    fn inhibit(&self) -> Result<Guard, String> {
        let open = || -> zbus::Result<Inhibitor> {
            let conn = zbus::blocking::Connection::session()?;
            let hints: HashMap<&str, zbus::zvariant::Value> = HashMap::new();
            let cookie = conn
                .call_method(
                    Some(Inhibitor::NAME),
                    Inhibitor::PATH,
                    Some(Inhibitor::NAME),
                    "Inhibit",
                    &("photudy", "Photudy Odak Modu", hints),
                )?
                .body()
                .deserialize()?;
            Ok(Inhibitor { conn, cookie })
        };
        open().map(|g| Box::new(g) as Guard).map_err(|e| e.to_string())
    }

    fn watch(&self, failsafe: &Path) -> Result<Guard, String> {
        let mut cmd = Command::new(std::env::current_exe().map_err(|e| e.to_string())?);
        cmd.arg(GUARD_ARG).arg(failsafe).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null());
        // Ayrı oturum + yok sayılan sinyaller: Ctrl+C, terminal veya systemd birimi kapanışı
        // bekçiyi Photudy ile birlikte öldürmesin.
        unsafe {
            cmd.pre_exec(|| {
                libc::setsid();
                for signal in [libc::SIGTERM, libc::SIGINT, libc::SIGHUP] {
                    libc::signal(signal, libc::SIG_IGN);
                }
                Ok(())
            });
        }
        cmd.spawn().map(|child| Box::new(Watcher(child)) as Guard).map_err(|e| e.to_string())
    }

    fn desktop(&self) -> String {
        std::env::var("XDG_CURRENT_DESKTOP").unwrap_or_default()
    }

    fn processes(&self) -> Vec<Proc> {
        let Ok(dir) = fs::read_dir("/proc") else { return Vec::new() };
        dir.filter_map(|e| read_proc(e.ok()?.file_name().to_str()?.parse().ok()?)).collect()
    }

    fn process(&self, pid: i32) -> Option<Proc> {
        read_proc(pid)
    }

    fn signal(&self, pid: i32, signal: i32) -> bool {
        // pid <= 1 süreç grubu/init demek: asla.
        pid > 1 && unsafe { libc::kill(pid, signal) } == 0
    }
}

// ---------------------------------------------------------------- fail-safe

#[derive(Debug, Serialize, Deserialize, Clone, Copy, PartialEq)]
struct Paused {
    pid: i32,
    start: u64,
}

/// Ayar anahtarı -> değer (`None`: anahtar yoktu).
type Saved = Vec<(String, Option<String>)>;

#[derive(Debug, Serialize, Deserialize, Default)]
struct Failsafe {
    owner_pid: i32,
    owner_start: u64,
    /// `kioslaverc` anahtarlarının önceki değerleri.
    kde_proxy: Option<Saved>,
    /// GSettings `"şema anahtar"` -> ham GVariant metni. v0.1.0 dosyasında yok.
    #[serde(default)]
    gs_proxy: Option<Saved>,
    /// Kalıcı DND yedeği: (motor, önceki değer). D-Bus inhibit için gerekmez.
    dnd: Option<(String, String)>,
    paused: Vec<Paused>,
}

impl Failsafe {
    fn load(path: &Path) -> io::Result<Option<Self>> {
        match fs::read(path) {
            Ok(bytes) => Ok(serde_json::from_slice(&bytes).map(Some)?),
            Err(e) if e.kind() == io::ErrorKind::NotFound => Ok(None),
            Err(e) => Err(e),
        }
    }

    fn save(&self, path: &Path) -> Result<(), String> {
        let tmp = path.with_extension("tmp");
        let write = || -> io::Result<()> {
            let mut file = fs::File::create(&tmp)?;
            file.write_all(&serde_json::to_vec(self)?)?;
            file.sync_all()?;
            fs::rename(&tmp, path)
        };
        write().map_err(|e| format!("Fail-safe dosyası yazılamadı: {e}"))
    }
}

/// Fail-safe klasörünün kilidi: bekçi ile yeni açılan Photudy aynı dosyayı aynı anda işlemesin.
/// Kilitlenemezse kilitsiz devam (geri almayı engellememeli).
fn lock_dir(failsafe: &Path) -> Option<fs::File> {
    let dir = fs::File::open(failsafe.parent()?).ok()?;
    dir.lock().ok()?;
    Some(dir)
}

const KDE_KEYS: [&str; 4] = ["ProxyType", "httpProxy", "httpsProxy", "NoProxyFor"];
const ABSENT: &str = "__photudy_absent__";

fn kde_args<'a>(key: &'a str) -> [&'a str; 6] {
    ["--file", "kioslaverc", "--group", "Proxy Settings", "--key", key]
}

fn kde_read(sys: &dyn System) -> Result<Saved, String> {
    KDE_KEYS
        .iter()
        .map(|key| {
            let mut args = kde_args(key).to_vec();
            args.extend(["--default", ABSENT]);
            let value = sys.run("kreadconfig6", &args)?;
            Ok((key.to_string(), (value != ABSENT).then_some(value)))
        })
        .collect()
}

fn kde_write(sys: &dyn System, values: &Saved) -> Result<(), String> {
    for (key, value) in values {
        let mut args = kde_args(key).to_vec();
        match value {
            Some(v) => args.extend(["--", v.as_str()]),
            None => args.push("--delete"),
        }
        sys.run("kwriteconfig6", &args)?;
    }
    // Çalışan KIO süreçlerine yapılandırmayı yeniden okut; başarısızlığı önemsiz.
    let _ = sys.run(
        "busctl",
        &["--user", "emit", "/KIO/Scheduler", "org.kde.KIO.Scheduler", "reparseSlaveConfiguration", "s", ""],
    );
    Ok(())
}

fn kde_target(port: u16) -> Saved {
    let url = format!("http://127.0.0.1:{port}");
    let values = ["1", url.as_str(), url.as_str(), "localhost,127.0.0.1"];
    KDE_KEYS.iter().zip(values).map(|(k, v)| (k.to_string(), Some(v.to_string()))).collect()
}

const GS_PROXY: &str = "org.gnome.system.proxy";

/// Yazma sırası: `mode` en son (proxy adresi hazır olmadan açılmasın).
fn gs_target(port: u16) -> Saved {
    [
        (".http host", "'127.0.0.1'".to_string()),
        (".http port", port.to_string()),
        (".https host", "'127.0.0.1'".to_string()),
        (".https port", port.to_string()),
        (" ignore-hosts", "['localhost', '127.0.0.0/8', '::1']".to_string()),
        (" mode", "'manual'".to_string()),
    ]
    .map(|(key, value)| (format!("{GS_PROXY}{key}"), Some(value)))
    .into()
}

/// Firefox (KDE'de de) sistem proxy'sini buradan okur. Geri alma sırasıyla döner: `mode` ilk.
fn gs_read(sys: &dyn System) -> Result<Saved, String> {
    let all = sys.run("gsettings", &["list-recursively", GS_PROXY])?;
    let find = |key: &str| all.lines().find_map(|l| l.strip_prefix(key)?.strip_prefix(' ')).map(str::to_string);
    gs_target(0)
        .into_iter()
        .rev()
        .map(|(key, _)| match find(&key) {
            Some(value) => Ok((key, Some(value))),
            None => Err(format!("gsettings: {key} yok")),
        })
        .collect()
}

fn gs_write(sys: &dyn System, values: &Saved) -> Result<(), String> {
    for (key, value) in values {
        let (schema, name) = key.split_once(' ').ok_or("gsettings: geçersiz anahtar")?;
        match value {
            Some(v) => sys.run("gsettings", &["set", schema, name, v])?,
            None => sys.run("gsettings", &["reset", schema, name])?,
        };
    }
    Ok(())
}

/// Sistem proxy'sinin yazıldığı yerler; biri yoksa/hatalıysa diğeri çalışmaya devam eder.
struct ProxyStore {
    read: fn(&dyn System) -> Result<Saved, String>,
    write: fn(&dyn System, &Saved) -> Result<(), String>,
    target: fn(u16) -> Saved,
    saved: fn(&mut Failsafe) -> &mut Option<Saved>,
}

const PROXY_STORES: [ProxyStore; 2] = [
    ProxyStore { read: kde_read, write: kde_write, target: kde_target, saved: |f| &mut f.kde_proxy },
    ProxyStore { read: gs_read, write: gs_write, target: gs_target, saved: |f| &mut f.gs_proxy },
];

impl ProxyStore {
    /// Eski değer önce dosyaya, sonra yeni değer; yarım kalırsa hemen geri alınır.
    fn apply(&self, sys: &dyn System, path: &Path, state: &mut Failsafe, port: u16) -> Result<(), String> {
        let previous = (self.read)(sys)?;
        *(self.saved)(state) = Some(previous.clone());
        if let Err(e) = state.save(path) {
            *(self.saved)(state) = None;
            return Err(e);
        }
        (self.write)(sys, &(self.target)(port)).inspect_err(|_| {
            // Geri alınamazsa kayıt dosyada kalır; `restore` yeniden dener.
            if (self.write)(sys, &previous).is_ok() {
                *(self.saved)(state) = None;
                let _ = state.save(path);
            }
        })
    }
}

const GNOME_SCHEMA: &str = "org.gnome.desktop.notifications";

fn dnd_set(sys: &dyn System, engine: &str, value: &str) -> Result<(), String> {
    match engine {
        "dunstctl" => sys.run("dunstctl", &["set-paused", value]),
        "swaync" => sys.run("swaync-client", &[if value == "true" { "--dnd-on" } else { "--dnd-off" }]),
        "gnome" => sys.run("gsettings", &["set", GNOME_SCHEMA, "show-banners", value]),
        _ => Err(format!("Bilinmeyen DND motoru: {engine}")),
    }
    .map(drop)
}

/// (motor, önceki değer, odak değeri) — ilk yanıt veren yedek motor.
fn dnd_fallback(sys: &dyn System) -> Option<(&'static str, String, &'static str)> {
    let gnome = sys.desktop().to_uppercase().contains("GNOME");
    let probes: [(&str, &str, &[&str], &str); 3] = [
        ("dunstctl", "dunstctl", &["is-paused"], "true"),
        ("swaync", "swaync-client", &["--get-dnd"], "true"),
        ("gnome", "gsettings", &["get", GNOME_SCHEMA, "show-banners"], "false"),
    ];
    probes.iter().filter(|p| p.0 != "gnome" || gnome).find_map(|(engine, program, args, on)| {
        let previous = sys.run(program, args).ok()?;
        matches!(previous.as_str(), "true" | "false").then_some((*engine, previous, *on))
    })
}

/// Fail-safe dosyasındaki her şeyi geri alır. Başarısız kalemler dosyada kalır.
fn restore(sys: &dyn System, path: &Path, mut state: Failsafe) -> Result<(), String> {
    let mut errors = Vec::new();
    for p in state.paused.drain(..) {
        if sys.process(p.pid).is_some_and(|now| now.start == p.start) {
            sys.signal(p.pid, libc::SIGCONT);
        }
    }
    for store in &PROXY_STORES {
        if let Some(values) = (store.saved)(&mut state).take() {
            if let Err(e) = (store.write)(sys, &values) {
                errors.push(e);
                *(store.saved)(&mut state) = Some(values);
            }
        }
    }
    if let Some((engine, previous)) = state.dnd.take() {
        if let Err(e) = dnd_set(sys, &engine, &previous) {
            errors.push(e);
            state.dnd = Some((engine, previous));
        }
    }
    if errors.is_empty() {
        return match fs::remove_file(path) {
            Err(e) if e.kind() != io::ErrorKind::NotFound => Err(e.to_string()),
            _ => Ok(()),
        };
    }
    state.save(path)?;
    Err(format!("Bazı ayarlar geri alınamadı: {}", errors.join("; ")))
}

/// Başka bir canlı Photudy'nin odak oturumuna dokunma (zombi ölü sayılır).
fn owned_by_other(sys: &dyn System, state: &Failsafe) -> bool {
    state.owner_pid != process::id() as i32
        && sys.process(state.owner_pid).is_some_and(|p| {
            p.start == state.owner_start && p.comm.starts_with("photudy") && !matches!(p.state, 'Z' | 'X')
        })
}

/// Bu makinede canlı bir Photudy (çağıran süreç dışında) odak modunda mı?
pub(crate) fn active_elsewhere(sys: &dyn System, failsafe: &Path) -> bool {
    Failsafe::load(failsafe).ok().flatten().is_some_and(|s| owned_by_other(sys, &s))
}

/// Bekçi süreci: stdin kapanana (Photudy ölene) dek bekler, sonra kalan ayarları geri alır.
pub fn guard(failsafe: PathBuf) {
    let _ = io::copy(&mut io::stdin(), &mut io::sink());
    let focus = FocusManager::new(Arc::new(RealSystem), failsafe);
    // Ölen süreç `/proc`'tan biraz geç düşer. Sahip hâlâ canlıysa (ikinci Photudy) dokunmadan çık.
    for _ in 0..100 {
        if focus.recover().is_ok() {
            break;
        }
        thread::sleep(Duration::from_millis(50));
    }
}

// ---------------------------------------------------------------- proxy

type Resolver = Arc<dyn Fn(&str, u16) -> io::Result<Vec<SocketAddr>> + Send + Sync>;

fn dns() -> Resolver {
    Arc::new(|host, port| Ok((host, port).to_socket_addrs()?.collect()))
}

struct ProxyShared {
    rules: Arc<RwLock<Rules>>,
    blocked: AtomicU64,
    sites: Mutex<HashMap<String, u64>>,
    stop: AtomicBool,
    resolve: Resolver,
    port: u16,
    texts: Arc<RwLock<Texts>>,
}

impl ProxyShared {
    fn count_blocked(&self, host: &str) {
        self.blocked.fetch_add(1, Ordering::SeqCst);
        let host = host.trim_end_matches('.');
        if host.len() > 253 {
            return; // geçerli alan adı değil: listede yer kaplamasın
        }
        let mut sites = lock(&self.sites);
        if sites.len() >= SITES_KEPT && !sites.contains_key(host) {
            // Yer aç: en az engelleneni unut.
            if let Some(least) = sites.iter().min_by_key(|(_, n)| **n).map(|(h, _)| h.clone()) {
                sites.remove(&least);
            }
        }
        *sites.entry(host.to_string()).or_insert(0) += 1;
    }
}

pub struct FocusProxy {
    shared: Arc<ProxyShared>,
    thread: Option<JoinHandle<()>>,
}

impl FocusProxy {
    /// `preferred` doluysa rastgele boş port.
    fn start(rules: Arc<RwLock<Rules>>, preferred: u16, resolve: Resolver, texts: Arc<RwLock<Texts>>) -> io::Result<Self> {
        let listener = TcpListener::bind(("127.0.0.1", preferred)).or_else(|_| TcpListener::bind("127.0.0.1:0"))?;
        let shared = Arc::new(ProxyShared {
            rules,
            blocked: AtomicU64::new(0),
            sites: Mutex::default(),
            stop: AtomicBool::new(false),
            resolve,
            port: listener.local_addr()?.port(),
            texts,
        });
        let s = shared.clone();
        let thread = thread::spawn(move || {
            for client in listener.incoming() {
                if s.stop.load(Ordering::SeqCst) {
                    break;
                }
                match client {
                    Ok(client) => {
                        let s = s.clone();
                        // Bağlantı başına iş parçacığı: tek kullanıcılı lokal proxy için yeterli.
                        thread::spawn(move || {
                            let _ = serve(client, &s);
                        });
                    }
                    Err(_) => thread::sleep(Duration::from_millis(50)),
                }
            }
        });
        Ok(Self { shared, thread: Some(thread) })
    }

    fn port(&self) -> u16 {
        self.shared.port
    }

    fn blocked(&self) -> u64 {
        self.shared.blocked.load(Ordering::SeqCst)
    }

    /// Çok engellenen önce.
    fn blocked_sites(&self) -> Vec<BlockedSite> {
        let mut sites: Vec<_> =
            lock(&self.shared.sites).iter().map(|(host, count)| BlockedSite { host: host.clone(), count: *count }).collect();
        sites.sort_by(|a, b| b.count.cmp(&a.count).then_with(|| a.host.cmp(&b.host)));
        sites.truncate(SITES_SHOWN);
        sites
    }
}

impl Drop for FocusProxy {
    fn drop(&mut self) {
        self.shared.stop.store(true, Ordering::SeqCst);
        let _ = TcpStream::connect(("127.0.0.1", self.shared.port)); // accept'i uyandır
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

fn split_host_port(authority: &str, default: u16) -> Option<(String, u16)> {
    let authority = authority.rsplit('@').next()?;
    let (host, port) = if let Some(rest) = authority.strip_prefix('[') {
        let (host, rest) = rest.split_once(']')?;
        (host, rest.strip_prefix(':'))
    } else {
        match authority.split_once(':') {
            Some((h, p)) => (h, Some(p)),
            None => (authority, None),
        }
    };
    let port = match port {
        Some(p) => p.parse().ok()?,
        None => default,
    };
    (!host.is_empty()).then(|| (host.to_ascii_lowercase(), port))
}

fn respond(client: &mut TcpStream, status: &str, body: &str) -> io::Result<()> {
    write!(
        client,
        "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nContent-Length: {}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n{body}",
        body.len()
    )?;
    client.shutdown(Shutdown::Write)
}

fn escape_attr(s: &str) -> String {
    escape(s).replace('"', "&quot;")
}

pub(crate) fn escape(s: &str) -> String {
    s.replace('&', "&amp;").replace('<', "&lt;").replace('>', "&gt;")
}

fn block_page(host: &str, t: &Texts) -> String {
    let body = escape(&t.block_body).replace("{host}", &format!("<b>{}</b>", escape(host)));
    let (lang, dir) = (escape_attr(&t.lang), escape_attr(&t.dir));
    let (title, hint) = (escape(&t.block_title), escape(&t.block_hint));
    format!(
        "<!doctype html><html lang=\"{lang}\" dir=\"{dir}\"><meta charset=\"utf-8\"><title>{title}</title>\
         <body style=\"margin:0;min-height:100vh;display:grid;place-items:center;font-family:sans-serif;\
         background:linear-gradient(#2c7be5,#c4ebff)\"><main style=\"background:#f4faff;border-radius:14px;\
         padding:32px 40px;text-align:center;color:#0d2a4d;box-shadow:0 10px 30px rgba(0,25,60,.4)\">\
         <h1>🐧 {title}</h1><p>{body}</p><p>{hint}</p></main>"
    )
}

fn pipe(mut from: TcpStream, mut to: TcpStream) {
    let _ = io::copy(&mut from, &mut to);
    let _ = to.shutdown(Shutdown::Write);
}

fn serve(mut client: TcpStream, shared: &ProxyShared) -> io::Result<()> {
    client.set_read_timeout(Some(Duration::from_secs(30)))?;
    let mut buf = Vec::new();
    let mut chunk = [0; 4096];
    let head_end = loop {
        let n = client.read(&mut chunk)?;
        if n == 0 {
            return Ok(());
        }
        buf.extend_from_slice(&chunk[..n]);
        if let Some(i) = buf.windows(4).position(|w| w == b"\r\n\r\n") {
            break i + 4;
        }
        if buf.len() > 32 * 1024 {
            return respond(&mut client, "431 Request Header Fields Too Large", "");
        }
    };
    let head = String::from_utf8_lossy(&buf[..head_end]).into_owned();
    let mut lines = head.split("\r\n");
    let mut request = lines.next().unwrap_or_default().split(' ');
    let (method, target) = (request.next().unwrap_or_default(), request.next().unwrap_or_default());
    let connect = method.eq_ignore_ascii_case("CONNECT");
    let parsed = if connect {
        split_host_port(target, 443).map(|hp| (hp, String::new()))
    } else {
        target.get(..7).filter(|s| s.eq_ignore_ascii_case("http://")).and_then(|_| {
            let rest = &target[7..];
            let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
            let path = &rest[end..];
            let path = if path.starts_with('/') { path.to_string() } else { format!("/{path}") };
            split_host_port(&rest[..end], 80).map(|hp| (hp, path))
        })
    };
    let Some(((host, port), path)) = parsed else {
        return respond(&mut client, "400 Bad Request", "");
    };
    let allowed = shared.rules.read().unwrap_or_else(PoisonError::into_inner).site_allowed(&host);
    if !allowed {
        shared.count_blocked(&host);
        let page = block_page(&host, &shared.texts.read().unwrap_or_else(PoisonError::into_inner));
        return respond(&mut client, "403 Forbidden", &page);
    }
    if port == shared.port && is_loopback(&host) {
        return respond(&mut client, "508 Loop Detected", ""); // kendine bağlanma döngüsü
    }
    let upstream = (shared.resolve)(&host, port)
        .ok()
        .and_then(|addrs| addrs.iter().find_map(|a| TcpStream::connect_timeout(a, Duration::from_secs(10)).ok()));
    let Some(mut upstream) = upstream else {
        return respond(&mut client, "502 Bad Gateway", "");
    };
    client.set_read_timeout(None)?;
    if connect {
        client.write_all(b"HTTP/1.1 200 Connection Established\r\n\r\n")?;
    } else {
        // `Connection: close`: her istek yeni bağlantı, her istek yeniden filtrelenir.
        let mut out = format!("{method} {path} HTTP/1.1\r\n");
        for line in lines.filter(|l| !l.is_empty()) {
            let name = line.split(':').next().unwrap_or_default().to_ascii_lowercase();
            if !matches!(name.as_str(), "connection" | "proxy-connection" | "keep-alive" | "proxy-authorization") {
                out.push_str(line);
                out.push_str("\r\n");
            }
        }
        out.push_str("Connection: close\r\n\r\n");
        upstream.write_all(out.as_bytes())?;
    }
    upstream.write_all(&buf[head_end..])?;
    let (c, u) = (client.try_clone()?, upstream.try_clone()?);
    let up = thread::spawn(move || pipe(c, u));
    pipe(upstream, client);
    let _ = up.join();
    Ok(())
}

// ---------------------------------------------------------------- yönetici

#[derive(Debug, Clone, Copy, Serialize, PartialEq)]
#[serde(rename_all = "lowercase")]
pub enum AppPolicy {
    Warn,
    /// Yalnızca engel listesindekiler dondurulur; izin listesi ihlali uyarıda kalır.
    Pause,
}

#[derive(Debug, Clone, Copy)]
pub struct FocusOptions {
    pub enable_dnd: bool,
    pub enable_site_proxy: bool,
    pub apply_system_proxy: bool,
    pub enable_app_guard: bool,
    pub app_policy: AppPolicy,
}

#[derive(Debug, Clone, Serialize)]
pub struct Violation {
    pub pid: i32,
    pub name: String,
    pub paused: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq)]
pub struct BlockedSite {
    pub host: String,
    pub count: u64,
}

#[derive(Debug, Serialize)]
pub struct FocusStatus {
    pub active: bool,
    pub dnd_active: bool,
    pub dnd_engine: Option<String>,
    pub proxy_address: Option<String>,
    pub system_proxy_applied: bool,
    pub blocked_count: u64,
    /// En çok engellenen 20 site. `stop` dönüşünde biten oturumunki dolu gelir.
    pub blocked_sites: Vec<BlockedSite>,
    pub app_guard: bool,
    pub app_policy: AppPolicy,
    pub violations: Vec<Violation>,
    /// "allowlist" | "blocklist" | "none"
    pub protection_mode: &'static str,
    pub warnings: Vec<String>,
}

struct Session {
    /// Çökme bekçisi.
    watcher: Option<Guard>,
    dnd: Option<Guard>,
    dnd_engine: Option<String>,
    proxy: Option<FocusProxy>,
    system_proxy: bool,
    monitor: Option<(mpsc::Sender<()>, JoinHandle<()>)>,
    found: Arc<Mutex<Vec<Violation>>>,
    policy: AppPolicy,
    warnings: Vec<String>,
}

struct Ctx {
    sys: Arc<dyn System>,
    failsafe: PathBuf,
    uid: u32,
}

pub struct FocusManager {
    ctx: Arc<Ctx>,
    rules: Arc<RwLock<Rules>>,
    /// Engel sayfasının etkin dildeki metinleri.
    texts: Arc<RwLock<Texts>>,
    session: Mutex<Option<Session>>,
    preferred_port: u16,
    resolve: Resolver,
}

/// Bir tarama turu: ihlalleri listele, `Pause` ise engellileri durdur, artık engelli olmayanı sürdür.
fn scan(ctx: &Ctx, rules: &Rules, policy: AppPolicy, found: &Mutex<Vec<Violation>>) -> Result<(), String> {
    let procs = ctx.sys.processes();
    let me = process::id() as i32;
    let bad = violations(&procs, rules, me, ctx.uid);
    let mut state = Failsafe::load(&ctx.failsafe).map_err(|e| e.to_string())?.ok_or("Fail-safe dosyası yok")?;
    let before = state.paused.clone();
    let mut to_stop = Vec::new();
    if policy == AppPolicy::Pause {
        let blocked: Vec<&Proc> = bad.iter().copied().filter(|p| p.matches(&rules.app_block)).collect();
        state.paused.retain(|p| {
            let alive = procs.iter().any(|x| x.pid == p.pid && x.start == p.start);
            if alive && !blocked.iter().any(|b| b.pid == p.pid) {
                ctx.sys.signal(p.pid, libc::SIGCONT);
                return false;
            }
            alive
        });
        for p in blocked {
            let entry = Paused { pid: p.pid, start: p.start };
            // Zaten durdurulmuş (kullanıcının Ctrl+Z'si) süreci sahiplenme.
            if !state.paused.contains(&entry) && !matches!(p.state, 'T' | 't' | 'Z') {
                state.paused.push(entry);
                to_stop.push(p.pid);
            }
        }
    }
    if state.paused != before {
        state.save(&ctx.failsafe)?; // önce kayıt, sonra SIGSTOP
    }
    for pid in to_stop {
        ctx.sys.signal(pid, libc::SIGSTOP);
    }
    let mut list: Vec<Violation> = Vec::new();
    for p in bad {
        let name = p.display_name();
        let paused = state.paused.iter().any(|x| x.pid == p.pid);
        match list.iter_mut().find(|v| v.name.to_lowercase() == name.to_lowercase()) {
            Some(v) => v.paused |= paused,
            None => list.push(Violation { pid: p.pid, name, paused }),
        }
    }
    *lock(found) = list;
    Ok(())
}

impl FocusManager {
    pub fn new(sys: Arc<dyn System>, failsafe: PathBuf) -> Self {
        let uid = sys.process(process::id() as i32).map_or(u32::MAX, |p| p.uid);
        Self {
            ctx: Arc::new(Ctx { sys, failsafe, uid }),
            rules: Arc::default(),
            texts: Arc::default(),
            session: Mutex::new(None),
            preferred_port: PROXY_PORT,
            resolve: dns(),
        }
    }

    pub fn set_rules(&self, rules: &[FocusRule]) {
        *self.rules.write().unwrap_or_else(PoisonError::into_inner) = Rules::new(rules);
    }

    pub(crate) fn set_texts(&self, texts: Texts) {
        *self.texts.write().unwrap_or_else(PoisonError::into_inner) = texts;
    }

    pub fn start(&self, options: FocusOptions) -> Result<FocusStatus, String> {
        let mut slot = lock(&self.session);
        self.end(&mut slot)?;
        let sys = self.ctx.sys.as_ref();
        let me = process::id() as i32;
        let mut state = Failsafe {
            owner_pid: me,
            owner_start: sys.process(me).map_or(0, |p| p.start),
            ..Failsafe::default()
        };
        {
            let _file = lock_dir(&self.ctx.failsafe);
            self.recover_file()?;
            state.save(&self.ctx.failsafe)?;
        }
        let mut s = Session {
            watcher: None,
            dnd: None,
            dnd_engine: None,
            proxy: None,
            system_proxy: false,
            monitor: None,
            found: Arc::default(),
            policy: options.app_policy,
            warnings: Vec::new(),
        };
        // Bekçi her değişiklikten önce ayakta olsun.
        match sys.watch(&self.ctx.failsafe) {
            Ok(watcher) => s.watcher = Some(watcher),
            Err(e) => s.warnings.push(format!("Çökme bekçisi başlatılamadı: {e}")),
        }

        if options.enable_dnd {
            match sys.inhibit() {
                Ok(guard) => {
                    s.dnd = Some(guard);
                    s.dnd_engine = Some(if sys.desktop().to_uppercase().contains("KDE") { "KDE Plasma" } else { "freedesktop" }.into());
                }
                Err(e) => match dnd_fallback(sys) {
                    Some((engine, previous, on)) => {
                        state.dnd = Some((engine.to_string(), previous));
                        state.save(&self.ctx.failsafe)?;
                        match dnd_set(sys, engine, on) {
                            Ok(()) => s.dnd_engine = Some(engine.to_string()),
                            Err(e) => s.warnings.push(format!("Bildirim engellenemedi: {e}")),
                        }
                    }
                    None => s.warnings.push(format!("Bildirim engellenemedi: {e}")),
                },
            }
        }

        if options.enable_site_proxy {
            match FocusProxy::start(self.rules.clone(), self.preferred_port, self.resolve.clone(), self.texts.clone()) {
                Ok(proxy) => {
                    if options.apply_system_proxy {
                        let errors: Vec<String> = PROXY_STORES
                            .iter()
                            .filter_map(|store| store.apply(sys, &self.ctx.failsafe, &mut state, proxy.port()).err())
                            .collect();
                        s.system_proxy = errors.len() < PROXY_STORES.len();
                        if !s.system_proxy {
                            s.warnings.push(format!("Sistem proxy ayarlanamadı: {}", errors.join("; ")));
                        }
                    }
                    s.proxy = Some(proxy);
                }
                Err(e) => s.warnings.push(format!("Site filtresi başlatılamadı: {e}")),
            }
        }

        if options.enable_app_guard {
            let (tx, rx) = mpsc::channel();
            let (ctx, rules, found, policy) = (self.ctx.clone(), self.rules.clone(), s.found.clone(), s.policy);
            let tick = move || {
                let rules = rules.read().unwrap_or_else(PoisonError::into_inner).clone();
                if let Err(e) = scan(&ctx, &rules, policy, &found) {
                    eprintln!("odak taraması: {e}");
                }
            };
            tick();
            let thread = thread::spawn(move || {
                while let Err(RecvTimeoutError::Timeout) = rx.recv_timeout(SCAN_EVERY) {
                    tick();
                }
            });
            s.monitor = Some((tx, thread));
        }

        *slot = Some(s);
        Ok(self.status_of(&slot))
    }

    /// İzleyici önce durur (yeni SIGSTOP olmasın), sonra dosyadaki her şey geri alınır.
    fn end(&self, slot: &mut Option<Session>) -> Result<(), String> {
        let Some(mut s) = slot.take() else { return Ok(()) };
        if let Some((tx, thread)) = s.monitor.take() {
            drop(tx);
            let _ = thread.join();
        }
        s.dnd.take();
        let restored = self.recover_locked();
        drop(s); // proxy ve bekçi, sistem ayarı geri döndükten sonra kapanır
        restored
    }

    fn recover_locked(&self) -> Result<(), String> {
        let _file = lock_dir(&self.ctx.failsafe);
        self.recover_file()
    }

    fn recover_file(&self) -> Result<(), String> {
        let path = &self.ctx.failsafe;
        match Failsafe::load(path) {
            Ok(None) => Ok(()),
            Ok(Some(state)) if owned_by_other(self.ctx.sys.as_ref(), &state) => {
                Err("Başka bir Photudy penceresi odak modunda".into())
            }
            Ok(Some(state)) => restore(self.ctx.sys.as_ref(), path, state),
            Err(e) => {
                let _ = fs::rename(path, path.with_extension("bad"));
                Err(format!("Fail-safe dosyası okunamadı, sistem proxy ayarlarını kontrol edin: {e}"))
            }
        }
    }

    /// Dönen durum `active=false`; engel sayıları biten oturumundur.
    pub fn stop(&self) -> Result<FocusStatus, String> {
        let mut slot = lock(&self.session);
        let FocusStatus { blocked_count, blocked_sites, .. } = self.status_of(&slot);
        if slot.is_some() {
            self.end(&mut slot)?;
        } else {
            self.recover_locked()?; // acil kaldırma: oturum yoksa da artık bırakma
        }
        Ok(FocusStatus { blocked_count, blocked_sites, ..self.status_of(&slot) })
    }

    /// Açılış kurtarması; aktif oturuma dokunmaz.
    pub fn recover(&self) -> Result<(), String> {
        let slot = lock(&self.session);
        if slot.is_some() {
            return Ok(());
        }
        self.recover_locked()
    }

    pub fn status(&self) -> FocusStatus {
        self.status_of(&lock(&self.session))
    }

    fn status_of(&self, session: &Option<Session>) -> FocusStatus {
        let s = session.as_ref();
        let proxy = s.and_then(|s| s.proxy.as_ref());
        FocusStatus {
            active: s.is_some(),
            dnd_active: s.is_some_and(|s| s.dnd_engine.is_some()),
            dnd_engine: s.and_then(|s| s.dnd_engine.clone()),
            proxy_address: proxy.map(|p| format!("127.0.0.1:{}", p.port())),
            system_proxy_applied: s.is_some_and(|s| s.system_proxy),
            blocked_count: proxy.map_or(0, FocusProxy::blocked),
            blocked_sites: proxy.map_or_else(Vec::new, FocusProxy::blocked_sites),
            app_guard: s.is_some_and(|s| s.monitor.is_some()),
            app_policy: s.map_or(AppPolicy::Warn, |s| s.policy),
            violations: s.map_or_else(Vec::new, |s| lock(&s.found).clone()),
            protection_mode: self.rules.read().unwrap_or_else(PoisonError::into_inner).mode(),
            warnings: s.map_or_else(Vec::new, |s| s.warnings.clone()),
        }
    }

    pub fn running_apps(&self) -> Vec<RunningApp> {
        user_apps(&self.ctx.sys.processes(), process::id() as i32, self.ctx.uid)
    }
}

impl Drop for FocusManager {
    fn drop(&mut self) {
        let mut slot = lock(&self.session);
        if let Err(e) = self.end(&mut slot) {
            eprintln!("odak modu geri alınamadı: {e}");
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    /// Bellek içi sistem: gerçek KDE/GSettings/DND/süreçlere hiç dokunmaz.
    #[derive(Default)]
    struct Mock {
        kde: Mutex<HashMap<String, String>>,
        /// GSettings: `"şema anahtar"` -> ham GVariant metni.
        gs: Mutex<HashMap<String, String>>,
        /// Çalışan yazma komutları, sırayla.
        writes: Mutex<Vec<String>>,
        /// Bu metni içeren komutlar hata verir.
        broken: Mutex<Vec<&'static str>>,
        watching: Arc<AtomicBool>,
        dunst: Mutex<String>,
        procs: Mutex<Vec<Proc>>,
        signals: Mutex<Vec<(i32, i32)>>,
        inhibited: Arc<AtomicBool>,
        no_dbus: bool,
    }

    struct Release(Arc<AtomicBool>);
    impl Drop for Release {
        fn drop(&mut self) {
            self.0.store(false, Ordering::SeqCst);
        }
    }

    impl System for Mock {
        fn run(&self, program: &str, args: &[&str]) -> Result<String, String> {
            let command = format!("{program} {}", args.join(" "));
            if lock(&self.broken).iter().any(|b| command.contains(b)) {
                return Err(format!("{program}: bozuk"));
            }
            if program == "kwriteconfig6" || args[0] == "set" {
                lock(&self.writes).push(command);
            }
            match program {
                "gsettings" if args[0] == "list-recursively" => {
                    Ok(lock(&self.gs).iter().map(|(k, v)| format!("{k} {v}\n")).collect())
                }
                "gsettings" => {
                    lock(&self.gs).insert(format!("{} {}", args[1], args[2]), args[3].into());
                    Ok(String::new())
                }
                "kreadconfig6" => Ok(lock(&self.kde).get(args[5]).cloned().unwrap_or_else(|| args[7].into())),
                "kwriteconfig6" => {
                    if args[6] == "--delete" {
                        lock(&self.kde).remove(args[5]);
                    } else {
                        lock(&self.kde).insert(args[5].into(), args[7].into());
                    }
                    Ok(String::new())
                }
                "busctl" => Ok(String::new()),
                "dunstctl" if args[0] == "is-paused" => Ok(lock(&self.dunst).clone()),
                "dunstctl" => {
                    *lock(&self.dunst) = args[1].into();
                    Ok(String::new())
                }
                _ => Err("yok".into()),
            }
        }
        fn inhibit(&self) -> Result<Guard, String> {
            if self.no_dbus {
                return Err("D-Bus yok".into());
            }
            self.inhibited.store(true, Ordering::SeqCst);
            Ok(Box::new(Release(self.inhibited.clone())))
        }
        fn watch(&self, _: &Path) -> Result<Guard, String> {
            self.watching.store(true, Ordering::SeqCst);
            Ok(Box::new(Release(self.watching.clone())))
        }
        fn desktop(&self) -> String {
            "KDE".into()
        }
        fn processes(&self) -> Vec<Proc> {
            lock(&self.procs).clone()
        }
        fn process(&self, pid: i32) -> Option<Proc> {
            self.processes().into_iter().find(|p| p.pid == pid)
        }
        fn signal(&self, pid: i32, signal: i32) -> bool {
            lock(&self.signals).push((pid, signal));
            true
        }
    }

    fn me() -> i32 {
        process::id() as i32
    }

    fn proc_(pid: i32, ppid: i32, comm: &str, app: Option<&str>) -> Proc {
        Proc { pid, ppid, uid: 1000, comm: comm.into(), argv0: comm.into(), app: app.map(Into::into), state: 'S', start: pid as u64, ..Proc::default() }
    }

    fn desktop_procs() -> Vec<Proc> {
        vec![
            proc_(me(), 50, "photudy", Some("photudy")),
            proc_(50, 1, "konsole", Some("org.kde.konsole")),
            proc_(51, 50, "cargo", Some("org.kde.konsole")),
            proc_(me() + 1, me(), "WebKitWebProces", Some("photudy")),
            proc_(60, 1, "plasmashell", None),
            proc_(61, 1, "systemd", None),
            proc_(70, 1, "discord", Some("com.discordapp.Discord")),
            proc_(71, 1, "okular", Some("org.kde.okular")),
            proc_(72, 1, "somedaemon", None),
            proc_(73, 1, "t3code", Some("t3code")),
            Proc { uid: 0, ..proc_(80, 1, "discord", None) },
        ]
    }

    fn rule(rule_type: &str, value: &str, mode: &str) -> FocusRule {
        FocusRule { id: 0, rule_type: rule_type.into(), value: value.into(), mode: mode.into(), enabled: true }
    }

    fn manager(mock: &Arc<Mock>, dir: &Path) -> FocusManager {
        let mut m = FocusManager::new(mock.clone(), dir.join("focus_failsafe.json"));
        m.preferred_port = 0;
        m
    }

    #[test]
    fn block_page_uses_texts_and_escapes() {
        let t = Texts { dir: "rtl".into(), block_body: "<i> {host} yasak".into(), ..Texts::default() };
        let page = block_page("a<b.com", &t);
        assert!(page.contains("dir=\"rtl\"") && page.contains("&lt;i&gt; <b>a&lt;b.com</b> yasak"), "{page}");
    }

    fn mock(no_dbus: bool) -> Arc<Mock> {
        let m = Mock { no_dbus, procs: Mutex::new(desktop_procs()), ..Mock::default() };
        *lock(&m.dunst) = "false".into();
        lock(&m.kde).insert("ProxyType".into(), "0".into());
        lock(&m.kde).insert("httpProxy".into(), "http://eski:3128".into());
        for (key, value) in [
            (".http host", "'eski'"),
            (".http port", "3128"),
            (".https host", "''"),
            (".https port", "0"),
            (" ignore-hosts", "@as []"),
            (" mode", "'none'"),
        ] {
            lock(&m.gs).insert(format!("{GS_PROXY}{key}"), value.into());
        }
        Arc::new(m)
    }

    fn all(policy: AppPolicy) -> FocusOptions {
        FocusOptions { enable_dnd: true, enable_site_proxy: true, apply_system_proxy: true, enable_app_guard: true, app_policy: policy }
    }

    #[test]
    fn domain_normalization_and_matching() {
        for input in ["https://www.wikipedia.org/wiki/X", "WIKIPEDIA.ORG.", "*.wikipedia.org", "wikipedia.org:443"] {
            assert_eq!(normalize_domain(input).unwrap(), "wikipedia.org", "{input}");
        }
        assert_eq!(normalize_domain("http://wikipedia.org@evil.com/").unwrap(), "evil.com");
        for bad in ["", "wikipedia", "a b.com", "a..com", "örnek.com"] {
            assert!(normalize_domain(bad).is_err(), "{bad}");
        }
        let allow = Rules::new(&[rule("site", "wikipedia.org", "allow"), rule("site", "de.wikipedia.org", "block")]);
        for ok in ["wikipedia.org", "tr.wikipedia.org", "TR.Wikipedia.Org.", "localhost", "127.0.0.1", "::1"] {
            assert!(allow.site_allowed(ok), "{ok}");
        }
        for no in ["evilwikipedia.org", "wikipedia.org.evil.com", "de.wikipedia.org", "youtube.com"] {
            assert!(!allow.site_allowed(no), "{no}");
        }
        let block = Rules::new(&[rule("site", "youtube.com", "block")]);
        assert!(block.site_allowed("wikipedia.org") && !block.site_allowed("m.youtube.com"));
        assert_eq!(normalize_app("/usr/bin/Discord").unwrap(), "discord");
    }

    #[test]
    fn protected_processes_are_never_violations() {
        let procs = desktop_procs();
        let names = |rules: &[FocusRule]| -> Vec<i32> {
            violations(&procs, &Rules::new(rules), me(), 1000).iter().map(|p| p.pid).collect()
        };
        // Korunanlar açıkça engellense bile ihlal olmaz.
        let hostile: Vec<_> = ["photudy", "plasmashell", "systemd", "konsole", "cargo", "webkitwebproces", "t3code"]
            .iter()
            .map(|v| rule("app", v, "block"))
            .collect();
        assert!(names(&hostile).is_empty());
        assert_eq!(names(&[rule("app", "okular", "allow")]), [70]);
        assert_eq!(names(&[rule("app", "discord", "block")]), [70]);
        assert!(names(&[]).is_empty());
        let apps: Vec<_> = user_apps(&procs, me(), 1000).into_iter().map(|a| a.name).collect();
        assert_eq!(apps, ["com.discordapp.discord", "org.kde.okular"]);
    }

    #[test]
    fn cgroup_app_names_and_live_proc() {
        let name = |unit: &str| app_from_cgroup(&format!("0::/user.slice/app.slice/{unit}\n"));
        assert_eq!(name("app-org.kde.konsole@a1b2.service"), (Some("org.kde.konsole".into()), false));
        assert_eq!(name("app-flatpak-com.discordapp.Discord-4242.scope").0.unwrap(), "com.discordapp.Discord");
        assert_eq!(name("app-KDE-google\\x2dchrome-99.scope").0.unwrap(), "google-chrome");
        assert!(name("app-org.kde.kdeconnect@autostart.service").1);
        assert_eq!(name("plasma-plasmashell.service").0, None);
        // Salt okunur gerçek /proc ayrıştırması: yalnızca kendimiz.
        let own = read_proc(me()).unwrap();
        assert!(own.start > 0 && !own.comm.is_empty());
    }

    fn get(addr: &str, request: &str) -> String {
        let mut s = TcpStream::connect(addr).unwrap();
        s.set_read_timeout(Some(Duration::from_secs(5))).unwrap();
        s.write_all(request.as_bytes()).unwrap();
        let mut out = String::new();
        s.read_to_string(&mut out).unwrap();
        out
    }

    #[test]
    fn proxy_passes_allowed_and_blocks_others_over_loopback() {
        let server = TcpListener::bind("127.0.0.1:0").unwrap();
        let target = server.local_addr().unwrap();
        thread::spawn(move || {
            for stream in server.incoming() {
                let mut s = stream.unwrap();
                let mut buf = [0; 2048];
                let n = s.read(&mut buf).unwrap();
                let line = String::from_utf8_lossy(&buf[..n]).lines().next().unwrap_or_default().to_string();
                let _ = write!(s, "HTTP/1.1 200 OK\r\nConnection: close\r\n\r\n{line}");
            }
        });
        let rules = Arc::new(RwLock::new(Rules::new(&[rule("site", "ders.test", "allow")])));
        let proxy = FocusProxy::start(rules, 0, Arc::new(move |_: &str, _| Ok(vec![target])), Arc::default()).unwrap();
        let addr = format!("127.0.0.1:{}", proxy.port());

        let ok = get(&addr, "GET http://not.ders.test/konu?a=1 HTTP/1.1\r\nHost: not.ders.test\r\n\r\n");
        assert!(ok.starts_with("HTTP/1.1 200") && ok.ends_with("GET /konu?a=1 HTTP/1.1"), "{ok}");
        let tunnel = get(&addr, "CONNECT ders.test:443 HTTP/1.1\r\n\r\nPING / TLS\r\n\r\n");
        assert!(tunnel.contains("200 Connection Established") && tunnel.ends_with("PING / TLS"), "{tunnel}");
        assert_eq!(proxy.blocked(), 0);

        for request in ["GET http://oyun.test/ HTTP/1.1\r\n\r\n", "CONNECT evilders.test:443 HTTP/1.1\r\n\r\n"] {
            let out = get(&addr, request);
            assert!(out.starts_with("HTTP/1.1 403") && out.contains("Photudy Focus Block"), "{out}");
        }
        assert_eq!(proxy.blocked(), 2);
        drop(proxy);
        assert!(TcpStream::connect(&addr).is_err());
    }

    #[test]
    fn start_stop_restores_everything() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(false);
        let original = (lock(&mock.kde).clone(), lock(&mock.gs).clone());
        let m = manager(&mock, tmp.path());
        m.set_rules(&[rule("app", "discord", "block")]);
        let status = m.start(all(AppPolicy::Pause)).unwrap();
        assert!(status.active && status.dnd_active && status.system_proxy_applied && status.app_guard);
        assert_eq!(status.violations.len(), 1);
        assert!(status.violations[0].paused);
        assert!(mock.inhibited.load(Ordering::SeqCst) && mock.watching.load(Ordering::SeqCst));
        assert_eq!(*lock(&mock.signals), [(70, libc::SIGSTOP)]);
        assert_eq!(lock(&mock.kde)["httpProxy"], format!("http://{}", status.proxy_address.unwrap()));

        // İkinci başlatma yedeği kendi değerleriyle ezmemeli.
        m.start(all(AppPolicy::Pause)).unwrap();
        assert!(!m.stop().unwrap().active);
        assert_eq!((lock(&mock.kde).clone(), lock(&mock.gs).clone()), original);
        assert!(!mock.inhibited.load(Ordering::SeqCst) && !mock.watching.load(Ordering::SeqCst));
        assert_eq!(lock(&mock.signals).last(), Some(&(70, libc::SIGCONT)));
        assert!(!tmp.path().join("focus_failsafe.json").exists());

        m.start(all(AppPolicy::Warn)).unwrap();
        drop(m); // Drop da geri alır
        assert_eq!((lock(&mock.kde).clone(), lock(&mock.gs).clone()), original);
    }

    #[test]
    fn crash_recovery_from_failsafe_file() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(true); // D-Bus yok: dunstctl yedeği kalıcıdır
        let original = (lock(&mock.kde).clone(), lock(&mock.gs).clone());
        let m = manager(&mock, tmp.path());
        m.set_rules(&[rule("app", "discord", "block")]);
        assert_eq!(m.start(all(AppPolicy::Pause)).unwrap().dnd_engine.as_deref(), Some("dunstctl"));
        assert_eq!(*lock(&mock.dunst), "true");
        std::mem::forget(m); // çökme: Drop çalışmaz

        let path = tmp.path().join("focus_failsafe.json");
        let state = Failsafe::load(&path).unwrap().unwrap();
        assert_eq!(state.paused, [Paused { pid: 70, start: 70 }]);
        manager(&mock, tmp.path()).recover().unwrap();
        assert_eq!((lock(&mock.kde).clone(), lock(&mock.gs).clone()), original);
        assert_eq!(*lock(&mock.dunst), "false");
        assert_eq!(lock(&mock.signals).last(), Some(&(70, libc::SIGCONT)));
        assert!(!path.exists());

        // Başka canlı Photudy'nin oturumuna dokunulmaz; PID yeniden kullanılmışsa sinyal yok.
        lock(&mock.procs).push(proc_(90, 1, "photudy", None));
        Failsafe { owner_pid: 90, owner_start: 90, ..Failsafe::default() }.save(&path).unwrap();
        assert!(manager(&mock, tmp.path()).recover().is_err() && path.exists());
        let signals = lock(&mock.signals).len();
        Failsafe { paused: vec![Paused { pid: 70, start: 1 }], ..Failsafe::default() }.save(&path).unwrap();
        manager(&mock, tmp.path()).recover().unwrap();
        assert_eq!(lock(&mock.signals).len(), signals);

        fs::write(&path, b"{bozuk").unwrap();
        assert!(manager(&mock, tmp.path()).recover().is_err() && !path.exists());
    }

    fn only_proxy() -> FocusOptions {
        FocusOptions { enable_dnd: false, enable_app_guard: false, ..all(AppPolicy::Warn) }
    }

    /// GSettings'e yazılanlar: `"http host 'x'"` biçiminde, sırayla.
    fn gs_writes(mock: &Mock) -> Vec<String> {
        let prefix = format!("gsettings set {GS_PROXY}");
        let short = |w: &String| w.strip_prefix(&prefix).map(|w| w.trim_start_matches(['.', ' ']).to_string());
        std::mem::take(&mut *lock(&mock.writes)).iter().filter_map(short).collect()
    }

    #[test]
    fn gsettings_mode_is_written_last_and_restored_first() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(false);
        let m = manager(&mock, tmp.path());
        let status = m.start(only_proxy()).unwrap();
        let port = status.proxy_address.unwrap().rsplit_once(':').unwrap().1.to_string();
        assert_eq!(
            gs_writes(&mock),
            [
                "http host '127.0.0.1'".to_string(),
                format!("http port {port}"),
                "https host '127.0.0.1'".to_string(),
                format!("https port {port}"),
                "ignore-hosts ['localhost', '127.0.0.0/8', '::1']".to_string(),
                "mode 'manual'".to_string(),
            ]
        );
        m.stop().unwrap();
        assert_eq!(
            gs_writes(&mock),
            ["mode 'none'", "ignore-hosts @as []", "https port 0", "https host ''", "http port 3128", "http host 'eski'"]
        );
    }

    #[test]
    fn one_proxy_store_is_enough_and_both_missing_warns() {
        let tmp = tempfile::tempdir().unwrap();
        for (broken, applied) in [
            (vec!["gsettings"], true),
            (vec!["config6"], true),
            (vec!["mode 'manual'"], true), // yarım GSettings yazımı
            (vec!["gsettings", "config6"], false),
        ] {
            let mock = mock(false);
            let original = (lock(&mock.kde).clone(), lock(&mock.gs).clone());
            *lock(&mock.broken) = broken.clone();
            let m = manager(&mock, tmp.path());
            let status = m.start(only_proxy()).unwrap();
            assert_eq!(status.system_proxy_applied, applied, "{broken:?}");
            assert_eq!(status.warnings.len(), usize::from(!applied), "{:?}", status.warnings);
            let kde = lock(&mock.kde)["ProxyType"] == "1";
            let gs = lock(&mock.gs)[&format!("{GS_PROXY} mode")] == "'manual'";
            assert_eq!((kde, gs), (applied && broken != ["config6"], broken == ["config6"]), "{broken:?}");
            if !gs {
                assert_eq!(*lock(&mock.gs), original.1, "yarım yazılan geri alınmalı");
            }
            m.stop().unwrap();
            assert_eq!((lock(&mock.kde).clone(), lock(&mock.gs).clone()), original);
        }
    }

    #[test]
    fn failed_rollback_stays_in_failsafe_until_it_works() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(false);
        let original = lock(&mock.gs).clone();
        let m = manager(&mock, tmp.path());
        let path = tmp.path().join("focus_failsafe.json");
        // `https port` hep hatalı: ne uygulanır ne geri alınır; http satırları yeni değerde kalır.
        *lock(&mock.broken) = vec!["https port"];
        assert!(m.start(only_proxy()).unwrap().system_proxy_applied); // KDE çalışıyor
        assert_ne!(*lock(&mock.gs), original);
        let saved = Failsafe::load(&path).unwrap().unwrap().gs_proxy.unwrap();
        assert_eq!(saved[0], (format!("{GS_PROXY} mode"), Some("'none'".into())));
        assert!(m.stop().is_err() && path.exists());
        lock(&mock.broken).clear();
        m.recover().unwrap();
        assert_eq!(*lock(&mock.gs), original);
        assert!(!path.exists());
    }

    #[test]
    fn v010_failsafe_file_is_still_restored() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(true);
        let gs = lock(&mock.gs).clone();
        let path = tmp.path().join("focus_failsafe.json");
        fs::write(
            &path,
            r#"{"owner_pid":999999,"owner_start":5,"kde_proxy":[["ProxyType","0"],["httpProxy","http://okul:8080"],["httpsProxy",null],["NoProxyFor",null]],"dnd":["dunstctl","false"],"paused":[{"pid":70,"start":70}]}"#,
        )
        .unwrap();
        *lock(&mock.dunst) = "true".into();
        lock(&mock.kde).insert("httpsProxy".into(), "http://127.0.0.1:18420".into());
        manager(&mock, tmp.path()).recover().unwrap();
        assert_eq!(lock(&mock.kde)["httpProxy"], "http://okul:8080");
        assert!(!lock(&mock.kde).contains_key("httpsProxy"));
        assert_eq!((lock(&mock.dunst).as_str(), &*lock(&mock.gs)), ("false", &gs));
        assert_eq!(*lock(&mock.signals), [(70, libc::SIGCONT)]);
        assert!(!path.exists());
    }

    #[test]
    fn zombie_owner_counts_as_dead() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(false);
        let path = tmp.path().join("focus_failsafe.json");
        Failsafe { owner_pid: 90, owner_start: 90, ..Failsafe::default() }.save(&path).unwrap();
        lock(&mock.procs).push(Proc { state: 'Z', ..proc_(90, 1, "photudy", None) });
        manager(&mock, tmp.path()).recover().unwrap();
        assert!(!path.exists());
    }

    #[test]
    fn only_block_list_apps_are_paused() {
        let tmp = tempfile::tempdir().unwrap();
        let mock = mock(false);
        lock(&mock.procs).push(proc_(74, 1, "vlc", Some("vlc")));
        let m = manager(&mock, tmp.path());
        let found = |s: FocusStatus| -> Vec<(i32, bool)> { s.violations.iter().map(|v| (v.pid, v.paused)).collect() };
        let options = || FocusOptions { enable_site_proxy: false, ..all(AppPolicy::Pause) };

        // discord engelli, vlc yalnızca izin listesinde değil, okular izinli.
        m.set_rules(&[rule("app", "discord", "block"), rule("app", "okular", "allow")]);
        assert_eq!(found(m.start(options()).unwrap()), [(70, true), (74, false)]);
        assert_eq!(*lock(&mock.signals), [(70, libc::SIGSTOP)]);

        // Engel kuralı kalkınca hâlâ izin dışı olsa da devam eder.
        m.set_rules(&[rule("app", "okular", "allow")]);
        let session = lock(&m.session);
        let shown = session.as_ref().unwrap().found.clone();
        drop(session);
        scan(&m.ctx, &m.rules.read().unwrap().clone(), AppPolicy::Pause, &shown).unwrap();
        assert_eq!(found(m.status()), [(70, false), (74, false)]);
        assert_eq!(*lock(&mock.signals), [(70, libc::SIGSTOP), (70, libc::SIGCONT)]);

        // `Warn`: engelli de yalnızca listelenir.
        m.set_rules(&[rule("app", "discord", "block")]);
        let warned = m.start(FocusOptions { app_policy: AppPolicy::Warn, ..options() }).unwrap();
        assert_eq!(found(warned), [(70, false)]);
        assert_eq!(lock(&mock.signals).len(), 2);
    }

    #[test]
    fn blocked_sites_are_ranked_bounded_and_returned_by_stop() {
        let tmp = tempfile::tempdir().unwrap();
        let m = manager(&mock(false), tmp.path());
        m.set_rules(&[rule("site", "youtube.com", "block"), rule("site", "x.com", "block")]);
        let addr = m.start(only_proxy()).unwrap().proxy_address.unwrap();
        for host in ["x.com:443", "www.youtube.com:443", "www.youtube.com.:443"] {
            assert!(get(&addr, &format!("CONNECT {host} HTTP/1.1\r\n\r\n")).starts_with("HTTP/1.1 403"));
        }
        let site = |host: &str, count| BlockedSite { host: host.into(), count };
        let expected = [site("www.youtube.com", 2), site("x.com", 1)];
        assert_eq!(m.status().blocked_sites, expected);
        let done = m.stop().unwrap();
        assert!(!done.active && done.proxy_address.is_none());
        assert_eq!((done.blocked_count, done.blocked_sites.as_slice()), (3, &expected[..]));
        let idle = m.status();
        assert!(idle.blocked_count == 0 && idle.blocked_sites.is_empty());
        assert!(m.stop().unwrap().blocked_sites.is_empty());

        m.start(only_proxy()).unwrap();
        let session = lock(&m.session);
        let shared = &session.as_ref().unwrap().proxy.as_ref().unwrap().shared;
        for i in 0..1000 {
            shared.count_blocked("www.youtube.com");
            shared.count_blocked(&format!("{i}.x.com"));
        }
        shared.count_blocked(&"a".repeat(300));
        assert_eq!(lock(&shared.sites).len(), SITES_KEPT);
        drop(session);
        let status = m.status();
        assert_eq!((status.blocked_count, status.blocked_sites.len()), (2001, SITES_SHOWN));
        assert_eq!(status.blocked_sites[0], site("www.youtube.com", 1000));
    }
}
