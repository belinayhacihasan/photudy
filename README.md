<img src="src-tauri/icons/128x128.png" alt="Photudy icon" width="96" align="right">

# Photudy

An offline-first study desktop app, with a plush penguin professor — **Dr. Pengino Po Photon** — keeping you company. Built with Tauri 2, React, TypeScript and SQLite.

## Why I built this

Student life is spread over too many apps: one for flashcards, one for the Pomodoro timer, one for the calendar, others for PDFs and notes, and a browser tab for the student information system. Each works on its own, but none of them knows about the others, and switching between them eats into study time.

Photudy puts them under one roof. Exam dates, today's tasks, books, notes, flashcards, the focus timer and school links live in one window, work offline and share one backup file. That is more practical day to day, and it lets the parts work together: Dr. Photon can look at your upcoming exams, half-finished tasks and focus time, and suggest what to do next.

## Screenshots

*Demo data.*

**Planner** — exams, deadlines and study days next to today's tasks, with partial progress and notes.

![Planner with a month calendar and a daily task list](docs/screenshots/planner.png)

**PDF reader** — the book on the left and a notebook on the right, with highlights and typed notes on the page.

![PDF page with coloured highlights and a note, next to a notebook page about derivatives](docs/screenshots/reader.png)

**Notebook** — notes with real math, from a formula toolbar or LaTeX.

![Calculus notebook page with rendered integrals](docs/screenshots/notebook.png)

**Flashcards** — spaced repetition with no daily limit.

![Flipped flashcard with four rating buttons](docs/screenshots/flashcards.png)

**Pomodoro & focus mode** — a running work session with blocked sites and statistics.

![Pomodoro timer with focus mode active, the block list and focus statistics](docs/screenshots/focus.png)

**Dr. Pengino Po Photon** — comments on your actual day, fully offline.

![Chat with Dr. Pengino Po Photon, a plush penguin](docs/screenshots/photon.png)

**29 interface languages** — here Persian (right to left), Korean, Greek and Thai. Your own content stays as you wrote it.

![The planner in Persian, Korean, Greek and Thai](docs/screenshots/languages.png)

## How it was made

The idea is entirely my own: bringing these tools together in one app, choosing the features, and Dr. Pengino Po Photon, who is based on my own plush penguin. The code was written by AI agents, working from my descriptions and feedback.

## Features

- **Planner & daily tasks** — calendar and to-do list in one place. Calendar events show up in the to-do list on their day.
- **Reminders** — a notification about unfinished tasks at 09:00, again at 14:00 and 20:00 if they are still open. It also works while the app is closed (systemd user timer) and can be turned off in Settings.
- **School bag** — a PDF bookshelf (search, bookmarks) and a math-friendly notebook with LaTeX formulas.
- **PDF reader** — read a book and take notes side by side, highlight in any colour and type notes onto the page. The original PDF is never modified, and large files are read in parts.
- **Flashcards** — unlimited decks and cards, FSRS spaced repetition, offline text-to-speech in all 29 languages (needs espeak-ng or Piper).
- **Pomodoro & focus mode** — see below.
- **Dr. Pengino Po Photon** — chat (saved between sessions), study tactics, stories and a (fictional) biography.
- **My School** — a customizable page of your school's links and photo.
- **Languages** — see below.
- **Backup & restore** — one file with your data, including books, highlights, notes, chat and photos. It can be restored on another computer.

### Focus mode

Focus mode is only available during a running Pomodoro work session. You choose whether it starts automatically with every session (recommended) or you turn it on yourself. It can:

- silence notifications (do not disturb),
- block websites through a local filter, starting from a ready-made and editable block list,
- pause blocked apps until the session ends, or only warn you about them.

System settings are restored when focus mode ends, even if the app crashes. The site filter sets the system proxy (KDE and GSettings), so Firefox and Chromium-based browsers need no extra setup as long as they use the system proxy settings.

### Languages

The whole app is available in 29 languages: the interface, Dr. Photon, error messages, notifications and the page shown for blocked sites.

- **Latin script:** Afrikaans, Bahasa Indonesia, Bahasa Melayu, Deutsch, English, Español, Français, Italiano, Magyar, Polski, Português (Brasil), Română, Svenska, Tiếng Việt, Türkçe
- **Right to left:** العربية, فارسی, اردو, עברית
- **Other scripts:** Ελληνικά, Русский, Српски, Հայերեն, हिन्दी, বাংলা, ไทย, 한국어, 日本語, 简体中文

Flashcards can be read aloud in the same languages. espeak-ng cannot read Hebrew or Thai on its own, so Photudy adds reading tables for them; if a word is not in the table, the app tells you instead of mispronouncing it. If there is a Piper voice for your language, you can import it in the app; it usually sounds more natural.

The translations were made with AI and have not been reviewed by native speakers. Corrections are welcome: the text lives in [`src/lib/locales/`](src/lib/locales/).

## Privacy

No account, no cloud, no telemetry. Data is stored on your computer (on Linux: `~/.local/share/photudy`). The app loads no remote assets; the network is used only for external links you open yourself (and to forward your allowed traffic while the focus mode site filter is on).

## Install (Linux)

Photudy is tested on an Arch-based Linux with KDE Plasma (Wayland). Other distributions and desktops are untested.

### Packages

A `.deb` package and a portable `tar.gz` are on the [Releases page](https://github.com/belinayhacihasan/photudy/releases). The `.deb` has not been tried on Debian or Ubuntu yet.

For flashcard speech, install `espeak-ng` (or set up Piper). For text in non-Latin scripts (Arabic, Bengali, Chinese, Hebrew, Hindi, Japanese, Korean, Thai and others), you may also need the Noto fonts.

### From source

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

## License

[MIT](LICENSE) © 2026 Belinay Hacıhasanoğlu

The Japanese reading table used for text-to-speech is derived from IPADIC and has its own license: [`src-tauri/data/IPADIC-COPYING`](src-tauri/data/IPADIC-COPYING).
The Hebrew and Thai reading tables are derived from Wiktionary (via kaikki.org) and are licensed under CC BY-SA 4.0: [`src-tauri/data/WIKTIONARY-COPYING`](src-tauri/data/WIKTIONARY-COPYING).
