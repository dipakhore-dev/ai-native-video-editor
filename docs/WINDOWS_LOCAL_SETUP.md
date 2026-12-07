# AI Studio — ₹0 Free Local Windows PowerShell Setup Guide

This guide runs the entire **AI Studio** stack locally on **Windows 10 / 11** at **₹0 cost**—no credit card, no Google Cloud Run billing account, and **no Redis required** for basic synchronous video processing.

---

## Services That Run Locally

1. **MongoDB** (Free local MongoDB Community Server, or MongoDB Atlas M0 free tier—no card required) — stores users, projects, timelines, media metadata, and processing job records.
2. **Express + Vite App (`npm run dev`, Port `3000`)** — serves the React frontend, JWT cookie authentication, project/media APIs, Gemini editorial assistant, and forwards video uploads synchronously to the Python FastAPI service.
3. **Python FastAPI Video Processor (`uvicorn`, Port `8001`)** — runs **FFmpeg**, **FFprobe**, and **faster-whisper** locally on CPU for:
   - Video metadata extraction (`POST /api/v1/metadata`)
   - Thumbnail generation (`POST /api/v1/thumbnail`)
   - Video trimming (`POST /api/v1/trim`)
   - Resize, crop & 16:9 / 9:16 / 1:1 conversion (`POST /api/v1/aspect-ratio`)
   - Clip merging (`POST /api/v1/merge`)
   - MP4 export (`POST /api/v1/export-mp4`)
   - Local speech-to-subtitles via `faster-whisper` (`POST /api/v1/subtitles`)

*(Redis + BullMQ is strictly optional and **not required** for any of the synchronous short-video features above.)*

---

## Step 1: Install Free Tools on Windows (PowerShell)

Open **Windows PowerShell** and install Node.js LTS, Python 3.11, and FFmpeg (includes `ffmpeg` and `ffprobe`):

```powershell
winget install OpenJS.NodeJS.LTS
winget install Python.Python.3.11
winget install Gyan.FFmpeg
```

Restart PowerShell so `PATH` refreshes, then confirm every tool is available:

```powershell
node -v
python --version
ffmpeg -version
ffprobe -version
```

If using local MongoDB instead of MongoDB Atlas M0 free tier:
```powershell
winget install MongoDB.Server
```

---

## Step 2: Configure Root `.env` (Express + MongoDB)

In the project root (`ai-studio/`), create `.env` from `.env.example` in PowerShell:

```powershell
Copy-Item .env.example .env
```

Edit `.env` with your local values:

```env
PORT="3000"
NODE_ENV="development"
APP_URL="http://localhost:3000"

# Free local MongoDB or MongoDB Atlas M0 free tier
MONGODB_URI="mongodb://127.0.0.1:27017/ai_studio"

# Generate any random 32+ character string
JWT_SECRET="replace-with-your-own-random-32-char-secret"
JWT_EXPIRES_IN="7d"
AUTH_COOKIE_NAME="ai_studio_token"

# Gemini key and configurable model for AI Assistant & Storyboard Generator
GEMINI_API_KEY="your-gemini-api-key"
GEMINI_MODEL="gemini-3.5-flash"
GEMINI_FALLBACK_MODELS=""

# Local Python FastAPI FFmpeg/FFprobe/faster-whisper service
VIDEO_PROCESSOR_URL="http://127.0.0.1:8001"
VIDEO_PROCESSOR_API_KEY="local-dev-processor-key"
VIDEO_UPLOAD_MAX_MB="500"

# Optional Free Stock Media Search (default: disabled / local uploads + slides)
STOCK_MEDIA_PROVIDER="none"
PEXELS_API_KEY=""
STOCK_MEDIA_MAX_RESULTS="15"
STOCK_MEDIA_MAX_IMPORT_MB="80"

# Leave empty — Redis is not required for synchronous local processing
REDIS_URL=""

# Leave empty — Paid Text-to-Video stays disabled
VIDEO_GEN_PROVIDER_URL=""
```

*(Note: Keep real API keys in `.env` only—`.env.example` contains safe placeholders and is tracked cleanly in Git while `.env` remains gitignored.)*

