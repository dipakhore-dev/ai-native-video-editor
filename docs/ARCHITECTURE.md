# System Architecture

> **Project Identity:** AI-Native Video Creation & Editing Platform (**AI Studio**) is an independently developed student project created for learning, practical software engineering, experimentation, and portfolio demonstration. It is also a working local-first studio application that lets users create, edit, caption, voice over, and export videos using its implemented features.

For setup and operations companions, see:

- [Repository Overview (`README.md`)](../README.md)
- [Windows Local Setup Guide](WINDOWS_LOCAL_SETUP.md)
- [Production Operations Guide](PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md)
- [MERN Backend Architecture Notes](MERN_BACKEND.md)
- [Video Processing Microservice Notes](VIDEO_PROCESSING.md)
- [Final MP4 Export Pipeline](FINAL_MP4_GENERATION.md)

---

## A. Project Overview

AI Studio is structured as a three-runtime, **zero-cloud-storage-cost (₹0)** full-stack web application designed to run locally on developer hardware (including Windows 10/11) while keeping clear service boundaries:

1. **Browser Client (`src/`)**: A React 19 + TypeScript single-page application bundled with Vite. It renders the multi-track video timeline editor, decoupled real-time preview canvas, media library, AI storyboard workspace, and export manager. Large binary media Blobs and cached MP4 exports stay in **browser IndexedDB** rather than a paid object-storage bucket.
2. **Application API & Gateway (`server.ts`, `server/`)**: An Express + TypeScript server on port **`3000`** that serves the SPA (via Vite middleware in development or `dist/` in production), enforces authentication, CSRF, rate limiting, and input sanitization, persists structured JSON state to **MongoDB** via Mongoose, integrates **Google Gemini** (`@google/genai`) and **Pexels**, and streams media uploads to the Python video processor.
3. **Local Media Microservice (`video-processor/`)**: A Python **FastAPI** service on `127.0.0.1:8001` wrapping **FFmpeg**, **FFprobe**, **`faster-whisper`**, and offline TTS providers (**Piper**, **eSpeak NG**, and **Windows SAPI**). It handles heavy CPU/subprocess media work outside the Node.js event loop.

This separation keeps browser interactions responsive, prevents FFmpeg or speech transcription from blocking API requests, and allows users to edit timelines in local browser storage even when optional services are disabled.

---

## B. High-Level Architecture

```mermaid
flowchart TB
    subgraph Browser["Browser Client (React 19 + TypeScript + Vite)"]
        UI["Pages & Editor UI<br/>(StudioContext + 4-Track Timeline)"]
        Clock["Decoupled Playback Clock<br/>(requestAnimationFrame)"]
        IDB["IndexedDB + localStorage<br/>(Media Blobs, Cached MP4s, Drafts)"]
        UI <--> Clock
        UI <--> IDB
    end

    subgraph NodeServer["Express Server (0.0.0.0:3000)"]
        Middleware["Security & Parsing Pipeline<br/>(Request ID, CSP/CORS, CSRF, Sanitizer, Rate Limits)"]
        ApiRoutes["REST API Routers (/api/*)<br/>(Auth, Projects, Media, AI, Exports, Video, Stock, TTS, Captions)"]
        QueueHook["Optional BullMQ Queue<br/>(Metadata Jobs via IORedis)"]
        Middleware --> ApiRoutes
        ApiRoutes -. "When REDIS_URL set" .-> QueueHook
    end

    subgraph DataStores["Data & Queue Stores"]
        Mongo[("MongoDB (Mongoose)<br/>Default 127.0.0.1:27017")]
        Redis[("Redis (Optional)<br/>REDIS_URL")]
    end

    subgraph PythonService["FastAPI Video Processor (127.0.0.1:8001)"]
        FastApi["FastAPI Endpoints (/api/v1/*)<br/>(X-Processor-Key + Bounded Semaphores)"]
        FFmpeg["FFmpeg / FFprobe<br/>(Export, Trim, Merge, Aspect Ratio, Thumbnails)"]
        Whisper["faster-whisper (CPU int8)<br/>(Video Subtitles & Audio Captions)"]
        TTS["Local TTS Providers<br/>(Piper / eSpeak NG / Windows SAPI)"]
        TempDisk[("Temp Job Workspace<br/>(Auto-Cleaned TEMP_DIR)")]
        FastApi --> FFmpeg
        FastApi --> Whisper
        FastApi --> TTS
        FastApi <--> TempDisk
    end

    subgraph ExternalAPIs["Optional External APIs"]
        Gemini["Google Gemini API<br/>(@google/genai)"]
        Pexels["Pexels API<br/>(SSRF-Validated HTTPS Proxy)"]
    end

    UI -- "HTTPS/HTTP /api/*<br/>HttpOnly Cookie + X-Requested-With" --> Middleware
    ApiRoutes <--> Mongo
    QueueHook <--> Redis
    ApiRoutes -- "Server-Side LLM Requests<br/>(GEMINI_API_KEY)" --> Gemini
    ApiRoutes -- "Stock Search & Media Stream<br/>(PEXELS_API_KEY)" --> Pexels
    ApiRoutes -- "Multipart Stream + X-Processor-Key<br/>(Export / Subtitles / TTS / Captions)" --> FastApi
```

