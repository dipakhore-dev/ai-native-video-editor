# Phase 6.5 — Windows Production Operations Guide (`v1.0.0`)

This guide explains how to set up, start, verify, stop, back up, recover, and troubleshoot the **AI-Native Video Creation & Editing Platform** on **Windows 10 / 11** in **native ₹0-cost CPU production mode**.

> **Release Baseline:**
> - **Project directory:** `D:\ai-native-video-editor`
> - **Git branch / tag / commit:** `main` / `v1.0.0` / `4564c1bee97cd1b897152f46490278decb8e94c6`
> - **Authoritative Node.js package manager:** **Bun** (`bun.lock`, `mongoose` `9.13.2`)
> - **Phase 6.3 audit verdict:** `READY WITH DOCUMENTED LIMITATIONS` (no code changes required)
> - **Local verified source archive:** `D:\ProjectBackups\ai-native-video-editor-v1.0.0.zip`

---

## A. System Requirements

The platform runs locally on Windows using CPU-first processing at **₹0 infrastructure cost** (no Redis server, GPU, Cloud Run, or paid cloud storage required).

| Component | Requirement / Tested Baseline | Notes |
| --- | --- | --- |
| **Operating System** | Windows 10 or Windows 11 (64-bit) | Built-in `Nirmala UI` (`C:\Windows\Fonts\Nirmala.ttf`) provides Hindi & Bengali font support. |
| **Hardware (Reference)** | Intel Core i3-1115G4 (or better), **8 GB RAM**, integrated graphics | Uses `libx264` CPU fallback or hardware encoder (`h264_qsv` / `h264_nvenc` / `h264_amf` if detected), `faster-whisper` `int8`, and sequential TTS/caption concurrency (`1`) to fit inside 8 GB RAM. |
| **Free Disk Space** | At least **3–5 GB free SSD space** on the drive hosting `%TEMP%` | Required for Express upload staging (`<= 500 MB`/file) and Python FFmpeg workspace (`MAX_TEMP_STORAGE_MB=2048`), plus `faster-whisper` `small` weights (~500 MB cached). |
| **Node.js** | Node.js LTS (v22 / v24 tested; `@types/node` `^22.14.0`) | Runs Express server (`scripts/start-prod.mjs` invoking `tsx`). |
| **Bun** | Bun (authoritative package manager for `bun.lock`) | Used for `bun install`, `bun audit`, `bun run build`, and `bun run start`. |
| **Python** | Python **3.11+** | Runs the FastAPI video/audio processor (`video-processor/.venv`). |
| **FFmpeg & FFprobe** | Latest stable Windows build on `PATH` (e.g., `Gyan.FFmpeg`) | Required for metadata probing, thumbnails, trimming, aspect-ratio conversion, merging, and MP4 export. |
| **MongoDB** | Local MongoDB Community (`127.0.0.1:27017`) **or** free **MongoDB Atlas M0** (`512 MB`) | Stores users, projects, storyboards, media metadata, and job records. (Source media files stay local in browser IndexedDB.) |
| **Offline Voiceover (Optional)** | **eSpeak NG** (recommended free CLI) and/or **Piper TTS** ONNX voices, or Windows **SAPI5** (`pyttsx3`) | Required only for AI storyboard voiceover audio synthesis (`/api/tts/*`). |
| **Cloud APIs (Optional)** | Free-tier **Gemini API key** (`GEMINI_API_KEY`) and optional **Pexels API key** (`PEXELS_API_KEY`) | Timeline editing, manual uploads, FFmpeg MP4 export, eSpeak NG/Piper TTS, and pre-cached Whisper captions work offline without API keys. |
| **Docker (Optional)** | Not required on Windows (`video-processor/Dockerfile` is optional CPU-only Linux container parity) | Native Windows runs directly via Python `.venv` + `uvicorn` on `127.0.0.1:8001`. |

---

## B. First-Time Setup

Run all commands in **Windows PowerShell**.

### 1. Obtain the Project

Clone the verified `v1.0.0` release from GitHub (replace `<YOUR_GITHUB_REPO_URL>` with your repository URL):

```powershell
cd D:\
git clone <YOUR_GITHUB_REPO_URL> ai-native-video-editor
cd D:\ai-native-video-editor
git checkout v1.0.0
```

*(If restoring from the local ZIP backup instead, see **Section G**.)*

### 2. Install Prerequisite Tools (If Not Already Installed)

```powershell
winget install OpenJS.NodeJS.LTS
winget install Oven-sh.Bun
winget install Python.Python.3.11
winget install Gyan.FFmpeg
# Optional offline TTS CLI (recommended):
winget install eSpeak-NG.eSpeak-NG
# Optional local database (skip if using free MongoDB Atlas M0):
winget install MongoDB.Server
```

Close and reopen PowerShell after installing tools so `PATH` updates take effect.

### 3. Install JavaScript Dependencies (Authoritative Manager: Bun)

