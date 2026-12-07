# AI-Native Video Creation & Editing Platform (AI Studio)

A local-first, **₹0-cost** AI-assisted video creation and multi-track timeline editing platform built for **Windows 10/11** laptops (tuned for **Intel Core i3-1115G4 / 8 GB RAM / integrated Intel UHD graphics**). Generate structured multi-scene storyboards with Gemini, prepare visuals from local uploads/IndexedDB or optional free Pexels stock search, synthesize offline voiceovers (`eSpeak NG` / optional `Piper` / Windows `SAPI5`), generate script or offline `faster-whisper` captions, automatically compose editable 4-track timelines (`T1`, `V2`, `V1`, `A1`) with visual effects, `xfade` transitions, and Ken Burns camera motion, and export **FFprobe-validated MP4** videos locally on CPU.

---

## Architecture Overview

```text
+-------------------------------------------------------------------+
| React 19 + TypeScript + Vite + Tailwind CSS (src/)                |
|  - Lazy-loaded pages: Dashboard, AiGeneratorPage, EditorPage,     |
|    MediaLibraryPage, ProjectsPage, ExportsPage, Settings, Auth    |
|  - IndexedDB local media blobs + bounded MP4 export cache (5/150MB)|
+-------------------------------------------------------------------+
                 | HTTP + Cookie JWT + X-Requested-With (Port 3000)
+-------------------------------------------------------------------+
| Express.js + Node.js API Gateway (server/, server.ts)             |
|  - Mongoose + MongoDB Atlas / local MongoDB Community             |
|  - Zod validation, CORS allowlist, CSRF guard, rate limiters,     |
|    magic-byte upload verification, streaming multipart proxy      |
|  - Gemini structured storyboard & editorial assistant integration |
+-------------------------------------------------------------------+
                 | Synchronous HTTP + X-API-Key (127.0.0.1:8001)
+-------------------------------------------------------------------+
| Python FastAPI Video & Audio Microservice (video-processor/)      |
|  - Local FFmpeg & FFprobe (H.264 CPU export, trim, merge, xfade,  |
|    Ken Burns zoompan, ASS/UTF-8 subtitle burn-in, output checks)  |
|  - Local offline TTS (eSpeak NG / Piper ONNX / Windows SAPI5)     |
|  - Local speech-to-captions (faster-whisper CPU int8)             |
+-------------------------------------------------------------------+
```

> **Zero Paid Infrastructure Required:** Redis/BullMQ (`REDIS_URL`), external paid video generators (`VIDEO_GEN_PROVIDER_URL`), and stock providers (`STOCK_MEDIA_PROVIDER=none`) are strictly optional and disabled by default.

---

## Implemented Scope vs Future Roadmap

### Completed Phases (1 – 6.2)
- **Phases 1 – 5.4**: Multi-track timeline editor (`T1`, `V2`, `V1`, `A1`), visual FX & transitions, keyframes, AI Editorial Assistant, JWT cookie auth + MongoDB persistence, IndexedDB storage reconciliation, real FFmpeg/FFprobe MP4 export with cancellation/cleanup, security hardening.
- **Phase 5.5.1 – 5.5.2**: Gemini structured storyboard generation (`prompt-to-video` & `script-to-video`), timeline-ready scene editing, library matching, browser Canvas PNG text-slide generation (`English`, `Hindi`, `Bengali`), optional free Pexels stock import.
- **Phase 5.5.3 – 5.5.4**: Free offline scene voiceover synthesis (`eSpeak NG`, optional `Piper`, optional Windows `SAPI5`) and automatic caption generation + storyboard caption editor (instant script timing, offline `faster-whisper` audio transcription, `.srt`/`.vtt` export, styled burn-in).
- **Phase 5.5.5 – 5.5.7**: Zero-render Storyboard-to-Timeline composition (`Project`), automatic normalized visual FX & `xfade` transitions (with `A1`/`T1`/subtitle sync), and border-safe Ken Burns (`scale`/`x`/`y` keyframes on still images only) with manual Editor overrides and **Restore AI**.
- **Phase 5.5.8 – 5.5.10**: Final local MP4 generation with pre-flight + FFprobe validation, inline & Export History playback, 6-stage pipeline readiness strip, draft-switch abort recovery, controller error sanitization, legacy `track_v2`/`localStorage` normalization, and lazy route code-splitting.
- **Phase 6.1 – 6.2 (Deployment Readiness & Hardening)**: Bundled production image assets (`dist/assets/`), Windows-compatible `npm start` (`scripts/start-prod.mjs`), configurable `TRUST_PROXY`, OS-aware Python `TEMP_DIR`, rate-limited/scoped `GET /api/integrations/status`, and optional CPU-only `video-processor/Dockerfile` parity (`espeak-ng`, Indic Noto fonts, Whisper cache volume/build-arg support, non-root `appuser`, `HEALTHCHECK`).