### Component Responsibility Summary

| Layer | Runtime & Default Address | Primary Responsibilities | Persistent / Ephemeral Storage |
| :--- | :--- | :--- | :--- |
| **Frontend SPA** | Browser (`http://localhost:3000`) | Timeline editing, real-time preview, storyboard review, IndexedDB media & export caching | IndexedDB (`ai_studio_local_media_db`, `ai_studio_local_exports_db`), `localStorage` |
| **Express Server** | Node.js (`0.0.0.0:3000`) | SPA serving, JWT auth cookies, CSRF/CORS/CSP, Zod validation, Gemini & Pexels calls, FastAPI proxy | MongoDB via Mongoose; temp Multer staging dir (`os.tmpdir()/ai-studio-express-uploads`) |
| **MongoDB** | Database (`127.0.0.1:27017` or Atlas M0) | User accounts, project timelines, media metadata, storyboard drafts, AI logs, video/export job records | Persistent collections (`7` Mongoose models) |
| **FastAPI Processor** | Python 3 + Uvicorn (`127.0.0.1:8001`) | FFprobe inspection, FFmpeg rendering, `faster-whisper` transcription, local TTS synthesis | Temp job workspace (`TEMP_DIR`, default `ai-studio-video-processor` in OS temp) |
| **Redis + BullMQ** | Optional (`REDIS_URL`) | Asynchronous background metadata job execution & retry when enabled | Redis keys (`ai-studio-video-processing` queue) |

---

## C. Frontend Architecture

The frontend is a client-rendered React 19 application bootstrapped in [`src/App.tsx`](../src/App.tsx). It avoids heavy client routers in favor of state-driven route switching in `StudioContext`, paired with `React.lazy()` code splitting so heavy views (such as the timeline editor and AI generator) load on demand while keeping `LandingPage` immediately available.

### 1. Pages & Lazy-Loaded Routes

`src/App.tsx` wraps the tree in `ErrorBoundary`, `StudioProvider`, and `<Suspense>`, plus the globally accessible `CreateProjectModal`:

- **Immediate entry:** `LandingPage` (`src/pages/LandingPage.tsx`)
- **Lazy-loaded views (`src/pages/`):** `DashboardPage`, `EditorPage`, `AiGeneratorPage`, `MediaLibraryPage`, `ProjectsPage`, `ExportsPage`, `AuthPage`, `SettingsPage`
- **Organized UI modules (`src/components/`):** `common/`, `editor/`, `generator/`, and `layout/`

### 2. State Management & Hybrid Persistence (`StudioContext`)

[`src/context/StudioContext.tsx`](../src/context/StudioContext.tsx) coordinates authentication state, server integration health (`/api/integrations/status`), project loading/saving, media hydration, undo/redo timeline updates, and export tracking:

- **Signed-in users (with MongoDB connected):** Project timelines, subtitles, media metadata, storyboard drafts, and video job summaries sync to Express REST endpoints (`/api/projects`, `/api/media`, `/api/ai`, `/api/video/jobs`), while binary `Blob` payloads stay in browser IndexedDB (`asset.id` links MongoDB metadata back to the local Blob).
- **Guest / local mode (or expired session fallback):** Work continues locally in IndexedDB and `localStorage` without blocking the editor.
- **Browser IndexedDB & `localStorage` stores:**
  - [`src/utils/mediaStorage.ts`](../src/utils/mediaStorage.ts) manages IndexedDB database `ai_studio_local_media_db` (store `media_assets`), browser storage quota checks (`navigator.storage.estimate()`), orphan pruning, and `MediaStorageQuotaError` handling.
  - [`src/utils/exportHistoryStorage.ts`](../src/utils/exportHistoryStorage.ts) manages `localStorage` key `ai_studio_export_history_v1` (up to `60` export attempt summaries) and IndexedDB database `ai_studio_local_exports_db` (store `export_files`, capped at `5` cached MP4 files / `150 MB`) for quick re-downloads on `ExportsPage`.
  - [`src/utils/mediaCache.ts`](../src/utils/mediaCache.ts) caches derived preview thumbnails and audio waveform peaks in memory.

### 3. Multi-Track Timeline & Decoupled Playback Preview

