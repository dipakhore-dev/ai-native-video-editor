# Phase 6.1 — Deployment Architecture Audit

> **Audit Scope & Execution Mode:** `AUDIT ONLY` — zero source files, dependencies, `.env*` files, or deployment configurations were modified during this audit. All codebase findings below are verified against repository files in `/app/applet` (`D:\ai-native-video-editor`). External cloud provider quotas, live Windows host hardware behavior, live MongoDB Atlas cluster settings, and end-to-end production browser behavior outside this Linux sandbox are explicitly marked **`NOT VERIFIED`**.

---

## 1. Existing Architecture Diagram

```text
+----------------------------------------------------------------------------------+
| BROWSER CLIENT (React 19 + TypeScript + Vite 8 + Tailwind CSS v4)                |
|  - Route shell & lazy-loaded studio pages (src/App.tsx, src/pages/*)             |
|  - Relative /api/* requests with credentials: "include" & X-Requested-With       |
|  - Browser IndexedDB (ai_studio_local_media_db + 5-file / 150 MB MP4 cache)      |
|  - localStorage project & storyboard draft mirror                                |
+----------------------------------------------------------------------------------+
          | HTTPS or HTTP (same-origin /, /api/*; Port 3000 default)
          | Auth: HttpOnly JWT cookie (ai_studio_token) + CSRF Origin/Sec-Fetch-Site
          v
+----------------------------------------------------------------------------------+
| NODE.JS / EXPRESS GATEWAY (server.ts, server/*)                                  |
|  - Dev: Vite middlewareMode (tsx server.ts) | Prod: express.static("dist") + SPA |
|  - Security: CSP, CORS allowlist, CSRF guard, Mongo $-key sanitizer, rate limits |
|  - Multer temp disk staging: os.tmpdir()/ai-studio-express-uploads (<=500 MB)    |
|  - In-memory state: activeExportRegistry, activeExportSlots, rate-limit buckets  |
|  - Optional Redis/BullMQ worker (server/queues/videoQueue.ts, metadata only)     |
+----------------------------------------------------------------------------------+
     |                         |                              |
     | Mongoose (5s timeout)   | HTTPS (@google/genai / REST) | Synchronous HTTP
     |                         |                              | + X-Processor-Key
     v                         v                              v
+-----------------------+  +-----------------------+  +----------------------------+
| MONGODB               |  | EXTERNAL FREE-TIER    |  | PYTHON FASTAPI MICROSERVICE|
|  - Local Community OR |  | APIs (Server-Proxied) |  | (video-processor/, :8001)  |
|    MongoDB Atlas M0   |  |  - Gemini API         |  |  - FFmpeg & FFprobe (CPU   |
|  - 7 Mongoose models  |  |    (GEMINI_API_KEY)   |  |    libx264 / optional HW)  |
|  - Metadata/specs ONLY|  |  - Optional Pexels    |  |  - faster-whisper (int8)   |
|    (no binary blobs)  |  |    (PEXELS_API_KEY)   |  |  - TTS: eSpeak NG / Piper  |
+-----------------------+  +-----------------------+  |    / Windows SAPI5         |
                                                      |  - InMemoryJobStore +      |
                                                      |    TEMP_DIR workspace      |
                                                      +----------------------------+
```

---

## 2. Current Deployment Readiness

| Deployment Model | Current Status | Summary Assessment |
| --- | --- | --- |
| **Local Windows CPU-First (`npm run dev` + Uvicorn `.venv`)** | **Ready** | Works as designed on `http://localhost:3000` and `http://127.0.0.1:8001` with ₹0 cost, Vite middleware serving `/src/assets/...` directly, `SameSite=Lax` HTTP cookies, and local FFmpeg/Whisper/TTS. |
| **Single-Host Production (`npm run build` + `npm start` on localhost/VPS)** | **Partially Ready (Blocked by Frontend Asset Paths)** | Express serves `dist/` and handles SPA fallback, health checks, graceful shutdown, and production env validation; however, 5 `<img src="/src/assets/images/...">` string URLs break in `vite build` output (`dist/`). |
| **Containerized Python Processor (`video-processor/Dockerfile`)** | **Partially Ready (Gaps for TTS, Whisper, Fonts)** | Builds Python 3.11 + `ffmpeg` on port `8080`, but omits `espeak-ng`, `piper`, pre-cached `faster-whisper` models (while defaulting `WHISPER_LOCAL_FILES_ONLY=true`), and Unicode/Bengali/Devanagari fonts. |
| **Split-Origin Cloud Deployment (Static Frontend CDN + Separate Express API)** | **Blocked** | Hardcoded relative `/api/...` paths (no `VITE_API_BASE_URL`), `csrfProtectionMiddleware` rejecting `Sec-Fetch-Site: cross-site`, and third-party cookie restrictions block cross-origin usage. |
| **Free Serverless / Ephemeral PaaS Hosting for Video Processing** | **Incompatible Without Major Re-Architecture** | Synchronous 360s exports, 500 MB multipart uploads, local FFmpeg/Whisper RAM footprint, and in-memory job tracking exceed typical free serverless/PaaS request timeouts, body limits, and 512 MB RAM caps. |
| **Multi-Instance Horizontal Scaling** | **Out of Scope / Incompatible** | In-memory `activeExportRegistry`, `activeExportSlots`, `createRateLimiter` buckets, and Python `InMemoryJobStore` require single-process affinity per service unless backed by shared Redis/storage. |

