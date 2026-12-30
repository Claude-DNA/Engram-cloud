# Engram Cloud

A Tauri v2 desktop application built with React 18, TypeScript, Vite, TailwindCSS, Zustand, and React Router v7.

## Prerequisites

- Node.js 22 (use `nvm use`)
- Rust (stable) — install via [rustup](https://rustup.rs/)
- macOS: Xcode Command Line Tools

## Development

```bash
nvm use
npm install
npm run tauri dev
```

## Build

```bash
npm run tauri build
```

## Tech Stack

| Layer | Technology |
|-------|-----------|
| Runtime | Tauri v2 |
| UI Framework | React 18 |
| Language | TypeScript |
| Bundler | Vite |
| Styling | TailwindCSS 3 |
| State | Zustand 5 |
| Routing | React Router v7 |

## Routes

| Path | Description |
|------|-------------|
| `/` | Home — Engram Cloud landing |
| `/cloud/:cloudType` | Cloud view by type |
| `/experience/:id` | Experience detail |
| `/timeline` | Timeline view |
| `/settings` | Application settings |

## Theme

The app uses a dark indigo palette defined as CSS custom properties:

| Variable | Hex | Usage |
|----------|-----|-------|
| `--color-background` | `#0f0d1a` | App background |
| `--color-surface` | `#1a1730` | Cards, panels |
| `--color-accent-gold` | `#d4a843` | Highlights, CTAs |
| `--color-text-primary` | `#e8e4f0` | Body text |
| `--color-text-secondary` | `#9b93b0` | Muted text |
| `--color-border` | `#2d2845` | Borders, dividers |

## Foundation preview

See [Engram product direction and current boundaries](docs/ENGRAM_VISION.md). This branch restores the frontend production build, introduces human/AI local profiles, privately preserved originals, and reviewed selective export. The native desktop backend has not been validated on this branch; use synthetic material only until native key rotation, recovery and storage security are tested.

```bash
npm ci
npm run build
npm run test:ci
```

The web build is the Tauri frontend, not a standalone hosted social network.

### Offline testing sandbox (any recent Chromium browser)

```bash
npm ci
npm run build:demo
```

Download or open `Engram-Cloud-Test-Sandbox.html` directly in Chrome or Edge. The demo uses the actual foundation UI and migration/repository code, with SQLite compiled to WASM and a synthetic database held only in memory. Nothing is connected to a real account, saved persistently or published. Refreshing resets all changes. Do **not** import sensitive material into this sandbox; the native encrypted vault is not part of it.

The optional automated smoke test requires Python Playwright and an installed Chromium browser:

```bash
python scripts/test-offline-demo.py
```

Set `BROWSER_EXECUTABLE` to a compatible Chromium executable if needed. It tests the bundled file offline, sample profiles, selected disclosure and original-file round trips. It is not a native security or social-network integration test.

## Integrated technical preview
See [Technical Preview](docs/TECHNICAL_PREVIEW.md) for the restored React interface, conversation capture, evidence-based archive reader and fictional offline browser demo. The desktop vault and live provider paths are development-only pending native security validation.

## Experimental portable encrypted archive

The separate offline preview includes a Vault workflow for user-controlled encrypted
backup and recovery using Web Crypto. See [Portable Vault](docs/PORTABLE_VAULT.md)
for operation, versioned format, evidence validation and release boundaries.
The desktop app has its own recovery and backup: see [Desktop recovery](docs/DESKTOP_RECOVERY.md).
It has been tested on Linux with a stand-in keychain, not yet on macOS; synthetic data only.