---

## Step 3: Start Terminal 1 — Express & React Frontend

In PowerShell at the project root:

```powershell
npm install
npm run dev
```

Express + Vite will start on `http://localhost:3000`.

---

## Step 4: Start Terminal 2 — Python FastAPI + FFmpeg + faster-whisper

Open a **second PowerShell window** inside `video-processor`:

```powershell
cd video-processor
python -m venv .venv
.\.venv\Scripts\Activate.ps1
pip install --upgrade pip
pip install -r requirements.txt
Copy-Item .env.example .env
```

*(If PowerShell blocks `Activate.ps1`, run once: `Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.)*

Make sure `video-processor\.env` has the matching shared key and `127.0.0.1:8001`:

```env
VIDEO_PROCESSOR_HOST="127.0.0.1"
PORT="8001"
VIDEO_PROCESSOR_API_KEY="local-dev-processor-key"
FFMPEG_BIN="ffmpeg"
FFPROBE_BIN="ffprobe"
WHISPER_MODEL_SIZE="small"
WHISPER_DEVICE="cpu"
WHISPER_COMPUTE_TYPE="int8"
```

Start the FastAPI service:

```powershell
uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload
```

---

## Step 5: Verify Locally in PowerShell (Terminal 3)

Check Python FastAPI health (`ffmpeg`, `ffprobe`, and `faster-whisper`):

```powershell
Invoke-RestMethod http://127.0.0.1:8001/health
```

Check Express integration status:

```powershell
Invoke-RestMethod http://localhost:3000/api/integrations/status | ConvertTo-Json -Depth 4
```

Run Python FFmpeg/FFprobe unit tests from project root:

```powershell
$env:PYTHONPATH = "video-processor"
python -m unittest discover -s video-processor/tests -t video-processor -v
```

*(First time you call `/api/video/subtitles`, `faster-whisper` downloads the open-source multilingual Whisper `small` model weights once to your local Hugging Face cache and runs completely offline/free afterward. English-only models such as `base.en` or `small.en` are not used for Bengali or auto-detect.)*

---

## Hindi, Bengali (বাংলা) Slides & Windows Font Setup

- **Multilingual Model**: Bengali (`bn`) and Hindi (`hi`) subtitles require a multilingual `faster-whisper` model (`small`, `medium`, or `base`—never `*.en`). The default `WHISPER_MODEL_SIZE="small"` runs on CPU (`int8`) at ₹0 cost.
- **Built-in Windows Font (`Nirmala UI`)**: Windows 10 and Windows 11 include **Nirmala UI** (`C:\Windows\Fonts\Nirmala.ttf`), which supports both **Devanagari (Hindi)** and **Bengali (`বাংলা`)** Unicode glyphs. Browser Canvas text slides (`src/utils/generatedSlides.ts`) and MP4 subtitle burn-in automatically include `Nirmala UI` as fallback alongside `Noto Sans Devanagari` / `Noto Sans Bengali`.
- **Optional `Noto Sans` Fonts on Windows**: For identical typography in offline browser slides and MP4 burn-in without internet access, download free Google Fonts TTFs (**Noto Sans Devanagari** / **Noto Sans Bengali**), right-click -> **Install for all users** (or copy into `C:\Windows\Fonts`), or override via `SUBTITLE_BENGALI_FONT` in `video-processor\.env`.

---

## Optional Free Pexels Stock Media Setup (₹0)

- Stock media search stays disabled by default (`STOCK_MEDIA_PROVIDER="none"`). You can always match existing library assets, upload local files, or generate local PNG text slides without any external stock account.
- If you want to search & import Pexels photos and videos directly into browser IndexedDB:
  1. Register a free API key at `https://www.pexels.com/api/` (200 requests/hour, 20,000/month, no credit card).
  2. Set `STOCK_MEDIA_PROVIDER="pexels"` and `PEXELS_API_KEY="your-key"` in root `.env`, then restart `npm run dev`.
  3. See `docs/STORYBOARD_MEDIA_INTEGRATION.md` for creator attribution and SSRF/import guard details.

---

## Free Offline Storyboard Voiceover Setup (Phase 5.5.3: eSpeak NG & Piper)

Phase 5.5.3 adds offline `en` / `hi` / `bn` voiceover synthesis inside `video-processor/` at `₹0` cost. Install **either or both** free engines in Windows PowerShell:

1. **Install eSpeak NG (Fast multilingual CLI engine supporting `en`, `hi`, `bn`)**:
   ```powershell
   winget install eSpeak-NG.eSpeak-NG
   espeak-ng --version
   espeak-ng --voices
   ```
   *(If `espeak-ng.exe` is installed under `C:\Program Files\eSpeak NG\espeak-ng.exe` and not on `PATH`, set `ESPEAK_NG_PATH="C:\Program Files\eSpeak NG\espeak-ng.exe"` in `video-processor\.env`.)*

2. **Optional — Install Piper Neural TTS (Recommended for natural English / Hindi neural voices on CPU)**:
   - Install `piper-tts` inside `video-processor\.venv` or extract the official Windows Piper release binary, then download free `.onnx` + `.onnx.json` voice pairs into `video-processor\models\piper\` (e.g. `en_US-lessac-medium.onnx` + `.onnx.json`, `hi_IN-rohan-medium.onnx` + `.onnx.json`).
   - Configure `video-processor\.env`:
     ```env
     TTS_ENABLED="true"
     TTS_PROVIDER="auto"
     PIPER_EXECUTABLE_PATH="piper"
     PIPER_MODELS_DIR="./models/piper"
     ESPEAK_NG_PATH="espeak-ng"
     ```

3. **Optional Windows SAPI5 Fallback**:
   - Set `TTS_WINDOWS_SAPI_ENABLED="false"` to disable SAPI5, or install `pyttsx3` inside `video-processor\.venv` with `TTS_WINDOWS_SAPI_ENABLED="true"` to allow native Windows OneCore voices as fallback.
   - See `docs/STORYBOARD_VOICEOVER_GENERATION.md` for engine licenses, duration overflow handling, and i3-1115G4 RAM guidelines.

---

## Free Storyboard Captions & Offline `faster-whisper` Audio Transcription (Phase 5.5.4)

Phase 5.5.4 supports two ₹0 caption workflows:
- **Script Timing (Default)**: Works instantly inside the browser with zero external services or downloads, allocating cue timing across `voiceover.durationSeconds` (or `scene.duration`).
- **Audio Transcription (`faster-whisper` on CPU)**: Transcribes local scene voiceover audio via Python FastAPI (`POST /api/v1/captions/generate`).

### Pre-Cache Multilingual Whisper Models Once for Offline Windows Use

`video-processor\.env` defaults to `WHISPER_LOCAL_FILES_ONLY="true"` so CPU requests never stall or trigger surprise multi-hundred-MB downloads. Pre-cache a multilingual model (`small` recommended; avoid `*.en` models so **English**, **Hindi**, and **Bengali** all work) once in PowerShell:

```powershell
cd video-processor
.\.venv\Scripts\Activate.ps1
python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

Recommended `video-processor\.env` caption settings for Intel Core i3-1115G4 (8 GB RAM):

```env
WHISPER_MODEL_SIZE="small"
WHISPER_DEVICE="cpu"
WHISPER_COMPUTE_TYPE="int8"
WHISPER_LOCAL_FILES_ONLY="true"
CAPTIONS_MAX_AUDIO_MB="20"
CAPTIONS_MAX_DURATION_SEC="90"
CAPTIONS_MAX_CONCURRENT_JOBS="1"
```

*(If you want first-run automatic Hugging Face download instead of pre-caching manually, set `WHISPER_LOCAL_FILES_ONLY="false"`. See `docs/STORYBOARD_CAPTION_GENERATION.md` for preset styling, `.srt`/`.vtt` exports, and Phase 5.5.5 boundaries.)*

---

## Storyboard-to-Timeline Project Composition (Phase 5.5.5)

- Once a storyboard's scenes have visual assignments ready, Phase 5.5.5 composes a real multi-track `Project` (`V1 Primary`, `A1 Audio`, `T1 Text`, and global `subtitles`) in **AI Video Generator** without extra Gemini calls, FFmpeg renders during composition, or IndexedDB blob copies.
- Run the automated Phase 5.5.5 verification script in Windows PowerShell:
  ```powershell
  npx tsx scripts/verify_phase555.ts
  ```
- See `docs/STORYBOARD_TIMELINE_COMPOSITION.md` for readiness validation rules, short-video handling, provenance storage, and local FFmpeg MP4 export limits (`<= 8` clips per track, `<= 24` total clips, `<= 300s`).

---

## Automatic Effects & Transitions on Composed Timelines (Phase 5.5.6)

- By default (`effectMode="ai_recommended"`, `transitionMode="ai_recommended"`), composing a storyboard applies whitelist-normalized visual color presets (`cinematic`, `bw`, `vintage`, `warm`, `cool`, `vivid`) and adjacent scene transitions (`fade`, `dissolve`, `wipeleft`, `wiperight`, `slideleft`, `slideright`, `zoomin`) directly onto `V1 Primary` clips—fully editable and undoable in the Editor Inspector with one-click **Restore AI**.
- FFmpeg automatically shifts `A1`, `T1`, and subtitle timestamps during `xfade` exports so scenes never bleed across overlapping transitions.
- Run the automated Phase 5.5.6 verification suite in Windows PowerShell:
  ```powershell
  npx tsx scripts/verify_phase556.ts
  ```
- See `docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md` for full normalization rules, composition modes, and FFmpeg sync behavior.

---

## Automatic Camera Movement & Ken Burns Animation (Phase 5.5.7)

- By default (`cameraMotionMode="ai_recommended"`), composing a storyboard deterministically maps `scene.cameraMotion` (`zoom_in`, `zoom_out`, `pan_left/right/up/down`, `zoom_in_pan_*`, `static`) onto **`V1 Primary` still-image clips only** (`kind === "image"`) as real, editable `scale`/`x`/`y` keyframes (`ease-in-out`, zero black borders across `16:9`, `9:16`, and `1:1`). Native `video`, `audio`, `text`, and `V2` clips remain untouched.
- Edit any image's keyframes in the Editor Keyframe Inspector (`Manual` origin badge) or click **Restore AI** to revert to its storyboard motion.
- Run the automated Phase 5.5.7 verification suite in Windows PowerShell:
  ```powershell
  npx tsx scripts/verify_phase557.ts
  ```
- See `docs/AUTOMATIC_CAMERA_MOVEMENT.md` for border-safe overscan math, short-clip clamping, and FFmpeg render alignment.

---

## Final MP4 Generation & End-to-End Video Delivery (Phase 5.5.8)

- **Pre-Flight & Integrity Validation**: `ExportModal` locks export while local IndexedDB media finishes restoring, summarizes active tracks (`FX`, `trans`, `Ken Burns`, `audio`, `captions`), enforces the 300s synchronous export ceiling, and pairs with Python `validate_rendered_mp4_output` (FFprobe stream/dimension/duration check) + Express `validateExportedMp4Buffer`.
- **In-App Preview & History Playback**: Completed exports preview inline via `<video>` inside `ExportModal` and lazily from **Export History -> Play** (`ExportsPage`, bounded IndexedDB cache of 5 MP4 files / 150 MB).
- Run the automated Phase 5.5.8 verification suite in Windows PowerShell:
  ```powershell
  npx tsx scripts/verify_phase558.ts
  ```
- See `docs/FINAL_MP4_GENERATION.md` for complete architecture details and hardware/CPU notes for Windows 10/11 (Intel Core i3-1115G4 / 8 GB RAM).

---

## End-to-End Workflow Hardening & Error Recovery (Phase 5.5.9)

- **Pipeline Progress Strip (`StoryboardReviewPanel`)**: Tracks derived readiness across all 6 workflow stages (`1. Storyboard` through `6. MP4 Delivery`), detects deleted or edited timelines (`needsRecompose`), and provides direct jump links to **Open Composed Editor** and **View Exports**.
- **Refresh & Draft Switch Safety**: `loadLocalStoryboardDraft` and server draft loading sanitize stale `"generating"`/`"queued"` statuses cleanly on reload, while switching/clearing drafts cancels in-flight Gemini, Voiceover, Caption, and Composition requests.
- **Verified MP4 Persistence**: Completed exports persist `Verified MP4`, verified dimensions, and verified duration into `Export History` via exposed CORS response headers (`X-Export-Validated`, `X-Export-Duration`, `X-Export-Dimensions`).
- Run the automated Phase 5.5.9 verification suite in Windows PowerShell:
  ```powershell
  npx tsx scripts/verify_phase559.ts
  ```
- See `docs/PHASE_5_5_9_WORKFLOW_HARDENING.md` for the full state model, error isolation rules, and manual Windows/Chrome checklist.

---

## Final Integration Audit & Project Completion (Phase 5.5.10)

- **Cross-Phase Compatibility & Performance**: Phase 5.5.10 audits legacy project/track recovery (`ensureProjectTracks` V2 Overlay backfill + `normalizeLegacySavedProject`), route-level `React.lazy` bundle splitting (`src/App.tsx`), consistent HTTP `500` URI/path sanitization (`sendSanitizedControllerError`), bounded cache/temp cleanup, and 6-stage workflow recovery.
- **Run the Phase 5.5.10 integration verification suite in Windows PowerShell**:
  ```powershell
  npx tsx scripts/verify_phase5510.ts
  ```
- **Scope Boundary**: Phases 1 through 5.5.10 complete the ₹0 local CPU-first video creation and editing workflow, and Phase 6.2 completes local/single-host production packaging, security hardening, and optional container parity. **Hosted cloud scaling (Phase 7: Redis/object storage)** and **Phase 8 (Advanced AI Video Generation)** remain separate future phases.
- See `docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md` and `README.md` for the complete audit findings, `bun audit` dependency note, and Windows manual checklist.

---


## Running in Production Mode on Windows (PowerShell) & Reverse Proxies

When promoting from local development (`npm run dev`) to local or reverse-proxied production (`NODE_ENV=production` / `APP_ENV=production`):

1. **Windows-Compatible Production Startup**:
   - Ensure `dist/` is built first, then launch the cross-platform production script (`scripts/start-prod.mjs`, which sets `NODE_ENV=production` and invokes local `tsx` without POSIX shell syntax):
     ```powershell
     npm run build
     npm start
     ```
   - Start the Python FastAPI service in a second PowerShell window with `APP_ENV="production"` (and matching `VIDEO_PROCESSOR_API_KEY`):
     ```powershell
     cd video-processor
     .\.venv\Scripts\Activate.ps1
     $env:APP_ENV = "production"
     uvicorn app.main:app --host 127.0.0.1 --port 8001
     ```
2. **Secrets & Origins**: Set a 32+ character `JWT_SECRET` (minimum 16 chars enforced at startup), a 16+ character `VIDEO_PROCESSOR_API_KEY` shared identically between `.env` and `video-processor/.env`, and explicit `APP_URL` / `CORS_ALLOWED_ORIGINS`.
3. **Configurable `TRUST_PROXY` Security**:
   - `TRUST_PROXY` defaults to `false` so direct HTTP/LAN deployments never trust client-supplied `X-Forwarded-Proto`, `X-Forwarded-Host`, or `X-Forwarded-For` headers.
   - Safe values: `false` (direct local connection, default), `loopback` (recommended when Nginx/Caddy/Cloudflare Tunnel runs on the same machine), `1`..`10` (explicit reverse-proxy hop count), or comma-separated IP/CIDR entries (e.g. `127.0.0.1, 10.0.0.0/8`). Avoid `TRUST_PROXY=true` (normalized to `1` with a startup warning).
   - Behind a TLS-terminating reverse proxy with matching `TRUST_PROXY`, set `proxy_read_timeout 360s` and `client_max_body_size 512m`.
4. **Python `TEMP_DIR` Behavior (Windows vs Linux)**:
   - When `TEMP_DIR` is omitted or empty, Python resolves `Path(tempfile.gettempdir()) / "ai-studio-video-processor"`:
     - **Windows**: `%TEMP%\ai-studio-video-processor` (typically `C:\Users\<user>\AppData\Local\Temp\ai-studio-video-processor`).
     - **Linux / Docker**: `/tmp/ai-studio-video-processor` (or `$TMPDIR/ai-studio-video-processor`).
   - Set `TEMP_DIR` in `video-processor/.env` only if you need a custom dedicated folder (must not be a filesystem root such as `C:\` or `/`).
5. **Same-Origin Architecture & CSRF Guard**:
   - The supported ₹0 deployment model serves the Vite SPA (`dist/`) and Express `/api/*` routes from the **same origin** (`http://localhost:3000` locally or a single HTTPS reverse proxy such as Nginx, Caddy, or Cloudflare Tunnel).
   - `csrfProtectionMiddleware` intentionally rejects `Sec-Fetch-Site: cross-site` on mutating requests alongside explicit `CORS_ALLOWED_ORIGINS` origin allowlisting (never wildcard `*` with cookies). Do not deploy frontend static files and Express on separate top-level domains without reverse-proxying `/api/*` under the same origin.
6. **Health Checks, Protected Integration Readiness & Backups**:
   - Use `GET /api/health/live` for liveness and `GET /api/health/ready` for readiness (fails `503` during graceful shutdown or MongoDB disconnect).
   - `GET /api/integrations/status` is rate-limited (`RATE_LIMIT_INTEGRATIONS_MAX`, default `30`/min), sends `Cache-Control: no-store`, coalesces concurrent processor probes, and distinguishes unauthenticated availability booleans from authenticated diagnostics without leaking secrets, keys, internal URLs/ports, or raw errors.
   - Enable MongoDB Atlas automated snapshots (or `mongodump`) — local IndexedDB media remains in each browser.
7. **Optional CPU-Only Docker Parity (`video-processor/Dockerfile`)**:
   - Windows local execution uses `.venv` + native FFmpeg and does **not** require Docker.
   - For Linux container deployments, `video-processor/Dockerfile` installs `ffmpeg`, `espeak-ng`, `fontconfig`, `fonts-noto-core` (for Hindi Devanagari and Bengali `বাংলা` subtitle burn-in), and `fonts-dejavu-core`, runs as non-root `appuser` with writable `/tmp/ai-studio-video-processor`, configures `/health` `HEALTHCHECK`, and enables clean `SIGTERM` shutdown (`--timeout-graceful-shutdown 15`).
   - Whisper offline cache defaults to `HF_HOME=/app/.cache/huggingface` with `WHISPER_LOCAL_FILES_ONLY=true`: pass `--build-arg PRECACHE_WHISPER_MODEL=small` at image build time, mount a persistent Hugging Face cache volume at `/app/.cache/huggingface`, or set `WHISPER_LOCAL_FILES_ONLY=false` at runtime.
   - Piper neural TTS remains strictly optional (mount binaries/voices to `/app/models/piper` and configure `PIPER_EXECUTABLE_PATH` / `PIPER_MODELS_DIR`); `espeak-ng` works out of the box at ₹0 cost.
8. **Ports & Known Limitations**:
   - **Ports**: `3000` (Express API + Vite frontend, configurable via `PORT`), `8001` (local Windows `video-processor` Uvicorn), `8080` (default container `PORT` inside `video-processor/Dockerfile`), `27017` (optional local MongoDB Community).
   - **Windows Limits**: Synchronous MP4 export enforces `<= 8` clips/track, `<= 24` total clips, and `<= 300s` duration; `faster-whisper` (`int8`) and TTS keep concurrency `1` on 8 GB RAM laptops; temporary staging uses `os.tmpdir()/ai-studio-express-uploads` and `%TEMP%\ai-studio-video-processor` (require ~2.5–4 GB free disk headroom for 1080p renders).
   - **Docker Limits**: Small ephemeral container `/tmp` or `< 1–2 GB` free-tier container RAM can fail mid-export on multi-clip 1080p FFmpeg + Whisper runs; hardware QSV/SAPI5 Windows engines do not run inside standard Linux containers.