From `D:\ai-native-video-editor`:

```powershell
cd D:\ai-native-video-editor
bun install
```

*What this does:* Installs exact workspace packages locked in `bun.lock` (including `mongoose@9.13.2`, Express, React 19, Vite, and `tsx`) without creating a conflicting `package-lock.json`.

### 4. Prepare the Python Virtual Environment

Create and populate an isolated virtual environment inside `video-processor\.venv`:

```powershell
cd D:\ai-native-video-editor\video-processor
python -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install --upgrade pip
pip install -r requirements.txt
```

If PowerShell blocks `Activate.ps1` with a script execution error, allow local scripts once for your user account and re-run activation:

```powershell
Set-ExecutionPolicy -Scope CurrentUser RemoteSigned
.\.venv\Scripts\Activate.ps1
```

*(Optional — enable native Windows SAPI5 fallback voices inside `.venv` only if you want SAPI5 alongside eSpeak NG/Piper: `pip install "pyttsx3>=2.90,<3.0"`.)*

### 5. Pre-Cache Multilingual `faster-whisper` Model (Recommended for Offline Captions)

`video-processor` defaults to `WHISPER_LOCAL_FILES_ONLY=true` so caption jobs never stall waiting on large downloads. Run this once while online (inside activated `.venv`):

```powershell
cd D:\ai-native-video-editor\video-processor
.\.venv\Scripts\Activate.ps1
python -c "from faster_whisper import WhisperModel; WhisperModel('small', device='cpu', compute_type='int8')"
```

### 6. Create `.env` Configuration Files

Create both local `.env` files from their tracked templates (never commit `.env` files):

```powershell
cd D:\ai-native-video-editor
Copy-Item .env.example .env
Copy-Item video-processor\.env.example video-processor\.env
```

Edit `D:\ai-native-video-editor\.env` and `D:\ai-native-video-editor\video-processor\.env` using **Section F** as your reference. For production mode (`NODE_ENV=production` / `APP_ENV=production`), make sure:
1. `JWT_SECRET` in root `.env` is a strong random secret (recommended **32+ characters**; minimum **16 characters** enforced at startup).
2. `VIDEO_PROCESSOR_API_KEY` is at least **16 characters** (recommended **32+ characters**) and **identical** in both root `.env` and `video-processor\.env`.
3. `APP_ENV=production` is set in `video-processor\.env` (or in your FastAPI PowerShell session before starting Uvicorn).

### 7. Verify Local Tools and Build the Production Frontend

Verify every local binary on `PATH`:

```powershell
node -v
bun -v
python --version
ffmpeg -version
ffprobe -version
espeak-ng --version
```

Build the production React bundle (`dist/`) from `D:\ai-native-video-editor`:

```powershell
cd D:\ai-native-video-editor
bun run build
```

*What this does:* Runs `vite build`, compiling `src/` and bundling production images/chunks into `D:\ai-native-video-editor\dist\`. Express serves `dist\` automatically in production mode.

---

## C. Starting the Production Application

You need **two separate PowerShell terminals** open while the application is running:
- **Terminal 1** keeps the **Express + Vite production frontend server** running on port `3000`.
- **Terminal 2** keeps the **Python FastAPI video/audio processor** running on `127.0.0.1:8001`.

> **Production vs. Development Commands:**
> - **Production (Use for daily stable use):** Build once with `bun run build`, start Express with `bun run start` (uses `scripts/start-prod.mjs` to set `NODE_ENV=production`), and start FastAPI with `APP_ENV="production"` and **no** `--reload`.
> - **Development (Only for editing code):** Uses `bun run dev` (or `npm run dev`) on Express and `uvicorn app.main:app --host 127.0.0.1 --port 8001 --reload` on FastAPI.

### Terminal 1 — Start the Express Production Server (`Port 3000`)

Keep this PowerShell window open:

```powershell
cd D:\ai-native-video-editor
bun run build
bun run start
```

*What this does:*
- `bun run build` ensures `dist\` matches current code (skip rebuilding if code has not changed since your last build).
- `bun run start` (equivalent to `npm start`) executes `"start": "node scripts/start-prod.mjs"`. `scripts/start-prod.mjs` automatically sets `NODE_ENV=production` cross-platform on Windows, loads root `.env` via `dotenv/config` in `server.ts`, validates production secrets (`JWT_SECRET`, `VIDEO_PROCESSOR_API_KEY`, `TRUST_PROXY`), connects to MongoDB, and starts serving on `http://0.0.0.0:3000` (open **`http://localhost:3000`** in your browser).

Expected terminal output:
```text
MongoDB connected via Mongoose.
AI Studio server listening on http://0.0.0.0:3000
```

### Terminal 2 — Start the Python FastAPI Video Processor (`127.0.0.1:8001`)

Keep this second PowerShell window open.