- **4-Track Sequence Model ([`src/utils/timeline.ts`](../src/utils/timeline.ts)):** Every project normalizes around four ordered tracks: `track_t1` (**T1 Text**), `track_v2` (**V2 Overlay**), `track_v1` (**V1 Primary**), and `track_a1` (**A1 Audio**).
- **Decoupled Playback Clock ([`src/utils/timelineClock.ts`](../src/utils/timelineClock.ts)):** `TimelinePlaybackClock` maintains mutable playback time outside top-level React state and notifies only subscribed leaf listeners via `usePlaybackTime(...)` (with optional throttling). This allows `60 Hz` `requestAnimationFrame` preview transport ticks without re-rendering the entire Media Library, Clip Inspector, or Timeline DOM tree on every frame.
- **Media & Creative Utilities (`src/utils/`):** Client modules cover audio ducking/waveforms (`audio.ts`), camera motion (`cameraMotion.ts`), CSS/canvas FX & transitions (`effects.ts`, `compositionEffectsTransitions.ts`), keyframe interpolation (`keyframes.ts`), SVG/text overlays (`overlays.ts`, `generatedSlides.ts`), storyboard composition (`storyboardComposition.ts`, `compositionPlan.ts`, `compositionValidation.ts`), and project templates (`templates.ts`).

### 4. API Client Transport (`src/services/api.ts`)

[`src/services/api.ts`](../src/services/api.ts) sends JSON and `FormData` requests to `/api/*` using `credentials: "include"` and the custom header `X-Requested-With: AIStudioClient`. For unexpected `401` responses (excluding `/api/auth/me`, `/api/auth/login`, `/api/auth/register`, or structured integration `401` payloads carrying `errorCategory`/`integrationPoint`), it invokes `registerSessionExpiredHandler(...)` so `StudioContext` notifies the user cleanly without wiping unsaved local work.

---

## D. Backend Architecture

The Express server in [`server.ts`](../server.ts) runs a single HTTP process serving both the API and the frontend bundle.

### 1. Startup, Middleware Pipeline & Shutdown (`server.ts`)

On startup, `server.ts`:

1. Loads `.env` (`import "dotenv/config"`), resolves validated config (`getEnvConfig()`), and applies `app.set("trust proxy", env.trustProxy)`.
2. Connects to MongoDB via `connectDatabase()` (degrading gracefully to local-only mode if `MONGODB_URI` is unset/unreachable).
3. Reconciles interrupted video jobs (`reconcileOrphanedVideoJobsOnStartup()`), purges stale Express temp upload files (`cleanupStaleExpressUploads()`), and schedules a 15-minute cleanup interval.
4. Initializes the optional BullMQ queue (`initializeVideoQueue()`).
5. Mounts middleware in strict order before routes:
   - `requestIdMiddleware` (assigns/validates `X-Request-Id` and logs slow/`5xx` `/api` requests)
   - `securityHeadersMiddleware` (CSP, `nosniff`, `Referrer-Policy`, `Permissions-Policy`, COOP, conditional HSTS)
   - `corsAllowlistMiddleware` (origin allowlist + exposed custom headers)
   - `express.json({ limit: "2mb" })` and `cookieParser()`
   - On `/api`: `sanitizeRequestInputMiddleware` → `csrfProtectionMiddleware` → `apiRouter`
   - In development (`NODE_ENV !== "production"`): Vite dev middleware; in production: static `dist/` with SPA HTML fallback
   - Global `sanitizedErrorHandler`
6. Handles `SIGINT`/`SIGTERM` by closing the HTTP server, waiting briefly for active video exports (`waitForActiveExportsOnShutdown`), shutting down the optional Redis queue, and disconnecting Mongoose.

### 2. Modular Express Layers (`server/`)

- **Routes (`server/routes/`):** [`server/routes/index.ts`](../server/routes/index.ts) exposes `/api/health`, `/api/health/live`, `/api/health/ready`, and `/api/integrations/status` (using `optionalAuth`, rate limiting, and coalesced upstream health probes to avoid thundering-herd checks), then mounts:
  - `/api/auth` (`auth.routes.ts`): `POST /register`, `POST /login`, `POST /logout`, `GET /me`, `PATCH /profile`
  - `/api/projects` (`project.routes.ts`): `GET/POST /`, `POST /compose`, `GET/PATCH/DELETE /:id`, `PUT /:id/timeline`, `PUT /:id/subtitles`, `POST /:id/duplicate`
  - `/api/media` (`media.routes.ts`): `GET/POST /`, `GET/PATCH/DELETE /:id` (metadata only; Blobs remain in IndexedDB)
  - `/api/ai` (`ai.routes.ts`): `POST /assistant`, `GET/PATCH /requests`, `POST /storyboard`, `GET/POST/GET-by-id/PATCH/DELETE /storyboards`, `POST /generate-video`
  - `/api/exports` (`export.routes.ts`): `GET/POST /`, `GET/PATCH /:id` (metadata specification tracking)
  - `/api/video` (`videoProcessing.routes.ts`): `GET /status`, `POST /metadata`, `POST /thumbnail`, `POST /trim`, `POST /aspect-ratio`, `POST /merge`, `POST /export-mp4`, `GET /export-progress/:jobId`, `POST /export-cancel/:jobId`, `POST /subtitles`, `GET/DELETE /jobs`
  - `/api/stock-media` (`stockMedia.routes.ts`): `GET /status`, `POST /search`, `POST /import`
  - `/api/tts` (`tts.routes.ts`): `GET /status`, `GET /voices`, `POST /generate`, `GET /jobs/:id`, `POST /jobs/:id/cancel`
  - `/api/captions` (`captions.routes.ts`): `GET /status`, `POST /from-audio`, `GET /jobs/:id`, `POST /jobs/:id/cancel`