**Environment Verification Boundary (`NOT VERIFIED` in Linux Sandbox):**
- Live Windows 10/11 PowerShell execution (`npm start`, `pyttsx3` SAPI5, `Nirmala UI` font detection, hardware QSV probe on Intel UHD).
- Live MongoDB Atlas M0 network connectivity, TLS handshake, and IP access-list behavior.
- Live cloud provider container runtime quotas, reverse proxy timeouts, and Chrome/Safari cross-origin cookie behavior.

---

## 3. Frontend Audit

- **Framework & Build Setup (`package.json`, `vite.config.ts`, `src/App.tsx`)**:
  - React 19 SPA compiled with TypeScript 7 (`tsc --noEmit`), Vite 8, and `@tailwindcss/vite` v4.
  - Secondary workspace pages (`DashboardPage`, `EditorPage`, `AiGeneratorPage`, `MediaLibraryPage`, `ProjectsPage`, `ExportsPage`, `AuthPage`, `SettingsPage`) are code-split via `React.lazy` inside `<Suspense>` and wrapped in `<ErrorBoundary>` (`src/App.tsx`).
  - Unused dependency candidate noted in `package.json`: `motion` (`^12.23.24`) has no active imports across the codebase (`NOT VERIFIED` removal impact on lockfile until `npm install` runs on target machine).