### Planned Future Phases (Separate — Not Implemented Yet)
- **Phase 7 — Scalability**: Distributed Redis/BullMQ worker queues, cloud object storage (S3/GCS), and CDN asset delivery.
- **Phase 8 — Advanced AI Video Generation**: External generative video diffusion providers and paid rendering APIs.

---

## Windows 10/11 Local Setup (PowerShell, ₹0 Cost)

For complete step-by-step installation instructions—including `winget`, `Nirmala UI` / Hindi & Bengali fonts, `eSpeak NG`, optional `Piper` ONNX voices, and offline `faster-whisper` caching—see **[`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md)**.

### 1. Prerequisites
- **Node.js LTS** (tested with Node.js v24)
- **Python 3.11+**
- **FFmpeg & FFprobe** on `PATH`
- **MongoDB** (local Community Server `mongodb://127.0.0.1:27017/ai_studio` or free MongoDB Atlas M0 tier)
- **eSpeak NG** (for offline local TTS voiceovers)

### 2. Environment Files

Create both local `.env` files from their tracked templates (never commit `.env` files):

```powershell
Copy-Item .env.example .env
Copy-Item video-processor\.env.example video-processor\.env
```

Minimal root `.env` keys:
- `PORT=3000`, `NODE_ENV=development`, `APP_URL=http://localhost:3000`
- `MONGODB_URI=mongodb://127.0.0.1:27017/ai_studio`
- `JWT_SECRET=<random-32-char-secret>`
- `GEMINI_API_KEY=<your-free-tier-gemini-key>` *(required only for Gemini generation routes; timeline/editor/offline tools still run without it)*
- `VIDEO_PROCESSOR_URL=http://127.0.0.1:8001`
- `VIDEO_PROCESSOR_API_KEY=<matching-local-shared-key>`
- Leave `REDIS_URL=` and `VIDEO_GEN_PROVIDER_URL=` empty for synchronous ₹0 CPU mode.

Minimal `video-processor/.env` keys:
- `VIDEO_PROCESSOR_HOST=127.0.0.1`, `VIDEO_PROCESSOR_PORT=8001`
- `VIDEO_PROCESSOR_API_KEY=<same-key-as-root-env>`
- `WHISPER_MODEL_SIZE=small`, `WHISPER_DEVICE=cpu`, `WHISPER_COMPUTE_TYPE=int8`, `WHISPER_LOCAL_FILES_ONLY=true`

### 3. Supported Deployment Modes

#### Option A (Recommended): Native Windows Local Execution (`₹0`)
The authoritative workspace lockfile is `bun.lock` (`bun install` / `npm install` both resolve dependencies; keep a single lockfile).

**Terminal 1 — Frontend & Express (`http://localhost:3000`, same-origin):**
```powershell
# Development mode (Vite HMR middleware):
npm run dev

# Or local single-host production mode (Windows-compatible launcher):
npm run build
npm start
```

**Terminal 2 — Python FastAPI + FFmpeg + Whisper Service (`http://127.0.0.1:8001`):**
```powershell
cd video-processor
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install -r requirements.txt
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

#### Option B (Optional): CPU-Only Docker Video Processor
For Linux container parity of `video-processor/` (port `8080` default; Whisper cache `/app/.cache/huggingface`, optional Piper mount `/app/models/piper`; see `docs/WINDOWS_LOCAL_SETUP.md`):
```bash
docker build -t ai-studio-video-processor ./video-processor
# Optional offline Whisper weight baking:
# docker build --build-arg PRECACHE_WHISPER_MODEL=small -t ai-studio-video-processor ./video-processor
```

---

## Verification & Testing Commands

```powershell
# TypeScript typecheck & production bundle
npm run lint
npm run build

# Phase 5.5.10 integration & security audit suite (10 checks)
npx tsx scripts/verify_phase5510.ts

# Earlier phase regression suites (run individually as needed)
npx tsx scripts/verify_phase559.ts
npx tsx scripts/verify_phase54.ts

# Python FastAPI / FFmpeg / Whisper / TTS test suite
$env:PYTHONPATH = "video-processor"
python -m unittest discover -s video-processor/tests -t video-processor -v
```

---

## Documentation Index

- [`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md) — Full Windows PowerShell setup & offline font/model setup
- [`docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md`](docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md) — Final integration audit report (Areas A–F & verification ledger)
- [`docs/PHASE_5_5_9_WORKFLOW_HARDENING.md`](docs/PHASE_5_5_9_WORKFLOW_HARDENING.md) — Pipeline status strip & draft/refresh recovery
- [`docs/FINAL_MP4_GENERATION.md`](docs/FINAL_MP4_GENERATION.md) — Export validation, profiles, and IndexedDB playback cache
- [`docs/AUTOMATIC_CAMERA_MOVEMENT.md`](docs/AUTOMATIC_CAMERA_MOVEMENT.md) & [`docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md`](docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md) — Ken Burns keyframes & automatic FX/xfade rules
- [`docs/STORYBOARD_TIMELINE_COMPOSITION.md`](docs/STORYBOARD_TIMELINE_COMPOSITION.md), [`docs/STORYBOARD_VOICEOVER_GENERATION.md`](docs/STORYBOARD_VOICEOVER_GENERATION.md), [`docs/STORYBOARD_CAPTION_GENERATION.md`](docs/STORYBOARD_CAPTION_GENERATION.md), [`docs/STORYBOARD_MEDIA_INTEGRATION.md`](docs/STORYBOARD_MEDIA_INTEGRATION.md)
- [`docs/MERN_BACKEND.md`](docs/MERN_BACKEND.md) & [`docs/VIDEO_PROCESSING.md`](docs/VIDEO_PROCESSING.md)
- [`walkthrough.md`](walkthrough.md) — Security hardening summary & verification records

---

## Troubleshooting Quick Notes

- **Port `3000` or `8001` already in use**: Close stale Node/Uvicorn terminals or change `PORT` / `VIDEO_PROCESSOR_PORT` consistently in `.env` and `video-processor/.env`.
- **`VIDEO_PROCESSOR_API_KEY` mismatch (`401`/`502`)**: Ensure `.env` and `video-processor/.env` share the exact same key string.
- **Offline Whisper transcription errors on first run**: Pre-cache the multilingual `small` model while connected once (`WhisperModel('small', device='cpu', compute_type='int8')`), or temporarily set `WHISPER_LOCAL_FILES_ONLY="false"`.
- **Hindi / Bengali glyph boxes in exported MP4**: Verify `Nirmala UI` (`C:\Windows\Fonts\Nirmala.ttf`) or `Noto Sans Devanagari` / `Noto Sans Bengali` is installed for all users on Windows.
- **Low RAM warning on 8 GB systems**: Close heavy browser tabs before exporting `High Quality` 1080p MP4s, use `Balanced` (default) or `Fast Preview`, and keep `CAPTIONS_MAX_CONCURRENT_JOBS=1` and `TTS_MAX_CONCURRENT_JOBS=1`.