- **Controllers, Services & Validators (`server/controllers/`, `server/services/`, `server/validators/`):** Route handlers remain thin; Zod middleware validates request bodies and Mongo `ObjectId` parameters before calling domain services (`auth.service.ts`, `project.service.ts`, `media.service.ts`, `ai.service.ts`, `export.service.ts`, `videoProcessor.service.ts`, `stockMedia.service.ts`, `tts.service.ts`, `captions.service.ts`).

### 3. MongoDB Models (`server/models/`)

Seven Mongoose models store structured platform data when MongoDB is connected:

1. `User`: Credentials (`bcryptjs` hashes), display name, profile preferences.
2. `Project`: Ownership (`userId`), aspect ratio/resolution, tracks, clips, audio/FX/keyframe metadata, subtitles, composition provenance.
3. `MediaAsset`: Client/local asset references (`clientAssetId` mapping back to IndexedDB Blobs), duration, dimensions, waveform summaries, stock attribution metadata.
4. `StoryboardDraft`: Saved AI script/storyboard parameters, scenes, matched media, voiceover/caption settings, and composition status.
5. `AiEditRequest`: Prompt history, generated Zod-validated operation plans, and apply/reject status.
6. `VideoJob`: Operation records for `/api/video/*` (`metadata`, `thumbnail`, `trim`, `aspect_ratio`, `merge`, `export_mp4`, `subtitles`) including status, encoder/profile metadata, and errors.
7. `ExportJob`: Metadata specification records (`queued`, `processing`, `completed`, `failed`, `integration_required`) for `/api/exports`.

### 4. Streaming Proxy, Job Cancellation & Optional BullMQ Queue

- **Express ↔ FastAPI Proxy:** [`server/services/videoProcessor.service.ts`](../server/services/videoProcessor.service.ts), [`tts.service.ts`](../server/services/tts.service.ts), and [`captions.service.ts`](../server/services/captions.service.ts) enforce concurrency caps, stream Multer-staged temp files (from `os.tmpdir()/ai-studio-express-uploads`) to Python with `X-Processor-Key`, pre-register client job IDs (`X-Export-Job-Id`, `X-TTS-Job-Id`, `X-Captions-Job-Id`) so progress polling and cooperative cancellation work even during upload, and clean up temp files immediately after completion/abort.
- **Optional BullMQ Queue (`server/queues/videoQueue.ts`):** When `REDIS_URL` is configured, Express initializes BullMQ (`ai-studio-video-processing` queue) with IORedis (`attempts: 2`, exponential backoff) and processes `"metadata"` jobs asynchronously. Other video operations and all exports run synchronously via the FastAPI proxy without requiring Redis.

---

## E. Video-Processing Architecture

The Python microservice under `video-processor/app/` (`main.py`, `config.py`, `routes/`, `services/`, `utils/`) is a dedicated media worker running FastAPI on `127.0.0.1:8001` by default (`PORT` / `VIDEO_PROCESSOR_PORT`, container parity `8080`).

### 1. Endpoints & Request Pre-Registration

`video-processor/app/main.py` exposes:

- **Unauthenticated readiness check:** `GET /health` (reports `ffmpeg`, `ffprobe`, `faster-whisper`, hardware H.264 encoders, export profiles, and TTS availability).
- **Key-protected media routes (`X-Processor-Key`):**
  - `POST /api/v1/metadata`, `/thumbnail`, `/trim`, `/aspect-ratio`, `/merge`, `/export-mp4`, `/subtitles`
  - `GET /api/v1/jobs/{job_id}`, `POST /api/v1/jobs/{job_id}/cancel`
  - `GET /api/v1/tts/status`, `GET /api/v1/tts/voices`, `POST /api/v1/tts/generate`, `GET /api/v1/tts/jobs/{job_id}`, `POST /api/v1/tts/jobs/{job_id}/cancel`
  - `GET /api/v1/captions/status`, `POST /api/v1/captions/generate`, `GET /api/v1/captions/jobs/{job_id}`, `POST /api/v1/captions/jobs/{job_id}/cancel`

