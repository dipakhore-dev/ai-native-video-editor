# AI-Native Video Creation & Editing Platform (AI Studio)

A local-first, **₹0-cost** AI-assisted video creation and multi-track timeline editing platform built for **Windows 10/11** laptops (tuned for **Intel Core i3-1115G4 / 8 GB RAM / integrated Intel UHD graphics**). Generate structured multi-scene storyboards with Gemini, prepare visuals from browser IndexedDB uploads or optional free Pexels stock search, synthesize offline voiceovers (`eSpeak NG` / optional `Piper` / Windows `SAPI5`), generate script or offline `faster-whisper` captions, compose editable 4-track timelines (`T1`, `V2`, `V1`, `A1`) with visual effects, `xfade` transitions, and Ken Burns camera motion, and export **FFprobe-validated MP4** videos locally on CPU.

- **Repository:** [`https://github.com/dipakhore-dev/ai-native-video-editor`](https://github.com/dipakhore-dev/ai-native-video-editor)
- **Verified Release Tag:** `v1.0.0`

---

## Table of Contents

1. [Project Purpose and Key Highlights](#1-project-purpose-and-key-highlights)
2. [Feature Showcase](#2-feature-showcase)
3. [Technology Stack](#3-technology-stack)
4. [System Architecture Diagram](#4-system-architecture-diagram)
5. [Application Screenshots](#5-application-screenshots)
6. [Installation Requirements](#6-installation-requirements)
7. [Windows 10/11 Setup Instructions](#7-windows-1011-setup-instructions)
8. [Environment Variable Configuration](#8-environment-variable-configuration)
9. [Development and Production Startup](#9-development-and-production-startup)
10. [Testing and Verification Commands](#10-testing-and-verification-commands)
11. [Project Directory Structure](#11-project-directory-structure)
12. [Documentation Index](#12-documentation-index)
13. [Known Limitations](#13-known-limitations)
14. [Roadmap and Future Development](#14-roadmap-and-future-development)

---

## 1. Project Purpose and Key Highlights

Most browser-based video editors either rely on paid cloud transcoding pipelines, require dedicated GPUs, or lock users into SaaS subscriptions. **AI Studio** demonstrates a complete, security-hardened, full-stack video studio that runs on standard consumer Windows laptops at **₹0 infrastructure cost**:

- **Local CPU-First Media Engine:** All FFmpeg/FFprobe processing, `faster-whisper` speech-to-captions (`cpu` / `int8`), and local TTS synthesis execute on your machine without cloud rendering fees, mandatory Redis, or mandatory GPU hardware.
- **Browser IndexedDB Binary Storage:** Raw uploaded video, image, and audio blobs stay on your device in IndexedDB (`ai_studio_local_media_db`, alongside a bounded 5-file / 150 MB exported MP4 cache), avoiding paid S3/GCS storage buckets while syncing lightweight metadata and timeline documents to MongoDB when signed in.
- **End-to-End Storyboard-to-Timeline Workflow:** Move from a natural-language prompt or pasted script to a structured storyboard, scene media, voiceovers, subtitles, effects, transitions, Ken Burns keyframes, an interactive 4-track editor, and a validated MP4 export—while keeping manual timeline control and **Restore AI** recovery.
- **Production-Hardened Local Deployment:** Fail-closed production env checks, HTTP-only JWT cookie authentication, CORS allowlist + CSRF protection, magic-byte upload inspection, path containment, controller error sanitization, and graceful FFmpeg subprocess cleanup.

---

## 2. Feature Showcase

### AI Storyboard Generation
- **`prompt-to-video` & `script-to-video` Modes:** Uses `@google/genai` (server-side Gemini integration) to produce structured multi-scene storyboards (`16:9`, `9:16`, `1:1`) with duration estimates, narration text, visual prompts, and timeline-ready scene editing.
- **Scene Visual Preparation:** Match existing library media, upload local assets, search optional free Pexels stock media (`STOCK_MEDIA_PROVIDER=pexels`), or generate multi-language browser Canvas PNG slides (`English`, `Hindi`, `Bengali`).
- **Workflow Hardening:** 6-stage pipeline readiness strip, draft persistence, draft-switch abort protection, and **Restore AI** baseline recovery.

### Multi-Track Video Timeline
- **4-Track Editor (`T1`, `V2`, `V1`, `A1`):** Separate tracks for editable text overlays (`T1`), picture-in-picture/overlay clips (`V2`), primary video/image sequences (`V1`), and voiceover/music (`A1`).
- **Decoupled Playback Engine:** `TimelinePlaybackClock` isolates 60Hz preview updates from parent React re-renders, backed by a 2-slot preloading V1 video pool and Web Audio synchronization.
- **Direct Manipulation Tools:** Select, move, trim edges, split at playhead (`S` / Razor tool), snap to grid, reorder, mute/lock tracks, close V1 gaps, zoom/fit timeline, and full Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`).

### AI-Assisted Editing
- **In-Editor AI Assistant (`AiAssistantPanel`):** Accepts natural-language timeline edit requests via Gemini and returns structured edit plans before applying changes.
- **Safety Review:** Destructive plan operations (such as `delete_clip` or `clear_clip_keyframes`) are surfaced explicitly before confirmation so users stay in control of timeline edits.

### Local Voiceover and Captions
- **Free Offline TTS (`POST /api/tts/*`):** Synthesizes per-scene voiceovers locally using **eSpeak NG** (primary CLI), optional **Piper** ONNX neural models, or optional Windows **SAPI5** (`pyttsx3`), with sequential RAM-safe concurrency (`1` job at a time).
- **Automatic Captions & Subtitle Editor (`POST /api/captions/*`):** Supports instant script-aligned cue timing plus offline audio transcription via **`faster-whisper`** (`small` multilingual `cpu` / `int8` by default). Includes live preview styling, per-cue editing, `.srt` / `.vtt` export, and styled FFmpeg ASS burn-in.

### Video Effects and Transitions
- **Normalized Visual Effects (`FX`):** Brightness, contrast, saturation, blur, grayscale, and preset filters previewed in real time via CSS filters and mirrored in FFmpeg export filtergraphs.
- **Automatic & Manual `xfade` Transitions:** Normalized edge transitions (`fade`, directional wipes/slides, dissolve, etc.) calculated alongside `A1`, `T1`, and subtitle synchronization without timeline audio/video drift.

### Ken Burns Camera Movement
- **Border-Safe Keyframed Motion:** Automatically generates zoom/pan keyframes (`scale`, `x`, `y` keyframes) exclusively on still-image clips during storyboard-to-timeline composition (`Phase 5.5.7`), with overscan clamping so edges never expose black bars.
- **Editable Keyframe Inspector:** Users can inspect, adjust, clear, or override keyframes manually in the Video Editor or reset to AI defaults.

### MP4 Export
- **FFmpeg & FFprobe Validation Pipeline:** Pre-flight clip validation, local CPU encoding (`libx264` fallback alongside cached hardware H.264 capability probing when available), quality profiles (`Balanced`, `Fast Preview`, `High Quality`), real-time progress polling, explicit job cancellation + temp-folder cleanup, and FFprobe verification of generated MP4 streams.
- **Export Playback & History:** Immediate in-modal preview playback, local `.mp4` download, and bounded IndexedDB caching surfaced in **Export History**.

### Authentication and Project Persistence
- **Local Mode & Signed-In Persistence:** Runs immediately in browser-local mode (`localStorage` + IndexedDB) or syncs user profiles, 7 Mongoose document schemas (`User`, `Project`, `MediaAsset`, `StoryboardDraft`, `AiEditRequest`, `VideoJob`, `ExportJob`), and job history via MongoDB.
- **Session & Request Security:** HS256 JWT tokens in `HttpOnly` cookies (`credentials: "include"`), `X-Requested-With: AIStudioClient` CSRF defense, strict CORS origin allowlist, rate limiters, Zod schema validation, `$`-operator/prototype stripping, and redacted controller error handling.

### Responsive Editor and Accessibility
- **Responsive Layout & Viewport Polish (Phases 6.3–6.4):** Non-overflowing mobile editor action menu (`<640px`), balanced `lg` (`1024px–1279px`) side-by-side editor layout, and container-query preview canvas scaling (`EditorPreviewStage`) verified at `1280×800`, `1366×768`, `1440×900`, and `1920×1080` so the preview canvas and transport playback controls never clip or overlap.
- **Accessibility & Interaction Safety:** Focus-trapped modal dialogs and mobile drawer with `Escape` handling and focus restoration (`useDialogAccessibility`), global high-contrast `:focus-visible` outlines, semantic ARIA navigation/tab roles, unified Pointer Events for clip drag/trim/overlay placement, keyboard navigation across timeline clips (`Arrow` keys, `Shift`, `Alt`, `Home`, `Delete`) and preview overlays, locked-track delete guards, and `ConfirmDialog` gates on destructive actions.

---

## 3. Technology Stack

| Layer | Technologies Used |
| --- | --- |
| **Frontend SPA** | React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`, `motion`, browser IndexedDB & Web Audio API |
| **Backend Gateway** | Node.js (v22/v24 LTS tested), Bun (`bun.lock` authoritative JS lockfile), Express 4 (`server.ts`, `tsx`), Zod, Multer, `cookie-parser`, `bcryptjs`, `jsonwebtoken`, `@google/genai` |
| **Database** | MongoDB + Mongoose `9.13.2` (Local MongoDB Community Server or MongoDB Atlas M0 free tier) |
| **Media & AI Microservice** | Python 3.11+, FastAPI, Uvicorn, Pydantic v2, **FFmpeg & FFprobe**, **`faster-whisper`** (`cpu` / `int8`), **eSpeak NG** / optional **Piper** ONNX / optional Windows **SAPI5** |
| **Optional Extensions (Off by Default)** | Redis + BullMQ (`REDIS_URL` empty by default), Pexels free stock API (`STOCK_MEDIA_PROVIDER=none` by default), CPU-only `video-processor/Dockerfile` (container parity) |

---

## 4. System Architecture Diagram

```text
+-------------------------------------------------------------------------+
| React 19 + TypeScript + Vite 8 + Tailwind CSS v4 (src/)                 |
|  - Lazy-loaded routes: Landing, Dashboard, AiGeneratorPage, EditorPage, |
|    MediaLibraryPage, ProjectsPage, ExportsPage, SettingsPage, AuthPage  |
|  - Browser IndexedDB media store + bounded MP4 cache (5 files / 150 MB) |
+-------------------------------------------------------------------------+
                 | Same-origin HTTP + HttpOnly JWT Cookie
                 | + X-Requested-With: AIStudioClient (Port 3000)
+-------------------------------------------------------------------------+
| Express.js + Node.js API & Static Server (server.ts, server/)           |
|  - Dev: Vite middleware (`tsx server.ts`) | Prod: `dist/` (`start-prod`) |
|  - Mongoose + MongoDB (local 127.0.0.1:27017 or Atlas M0)               |
|  - Security: CORS allowlist, CSRF guard, rate limiters, Zod validation, |
|    64-byte upload magic checks, controller URI/path redaction           |
|  - Gemini `@google/genai` storyboard & editorial plan integration       |
|  - Optional Redis/BullMQ queue hook (disabled when `REDIS_URL` empty)   |
+-------------------------------------------------------------------------+
                 | Synchronous HTTP + X-Processor-Key header
                 | Loopback 127.0.0.1:8001
+-------------------------------------------------------------------------+
| Python FastAPI Media & Speech Microservice (video-processor/)           |
|  - Local FFmpeg & FFprobe (H.264 CPU export, trim, merge, xfade,        |
|    Ken Burns zoompan keyframes, ASS/UTF-8 subtitle burn-in, probing)    |
|  - Local offline TTS (eSpeak NG / optional Piper ONNX / Windows SAPI5)  |
|  - Local offline captions (`faster-whisper` CPU int8, cached weights)   |
+-------------------------------------------------------------------------+
```

> **Zero Paid Infrastructure Required:** Cloud hosting, S3/GCS object storage, GPU nodes, Redis (`REDIS_URL`), external generative video providers (`VIDEO_GEN_PROVIDER_URL`), and stock search (`STOCK_MEDIA_PROVIDER=none`) are optional and disabled by default.

---

## 5. Application Screenshots

> **Status:** Visual screenshot assets have not yet been captured and committed to the repository (`Phase 6.6 — Portfolio & demonstration`). Below are designated placeholders ready for final screenshot captures before public showcase:

| Screen / Workflow | Planned Capture | Placeholder |
| --- | --- | --- |
| **Landing & Workspace Overview** | Hero architecture overview and Dashboard recent projects | `docs/screenshots/01-landing-dashboard.png` *(Pending Capture)* |
| **AI Video Generator & Storyboard** | `Prompt to Video` / `Script to Video`, 6-stage prep strip, voiceover & caption cards | `docs/screenshots/02-ai-storyboard-generator.png` *(Pending Capture)* |
| **Multi-Track Video Editor** | `T1`/`V2`/`V1`/`A1` timeline, waveforms, preview canvas & visible transport playback controls | `docs/screenshots/03-video-editor-timeline.png` *(Pending Capture)* |
| **Export Modal & History** | FFmpeg quality profiles, progress validation & Export History playback | `docs/screenshots/04-export-history.png` *(Pending Capture)* |

---

## 6. Installation Requirements

### Hardware Baseline (Target)
- **OS:** Windows 10 or Windows 11 (64-bit) — Linux also supported for local development or container parity.
- **CPU & GPU:** Intel Core i3-1115G4 (or comparable CPU) with integrated Intel UHD graphics (`libx264` CPU fallback supported; no dedicated GPU required).
- **RAM:** **8 GB RAM** minimum recommended (`TTS_MAX_CONCURRENT_JOBS=1`, `CAPTIONS_MAX_CONCURRENT_JOBS=1`, default `Balanced` 720p/1080p export profiles).
- **Disk Space:** At least **3–5 GB free SSD space** on the drive hosting `%TEMP%` (covers Multer staging, `MAX_TEMP_STORAGE_MB=2048` FFmpeg workspace, and ~500 MB cached `faster-whisper` `small` weights).

### Required Software
- **Node.js LTS** (tested with Node.js v22 / v24; `@types/node` `^22.14.0`)
- **Bun** (authoritative workspace package manager matching `bun.lock`)
- **Python 3.11+**
- **FFmpeg & FFprobe** on system `PATH`
- **MongoDB** (local MongoDB Community Server `127.0.0.1:27017` **or** free MongoDB Atlas M0 tier)
- **eSpeak NG** (recommended free local CLI for offline voiceover generation)

### Optional Tools / Keys
- **Gemini API key** (`GEMINI_API_KEY`) — free tier enables AI storyboard generation and the AI Editorial Assistant; manual editing, local media import, FFmpeg export, and offline tools run without it.
- **Pexels API key** (`PEXELS_API_KEY` with `STOCK_MEDIA_PROVIDER=pexels`) — free stock photo/video search inside Storyboard prep.
- **Piper ONNX CLI / voice models** or **`pyttsx3` (Windows SAPI5)** — optional alternative local TTS engines.
- **Docker** — optional Linux container parity (`video-processor/Dockerfile`); not needed for native Windows runs.

---

## 7. Windows 10/11 Setup Instructions

For full setup, troubleshooting, Hindi/Bengali font notes (`Nirmala UI`), and offline Whisper weight caching, see **[`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md)** and **[`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md)**.

### Step 1 — Clone Release `v1.0.0`

```powershell
cd D:\
git clone https://github.com/dipakhore-dev/ai-native-video-editor.git
cd D:\ai-native-video-editor
git checkout v1.0.0
```

### Step 2 — Install Native Tools (`winget`)

```powershell
winget install OpenJS.NodeJS.LTS
winget install Oven-sh.Bun
winget install Python.Python.3.11
winget install Gyan.FFmpeg
# Optional offline TTS CLI (recommended):
winget install eSpeak-NG.eSpeak-NG
# Optional local MongoDB (skip if using free MongoDB Atlas M0):
winget install MongoDB.Server
```

Restart PowerShell after installation and verify binaries:

```powershell
node -v
bun -v
python --version
ffmpeg -version
ffprobe -version
espeak-ng --version
```

### Step 3 — Install JavaScript Dependencies

```powershell
cd D:\ai-native-video-editor
bun install
```

*(Uses `bun.lock` as the authoritative JS lockfile without creating a conflicting `package-lock.json`.)*

### Step 4 — Create the Python Virtual Environment & Cache Whisper Weights

```powershell
cd D:\ai-native-video-editor\video-processor
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell blocks script activation, permit local user scripts once:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
.\.venv\Scripts\Activate.ps1
```

Pre-cache the multilingual `faster-whisper` `small` model while online (required when keeping `WHISPER_LOCAL_FILES_ONLY=true`):

```powershell
python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

---

## 8. Environment Variable Configuration

Create local `.env` files from tracked templates (never commit `.env` files):

```powershell
cd D:\ai-native-video-editor
Copy-Item .env.example .env
Copy-Item video-processor\.env.example video-processor\.env
```

### Root `.env` (Express + MongoDB + Gemini)

| Variable | Example / Default | Purpose |
| --- | --- | --- |
| `PORT` / `NODE_ENV` | `3000` / `development` | Express server port (`3000`) and runtime mode (`npm start` sets `production`) |
| `APP_URL` / `CORS_ALLOWED_ORIGINS` | `http://localhost:3000` | Public app origin and comma-separated CORS allowlist |
| `TRUST_PROXY` | `false` | Reverse proxy trust (`false` for direct local use, `loopback`, hop count, or IP/CIDR) |
| `MONGODB_URI` | `mongodb://127.0.0.1:27017/ai_studio` | Local MongoDB Community URI or free MongoDB Atlas M0 URI |
| `JWT_SECRET` | *(32+ random chars)* | Signing secret for `HttpOnly` JWT cookies (`>= 16` chars enforced in production) |
| `GEMINI_API_KEY` / `GEMINI_MODEL` | *(optional free key)* / `gemini-3.5-flash` | Server-side Gemini storyboard & AI edit plans |
| `VIDEO_PROCESSOR_URL` | `http://127.0.0.1:8001` | Local Python FastAPI processor base URL |
| `VIDEO_PROCESSOR_API_KEY` | *(16+ chars, matches FastAPI)* | Shared secret sent via `X-Processor-Key` header |
| `REDIS_URL` | *(empty)* | Optional Redis URL; leave empty for synchronous ₹0 CPU mode |
| `STOCK_MEDIA_PROVIDER` / `PEXELS_API_KEY` | `none` / *(empty)* | Set `pexels` + key to enable free Pexels stock media search |
| `VIDEO_GEN_PROVIDER_URL` | *(empty)* | Optional external paid video provider hook; leave empty for free mode |
| `TTS_*` / `CAPTIONS_*` | `TTS_ENABLED=true`, `CAPTIONS_ENABLED=true` | Local TTS (`TTS_MAX_CONCURRENT_JOBS=1`) and caption concurrency/bounds |

### `video-processor/.env` (Python FastAPI + FFmpeg + Whisper + TTS)

| Variable | Example / Default | Purpose |
| --- | --- | --- |
| `APP_ENV` | `development` (`production` in prod) | Enforces strict `VIDEO_PROCESSOR_API_KEY` (`>= 16` chars) in production |
| `VIDEO_PROCESSOR_HOST` / `VIDEO_PROCESSOR_PORT` | `127.0.0.1` / `8001` | FastAPI loopback bind address and port (`8001`) |
| `VIDEO_PROCESSOR_API_KEY` | *(matches root `.env`)* | Verified via constant-time `hmac.compare_digest` against `X-Processor-Key` |
| `FFMPEG_BIN` / `FFPROBE_BIN` / `TEMP_DIR` | `ffmpeg` / `ffprobe` / *(empty)* | Media binaries on `PATH` and OS temp dir (`%TEMP%\ai-studio-video-processor`) |
| `TTS_PROVIDER` / `ESPEAK_NG_PATH` / `PIPER_*` | `auto` / *(PATH)* / `./models/piper` | Local TTS selection priority: `piper` -> `espeak_ng` -> `windows_sapi` |
| `WHISPER_MODEL_SIZE` / `WHISPER_DEVICE` / `WHISPER_COMPUTE_TYPE` | `small` / `cpu` / `int8` | Offline CPU speech-to-text configuration (`WHISPER_LOCAL_FILES_ONLY=true`) |

> Express loads root `.env` automatically via `dotenv/config`. For FastAPI, pass `--env-file .env` or load `video-processor\.env` variables into your PowerShell session before running Uvicorn (see below).

---

## 9. Development and Production Startup

Run **two PowerShell terminals** side by side:

### Development Mode (Hot Reload)

**Terminal 1 — Express + Vite Dev Middleware (`http://localhost:3000`):**
```powershell
cd D:\ai-native-video-editor
bun run dev
# (or: npm run dev)
```

**Terminal 2 — Python FastAPI Service (`http://127.0.0.1:8001`):**
```powershell
cd D:\ai-native-video-editor\video-processor
.\.venv\Scripts\Activate.ps1
uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env --reload
```

### Production Mode (Local Windows CPU Host)

Ensure `JWT_SECRET` (`>= 16` chars) and matching `VIDEO_PROCESSOR_API_KEY` (`>= 16` chars) are set in both `.env` files.

**Terminal 1 — Build Bundle & Start Express (`http://localhost:3000`):**
```powershell
cd D:\ai-native-video-editor
bun run build
bun run start
# (npm run build && npm start — invokes scripts/start-prod.mjs with NODE_ENV=production)
```

**Terminal 2 — Start Python FastAPI (`APP_ENV=production`, `127.0.0.1:8001`):**
```powershell
cd D:\ai-native-video-editor\video-processor
.\.venv\Scripts\Activate.ps1
$env:APP_ENV = "production"
uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env
```

*(Note: If your Uvicorn CLI version does not load `--env-file` cleanly on PowerShell, see Section C of [`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md) for the inline PowerShell `.env` loader snippet.)*

### Optional CPU-Only Docker Parity (`video-processor/`)

```bash
docker build -t ai-studio-video-processor ./video-processor
# Optional offline Whisper model baking (defaults container port 8080):
# docker build --build-arg PRECACHE_WHISPER_MODEL=small -t ai-studio-video-processor ./video-processor
```

---

## 10. Testing and Verification Commands

All commands below match verified scripts in `package.json`, `scripts/`, and `video-processor/tests/`:

```powershell
# 1. TypeScript type-check & production Vite bundle
npm run lint
npm run build

# 2. Core security, auth, export, audio playback & deployment verification suites
npx tsx scripts/verify_phase5510.ts
npx tsx scripts/verify_auth_persistence.ts
npx tsx scripts/verify_audio_playback.ts
npx tsx scripts/verify_export_cancellation.ts
npx tsx scripts/verify_phase622.ts
npx tsx scripts/verify_phase623.ts

# 3. Phase 6.3 responsive UI/UX, accessibility, safety & content polish checks
npx tsx scripts/verify_wave1_responsive.ts
npx tsx scripts/verify_wave2_accessibility.ts
npx tsx scripts/verify_wave3_safety.ts
npx tsx scripts/verify_wave4_polish.ts

# 4. Python FastAPI, FFmpeg, FFprobe, Whisper captions, TTS & security tests
$env:PYTHONPATH = "video-processor"
python -m unittest discover -s video-processor/tests -t video-processor -v
```

*(Additional historical phase scripts `scripts/verify_phase51.ts` through `scripts/verify_phase559.ts` are available in `scripts/` and can be run individually via `npx tsx`.)*

---

## 11. Project Directory Structure

```text
ai-native-video-editor/
├── .env.example                    # Root Express/MongoDB/Gemini/TTS/Captions env template
├── .gitignore                      # Excludes node_modules, dist, .env*, .venv, uploads, tmp
├── bun.lock                        # Authoritative workspace lockfile
├── index.html                      # SPA HTML entry point
├── metadata.json                   # App identity and server-side Gemini capability metadata
├── package.json                    # Scripts (dev, build, start, preview, lint) & JS deps
├── server.ts                       # Express app bootstrap, middleware, Vite dev / static dist
├── tsconfig.json                   # TypeScript compiler config
├── vite.config.ts                  # Vite 8 + React + Tailwind CSS v4 bundler config
├── walkthrough.md                  # Phase 5.4 & 5.5.10 security hardening summary
├── docs/                           # Architecture, setup, operations & audit documentation
├── scripts/
│   ├── start-prod.mjs              # Cross-platform Windows/Linux production launcher
│   └── verify_*.ts                 # Focused phase, audio, auth, export & UI/UX test scripts
├── server/
│   ├── config/                     # Env validation & MongoDB/Mongoose connection
│   ├── controllers/                # Auth, Project, Media, Export, AI, TTS, Captions, Stock
│   ├── middleware/                 # Auth JWT cookie, CSRF/CORS/headers/redaction, rate limit, upload
│   ├── models/                     # 7 Mongoose models (User, Project, MediaAsset, Draft, Jobs...)
│   ├── queues/                     # Optional BullMQ/Redis hook (inactive when REDIS_URL empty)
│   ├── routes/                     # REST endpoints & /api/integrations/status registry
│   ├── services/                   # Gemini, video processor proxy, TTS, captions, stock services
│   ├── utils/                      # Magic-byte validation & shared helpers
│   └── validators/                 # Zod request schemas
├── src/
│   ├── assets/                     # Bundled local static artwork imported via Vite ES imports
│   ├── components/
│   │   ├── common/                 # ConfirmDialog, CreateProjectModal, ErrorBoundary, notices
│   │   ├── editor/                 # EditorPreviewStage, MultitrackTimeline, Subtitles, ExportModal...
│   │   ├── generator/              # StoryboardReviewPanel, SlideGeneratorModal, TTS/Caption cards...
│   │   └── layout/                 # StudioShell navigation sidebar & responsive header/drawer
│   ├── context/                    # StudioContext global state & persistence sync
│   ├── pages/                      # Landing, Dashboard, AiGenerator, Editor, MediaLibrary, Projects, Exports, Settings, Auth
│   ├── services/                   # Frontend API client
│   ├── types/                      # Shared frontend studio/storyboard/timeline TypeScript types
│   └── utils/                      # Timeline math, playback clock, IndexedDB storage, a11y hooks
└── video-processor/
    ├── .env.example                # FastAPI / FFmpeg / Whisper / TTS env template
    ├── Dockerfile                  # Optional CPU-only Linux container parity
    ├── requirements.txt            # Python runtime & test dependencies
    ├── app/                        # FastAPI main, config, schemas, routes, FFmpeg/Whisper/TTS services
    └── tests/                      # Python unittest suites (FFmpeg, FFprobe, TTS, Captions, Security)
```

---

## 12. Documentation Index

### Setup & Operations
- [`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md) — Step-by-step Windows PowerShell setup, Indic font notes, and offline Whisper caching
- [`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md) — Production startup, health checks, backups, recovery, and troubleshooting runbook

### Audits & Verification Records
- [`docs/PHASE_6_1_DEPLOYMENT_ARCHITECTURE_AUDIT.md`](docs/PHASE_6_1_DEPLOYMENT_ARCHITECTURE_AUDIT.md) — Initial production readiness & architecture findings
- [`docs/PHASE_6_3_FINAL_PRODUCTION_READINESS_AUDIT.md`](docs/PHASE_6_3_FINAL_PRODUCTION_READINESS_AUDIT.md) — Final read-only backend/infra readiness verdict (`READY WITH DOCUMENTED LIMITATIONS`)
- [`docs/PHASE_6_3_UI_UX_AUDIT.md`](docs/PHASE_6_3_UI_UX_AUDIT.md) — UI/UX audit plus Waves 1–4 implementation & Playwright browser verification records (`PASSED WITH MINOR LIMITATIONS`)
- [`docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md`](docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md) — Cross-system security & integration audit
- [`docs/PHASE_5_5_9_WORKFLOW_HARDENING.md`](docs/PHASE_5_5_9_WORKFLOW_HARDENING.md) — Pipeline readiness strip & draft recovery hardening
- [`walkthrough.md`](walkthrough.md) — Security hardening checklist across Express, FastAPI, and React

### Technical Feature Specs
- [`docs/MERN_BACKEND.md`](docs/MERN_BACKEND.md) & [`docs/VIDEO_PROCESSING.md`](docs/VIDEO_PROCESSING.md)
- [`docs/STORYBOARD_MEDIA_INTEGRATION.md`](docs/STORYBOARD_MEDIA_INTEGRATION.md), [`docs/STORYBOARD_VOICEOVER_GENERATION.md`](docs/STORYBOARD_VOICEOVER_GENERATION.md), [`docs/STORYBOARD_CAPTION_GENERATION.md`](docs/STORYBOARD_CAPTION_GENERATION.md), [`docs/STORYBOARD_TIMELINE_COMPOSITION.md`](docs/STORYBOARD_TIMELINE_COMPOSITION.md)
- [`docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md`](docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md), [`docs/AUTOMATIC_CAMERA_MOVEMENT.md`](docs/AUTOMATIC_CAMERA_MOVEMENT.md), [`docs/FINAL_MP4_GENERATION.md`](docs/FINAL_MP4_GENERATION.md)

---

## 13. Known Limitations

- **Media Storage Remains Device-Local:** Source videos, audio files, and generated exports are stored in browser IndexedDB (`storageProvider: "local_browser"`). Clearing browser site data or opening a synced project on another device prompts the user to re-link local source files.
- **CPU-Bound Single-Machine Rendering:** Designed for single-host CPU execution on `8 GB RAM` laptops (`MAX_CONCURRENT_EXPORTS`, `TTS_MAX_CONCURRENT_JOBS=1`, `CAPTIONS_MAX_CONCURRENT_JOBS=1`). High-bitrate 4K/long exports take longer than dedicated GPU cloud farms.
- **No Built-In Paid AI Video Synthesis:** External generative AI video rendering (`VIDEO_GEN_PROVIDER_URL`) is an optional disabled hook; the **Image Animation** tab in `AiGeneratorPage` is marked **Soon** (`not yet implemented`).
- **Cloud Deployment & Redis Queuing Not Provisioned:** Although `REDIS_URL` queue hooks and `video-processor/Dockerfile` exist, production cloud hosting (Cloud Run, S3/GCS, CDN, distributed BullMQ workers) is not deployed or claimed complete.
- **Accessibility & Hardware QA Boundaries:** Automated UI/UX checks (Phases 6.3–6.4) verified focus trapping, ARIA roles, keyboard timeline/canvas control, and playback control visibility in headless Chromium on Linux; live Windows screen-reader audio output (NVDA/JAWS) and physical capacitive touchscreen hardware remain manual verification checks.
- **Internal Loopback Assumption for FastAPI `/health`:** FastAPI `GET /health` is unauthenticated for local health monitoring and assumes `127.0.0.1:8001` or private internal networking rather than direct public exposure.

---

## 14. Roadmap and Future Development

### Completed Milestones
- **Phases 1 – 5.5.10 (Core Platform):** Multi-track 4-layer editor (`T1`, `V2`, `V1`, `A1`), visual FX & `xfade` transitions, Ken Burns motion keyframes, Gemini storyboard & editorial assistant, local TTS (`eSpeak NG` / `Piper` / `SAPI5`), offline `faster-whisper` captions, FFprobe-validated MP4 export, JWT + MongoDB persistence, IndexedDB media storage, and workflow/security hardening.
- **Original Phase 6.1 (Production Configuration):** Deployment architecture audit, bundled production assets, configurable `TRUST_PROXY`, and cross-platform environment hardening.
- **Original Phase 6.2 (Deployment Infrastructure Preparation):** Windows-safe `scripts/start-prod.mjs`, OS-aware temp storage, scoped `/api/integrations/status` probes, optional CPU-only Python `Dockerfile`, and `mongoose@^9.13.2` alignment.
- **Original Phase 6.3 (Responsive UI/UX, Accessibility & Production Readiness):** Mobile header & `1024px–1279px` panel fixes, modal/drawer focus traps, ARIA/contrast remediation, unified Pointer Events, keyboard timeline/canvas editing, `ConfirmDialog` safety gates, and read-only production readiness sign-off.
- **Original Phase 6.4 (Final Application Testing & Playback Controls Fix):** Resolved preview frame vertical overflow over the `EditorPreviewStage` transport control bar and verified playback/seeking/timeline visibility across `1280×800`, `1366×768`, `1440×900`, and `1920×1080`.

### Remaining Release & Portfolio Milestones
- **Phase 6.5 (In Progress — GitHub Repository Preparation):** Professional `README.md` polish (`6.5.1`), final metadata/package cleanup review, and repository hygiene checks before public presentation.
- **Phase 6.6 (Planned — Portfolio and Demonstration):** Capture annotated application screenshots, record walkthrough demos, and publish showcase assets.
- **Phase 6.7 (Planned — Interview Preparation):** Curate architecture deep-dives, latency/CPU memory trade-off explanations, and live troubleshooting notes.

### Separate Future Engineering Phases (Post-`v1.0.0` Backlog)
- **Phase 7 — Scalability:** Enable distributed Redis/BullMQ worker queues, S3/GCS cloud object storage for cross-device media sync, and CDN delivery.
- **Phase 8 — Advanced AI Video Generation:** Integrate external generative video diffusion and image-to-video APIs into the storyboard workflow.
