<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset="./src/components/logos/opennote_light_wordmark.png" />
    <source media="(prefers-color-scheme: light)" srcset="./src/components/logos/opennote_dark_wordmark.png" />
    <img alt="opennote" src="./src/components/logos/opennote_dark_wordmark.png" height="48" />
  </picture>
</p>

<p align="center">
  <strong>Fast, local-first, end-to-end encrypted Markdown notes &amp; concept diagrams</strong><br />
  Native Windows &amp; Linux desktop apps (Tauri v2 + SQLite) paired with a self-hosted Docker sync server and built-in MCP integration.
</p>

<p align="center">
  <a href="https://github.com/calz-openslops/opennote/releases/latest">
    <img alt="Latest Release" src="https://img.shields.io/github/v/release/calz-openslops/opennote?style=flat-square&color=5BC0BE" />
  </a>
  <a href="https://ghcr.io/calz-openslops/opennote">
    <img alt="Docker Image" src="https://img.shields.io/badge/docker-ghcr.io%2Fcalz--openslops%2Fopennote-1C2541?style=flat-square&logo=docker&logoColor=5BC0BE" />
  </a>
  <img alt="Platforms" src="https://img.shields.io/badge/platforms-Windows%20%7C%20Linux%20%7C%20Web-3A506B?style=flat-square" />
</p>

---

## Features