HTTP middleware `pre_register_export_job_middleware` (`main.py:183-214`) inspects incoming `X-Export-Job-Id`, `X-TTS-Job-Id`, and `X-Captions-Job-Id` headers on valid authenticated requests so clients can query status or cancel while multipart media is still uploading.

### 2. FFmpeg Export Pipeline & Validation (`ffmpeg_service.py`)

[`video-processor/app/services/ffmpeg_service.py`](../video-processor/app/services/ffmpeg_service.py) supports both single-clip operations and full timeline composition (`export_timeline_mp4`), implementing:

- **Export quality profiles (`EXPORT_PROFILES`):**
  - `fast_preview`: `720p`, `libx264` `ultrafast` (`CRF 26`), `128k` AAC
  - `balanced`: `1080p`, `libx264` `veryfast` (`CRF 22`), `192k` AAC
  - `high_quality`: `1080p`, `libx264` `medium` (`CRF 19`), `192k` AAC
- **Optional GPU encoder probing:** `detect_hardware_h264_encoders` probes `h264_nvenc` (NVIDIA), `h264_qsv` (Intel Quick Sync), and `h264_amf` (AMD) with a 300-second TTL cache, supporting `encoding_mode` (`auto`, `cpu`, `gpu`).
- **Pre-flight & post-render FFprobe verification:** `validate_timeline_export_spec` checks timeline integrity before rendering, and `ffprobe_service.py` verifies the generated MP4 stream before `FileResponse` streams it back through Express.
- **Disconnect & process tree cancellation:** `main.py` monitors `request.is_disconnected()` and `job_store` cooperatively terminates active subprocess trees when a user cancels.

### 3. Local Speech Transcription (`whisper_service.py`) & Voiceover (`tts_service.py`)

- **Local Subtitles & Audio Captions (`faster-whisper`):** Runs CPU-first (`WHISPER_DEVICE=cpu`, `WHISPER_COMPUTE_TYPE=int8`, default `WHISPER_MODEL_SIZE=small`, `WHISPER_LOCAL_FILES_ONLY=true` by default so runtime avoids surprise downloads unless disabled). Supports `POST /api/v1/subtitles` (video/audio SRT/VTT) and `POST /api/v1/captions/generate` (word-timestamped audio captions up to `CAPTIONS_MAX_DURATION_SEC`, default `90s`).
- **Local Offline TTS Providers (`tts_service.py`):** Chains three zero-cost offline engines (`TTS_PROVIDER=auto`):
  1. `PiperTtsProvider` (neural ONNX voice models when `PIPER_EXECUTABLE_PATH` + `PIPER_MODELS_DIR` are installed)
  2. `EspeakNgProvider` (`espeak-ng` CLI synthesizer)
  3. `WindowsSapiProvider` (Windows built-in `System.Speech` SAPI5 via PowerShell, enabled by default when `os.name == "nt"`).
  Outputs WAV directly or encodes MP3 via FFmpeg `libmp3lame` when supported.

### 4. Concurrency Guards & Temp Workspace Cleanup

Bounded `threading.BoundedSemaphore` locks guard CPU/memory saturation (`MAX_CONCURRENT_EXPORTS=2`, `TTS_MAX_CONCURRENT_JOBS=1`, `CAPTIONS_MAX_CONCURRENT_JOBS=1`). Before accepting jobs, FastAPI checks disk usage in `TEMP_DIR` against `MAX_TEMP_STORAGE_MB` (`2048 MB` default), triggers stale directory cleanup, runs a background reaper every `600s`, deletes per-job temp folders via Starlette `BackgroundTask` after streaming responses, and terminates active subprocesses cleanly on lifespan shutdown.

---

## F. AI Integration

AI Studio carefully separates **cloud LLM planning** from **deterministic media processing** so users know what relies on Gemini versus local algorithms.

### 1. Google Gemini (`server/services/ai.service.ts`)

Both AI features run exclusively on the Node.js server using `@google/genai` (`GEMINI_API_KEY` is never exposed to the browser):

- **Editorial AI Assistant (`POST /api/ai/assistant`):** Translates natural-language timeline instructions into structured `AiEditPlan` JSON operations validated by Zod (`src/utils/aiOperations.ts`). Authenticated users persist prompt/plan records in `AiEditRequestModel`; preview/unauthenticated mode still works without persisting DB records.
- **AI Script & Storyboard Planner (`POST /api/ai/storyboard`):** Requires authentication + MongoDB. Generates scene-by-scene scripts, durations, visual prompts, camera motion suggestions, effects, transitions, and voiceover/caption plans constrained by `buildValidatedStoryboardFromAi` (`src/utils/storyboard.ts`), persisting drafts in `StoryboardDraftModel`.
- **Model Fallback, Timeout & Error Classification:** Configured via `GEMINI_MODEL` (default `gemini-3.5-flash`) and `GEMINI_FALLBACK_MODELS` (up to `MAX_GEMINI_MODEL_ATTEMPTS = 3`). Transient upstream errors (`500`/`502`/`503`/network resets) fall back through candidate models within `AI_REQUEST_TIMEOUT_MS`, while `401`/`403`/`429`/safety/timeout/cancellation errors map to structured `GeminiErrorCategory` responses without leaking keys.