> **Important Note About `video-processor\.env`:** Express automatically loads root `.env`, whereas `video-processor/app/config.py` reads OS environment variables via `os.getenv(...)` directly. Always load `video-processor\.env` into the FastAPI process before starting Uvicorn (or pass `--env-file .env`).

#### Option 1 — Load `video-processor\.env` Directly Into PowerShell Session (Works With All Uvicorn Installs)

```powershell
cd D:\ai-native-video-editor\video-processor
.\.venv\Scripts\Activate.ps1

# Load non-comment variables from video-processor\.env into this PowerShell process only
Get-Content .env | ForEach-Object {
  if ($_ -match '^\s*([^#][^=]+?)\s*=\s*(.*)\s*$') {
    $name = $matches[1].Trim()
    $value = $matches[2].Trim().Trim('"').Trim("'")
    Set-Item -Path "Env:$name" -Value $value
  }
}

$env:APP_ENV = "production"
uvicorn app.main:app --host 127.0.0.1 --port 8001
```

#### Option 2 — Enter `VIDEO_PROCESSOR_API_KEY` Interactively (Never Saved on Disk or Shell History)

If you prefer not to keep `VIDEO_PROCESSOR_API_KEY` stored inside `video-processor\.env`, prompt for it securely at launch (remember to enter the **exact same value** stored in root `.env`):

```powershell
cd D:\ai-native-video-editor\video-processor
.\.venv\Scripts\Activate.ps1
$env:APP_ENV = "production"
$secKey = Read-Host "Enter VIDEO_PROCESSOR_API_KEY" -AsSecureString
$bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secKey)
try {
  $env:VIDEO_PROCESSOR_API_KEY = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
} finally {
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
}
uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env
```

*What this does:*
- Activates `video-processor\.venv`.
- Forces `APP_ENV="production"` so FastAPI enforces strict `VIDEO_PROCESSOR_API_KEY` validation (`>= 16` chars).
- Launches Uvicorn on `http://127.0.0.1:8001` (loopback only, single worker).

Expected terminal output:
```text
INFO:     Started server process [...]
INFO:     Waiting for application startup.
INFO:     Application startup complete.
INFO:     Uvicorn running on http://127.0.0.1:8001 (Press CTRL+C to quit)
```

---

## D. Health Checks

Open a **third PowerShell terminal** (or run after both servers are up) to verify liveness, readiness, and media tools.

### 1. Check Express Liveness & Readiness

```powershell
# Liveness (Express HTTP server up)
Invoke-RestMethod http://localhost:3000/api/health/live

# Readiness (Express not shutting down AND MongoDB connected if MONGODB_URI is set)
Invoke-RestMethod http://localhost:3000/api/health/ready

# Summary health (runtime, uptime, database state, optional Redis queue state)
Invoke-RestMethod http://localhost:3000/api/health | ConvertTo-Json -Depth 4
```

*Important Express health fields:*
- `/api/health/live`: `status: "ok"`, `live: true` (`HTTP 200`).
- `/api/health/ready`: `status: "ready"`, `ready: true`, `shuttingDown: false`, `databaseConfigured: true`, `databaseConnected: true` (`HTTP 200`). If `MONGODB_URI` is set but disconnected (or Express is shutting down), Express returns **`HTTP 503`** (`status: "not_ready"`, `ready: false`).

### 2. Check Python FastAPI Health

```powershell
Invoke-RestMethod http://127.0.0.1:8001/health | ConvertTo-Json -Depth 4
```

*Important FastAPI `/health` fields:*
- `status`: `"ok"` when both FFmpeg and FFprobe are found; **`"degraded"`** if either binary is missing.
- `ffmpeg_available` / `ffprobe_available`: Both must be `true` for MP4 export and metadata probing.
- `faster_whisper_available`: `true` when `faster-whisper` Python library is importable in `.venv`.
- `hardware_encoders` & `recommended_encoder`: Detected encoders (e.g., `["h264_qsv"]` on Intel UHD if supported, or `[]` with `"libx264"` CPU fallback).
- `tts_available` & `tts_providers`: Shows `true` and active offline engines (e.g., `["espeak_ng"]`, `["piper"]`, or `["windows_sapi"]`).
- `export_profiles`: `fast_preview` (720p), `balanced` (1080p default), and `high_quality` (1080p).
- *(Note: `ffmpeg_path` and `ffprobe_path` are intentionally `null` on `/health` for path-privacy hardening.)*

### 3. Check Express-to-Processor Integration Summary

```powershell
Invoke-RestMethod http://localhost:3000/api/integrations/status | ConvertTo-Json -Depth 4
```

*What to expect:* Returns `accessScope: "public"` with boolean `connected` readiness flags for `database`, `aiAssistant`, `aiStoryboard`, `renderWorker`, `localSubtitles`, `authProvider`, `stockMedia`, `tts`, and `storyboardCaptions` (without exposing secret keys, model strings, or local paths). Signing in on the web UI shows `accessScope: "authenticated"` diagnostics on **Settings**.