- **Critical Production Build Defect — Unbundled `/src/assets/images/...` String Paths**:
  - Five UI image references use literal root-relative source paths instead of ES imports or `public/` static assets:
    - `src/pages/LandingPage.tsx:124` (`/src/assets/images/hero_editing_suite_1794647536161.jpg`)
    - `src/pages/LandingPage.tsx:156` (`/src/assets/images/feature_cinema_frame_1794647536308.jpg`)
    - `src/pages/LandingPage.tsx:193` (`/src/assets/images/feature_cinema_lens_1794647537129.jpg`)
    - `src/pages/SettingsPage.tsx:138` (`/src/assets/images/avatar_director_1794647537537.jpg`)
    - `src/components/layout/StudioShell.tsx:200` (`/src/assets/images/avatar_director_1794647537537.jpg`)
  - Vite dev middleware (`server.ts:71-75`) serves `/src/assets/images/*` directly from source disk, masking the bug locally. In `vite build` (`dist/`), unimported string paths under `src/` are **not copied or hashed** into `dist/assets/`, causing `404` responses (returning `index.html` via Express's SPA catch-all `app.get("/{*path}", ...)` in production).
- **API Base URL Coupling (`src/services/api.ts`)**:
  - All `fetch()` and `XMLHttpRequest` calls target relative `/api/...` URLs (e.g., `/api/auth/me`, `/api/video/export-mp4`). Zero `import.meta.env.VITE_*` references exist across `src/`.
  - This enforces strict **same-origin hosting** (frontend and `/api` proxy/backend under one origin) unless `VITE_API_BASE_URL` or edge reverse-proxy rewrites are introduced.
- **SPA Routing & Startup Auth Hydration (`src/context/StudioContext.tsx`, `server.ts`)**:
  - Client routing uses `window.history.pushState` + `popstate` listeners. Production `server.ts:79-81` provides an Express catch-all `app.get("/{*path}", ...)` serving `dist/index.html`; standalone static hosts (Vercel/Netlify/Cloudflare Pages) would require an explicit `/* -> /index.html` rewrite rule.
  - Startup auth hydration fetches `/api/auth/me` with `credentials: "include"`, `cache: "no-store"`, and `X-Requested-With: AIStudioClient`; XHR export uploads also set `xhr.withCredentials = true`.
- **External Runtime Assets (`index.html`, `server/middleware/security.middleware.ts`)**:
  - `index.html:12-17` loads Google Fonts (`DM Sans`, `JetBrains Mono`, `Plus Jakarta Sans`, `Noto Sans Bengali`, `Noto Sans Devanagari`) over HTTPS, permitted by CSP `style-src`/`font-src`. Purely air-gapped local browsers fall back to system fonts without crashing.
- **Local-First Media & Storage Constraints (`src/utils/mediaStorage.ts`, `src/utils/exportHistoryStorage.ts`)**:
  - Binary video/image/audio files stay in browser IndexedDB (`ai_studio_local_media_db`); exported MP4 previews are capped at `5` files / `150 MB` in IndexedDB. Browser clearing or multi-device switching marks clips `needsRelink: true`.

---

## 4. Backend Audit

- **Server Entry & Dev/Prod Modes (`server.ts`, `package.json`)**:
  - `npm run dev` runs `tsx server.ts` (mounting Vite `middlewareMode`).
  - `npm run start` runs `NODE_ENV=production tsx server.ts`, serving static files from `dist/` and binding `0.0.0.0:${PORT}` (default `3000`). Note: `NODE_ENV=production ...` inline syntax in `package.json:9` works in POSIX shells/Linux containers, whereas **Windows PowerShell/CMD fails** on inline `NODE_ENV=production` assignment without `cross-env` or `$env:NODE_ENV="production"`.
  - **Hardcoded Trust Proxy (`server.ts:44`)**: `app.set("trust proxy", 1)` is unconditionally enabled regardless of environment (`TRUST_PROXY` env var documented in `docs/WINDOWS_LOCAL_SETUP.md` is not actually read in `server.ts` or `server/config/env.ts`). Behind exactly 1 reverse proxy this works properly; with `0` proxies on direct internet exposure, spoofable `X-Forwarded-For` / `X-Forwarded-Proto` headers become trusted; behind `>= 2` proxies (e.g., Cloudflare + Render/Nginx), `req.ip` / rate-limiting extracts the proxy IP rather than the client IP.
- **Startup Env Validation (`server/config/env.ts:322-420`)**:
  - Production mode (`NODE_ENV=production`) fails closed if `JWT_SECRET` is unset/placeholder/`< 16` chars, or if `VIDEO_PROCESSOR_URL` is configured with `VIDEO_PROCESSOR_API_KEY < 16` chars.
  - Minor documentation drift: `README.md` / `.env.example` recommend `32+` characters while `env.ts:294` enforces `>= 16` characters.
  - `MONGODB_URI` is **not** strictly required by `validateStartupEnv` even in `production`; `connectDatabase()` (`server/config/database.ts:26-54`) uses `serverSelectionTimeoutMS: 5000` and logs a warning on failure, leaving `/api/auth/*`, `/api/projects/*`, `/api/media/*`, and `/api/video/*` returning `503` via `requireAuth` (`server/middleware/auth.middleware.ts:89-95`) or `501` via `requireDatabase`. Note `/api/health/ready` (`server/routes/index.ts:55-69`) correctly returns `503` when `MONGODB_URI` is configured but disconnected.
- **Authentication & Cookie Behavior (`server/middleware/auth.middleware.ts`)**:
  - `isHttpsRequest(req)` checks `req.secure`, `X-Forwarded-Proto`, `Origin`, or `Referer` (`https://`).
  - `getAuthCookieOptions(req)` returns:
    - Over HTTPS: `{ httpOnly: true, sameSite: "none", secure: true, partitioned: true, path: "/" }`
    - Over HTTP (local `localhost:3000`): `{ httpOnly: true, sameSite: "lax", secure: false, path: "/" }`
  - `clearAuthCookie` passes matching `getAuthCookieOptions(req)`, avoiding Chrome cookie-attribute mismatch bugs on logout.
  - Auth responses (`register`, `login`, `logout`, `me`) apply `Cache-Control: no-store, no-cache, must-revalidate, private` (`server/controllers/auth.controller.ts:15-18`).
- **CORS, CSRF, CSP & Sanitization (`server/middleware/security.middleware.ts`)**:
  - `corsAllowlistMiddleware` checks `CORS_ALLOWED_ORIGINS`, `APP_URL`, `CLIENT_ORIGIN`, or same-host `Host`/`X-Forwarded-Host`, and exposes export/stock/TTS/captions response headers.
  - **Split-Origin Blocker (`security.middleware.ts:229-235`)**: `isCsrfRequestAllowed` explicitly rejects **all** mutating HTTP requests (`POST`, `PUT`, `PATCH`, `DELETE`) when `req.headers["sec-fetch-site"] === "cross-site"`, even if the origin is present in `CORS_ALLOWED_ORIGINS`. Modern Chromium/Firefox/Safari send `Sec-Fetch-Site: cross-site` whenever frontend domain `A` calls backend domain `B` on a different eTLD+1.
  - Rate limiting (`server/middleware/rateLimit.middleware.ts`) stores buckets in an in-memory `Map` (capped at `5000` entries), resetting on process restart and unshared across replicas.
- **File Uploads, Processing Proxy & Concurrency (`server/routes/videoProcessing.routes.ts`, `server/services/videoProcessor.service.ts`)**:
  - Multer writes up to `24` files (up to `VIDEO_UPLOAD_MAX_MB=500` MB each) to `os.tmpdir()/ai-studio-express-uploads`, validated by extension, MIME, and 64-byte magic-byte signatures (`server/utils/fileMagic.ts`).
  - Export uploads stream from Express temp files to Python FastAPI via `Readable.toWeb` multipart streaming (`videoProcessor.service.ts`).
  - Concurrency control (`acquireExportSlot` max `2` global / `1` per user) and job cancellation (`activeExportRegistry`, `preCancelledExports`) live in **Node.js process memory**.
  - On startup, `reconcileOrphanedVideoJobsOnStartup()` transitions stuck MongoDB `VideoJob` docs from prior crashes; every 15 minutes and on `SIGINT`/`SIGTERM`, stale temp uploads are cleaned.
  - Request timeout ceiling for synchronous MP4 exports is `VIDEO_EXPORT_TIMEOUT_MS=360_000` (6 minutes).
- **Observability & Error Handling**:
  - Exposes `/api/health`, `/api/health/live`, `/api/health/ready`, and `/api/integrations/status` (note: `/api/integrations/status` performs unauthenticated outbound health/status calls to Python processor on each call; see Security Audit).
  - `sanitizeErrorMessage` and `sendSanitizedControllerError` redact `mongodb(+srv)://`, `redis(s)://`, HTTP URLs, and Windows/POSIX paths before returning JSON errors.

---

## 5. Python Processor Audit

- **Runtime & Configuration (`video-processor/app/config.py`, `video-processor/app/main.py`)**:
  - FastAPI (`0.2.0`) run under Uvicorn. `config.py:68` reads `PORT` before `VIDEO_PROCESSOR_PORT` (default `8001`); `Dockerfile` sets `PORT=8080`, whereas `video-processor/.env.example` sets `VIDEO_PROCESSOR_PORT=8001` and `docs/WINDOWS_LOCAL_SETUP.md` snippet uses `PORT="8001"`.
  - Default bind host in `config.py:87` is `127.0.0.1` (`VIDEO_PROCESSOR_HOST`), while `Dockerfile` overrides bind host via CLI `--host 0.0.0.0`.
  - **Temp Directory Default (`config.py:92`)**: `temp_dir` defaults to `Path(os.getenv("TEMP_DIR", "/tmp/ai-studio-video-processor"))`. On Linux containers `/tmp/...` is valid; on Windows without `TEMP_DIR` overridden, `/tmp/...` maps to `<current-drive>:\tmp\ai-studio-video-processor` rather than `tempfile.gettempdir()`.
  - **Single-Worker Coupling (`job_store.py`, `main.py`, `whisper_service.py`, `tts_service.py`)**: Job state (`InMemoryJobStore`), cooperative cancellation events, subprocess `Popen` handles, and concurrency semaphores (`MAX_CONCURRENT_EXPORTS=2`, `TTS_MAX_CONCURRENT_JOBS=1`, `CAPTIONS_MAX_CONCURRENT_JOBS=1`) live strictly in process memory. Running `uvicorn --workers > 1` or scaling multiple container replicas breaks `/jobs/{id}` polling and `/jobs/{id}/cancel`.
- **FFmpeg / FFprobe & Hardware Encoding (`video-processor/app/services/ffmpeg_service.py`)**:
  - Discovers `ffmpeg`/`ffprobe` binaries via `shutil.which` / configured `FFMPEG_BIN` / `FFPROBE_BIN`.
  - Probes hardware H.264 encoders (`h264_nvenc`, `h264_qsv`, `h264_amf`) with a 5-second cached test encode and automatically falls back to CPU `libx264` (`veryfast`/`ultrafast`/`medium` presets by export profile: `fast_preview` 720p, `balanced` 1080p, `high_quality` 1080p).
  - Enforces `-protocol_whitelist file,pipe`, `MAX_SHORT_VIDEO_SEC=300`, `FFMPEG_TIMEOUT_SEC=300`, `MAX_TEMP_STORAGE_MB=2048`, and cross-platform child-tree termination (`taskkill /F /T` on Windows, `os.killpg` on POSIX).
- **Whisper Captions & TTS Readiness Gaps (`Dockerfile`, `whisper_service.py`, `tts_providers/`)**:
  - `video-processor/Dockerfile` installs **only** `ffmpeg` + `requirements.txt` (`fastapi`, `uvicorn`, `python-multipart`, `pydantic`, `faster-whisper`, `pytest`/`httpx` etc.).
  - **Missing Container Dependencies**:
    1. `WHISPER_LOCAL_FILES_ONLY` defaults to `true` (`config.py:78`), yet `Dockerfile` does **not** pre-download/bake `Systran/faster-whisper-small` (`~244–500 MB` footprint on disk/RAM), causing `/api/v1/captions/status` and audio captioning in a fresh container to report `localModelReady: false` unless mounted via persistent volume or flipped to `false` (which triggers multi-hundred-MB Hugging Face downloads at first request).
    2. `Dockerfile` does **not** install `espeak-ng` (`apt-get`) or `piper` binary + `.onnx` models, and `tts_windows_sapi_enabled` defaults `False` on Linux (`os.name == "nt"` guard in `windows_sapi.py:60`), leaving container TTS completely unavailable (`available=false`).
    3. `Dockerfile` omits Linux Indic/UTF-8 font packages (e.g., `fonts-noto-core`, `fonts-noto-extra` / Bengali & Devanagari fonts) needed by `libass`/`fc-list` (`ffmpeg_service.py:3756-3780`), causing subtitle/overlay glyph fallback failures (`[]` boxes) for Hindi/Bengali burn-in on Linux containers.
- **Zero-Redis Feasibility**:
  - Express + Python FastAPI communicate synchronously over HTTP using bounded queues/semaphores; Redis is not needed for local or single-instance deployments.

---

## 6. Database and Storage Audit

- **MongoDB / Mongoose Schema Footprint (`server/models/*.ts`)**:
  - 7 collections: `User`, `Project`, `MediaAsset`, `StoryboardDraft`, `AiEditRequest`, `VideoJob`, `ExportJob`.
  - Free **MongoDB Atlas M0** (`512 MB` storage limit, shared cluster, no paid billing) fits comfortably because projects, timelines, storyboard drafts, and job records are lightweight JSON documents (`~KB` scale per project/job).
  - Note: `server/models/VideoJob.ts` and `ExportJob.ts` grow unbounded over long usage unless periodic user pruning or TTL cleanup is added; `Project` JSON cap is bounded at Express `express.json({ limit: "2mb" })`.
  - Known dependency caveat (carried from Phase 5.5.10 audit): `package.json` pins `mongoose@^9.12.1` (upstream advisories `GHSA-25v4-hrwm-qj9f` and `GHSA-xfcm-rmv3-crmq` patched in `>= 9.12.2`, mitigated at Express boundary by `sanitizeRequestInputMiddleware`).
- **Media Binary Storage Model (`MediaAsset.ts`, `src/utils/mediaStorage.ts`)**:
  - `MediaAsset` only persists metadata (`storageProvider: "local_browser"`, `storageKey`, dimensions, duration, attribution) in MongoDB.
  - All source video/audio/image binaries live inside **browser IndexedDB**; there is **no** S3/GCS bucket or server-side media library (`objectStorage.connected: false` in `/api/integrations/status`).
  - Trade-off: ₹0 server storage cost and zero persistent cloud bucket lock-in, but assets are non-portable across browsers/devices without manual file relinking (`needsRelink: true`).
- **Server Ephemeral Disk & Concurrency**:
  - Express temp staging (`EXPRESS_UPLOAD_TEMP_DIR`, up to `500 MB`/file x `24` files) + Python workspace (`TEMP_DIR`, quota `MAX_TEMP_STORAGE_MB=2048` MB) require sufficient writable `/tmp` or local SSD space (e.g., `>= 2.5–4 GB` headroom under concurrent 1080p exports).
  - Containerized free tiers often limit ephemeral `/tmp` or container writable layer to `512 MB–2 GB` (which may fail mid-export on multi-clip 1080p timelines) and wipe disk across restarts.

---

## 7. Security Audit

| Control Area | Implementation Status | Deployment Risks & Observations |
| --- | --- | --- |
| **JWT Signing & Storage** | Strong (`HS256` signed, `HttpOnly` cookie, ObjectId `sub` validation, `bcrypt` passwords) | `validateStartupEnv` allows 16-char `JWT_SECRET` in `production` (docs specify 32+). Unset `MONGODB_URI` degrades auth routes cleanly to `503`. |
| **Cookie Attributes (`SameSite`, `Secure`, `Partitioned`)** | Well-tuned for same-origin HTTP & HTTPS/iframe | HTTPS requests emit `SameSite=None; Secure; Partitioned` (CHIPS). Cross-domain deployments still face browser third-party cookie rejection (e.g., Safari ITP) unless frontend & API share an origin or eTLD+1 subdomain. |
| **CSRF Protection** | Enforced on `POST`/`PUT`/`PATCH`/`DELETE` (`csrfProtectionMiddleware`) | **Blocker for split-origin cloud deployment:** rejects `Sec-Fetch-Site: cross-site` unconditionally (`security.middleware.ts:233`). Works as designed only in same-origin or same-site (`localhost` / `app.example.com` + `api.example.com`) setups. |
| **CORS Allowlist** | Strict origin allowlist (`CORS_ALLOWED_ORIGINS`, `APP_URL`, `CLIENT_ORIGIN`) | Production allows same-host requests and explicitly listed origins; `corsAllowlistMiddleware` must be populated accurately behind proxies. |
| **Reverse Proxy Spoofing (`trust proxy`)** | Hardcoded `app.set("trust proxy", 1)` (`server.ts:44`) | If exposed directly on Windows/LAN without a proxy, client-supplied `X-Forwarded-For` can spoof rate-limit buckets and `X-Forwarded-Proto: https` can force `Secure` cookies over plain HTTP (breaking local HTTP auth!). Behind 2 proxies (`Cloudflare -> Nginx -> Node`), `trust proxy = 1` misidentifies client IP. |
| **Inter-Service Auth (`X-Processor-Key`)** | Constant-time `hmac.compare_digest` in Python (`main.py`, `tts.py`, `captions.py`) | Production fail-closed in both Express and Python (`>= 16` chars). Over public/unencrypted links between separate hosts, plain HTTP would expose the key and media streams unless wrapped in HTTPS/TLS or private VPN/tunnel. |
| **Upload & Input Validation** | Strong (Multer MIME+ext, 64B magic bytes on both Node & Python, `$`/proto-key stripping, `resolve_within_base`, FFmpeg `-protocol_whitelist file,pipe`) | Robust defense against path traversal, SSRF in FFmpeg concat, and NoSQL operator injection. |
| **Endpoint Exposure (`/api/integrations/status`)** | Unauthenticated `GET` endpoint (`server/routes/index.ts:71`) | Triggers 3 outbound calls to Python processor per request and reveals active service names/providers without rate limiting. Low risk locally, moderate reconnaissance/amplification risk on public internet. |
| **Error Redaction** | Strong (`sanitizeErrorMessage`, `sendSanitizedControllerError`, Python `sanitize_error_text`) | Masks Mongo/Redis URIs, internal URLs, and Windows/POSIX paths from client JSON responses. |
| **MongoDB Atlas Security** | `NOT VERIFIED` (external config) | Requires TLS connection string (`mongodb+srv://`), least-privilege DB user, and scoped IP allowlist (free PaaS dynamic egress IPs often force `0.0.0.0/0` allowlisting, reducing network isolation). |

---

## 8. Free Deployment Options Comparison

> **Free-Tier Policy Note:** External cloud hosting platforms frequently change free-tier limits, sleep policies, egress caps, and verification requirements (e.g., card-on-file verification). Specific third-party runtime ceilings below reflect known architectural mismatches with this codebase rather than guaranteed permanent provider SLAs (`NOT VERIFIED` live vendor pricing/quotas).

| Option | Architecture | Monthly Cost | FFmpeg / Whisper / TTS Feasibility | Auth Cookie & CSRF Behavior | 500 MB Upload & 360s Export Practicality | Key Verdict |
| --- | --- | --- | --- | --- | --- | --- |
| **A: Full Local Windows Execution (Recommended ₹0 Baseline)** | Browser (`localhost:3000`) -> Local Express (`:3000`) -> Local Python FastAPI (`127.0.0.1:8001`) + MongoDB Atlas M0 / local Mongo + Gemini free tier | **₹0** | **Full:** Native Windows FFmpeg/FFprobe, optional Intel QSV/CPU `libx264`, pre-cached `faster-whisper` `small` (`int8`), `eSpeak NG`, `Piper`, `Windows SAPI5`, `Nirmala UI` | **Seamless:** Same-origin HTTP `SameSite=Lax`, CSRF same-origin passes cleanly | **Practical:** Zero internet upload bottleneck (`127.0.0.1` loopback), `6-min` timeout works locally, full SSD temp space | **Best ₹0 workflow; zero compromises** |
| **B: Free Static Frontend Host + Separate Express Host** | Vercel / Netlify / Cloudflare Pages (frontend) + Free PaaS Express | **₹0** (conditional on host account rules) | Depends on backend/processor tier (see C/D) | **BROKEN currently:** No `VITE_API_BASE_URL`, `csrfProtectionMiddleware` blocks `Sec-Fetch-Site: cross-site`, Safari ITP blocks cross-domain cookies unless reverse-proxied under 1 domain | **Fails on proxy layers:** Free CDN/serverless proxies typically enforce `100s` timeouts and `4.5 MB`–`100 MB` request body caps | **Not viable without API base URL, proxy rewrite, & CSRF refactor** |
| **C: Free-Tier Node.js Backend Hosting Only** | Node/Express in PaaS free tier (`512 MB` RAM, cold-sleep, ephemeral disk) | **₹0** (conditional; often sleeps after idle) | Cannot run FFmpeg itself; needs Option D or E for Python | **Broken if split-origin** unless Express also serves `dist/` (requires fixing `/src/assets/images/...` first) | **Unreliable:** Free PaaS HTTP proxies time out before 360s exports finish, spin down idle processes (wiping `activeExportRegistry`), and choke on 500 MB Express Multer disk staging | **Unsuitable for heavy 500 MB / 6-min video proxy** |
| **D: Free-Tier Python Video Processor Container** | `video-processor/Dockerfile` on free container PaaS (`~512 MB`–`1 GB` RAM, CPU throttled, ephemeral disk) | **₹0** (mostly unavailable without GPU/credit card or strict limits) | **Poor / Degraded:** 1080p `libx264` + `faster-whisper` (`small`) easily exceeds `512 MB`–`1 GB` RAM (OOM kill); Dockerfile currently lacks `espeak-ng`, `piper`, Whisper model cache, & Bengali/Hindi fonts | N/A (authenticated via `X-Processor-Key`, needs TLS between Express & Python) | **Fails:** Container timeouts, `512 MB` RAM OOM on 1080p xfade/Zoompan, small ephemeral `/tmp`, cold starts break 25–120s sync requests | **Not viable on ₹0 micro-containers** |
| **E: Hybrid Cloud Frontend/Backend + Local Windows Processor** | Public Express/Frontend (cloud) -> Reverse tunnel (e.g., Cloudflare Tunnel) -> Home Windows `video-processor` (`:8001`) | **₹0** (with free tunnel / local PC online) | **Full locally** when user's Windows PC is powered on and tunnel is running | **Works** if Express serves `dist/` on one HTTPS origin (`SameSite=None; Secure; Partitioned`), **failing** if Frontend/Backend are split | **Impractical & Fragile:** Every export double-transfers up to `500 MB` (Home Browser -> Cloud Express -> Back down tunnel to Home Python -> Render -> Up tunnel to Cloud Express -> Back to Browser), saturating asymmetric home upload bandwidth & hitting cloud request timeouts | **Technically possible for small clips via tunnel, poor UX for 500 MB video** |

---

## 9. Recommended Deployment Architecture

### Primary Recommended Architecture (₹0 Budget): **Hardened Local-First Execution (Option A — Windows Production Mode)**
For a **₹0 budget** targeting **Windows 10/11 (Intel Core i3-1115G4 / 8 GB RAM / Intel UHD)** without Redis, Cloud Run, GPUs, or paid cloud storage:
1. **Run the entire runtime locally on one origin (`http://localhost:3000`)** — either via `npm run dev` (development) or production build (`npm run build` + `NODE_ENV=production` start script once `/src/assets/images/*` and Windows start command are fixed in Phase 6.2).
2. **Keep Python FastAPI + FFmpeg + faster-whisper + eSpeak NG/Piper local (`http://127.0.0.1:8001`)** so large timeline media (`up to 500 MB`) never crosses public internet links, zero cloud RAM/timeout limits apply, and Intel QSV / CPU `libx264` + Windows fonts + SAPI5 work natively.
3. **Use Cloud Services Strictly for Lightweight Stateless/Metadata APIs**:
   - **MongoDB Atlas M0 (₹0)** or local MongoDB Community (`127.0.0.1:27017`) for user accounts, projects, storyboards, and job metadata.
   - **Gemini API Free Tier (₹0)** proxied through Express (`GEMINI_API_KEY` stays server-side).
   - **Optional Pexels Free API (₹0)** proxied through Express (`STOCK_MEDIA_PROVIDER=pexels`).

### Optional Secondary Topology (Only If Remote Browser Access Is Required Later)
If remote access over HTTPS is added in Phase 6.2+ while keeping cost at ₹0:
- Keep **Frontend + Express + Python Processor co-located on a single host** (either a self-hosted Windows/Linux machine exposed over a single HTTPS reverse proxy/tunnel, or a single free-tier-capable VM where `>= 2 GB` RAM + swap is available) so **Frontend and Express remain same-origin**, IndexedDB stays paired cleanly with the backend, and Python communicates over `127.0.0.1` loopback. Avoid splitting static frontend CDN + separate backend host unless reverse-proxying `/api/*` through the frontend edge origin.

---

## 10. Identified Blockers

### Critical Blockers (`P0` — Breaks Production Builds or Multi-Host Deployments)
1. **Unbundled `/src/assets/images/...` Literal Paths (`src/pages/LandingPage.tsx`, `src/pages/SettingsPage.tsx`, `src/components/layout/StudioShell.tsx`)**: Production `vite build` (`dist/`) does not emit those 5 `.jpg` assets, causing broken images in `npm start` or any static host.
2. **Split-Origin CSRF Rejection (`server/middleware/security.middleware.ts:233`)**: `csrfProtectionMiddleware` rejects `Sec-Fetch-Site: cross-site` unconditionally, blocking all mutating API calls in any Option B/split-origin architecture even when `CORS_ALLOWED_ORIGINS` is configured.
3. **Hardcoded Relative `/api/...` Client Paths (`src/services/api.ts`)**: Frontend cannot address a separate backend domain (`VITE_API_BASE_URL` absent).
4. **Python Docker Container Incomplete Runtime (`video-processor/Dockerfile`, `config.py`)**: Container lacks `espeak-ng`, `piper`, pre-cached `faster-whisper` `small` model (while `WHISPER_LOCAL_FILES_ONLY=true`), and Hindi/Bengali Unicode fonts (`fonts-noto-*`), breaking TTS, audio captions, and multilingual subtitle burn-in in container deploys.

### High-Priority Blockers (`P1` — Security, Windows Ergonomics & Operational Reliability)
5. **Hardcoded `app.set("trust proxy", 1)` (`server.ts:44`)**: Ignores environment config (`TRUST_PROXY`), risking header spoofing (`X-Forwarded-For` / `X-Forwarded-Proto`) when exposed directly without a proxy, or mis-parsing client IPs behind multi-hop proxies.
6. **Windows-Incompatible `npm start` Script (`package.json:9`)**: `"start": "NODE_ENV=production tsx server.ts"` fails on native Windows PowerShell/CMD (`NODE_ENV` is not recognized as a cmdlet/command).
7. **Synchronous Long-Lived HTTP Export & Temp Disk Bottleneck (`videoProcessor.service.ts`, `main.py`)**: 500 MB uploads and up to 360s renders fail behind standard PaaS HTTP proxies (`100s` timeouts, `<=100 MB` upload caps, `512 MB` RAM OOM).
8. **Single-Process In-Memory State (`activeExportRegistry`, `createRateLimiter`, `InMemoryJobStore`)**: Prevents multi-worker Uvicorn (`--workers > 1`) and horizontal backend/worker scaling.

### Medium-Priority Gaps (`P2`)
9. **Unauthenticated `/api/integrations/status` Fan-Out (`server/routes/index.ts:71`)**: Publicly triggers 3 Python processor probes without rate limiting.
10. **Windows `TEMP_DIR` Default (`video-processor/app/config.py:92`)**: Uses POSIX `/tmp/ai-studio-video-processor` default instead of `tempfile.gettempdir()`.
11. **Env Validation & Dependency Drift**: `validateStartupEnv` checks `>= 16` chars for `JWT_SECRET` while docs specify `32+`; `mongoose@9.12.1` has 2 patched upstream advisories in `>= 9.12.2`; `motion` package is unused in `package.json`.

---

## 11. Required Changes for Phase 6.2 Onwards

*(Plan for user review — **do not implement until Phase 6.1 audit is approved**.)*

1. **Phase 6.2 — Production Packaging & Local Windows Hardening (₹0 Core)**:
   - Replace literal `/src/assets/images/...` strings in `LandingPage.tsx`, `SettingsPage.tsx`, and `StudioShell.tsx` with ES static `import` statements (or move to `public/images/`) and verify `vite build` output in `dist/assets/`.
   - Make `npm start` cross-platform on Windows & Linux (e.g., tiny Node runner script or `cross-env`) so local production testing works cleanly in Windows PowerShell (`npm run build && npm start`).
   - Make `trust proxy` configurable via explicit `TRUST_PROXY` env var (`false` default for direct local execution; `1`/`2` or `true` behind reverse proxies) and sync `env.ts` + `.env.example` + docs.
   - Normalize Python `config.py` `temp_dir` default using `tempfile.gettempdir()` when `TEMP_DIR` is unset, and align `.env.example` port documentation (`PORT` vs `VIDEO_PROCESSOR_PORT`).
   - Add a `vite` build smoke check confirming all referenced static assets resolve cleanly inside `dist/`.

2. **Phase 6.3 — Security & Container Parity Cleanup**:
   - Upgrade `mongoose` to `^9.12.2` and prune unused `motion` dependency (after lockfile verification).
   - Gate or rate-limit `/api/integrations/status` (or return minimal public readiness vs detailed diagnostics behind auth).
   - Update `video-processor/Dockerfile` (or add a documented profile) to install `espeak-ng` and Indic/UTF-8 fonts (`fonts-noto-core`, `fonts-noto-extra`), plus optional build arg to pre-cache `faster-whisper` `small` model when building container images.
   - Document same-origin reverse-proxy rewrite patterns (Nginx / Caddy / Cloudflare Tunnel) before ever considering split-origin frontend/backend hosting; only introduce `VITE_API_BASE_URL` + CSRF token/origin rules if split-origin hosting is explicitly chosen later.

3. **Future Phase 7 Boundary (Explicitly Out of ₹0 Scope)**:
   - Async queue-first export jobs (upload -> job ID -> poll -> download URL), shared Redis state (`REDIS_URL`), and object storage (`S3`/`R2`/`GCS`) to decouple long exports from HTTP request timeouts and enable horizontal scaling.

---

## 12. Mandatory vs Optional Infrastructure

| Component | Classification | Free / ₹0 Option | Role & Necessity Notes |
| --- | --- | --- | --- |
| **React/Vite Frontend (`src/`)** | **Mandatory** | Built static `dist/` or Vite dev middleware | Core UI, 4-track timeline editor, IndexedDB media manager |
| **Node.js + Express Backend (`server.ts`, `server/`)** | **Mandatory** | Local Node.js v24+ | Auth, RBAC/ownership, Zod validation, Gemini/Pexels proxy, processor orchestration |
| **MongoDB Database** | **Mandatory** *(for Auth & Persistence)* | MongoDB Community (`127.0.0.1:27017`) or MongoDB Atlas M0 (`512 MB`) | Persists `User`, `Project`, `MediaAsset` metadata, `StoryboardDraft`, `VideoJob`, `ExportJob` *(app degrades to local session mode if omitted)* |
| **Python FastAPI + FFmpeg + FFprobe (`video-processor/`)** | **Mandatory** *(for Media Operations & Export)* | Local Python 3.11+ `.venv` + local FFmpeg binaries | Real MP4 export, trim, merge, `xfade`, Ken Burns, subtitle burn-in, FFprobe integrity checks |
| **faster-whisper (`cpu` / `int8`)** | **Mandatory** *(for Audio-Based Captions)* | Local open-source package + pre-cached `small` model | Automatic audio transcription; **Script-mode captions** still work without Whisper model cached |
| **Local TTS (`eSpeak NG` / `Windows SAPI5` / `Piper`)** | **Optional (Recommended)** | `eSpeak NG` CLI / built-in Windows `SAPI5` / local `Piper` ONNX | Offline voiceover generation (`en`/`hi`/`bn`); editor & manual audio uploads work without it |
| **Google Gemini API (`GEMINI_API_KEY`)** | **Optional (Required for AI Features)** | Gemini API free tier (`gemini-3.5-flash`) | Storyboard planner & AI Editorial Assistant; manual editing/export works without it |
| **Browser IndexedDB (`ai_studio_local_media_db`)** | **Mandatory** | Built into Chrome/Edge/Firefox | Stores source media blobs and up to `5` / `150 MB` exported MP4s at ₹0 server cost |
| **Pexels Stock Media (`PEXELS_API_KEY`)** | **Optional** | Pexels free API (`STOCK_MEDIA_PROVIDER=pexels`) | Free stock photo/video import inside storyboard scenes |
| **Redis + BullMQ (`REDIS_URL`)** | **Strictly Optional (Not Required)** | Local Redis (disabled when unset) | Only needed for async metadata queue / future Phase 7 multi-worker scaling |
| **S3 / GCS / Cloud Object Storage & CDN** | **Strictly Optional (Not Implemented / Not Required)** | None needed in ₹0 mode | Metadata schema reserves `"s3" \| "gcs"` enum values (`MediaAsset.ts:13`); no upload adapter exists yet |
| **GPU (`NVENC` / `QSV` / `AMF`) / Paid Video Gen (`VIDEO_GEN_PROVIDER_URL`) / Cloud Run** | **Strictly Optional (Not Required)** | Integrated Intel UHD QSV auto-detected if present; otherwise CPU `libx264` | Platform is explicitly engineered CPU-first at ₹0 cost |