### 2. Deterministic & Free-Mode Subsystems (Non-LLM)

- **Storyboard Composition (`src/utils/storyboardComposition.ts`, `POST /api/projects/compose`):** Converts approved storyboards + matched media + voiceover audio + caption segments into concrete 4-track timeline projects deterministically—calculating scene timing, Ken Burns camera motion (`cameraMotion.ts`), and effects/transitions (`compositionEffectsTransitions.ts`) without generative video models.
- **Paid Video Generation Stub (`POST /api/ai/generate-video`):** Disabled by default (`VIDEO_GEN_PROVIDER_URL` empty → `"Disabled (Free Mode)"`); `Image Animation` on the AI Generator page is visibly marked **`Soon`** rather than backed by a hidden third-party generator.
- **Stock Media Proxy (`server/services/stockMedia.service.ts`):** When `STOCK_MEDIA_PROVIDER=pexels` and `PEXELS_API_KEY` are configured, Express proxies search (`/api/stock-media/search`) and media download (`/api/stock-media/import`) for signed-in users, enforcing HTTPS-only host allowlists (`*.pexels.com`, `*.pexels-cdn.com`, `vod-progressive.akamaized.net`), DNS private/loopback IP rejection (anti-SSRF), `MAX_CONCURRENT_STOCK_IMPORTS = 2`, byte limits (`STOCK_MEDIA_MAX_IMPORT_MB`), and magic-byte verification (`detectBufferMediaMagic`) before returning media with `X-Stock-*` attribution headers into IndexedDB.

---

## G. Authentication and Security

Security controls span authentication, transport headers, input validation, upload inspection, and inter-service verification:

1. **JWT `HttpOnly` Cookie Sessions (`server/middleware/auth.middleware.ts`):**
   - Passwords are hashed with `bcryptjs`; sessions use HS256 JWTs (`JWT_SECRET`, `JWT_EXPIRES_IN`) stored in an `HttpOnly` cookie (`AUTH_COOKIE_NAME`, default `ai_studio_token`) so client JavaScript cannot read the token.
   - Cookie attributes adapt dynamically per request (`getAuthCookieOptions`):
     - **Local HTTP (`http://localhost:3000`):** `httpOnly: true, sameSite: "lax", secure: false, path: "/"`
     - **HTTPS / Embedded Preview (`req.secure`, trusted `x-forwarded-proto`, or allowed HTTPS origin):** `httpOnly: true, sameSite: "none", secure: true, partitioned: true, path: "/"`
2. **CORS & CSRF Protection (`server/middleware/security.middleware.ts`):**
   - `corsAllowlistMiddleware` permits requests only from origins derived from `APP_URL`, `CORS_ALLOWED_ORIGINS`, local loopback dev hosts, or request-host matches, exposing `X-Request-Id`, `X-Video-Job-Id`, `X-Export-*`, `Content-Disposition`, `X-Stock-*`, `X-TTS-*`, and `X-Captions-Job-Id`.
   - `csrfProtectionMiddleware` protects all mutating `/api/*` requests (`POST`, `PUT`, `PATCH`, `DELETE`) by blocking cross-site `Sec-Fetch-Site` headers, verifying allowed `Origin`/`Referer` hosts, and requiring the custom `X-Requested-With` header.