---

## E. Stopping the Application

### Recommended Safe Shutdown

1. Click **Terminal 1** (Express) and press **`Ctrl + C`**.
   - Express enters graceful shutdown: cancels active export/TTS/caption requests, removes temporary Express upload staging files, closes open HTTP connections, and disconnects Mongoose.
2. Click **Terminal 2** (FastAPI) and press **`Ctrl + C`**.
   - FastAPI terminates active FFmpeg child process trees cleanly using `taskkill /F /T /PID` and clears active job workspace folders.

### Identifying and Stopping Stuck Processes (If a Terminal Froze or Was Closed Improperly)

Find which process owns port `3000` (Express) or `8001` (FastAPI):

```powershell
Get-NetTCPConnection -LocalPort 3000,8001 -ErrorAction SilentlyContinue |
  Select-Object LocalAddress, LocalPort, OwningProcess |
  ForEach-Object {
    $proc = Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue
    [PSCustomObject]@{
      Port = $_.LocalPort
      PID = $_.OwningProcess
      ProcessName = $proc.ProcessName
      Path = $proc.Path
    }
  }
```

Or inspect command lines to confirm you are stopping only the project's `node.exe` / `python.exe` / `uvicorn.exe` processes:

```powershell
Get-CimInstance Win32_Process |
  Where-Object { $_.CommandLine -match 'scripts\\start-prod\.mjs|server\.ts|uvicorn\s+app\.main:app' } |
  Select-Object ProcessId, Name, CommandLine |
  Format-Table -AutoSize
```

Stop a specific process by PID safely (replace `<PID>` with the verified ProcessId above):

```powershell
Stop-Process -Id <PID>
```

*(Avoid `taskkill /IM node.exe /F` globally if other Node tools or VS Code extensions are running.)*

---

## F. Environment Configuration

Never commit `.env` or `video-processor/.env` to Git, and never paste real secrets into chat logs or screenshots.

### 1. Root Express `.env` (`D:\ai-native-video-editor\.env`)

Template: `.env.example` | Loaded automatically by `server.ts` (`import "dotenv/config"`).

