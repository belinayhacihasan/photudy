#!/bin/sh
# Installs Photudy for the current user (no sudo). Works from the repo or the portable tarball.
# Uninstall: ./install-linux.sh --uninstall   (your study data is kept)
set -eu

here=$(CDPATH= cd -- "$(dirname -- "$0")" && pwd)
bin_dir="$HOME/.local/bin"
share="${XDG_DATA_HOME:-$HOME/.local/share}"
apps="$share/applications"
hicolor="$share/icons/hicolor"

refresh() {
  command -v update-desktop-database >/dev/null && update-desktop-database "$apps" || true
  command -v gtk-update-icon-cache >/dev/null && gtk-update-icon-cache -qtf "$hicolor" || true
  command -v kbuildsycoca6 >/dev/null && kbuildsycoca6 >/dev/null 2>&1 || true
}

if [ "${1:-}" = "--uninstall" ]; then
  # Reminder timer (written by the app itself).
  units="${XDG_CONFIG_HOME:-$HOME/.config}/systemd/user"
  if [ -f "$units/photudy-remind.timer" ]; then
    systemctl --user disable --now photudy-remind.timer >/dev/null 2>&1 || true
    rm -f "$units/photudy-remind.service" "$units/photudy-remind.timer" "$units/timers.target.wants/photudy-remind.timer"
    systemctl --user daemon-reload >/dev/null 2>&1 || true
  fi
  rm -f "$bin_dir/photudy" "$apps/photudy.desktop" "$hicolor"/*/apps/photudy.png "$hicolor/scalable/apps/photudy.svg"
  refresh
  echo "Photudy removed."
  exit 0
fi

if [ -f "$here/photudy" ]; then
  binary="$here/photudy" icons="$here/icons"
else
  binary="$here/../src-tauri/target/release/photudy" icons="$here/../src-tauri/icons"
fi
[ -f "$binary" ] || { echo "Binary not found. Build first: npm run tauri build -- --no-bundle" >&2; exit 1; }

install -Dm755 "$binary" "$bin_dir/photudy"
for pair in 32x32:32x32 64x64:64x64 128x128:128x128 256x256:128x128@2x 512x512:icon; do
  install -Dm644 "$icons/${pair#*:}.png" "$hicolor/${pair%:*}/apps/photudy.png"
done
install -Dm644 "$icons/photudy-icon.svg" "$hicolor/scalable/apps/photudy.svg"

# Absolute Exec so the menu entry works even if ~/.local/bin is not on the session PATH.
mkdir -p "$apps"
sed "s|^Exec=.*|Exec=\"$bin_dir/photudy\"|" "$here/photudy.desktop" > "$apps/photudy.desktop"
refresh
echo "Photudy installed. Find it in your application menu."