3. **Security Headers & CSP (`securityHeadersMiddleware`):** Sets `X-Content-Type-Options: nosniff`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy`, `Cross-Origin-Opener-Policy: same-origin-allow-popups`, production HTTPS `Strict-Transport-Security`, and a `Content-Security-Policy` allowing local `blob:`/`data:` playback (`media-src 'self' blob: data:`, `object-src 'none'`).
4. **NoSQL Injection, Validation & Error Redaction:**
   - `sanitizeRequestInputMiddleware` recursively strips `$`-prefixed keys and `__proto__`/`constructor`/`prototype` keys across `req.body`, `req.query`, and `req.params`.
   - Every route validates JSON bodies via Zod schemas and validates route IDs via `validateObjectId`.
   - `sanitizeErrorMessage` redacts Mongo/Redis URIs, internal loopback URLs, and Windows/Unix filesystem paths before errors reach HTTP responses.
5. **Upload Magic-Byte Verification & Rate Limiting:**
   - Multer enforces file count/size limits (`VIDEO_UPLOAD_MAX_MB`), followed by `server/utils/fileMagic.ts` (`validateUploadedMediaMagicBytesMiddleware`) inspecting binary file headers on disk before forwarding to Python; FastAPI performs an independent magic-byte check (`validate_uploaded_file_magic`) and path-traversal check (`resolve_within_base`).
   - Sliding-window rate limiters (`server/middleware/rateLimit.middleware.ts`) protect auth, AI, stock media, video processing, exports, TTS, captions, and `/api/integrations/status`.
6. **Express ↔ FastAPI Shared Key:** Express attaches `X-Processor-Key` (`VIDEO_PROCESSOR_API_KEY`) to every `/api/v1/*` call; FastAPI checks it using constant-time `hmac.compare_digest` and refuses to boot in `APP_ENV=production` if the key is missing or under 16 characters.

---

## H. Video Creation Workflow

```mermaid
sequenceDiagram
    actor User
    participant Browser as Browser SPA + IndexedDB
    participant Express as Express API (:3000)
    participant Mongo as MongoDB (:27017)
    participant AI_Stock as Gemini / Pexels
    participant FastAPI as FastAPI + FFmpeg/TTS/Whisper (:8001)

    User->>Browser: Sign in / Create Project
    Browser->>Express: POST /api/projects (or POST /api/ai/storyboard)
    Express->>AI_Stock: Generate validated JSON storyboard (if AI mode)
    Express->>Mongo: Save Project / StoryboardDraft
    Express-->>Browser: Project state (JSON)

    User->>Browser: Add local files or import Pexels stock
    Browser->>Express: POST /api/stock-media/import (optional)
    Express->>AI_Stock: Validate host/IP + fetch media bytes
    Express-->>Browser: Stream media + X-Stock-* headers
    Browser->>Browser: Save Blob in IndexedDB (ai_studio_local_media_db)
    Browser->>Express: POST /api/media (sync metadata + clientAssetId)

    opt Voiceover & Captions
        Browser->>Express: POST /api/tts/generate or /api/captions/from-audio
        Express->>FastAPI: Forward with X-Processor-Key + Job ID
        FastAPI-->>Browser: Stream WAV/MP3 or JSON word timestamps (via Express)
    end

    User->>Browser: Compose / Edit 4-Track Timeline & Preview
    User->>Browser: Click Export MP4
    Browser->>Express: POST /api/video/export-mp4 (multipart files + timelineSpec + X-Export-Job-Id)
    Express->>FastAPI: Stream temp files + X-Processor-Key
    FastAPI->>FastAPI: FFmpeg render + FFprobe validation
    FastAPI-->>Express: Stream validated MP4 + X-Processor-Job-Id
    Express->>Mongo: Record VideoJob result
    Express-->>Browser: Download MP4 + cache in ai_studio_local_exports_db
```

### Step-by-Step Lifecycle

1. **Workspace Initialization:** The user starts from `LandingPage`/`DashboardPage`, signs in (`AuthPage` → `POST /api/auth/login`) or continues in local mode, and creates a project (blank, template from `templates.ts`, or AI Storyboard composition via `POST /api/projects/compose`).
2. **Media Acquisition:** Local videos, audio, and images are inspected client-side (`src/utils/media.ts`), stored in IndexedDB (`ai_studio_local_media_db`), and synced as lightweight metadata documents to `/api/media`. Optional Pexels assets enter via Express's SSRF-checked `/api/stock-media/import` proxy and are saved directly into the same IndexedDB store.
3. **Multi-Track Editing & Preview:** Clips are placed across `T1 Text`, `V2 Overlay`, `V1 Primary`, and `A1 Audio`, with keyframes, Ken Burns camera presets, audio ducking/fades, color/FX filters, transitions, voiceover audio, and captions. `TimelinePlaybackClock` drives live preview playback directly from IndexedDB object URLs without waiting on server renders.
4. **MP4 Export & History:** On export, the browser posts only the referenced local Blobs from IndexedDB along with a structured `timelineSpec` (`aspectRatio`, `resolution`, `exportProfile`, `encodingMode`, tracks, clips, overlays, subtitles) to `POST /api/video/export-mp4`, polling `/api/video/export-progress/:jobId` (and optionally cancelling via `/api/video/export-cancel/:jobId`). Express streams the upload to FastAPI, FFmpeg renders the MP4, FFprobe validates the output container, and the client downloads the finished `.mp4` while caching recent outputs in `ai_studio_local_exports_db`.

---

## I. Local Development Architecture

On a Windows 10/11 development machine (detailed commands in [Windows Local Setup Guide](WINDOWS_LOCAL_SETUP.md) and [Production Operations Guide](PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md)), three local processes run side by side:

1. **MongoDB (`127.0.0.1:27017` or Atlas M0):** Stores persistent accounts, projects, media metadata, storyboard drafts, AI request history, and job logs.
2. **Python FastAPI Service (`127.0.0.1:8001`):** Started from `video-processor/` inside a Python virtual environment (`.venv`) using `uvicorn app.main:app --host 127.0.0.1 --port 8001`.
3. **Node.js Express + Vite Dev Server (`http://localhost:3000`):** Started from the repository root with `bun run dev` or `npm run dev` (`tsx server.ts`). Vite compiles and serves the React SPA through Express middleware on the same origin (`:3000`), so `/api/*` requests require no cross-origin proxy setup during local development.

**Environment Variable Loading Nuance:** Node.js automatically loads the root `.env` file via `import "dotenv/config"` in [`server.ts`](../server.ts). In contrast, [`video-processor/app/config.py`](../video-processor/app/config.py) reads `os.getenv(...)` directly without calling `python-dotenv`, so when launching `uvicorn` locally you must either export variables into the PowerShell session or pass `--env-file ..\.env` to Uvicorn (especially when setting `VIDEO_PROCESSOR_API_KEY`, `APP_ENV`, `PIPER_*`, or `WHISPER_*`).

---

## J. Optional Dependencies and Limitations

### 1. Optional Dependencies

| Dependency | Default State | Purpose When Enabled | Behavior When Omitted / Offline |
| :--- | :--- | :--- | :--- |
| **`MONGODB_URI`** | Optional in dev | Account auth, cross-session project/media metadata, storyboards, job logs | App remains usable via browser IndexedDB + `localStorage` |
| **`GEMINI_API_KEY`** | Optional | Editorial AI Assistant & AI Script/Storyboard Planner | Manual timeline editing, templates, and exports continue normally |
| **`REDIS_URL`** | Optional | BullMQ background worker (`videoQueue.ts`) for async `"metadata"` jobs | Express runs operations synchronously through FastAPI without Redis |
| **`PEXELS_API_KEY`** (`STOCK_MEDIA_PROVIDER=pexels`) | Optional | Free stock photo/video search & server-proxied import | Local upload and generated slide backgrounds still work |
| **`Piper` / `eSpeak NG` / `Windows SAPI`** | Optional (`TTS_PROVIDER=auto`) | Offline narration audio generation in English, Hindi, and Bengali | Windows builds can fall back to `Windows SAPI`; otherwise voiceover generation reports unavailable |
| **`faster-whisper` cached model** | Optional (`WHISPER_LOCAL_FILES_ONLY=true`) | Audio-transcribed SRT/VTT subtitles & word-level storyboard captions | Script-timed storyboard captions remain available (`Script Captions Ready`) |
| **`VIDEO_GEN_PROVIDER_URL`** | Disabled (`""`) | External generative text-to-video endpoint (`/api/ai/generate-video`) | Disabled (`Free Mode`); AI workflows compose storyboards deterministically via FFmpeg |

### 2. Known Architectural Limitations

- **Browser-Local Media Binary Storage:** Because source videos, images, and audio Blobs live in browser IndexedDB (`ai_studio_local_media_db`) rather than cloud object storage, signing into the same MongoDB account from a *different* browser or device restores project timelines and metadata (`MediaAsset` titles/IDs), but cannot fetch the raw binary files from the original browser's IndexedDB.
- **CPU-Bound Media Processing:** Both FFmpeg exports and CPU `faster-whisper` transcription run synchronously in bounded local worker pools (`MAX_CONCURRENT_EXPORTS=2`, `CAPTIONS_MAX_CONCURRENT_JOBS=1`, `TTS_MAX_CONCURRENT_JOBS=1`). Simultaneous heavy exports wait briefly on semaphores or return `429` if busy.
- **Dual Job Models (`VideoJob` vs `ExportJob`):** Active FFmpeg MP4 rendering, progress polling, and job history run through `/api/video/*` and `VideoJobModel`. The legacy `/api/exports` (`ExportJobModel`) endpoints persist export specification records with `"integration_required"` placeholder status for external cloud render worker compatibility rather than executing FFmpeg directly.
- **Partial BullMQ Queue Scope:** `server/queues/videoQueue.ts` currently executes only `"metadata"` operations asynchronously when Redis is configured; other operations (`export_mp4`, `trim`, `merge`, `subtitles`, `tts`, `captions`) stream directly through Express to FastAPI.
- **Loopback Network Assumption for FastAPI:** FastAPI's `/health` endpoint is unauthenticated (`GET /health`) for local monitoring and orchestration probes, and FastAPI trusts `X-Processor-Key` over plain HTTP on `127.0.0.1:8001`. It must stay bound to loopback or an isolated private container/network behind Express—never exposed directly to the public internet.
- **Feature Boundaries:** `Image Animation` in the AI Generator is marked **`Soon`** and not yet backed by an active model; offline `faster-whisper` requires the chosen model (`small` by default) to be pre-cached locally when `WHISPER_LOCAL_FILES_ONLY=true`.