| Variable | Purpose | Production Status | Default / Safe Guidance |
| --- | --- | --- | --- |
| `PORT` | Express HTTP port | Optional | `3000` (`1`–`65535`). |
| `NODE_ENV` | Runtime mode (`development` / `production`) | Handled by `npm start` | `scripts/start-prod.mjs` forces `production`. Keep `development` in `.env` if you also run `bun run dev`. |
| `APP_URL` | Canonical browser origin URL | Recommended | `http://localhost:3000` locally (or your single `https://` reverse proxy origin). |
| `CORS_ALLOWED_ORIGINS` | Comma-separated allowed browser origins | Recommended | `http://localhost:3000,http://127.0.0.1:3000`. Never set wildcard `*`. |
| `TRUST_PROXY` | Controls `X-Forwarded-*` trust | Recommended | Keep `false` for direct local `localhost:3000`. Use `loopback` if Nginx/Caddy/Cloudflare Tunnel runs locally on the same machine, or `1`–`10`/CIDR. Avoid `true`. |
| `MONGODB_URI` | MongoDB connection URI | Required for accounts/cloud sync | `mongodb://127.0.0.1:27017/ai_studio` or MongoDB Atlas M0 `mongodb+srv://...` URI. App degrades to browser-session mode if omitted. |
| `JWT_SECRET` | HS256 JWT cookie signing secret | **Required in Prod** | Random **32+ chars** recommended (min `16` chars enforced at startup). |
| `JWT_EXPIRES_IN` | Session cookie & JWT lifetime | Optional | `7d`. |
| `AUTH_COOKIE_NAME` | HttpOnly auth cookie name | Optional | `ai_studio_token`. |
| `GEMINI_API_KEY` | Google Gemini API key (AI Assistant & Storyboard) | Optional (required for AI features) | Keep server-side only; leave empty if using manual editing only. |
| `GEMINI_MODEL` | Primary Gemini model ID | Optional | `gemini-3.5-flash`. |
| `GEMINI_FALLBACK_MODELS` | Comma-separated fallback models (max 2) | Optional | Empty by default. |
| `AI_REQUEST_TIMEOUT_MS` | Timeout for Gemini API calls (ms) | Optional | `25000` (`3000`–`120000`). |
| `VIDEO_PROCESSOR_URL` | Base URL of Python FastAPI service | Required for video/TTS/captions | `http://127.0.0.1:8001`. |
| `VIDEO_PROCESSOR_API_KEY` | Shared key sent via `X-Processor-Key` | **Required in Prod** | Random **16+ chars** (32+ recommended), **must match** `video-processor\.env`. |
| `VIDEO_UPLOAD_MAX_MB` | Per-file Multer upload cap (MB) | Optional | `500` (`1`–`4096`). |
| `VIDEO_EXPORT_TIMEOUT_MS` | Express timeout waiting for MP4 export (ms) | Optional | `360000` (`30000`–`1800000`). |
| `MAX_CONCURRENT_EXPORTS` / `MAX_USER_ACTIVE_EXPORTS` / `MAX_EXPORT_QUEUE_WAIT_MS` | Export concurrency & wait limits | Optional | `2` / `1` / `5000`. |
| `UPLOAD_TEMP_MAX_AGE_MS` | Express temp upload cleanup age (ms) | Optional | `3600000` (1 hour). |
| `REDIS_URL` | Optional Redis/BullMQ queue URI | Optional (Unused in ₹0 mode) | Keep **empty** (`""`) for synchronous ₹0 CPU mode. |
| `STOCK_MEDIA_PROVIDER` / `PEXELS_API_KEY` / `STOCK_MEDIA_REQUEST_TIMEOUT_MS` / `STOCK_MEDIA_MAX_RESULTS` / `STOCK_MEDIA_MAX_IMPORT_MB` | Optional free Pexels stock search proxy | Optional | `none` / empty / `15000` / `15` / `80`. |
| `VIDEO_GEN_PROVIDER_URL` | Optional external paid video generator URL | Optional (Keep empty for ₹0) | Keep **empty** (`""`). |
| `TTS_ENABLED` / `TTS_PROVIDER` / `TTS_DEFAULT_LANGUAGE` / `TTS_MAX_TEXT_CHARS` / `TTS_MAX_CONCURRENT_JOBS` / `TTS_REQUEST_TIMEOUT_MS` / `TTS_MAX_BATCH_SCENES` / `TTS_MAX_AUDIO_MB` | Offline storyboard voiceover settings | Optional | `true` / `auto` / `en` (`en`/`hi`/`bn`) / `1500` / `1` / `45000` / `12` / `25`. |
| `CAPTIONS_ENABLED` / `CAPTIONS_DEFAULT_MODE` / `CAPTIONS_MAX_TEXT_CHARS` / `CAPTIONS_MAX_SEGMENTS_PER_SCENE` / `CAPTIONS_MAX_BATCH_SCENES` / `CAPTIONS_MAX_CONCURRENT_JOBS` / `CAPTIONS_REQUEST_TIMEOUT_MS` / `CAPTIONS_MAX_AUDIO_MB` | Script & Whisper caption limits | Optional | `true` / `script` / `4000` / `100` / `12` / `1` / `120000` / `20`. |
| `RATE_LIMIT_AUTH_MAX` / `RATE_LIMIT_AI_MAX` / `RATE_LIMIT_VIDEO_MAX` / `RATE_LIMIT_EXPORT_MAX` / `RATE_LIMIT_TTS_MAX` / `RATE_LIMIT_CAPTIONS_MAX` / `RATE_LIMIT_INTEGRATIONS_MAX` | Per-minute in-memory rate limits | Optional | `25` / `20` / `40` / `10` / `36` / `36` / `30`. |

### 2. Python FastAPI `.env` (`D:\ai-native-video-editor\video-processor\.env`)

Template: `video-processor/.env.example` | Loaded via PowerShell session or Uvicorn `--env-file`.