- **Native Desktop App (Windows & Linux)** — Built with Tauri v2 and a bundled local SQLite WAL database (`local_vault.db`) for instant startup and smooth offline editing.
- **Self-Hosted Central Sync Server** — Single Docker container (`linux/amd64` + `linux/arm64`) on port **`10083`** that syncs notes across devices, serves the optional Web UI, public share links, and `/opennote-admin`.
- **Reliable Cross-Device Sync (Protocol v2)** — Monotonic `sync_seq` cursor delta sync, real-time Server-Sent Events (SSE) push notifications, in-flight edit preservation, and non-destructive **Conflict Copies** (`Title (Conflict YYYY-MM-DD HH:mm)`) so concurrent offline edits never overwrite each other.
- **Zero-Knowledge Encryption** — Notes and folders are encrypted client-side with **AES-256-GCM** (PBKDF2 key derivation) before leaving your device.
- **Rich Note Workspace** — Unified WYSIWYG rich Markdown editor, inline interactive **Tables**, programming **Code Blocks** (with language selector, line numbers, and indentation), nested colored folders with custom icons, archiving, undo/redo history, printing, interactive **Concept Diagrams** (` ```concept `), and **Node View** with wikilinks.
- **Built-In MCP Server (`/api/mcp`)** — Connect AI coding agents with scoped tokens, granular folder/note read or read-write permissions, diagram guards, and reliable ack-based inbox delivery.
- **In-App Update Checker** — Check GitHub Releases directly from **Settings → Check for Updates** (`v0.0.6`) and download/launch Windows or Linux updates.
- **Dark & Light Themes** — Midnight Navy & Teal dark-default palette (`THEME.md`) with matching light/dark wordmark logos.

---

## Quick Start

### 1. Deploy the Self-Hosted Sync Server (Docker)

You only need `docker-compose.yml` and `.env` on your server (Docker + Docker Compose required).

```bash
mkdir -p opennote && cd opennote

# Download compose file and example environment config
curl -O https://raw.githubusercontent.com/calz-openslops/opennote/main/docker-compose.yml
curl -o .env https://raw.githubusercontent.com/calz-openslops/opennote/main/.env.example

# Generate a strong JWT_SECRET
openssl rand -hex 32
```

Edit `.env` and set at minimum:
- `JWT_SECRET` — paste the random string from `openssl rand -hex 32`
- `ADMIN_PASSWORD` — strong password for `/opennote-admin`
- `APP_URL` — how devices reach the server on your LAN (e.g. `http://192.168.1.50:10083`)
- `HTTPS_URL` — optional public HTTPS domain behind your reverse proxy (e.g. `https://notes.yourdomain.com`)

Start the server:

```bash
docker compose pull && docker compose up -d
```

Verify it is healthy:

```bash
curl http://localhost:10083/api/health
```

Expected response:

```json
{
  "status": "ok",
  "version": "0.0.6",
  "phase": 1,
  "syncProtocol": 2,
  "appUrl": "http://localhost:10083"
}
```

#### Updating the Docker Server

```bash
cd opennote
docker compose pull && docker compose up -d
```

Your encrypted SQLite database is persisted in the `opennote_data` Docker volume (`/app/data`).

#### Building the Docker Image from Local Source

```bash
git clone https://github.com/calz-openslops/opennote.git
cd opennote
cp .env.example .env
# Edit .env, then build and start:
docker compose -f docker-compose.yml -f docker-compose.dev.yml up -d --build
```

---

### 2. Install the Desktop App (Windows & Linux)

Download the latest installers from **[GitHub Releases](https://github.com/calz-openslops/opennote/releases/latest)**:

| Platform | Recommended Installer | Alternative Package |
| --- | --- | --- |
| **Windows (x64)** | `opennote_*_x64-setup.exe` | `opennote_*_x64_en-US.msi` |
| **Linux (amd64)** | `opennote_*_amd64.AppImage` | `opennote_*_amd64.deb` |

On Linux with AppImage:

```bash
chmod +x opennote_*_amd64.AppImage
./opennote_*_amd64.AppImage
```

On Debian/Ubuntu with `.deb`:

```bash
sudo dpkg -i opennote_*_amd64.deb
```

#### Connecting to Your Sync Server

1. Launch **opennote**.
2. In the **Central Sync Server** field, enter your server URL:
   - LAN: `http://<your-server-ip>:10083`
   - Public HTTPS: `https://notes.yourdomain.com`
3. Click **Test** to confirm connectivity (`Connected · v0.0.6 · Delta Sync v2`).
4. Sign up for a new account or log in with your email and password.
5. Prefer local-only notes? Click **Continue in Offline-First Local Mode** to keep everything in local SQLite on disk with no server required.

#### Updating the Desktop App

The desktop app automatically checks GitHub Releases once in the background on startup. You can also open **Settings → Check for Updates** (e.g. `v0.0.6`) anytime to check for updates, inspect release notes, and download/launch the installer for your OS.

---

## Configuration Reference (`.env`)

| Variable | Default | Description |
| --- | --- | --- |
| `OPENNOTE_TAG` | `latest` | Docker image tag from GHCR (`latest`, `v0.0.6`, etc.) |
| `EXTERNAL_PORT` | `10083` | Host port mapped to container port `10083` |
| `APP_URL` | `http://localhost:10083` | LAN or local base URL |
| `HTTPS_URL` | *(empty)* | Public HTTPS URL when served behind Caddy/Nginx/Traefik |
| `JWT_SECRET` | *(required)* | Secret key for session tokens and encrypted MCP tokens (`openssl rand -hex 32`) |
| `CORS_ORIGIN` | `*` | Allowed CORS origins (`*` works for desktop apps, LAN, and Web UI) |
| `ADMIN_USERNAME` | `admin` | Username for the super-admin dashboard at `/opennote-admin` |
| `ADMIN_PASSWORD` | `opennote-admin-change-me` | Password for `/opennote-admin` |
| `GOOGLE_CLIENT_ID` | *(empty)* | Optional Google OAuth 2.0 Web Client ID (Web UI sign-in) |
| `GOOGLE_CLIENT_SECRET` | *(empty)* | Optional Google OAuth 2.0 Web Client Secret |
| `SMTP_HOST` | `smtp.gmail.com` | Optional SMTP host for password reset emails |
| `SMTP_PORT` | `465` | Optional SMTP port |
| `SMTP_USER` | *(empty)* | Optional SMTP username |
| `SMTP_PASS` | *(empty)* | Optional SMTP password / app password |
| `SMTP_FROM` | *(empty)* | Optional sender address (`opennote <you@gmail.com>`) |

> **Reverse Proxy Note:** When exposing opennote over HTTPS with Nginx/Caddy/Traefik, ensure proxy buffering is disabled for `/api/sync/events` so Server-Sent Events (SSE) push immediately (the server already sends `X-Accel-Buffering: no`).

---

## Built-In MCP Integration

1. Open **MCP Connect** in the top bar of the app.
2. Create a token and pick its scopes (`read`, `write`, `diagrams`) and which folders/notes it can access.
3. Copy the generated configuration snippet for your AI coding client (Claude, Cursor, Codex, OpenCode, LM Studio, Hermes, Antigravity, or stdio).
4. Endpoint: `<your-server-url>/api/mcp` with `Authorization: Bearer <token>`.

---

## Theme

Colors are defined in [`THEME.md`](./THEME.md) and applied across both desktop and web UIs:

| Token | Default Dark | Light |
| --- | --- | --- |
| Background | `#0B132B` | `#F3F4F4` |
| Primary | `#1C2541` | `#1C2541` |
| Secondary | `#3A506B` | `#3A506B` |
| Accent | `#5BC0BE` | `#5BC0BE` |
| Text | `#F3F4F4` | `#2C2C2C` |

---

## Architecture

```text
┌─────────────────────────────┐         HTTPS / LAN (:10083)        ┌──────────────────────────────┐
│  Desktop App (Linux/Win)    │   POST /api/sync/v2 (AES-256-GCM)   │   Central Docker Server      │
│  Tauri v2 + React 19        │ ◄─────────────────────────────────► │   Express + SQLite WAL       │
│  Local SQLite WAL           │   GET  /api/sync/events (SSE push)  │   Sync v2 + MCP + Shares     │
└─────────────────────────────┘                                     └──────────────────────────────┘
```

- `server.ts`, `server/store.ts`, `server/syncBus.ts` — Express API, SQLite WAL storage, Sync Protocol v2, SSE event bus, auth, sharing, and MCP endpoints.
- `src/` — Shared React 19 + Tailwind CSS v4 UI used by both the desktop app and self-hosted Web UI.
- `src-tauri/` — Rust backend for the Tauri v2 desktop app (`local_db.rs` for SQLite storage, `updater.rs` for verified GitHub Release downloads/installer launching).
- `docs/` — Release architecture notes ([`docs/v0.0.5-phase1.md`](./docs/v0.0.5-phase1.md)).

---

## Local Development

### Prerequisites

- **Node.js 22+** and `npm`
- **Rust stable** (only needed for desktop builds)
- **Linux desktop build deps** (Debian/Ubuntu):
  ```bash
  sudo apt-get update
  sudo apt-get install -y build-essential curl wget file libxdo-dev \
    libwebkit2gtk-4.1-dev libayatana-appindicator3-dev librsvg2-dev patchelf libfuse2 libssl-dev
  ```
- **Windows desktop build deps**: Visual Studio C++ Build Tools + WebView2 (pre-installed on Windows 10/11).

### Commands

```bash
npm install

# Run server + Vite dev UI (http://localhost:10083)
npm run dev

# Typecheck, run tests, and build frontend
npm run lint
npm test
npm run build

# Run or package the Tauri v2 desktop app
npm install --no-save @tauri-apps/cli@^2
npx tauri dev
npx tauri build
```

---

## Publishing a New Release

Pushing a version tag (`v*`) triggers [`.github/workflows/release.yml`](./.github/workflows/release.yml), which automatically:

1. Runs typecheck, unit tests, and the frontend production build.
2. Builds and pushes the multi-arch Docker image (`linux/amd64`, `linux/arm64`) to `ghcr.io/calz-openslops/opennote`.
3. Builds Windows (`.exe`, `.msi`) and Linux (`.AppImage`, `.deb`) desktop installers.
4. Publishes a GitHub Release with `SHA256SUMS.txt`.

```bash
git tag -a v0.0.6 -m "opennote v0.0.6"
git push origin v0.0.6
```
