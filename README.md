<img src="src-tauri/icons/128x128.png" alt="Photudy icon" width="96" align="right">

# Photudy

An offline-first study desktop app, with a plush penguin professor — **Dr. Pengino Po Photon** — keeping you company. Built with Tauri 2, React, TypeScript and SQLite.

## Features

- **Planner & daily tasks** — calendar and to-do list in one place.
- **School bag** — a PDF bookshelf (search, bookmarks) and a math-friendly notebook with LaTeX formulas.
- **Flashcards** — unlimited decks and cards, FSRS spaced repetition, offline text-to-speech (Piper, espeak-ng or the WebView voice).
- **Pomodoro & focus mode** — on Linux: do-not-disturb, a local site filter and an app guard, with automatic restore.
- **Dr. Pengino Po Photon** — chat, study tactics, stories and a (fictional) biography.
- **My School** — a customizable page of your school's links and photo.
- **Languages** — English, Türkçe, Deutsch. Your own content is never translated.
- **Backup & restore** — one file with all your data.

## Privacy

No account, no cloud, no telemetry. Data is stored on your computer (on Linux: `~/.local/share/photudy`). The app loads no remote assets; the network is used only for external links you open yourself (and to forward your allowed traffic while the focus mode site filter is on).

## Install (Linux)

Requirements: Node.js with npm, a Rust toolchain, and the [Tauri system dependencies](https://v2.tauri.app/start/prerequisites/) (WebKitGTK 4.1, GTK 3).

```sh
npm install
npm run tauri build -- --no-bundle
./packaging/install-linux.sh              # installs into ~/.local, no sudo
./packaging/install-linux.sh --uninstall  # removes the app, keeps your data
```

Arch Linux / CachyOS:

```sh
cd packaging && makepkg -si
```

## Development

```sh
npm install
npm run tauri dev                      # run the desktop app
npm run tauri build -- --bundles deb   # release build + .deb package
npm run build                          # type check + frontend build
cd src-tauri && cargo test             # backend tests
```

The focus mode is developed for KDE Plasma. Other platforms are untested.