| Variable | Purpose | Production Status | Default / Safe Guidance |
| --- | --- | --- | --- |
| `APP_ENV` | Runtime mode (`development` / `production`) | **Required (`production`)** | Set `production` (falls back to `NODE_ENV` or `development`). |
| `VIDEO_PROCESSOR_HOST` | Bind interface | Recommended | `127.0.0.1` (keep loopback-only on local Windows). |
| `PORT` / `VIDEO_PROCESSOR_PORT` | Listen port (`PORT` takes precedence if set) | Optional | `8001` locally (`8080` inside optional Docker container). |
| `VIDEO_PROCESSOR_API_KEY` | Shared auth secret (`X-Processor-Key`) | **Required in Prod** | Must match root `.env` (`>= 16` chars). Startup fails if missing in `APP_ENV=production`. |
| `FFMPEG_BIN` / `FFPROBE_BIN` | FFmpeg & FFprobe executables or full paths | Optional | `ffmpeg` / `ffprobe` (override with full `.exe` path if not on `PATH`). |
| `TEMP_DIR` | Temporary workspace directory | Optional | Leave empty to default to `%TEMP%\ai-studio-video-processor` on Windows. Never set a drive root like `C:\`. |
| `MAX_UPLOAD_MB` | Hard byte stream upload cutoff (MB) | Optional | `500`. |
| `FFPROBE_TIMEOUT_SEC` / `FFMPEG_TIMEOUT_SEC` | Subprocess timeouts (seconds) | Optional | `30` / `300`. |
| `MAX_SHORT_VIDEO_SEC` | Maximum exported timeline duration (seconds) | Optional | `300`. |
| `MAX_CONCURRENT_EXPORTS` / `EXPORT_QUEUE_WAIT_SEC` | Export semaphore capacity & queue wait | Optional | `2` / `2.0`. |
| `MAX_TEMP_STORAGE_MB` / `TEMP_CLEANUP_MAX_AGE_SEC` | Workspace quota & stale directory cleanup age | Optional | `2048` MB / `3600` sec. |
| `TTS_ENABLED` / `TTS_PROVIDER` / `TTS_DEFAULT_LANGUAGE` / `TTS_MAX_TEXT_CHARS` / `TTS_REQUEST_TIMEOUT_SEC` / `TTS_MAX_CONCURRENT_JOBS` / `TTS_MAX_AUDIO_MB` | Local TTS settings | Optional | `true` / `auto` / `en` / `1500` / `45` / `1` / `25`. |
| `ESPEAK_NG_PATH` | Optional explicit path to `espeak-ng.exe` | Optional | Empty (uses `PATH`) or `"C:\Program Files\eSpeak NG\espeak-ng.exe"`. |
| `PIPER_EXECUTABLE_PATH` / `PIPER_MODELS_DIR` | Optional Piper neural TTS binary & `.onnx` folder | Optional | Empty / `./models/piper`. |
| `TTS_WINDOWS_SAPI_ENABLED` | Enable optional `pyttsx3` Windows SAPI5 fallback | Optional | Defaults `true` on Windows (`os.name == "nt"`), `false` in `video-processor/.env.example`. |
| `WHISPER_MODEL_SIZE` / `WHISPER_DEVICE` / `WHISPER_COMPUTE_TYPE` | `faster-whisper` CPU config | Optional | `small` / `cpu` / `int8` (avoid `*.en` models if Hindi/Bengali are used). |
| `WHISPER_LOCAL_FILES_ONLY` | Offline-only Hugging Face cache toggle | Optional | `true` (set `false` once if auto-downloading on first run). |
| `HF_HOME` / `HF_HUB_CACHE` | Optional Hugging Face cache path override | Optional | Standard `%USERPROFILE%\.cache\huggingface` if unset. |
| `CAPTIONS_MAX_AUDIO_MB` / `CAPTIONS_MAX_DURATION_SEC` / `CAPTIONS_MAX_CONCURRENT_JOBS` / `CAPTIONS_REQUEST_TIMEOUT_SEC` / `CAPTIONS_MAX_SEGMENTS_PER_SCENE` | Whisper audio transcription caps | Optional | `20` / `90` / `1` / `120` / `100`. |
| `SUBTITLE_BENGALI_FONT` | Optional custom TTF path for Indic subtitle burn-in | Optional | Uses Windows `Nirmala UI` / installed Noto fonts automatically when empty. |

---

## G. Backup and Recovery

A verified local source backup exists at:
- **`D:\ProjectBackups\ai-native-video-editor-v1.0.0.zip`**

### What the ZIP Backup Excludes (Not a Complete Runnable Install)

The ZIP backup contains clean source code and documentation only. It **intentionally excludes**:
- `.env` and `video-processor\.env` (secrets and database credentials)
- `node_modules\` (Bun/Node packages)
- `video-processor\.venv\` (Python packages and virtual environment)
- `dist\` (compiled Vite production frontend assets)
- `.git\` (Git repository metadata and commit history)

Because those folders are excluded, you **cannot** unzip and double-click or run `bun run start` immediately without reinstalling dependencies, restoring `.env` files, and rebuilding `dist\`.

### Step-by-Step Restore From Backup ZIP

1. **Extract the backup into a clean folder** (for example, `D:\ai-native-video-editor-restored` or replace `D:\ai-native-video-editor` after moving any broken folder aside):
   ```powershell
   Expand-Archive -Path "D:\ProjectBackups\ai-native-video-editor-v1.0.0.zip" -DestinationPath "D:\ai-native-video-editor-restored"
   cd D:\ai-native-video-editor-restored
   ```
   *(If the ZIP extracted an inner folder such as `ai-native-video-editor\`, `cd` into that folder containing `package.json`.)*
2. **Recreate your `.env` files securely** from the `.env.example` templates (or copy your securely stored offline `.env` backup—never commit `.env` files):
   ```powershell
   Copy-Item .env.example .env
   Copy-Item video-processor\.env.example video-processor\.env
   ```
   Populate `MONGODB_URI`, `JWT_SECRET`, `VIDEO_PROCESSOR_API_KEY` (matching in both `.env` files), and any optional `GEMINI_API_KEY` / `PEXELS_API_KEY`.
3. **Reinstall Node.js dependencies using Bun:**
   ```powershell
   bun install
   ```
4. **Recreate the Python virtual environment:**
   ```powershell
   cd video-processor
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   python -m pip install --upgrade pip
   pip install -r requirements.txt
   cd ..
   ```
   *(If you pre-cached Whisper models on the same user account earlier, `%USERPROFILE%\.cache\huggingface` is still intact on your machine. Otherwise run the Section B.5 `WhisperModel('small', ...)` command once.)*
5. **Build the production frontend & verify:**
   ```powershell
   bun run lint
   bun run build
   ```
6. **Start both terminals** using **Section C**, run the **Section D** health checks, open `http://localhost:3000`, sign in, and verify a quick test export.

---

## H. GitHub Release Recovery

To recover the exact verified `v1.0.0` release cleanly from GitHub into a fresh folder:

```powershell
cd D:\
git clone <YOUR_GITHUB_REPO_URL> ai-native-video-editor-recovery
cd D:\ai-native-video-editor-recovery
git fetch --tags origin
git checkout v1.0.0
```

Verify you are on the exact verified release commit (`4564c1bee97cd1b897152f46490278decb8e94c6`) and that the working tree is clean:

```powershell
git rev-parse HEAD
git show-ref --tags v1.0.0
git status
```

Expected commit hash: `4564c1bee97cd1b897152f46490278decb8e94c6`.
After checkout, follow **Section B (Steps 3–7)** to restore `.env` files, run `bun install`, build `video-processor\.venv`, and run `bun run build`.

---

## I. Troubleshooting

| Symptom | Likely Cause | Supported Solution |
| --- | --- | --- |
| **Port `3000` already in use (`EADDRINUSE`)** | Another Express/dev window is still running, or another app uses port `3000`. | Run the port check in **Section E** (`Get-NetTCPConnection -LocalPort 3000`) and stop the old `node.exe` process, or set `PORT=3001` (plus matching `APP_URL`/`CORS_ALLOWED_ORIGINS`) in root `.env`. |
| **Port `8001` already in use (`WinError 10048`)** | A previous `uvicorn` terminal is still running. | Find and stop the old Python process (`Get-NetTCPConnection -LocalPort 8001`, see **Section E**), or update both `VIDEO_PROCESSOR_PORT` in `video-processor\.env` and `VIDEO_PROCESSOR_URL` in root `.env`. |
| **Missing or mismatched `VIDEO_PROCESSOR_API_KEY` (`401`, `502`, or `503`)** | Key differs between `.env` and `video-processor\.env`, or FastAPI started without loading `video-processor\.env` into environment variables. | Ensure both `.env` files contain the **exact same 16+ char key** and start FastAPI using **Section C** (loading `.env` into PowerShell `$env:` or `--env-file .env`). |
| **FastAPI startup failure (`RuntimeError: Configuration error`)** | `APP_ENV=production` is set without `VIDEO_PROCESSOR_API_KEY` (`>= 16` chars), `TEMP_DIR` points to a drive root (`C:\`) or file, or an invalid env bound (`PORT`, `TTS_PROVIDER`, etc.) is set. | Check the terminal error line; set a `>= 16`-char `VIDEO_PROCESSOR_API_KEY`, leave `TEMP_DIR=` empty (uses `%TEMP%\ai-studio-video-processor`), and verify numeric settings match **Section F**. |
| **FFmpeg or FFprobe not detected (`/health` returns `status: "degraded"`)** | `ffmpeg.exe` / `ffprobe.exe` missing from Windows `PATH`, or terminal wasn't restarted after `winget install`. | Restart PowerShell and test `ffmpeg -version` / `ffprobe -version`. If installed in a custom folder, set full paths for `FFMPEG_BIN` and `FFPROBE_BIN` in `video-processor\.env`. |
| **MongoDB connection failure (`/api/health/ready` returns `503`)** | Local `MongoDB` Windows service is stopped, `MONGODB_URI` is wrong, or Atlas IP Access List blocks your current IP. | For local MongoDB, start the `MongoDB` Windows service (`Start-Service MongoDB` in elevated PowerShell). For Atlas M0, verify your IPv4 address is allowed in Atlas Network Access and confirm `MONGODB_URI` has no typos. |
| **Auth lost on refresh or cookie rejected (`401`)** | Weak/missing `JWT_SECRET`, accessing via `127.0.0.1` when `APP_URL`/`CORS_ALLOWED_ORIGINS` only expects `localhost` (or cross-origin setup), or `TRUST_PROXY` misconfigured. | Use **`http://localhost:3000`** consistently, verify `JWT_SECRET` (`>= 16` chars, `32+` recommended) in `.env`, keep `TRUST_PROXY=false` when accessing Express directly over HTTP, and do not split frontend/API onto different domains (`csrfProtectionMiddleware` blocks `Sec-Fetch-Site: cross-site`). Note: IndexedDB media files belong to each browser origin (`localhost` vs `127.0.0.1`). |
| **Gemini or Pexels integration fails (`503` / `501` / error toast)** | Key missing/invalid, free quota exceeded, `GEMINI_MODEL` misspelled, or no internet connectivity. | Check `GEMINI_API_KEY`, `GEMINI_MODEL=gemini-3.5-flash`, `STOCK_MEDIA_PROVIDER=pexels`, and `PEXELS_API_KEY` in root `.env`, then restart Express. Remember Gemini & Pexels are external internet APIs (`NOT VERIFIED` offline). |
| **Export timeout or failed MP4 generation** | Timeline exceeds `300s` (`MAX_SHORT_VIDEO_SEC`), `> 8` clips/track or `> 24` clips total, `8 GB` RAM saturation on `high_quality` 1080p, `%TEMP%` quota full (`MAX_TEMP_STORAGE_MB=2048`), or missing Indic fonts. | Keep timelines under `300s` and `<= 24` clips, switch export profile to **Balanced** or **Fast Preview (720p)**, close heavy browser tabs, ensure `>= 3 GB` free disk space in `%TEMP%`, and verify `C:\Windows\Fonts\Nirmala.ttf` exists for Hindi/Bengali captions. |
| **Missing Python dependencies (`ModuleNotFoundError` / `fastapi` or `faster_whisper` missing)** | PowerShell did not activate `video-processor\.venv`, or Whisper model wasn't cached while `WHISPER_LOCAL_FILES_ONLY=true`. | Confirm your prompt shows `(.venv)` after running `.\.venv\Scripts\Activate.ps1`, run `pip install -r requirements.txt`, and run the Section B.5 `WhisperModel('small', ...)` cache command once online. |

---

## J. Security and Maintenance Rules

1. **Never commit `.env` files:** `.gitignore` ignores `.env*` and `video-processor/.env*`. Always keep real secrets only in local `.env` files.
2. **Never share credentials:** Never expose `GEMINI_API_KEY`, `PEXELS_API_KEY`, `JWT_SECRET`, `VIDEO_PROCESSOR_API_KEY`, or `MONGODB_URI` (passwords) in documentation, screenshots, or support messages.
3. **Keep same-origin CSRF protections active:** Do not weaken `csrfProtectionMiddleware` or wildcard `CORS_ALLOWED_ORIGINS`. Serve `dist\` and `/api/*` from the same origin (`http://localhost:3000` or one HTTPS reverse proxy).
4. **Keep `TRUST_PROXY` accurate:** Use `TRUST_PROXY=false` when browsing directly to `http://localhost:3000`, and `TRUST_PROXY=loopback` (or explicit hop count/CIDR) **only** behind a trusted reverse proxy such as Nginx, Caddy, or Cloudflare Tunnel.
5. **Preserve `bun.lock` as authoritative:** Use `bun install` for JS packages; do not generate a competing `package-lock.json` or upgrade major dependencies casually (`bun audit` is clean at `mongoose@9.13.2`).
6. **Back up before future changes:** Before any future Phase 7 feature work or dependency upgrade, stop both servers, create a new dated ZIP backup in `D:\ProjectBackups\`, and export/snapshot MongoDB if storing critical projects.
7. **Keep `v1.0.0` stable:** Avoid editing `server/`, `src/`, `video-processor/`, or `package.json` for routine daily operations.

---

## K. Final Quick-Reference Checklist

### Startup Checklist
- [ ] Local MongoDB service running (or Atlas M0 reachable).
- [ ] **Terminal 1** (`D:\ai-native-video-editor`): `bun run build` (only needed after code changes), then `bun run start` -> shows `AI Studio server listening on http://0.0.0.0:3000`.
- [ ] **Terminal 2** (`D:\ai-native-video-editor\video-processor`): `.\.venv\Scripts\Activate.ps1`, `.env` loaded into session with `$env:APP_ENV = "production"`, then `uvicorn app.main:app --host 127.0.0.1 --port 8001` -> shows `Application startup complete`.
- [ ] Open `http://localhost:3000` in Chrome/Edge.

### Health-Check Checklist
- [ ] `Invoke-RestMethod http://localhost:3000/api/health/ready` -> `ready: True`, `databaseConnected: True`.
- [ ] `Invoke-RestMethod http://127.0.0.1:8001/health` -> `status: "ok"`, `ffmpeg_available: True`, `ffprobe_available: True`.

### Shutdown Checklist
- [ ] Press `Ctrl + C` in **Terminal 1** (Express) and wait for clean exit.
- [ ] Press `Ctrl + C` in **Terminal 2** (FastAPI) and wait for clean exit.

### Recovery Checklist (ZIP or GitHub `v1.0.0`)
- [ ] Extract `D:\ProjectBackups\ai-native-video-editor-v1.0.0.zip` **or** `git checkout v1.0.0` (`4564c1bee97cd1b897152f46490278decb8e94c6`).
- [ ] Recreate `.env` and `video-processor\.env` with matching `VIDEO_PROCESSOR_API_KEY`, `JWT_SECRET`, and `MONGODB_URI`.
- [ ] Run `bun install` and `bun run build`.
- [ ] Recreate `video-processor\.venv` and run `pip install -r requirements.txt` (plus Whisper pre-cache if needed).
- [ ] Start both servers and pass Health-Check Checklist.
