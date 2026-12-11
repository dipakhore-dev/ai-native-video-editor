# AI-Native Video Creation & Editing Platform 🎬

### AI-Powered Video Creation and Editing Workspace

An independently developed, student-built AI-assisted video creation and editing platform combining prompt/script-to-video storyboarding, multi-track timeline editing, local offline voiceovers and captions, visual effects, and FFmpeg MP4 export in a **local-first, ₹0 cloud-storage-cost** workspace.

### Repository & Project Links

- **GitHub Repository:** [`dipakhore-dev/ai-native-video-editor`](https://github.com/dipakhore-dev/ai-native-video-editor)
- **Verified Release Tag:** `v1.0.0` *(local single-host workspace; no public live demo deployed)*
- **Architecture Guide:** [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)
- **Windows Setup Guide:** [`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md)
- **Operations Runbook:** [`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md)

---

## Project Preview

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/01-main-dashboard.png" alt="Main Dashboard showing workspace project cards and readiness status" width="100%" />
      <br />
      <strong>Main Dashboard</strong> — Workspace overview, project cards, storage/integration readiness, and quick actions
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/02-ai-storyboard-generator.png" alt="AI Storyboard Generator showing prompt-to-video scenes, voiceover, and caption controls" width="100%" />
      <br />
      <strong>AI Storyboard Generator</strong> — Prompt/script-to-video scenes with voiceover and caption prep controls
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/03-captions-subtitles.png" alt="Captions & Subtitles panel showing cue timing, styling, and SRT/VTT controls" width="100%" />
      <br />
      <strong>Captions & Subtitles</strong> — Cue timing editor, subtitle styling options, and <code>.srt</code>/<code>.vtt</code> workflows
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/04-ai-assistant.png" alt="AI Assistant panel showing natural-language timeline edit plans" width="100%" />
      <br />
      <strong>AI Assistant</strong> — Natural-language timeline assistant with validated edit plans and previews
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/05-effects-transitions.png" alt="Effects & Transitions inspector showing filters, clip transitions, and motion keyframes" width="100%" />
      <br />
      <strong>Effects & Transitions</strong> — Visual filters, <code>xfade</code> transitions, and Ken Burns motion keyframes
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/06-video-export.png" alt="Video Export modal showing MP4 quality profiles and encoding progress" width="100%" />
      <br />
      <strong>Video Export</strong> — MP4 export profiles, live FFmpeg/FFprobe progress tracking, and output controls
    </td>
  </tr>
</table>

---

## Key Features

### AI Video Creation
- **Prompt-to-Video & Script-to-Video Storyboards:** Server-side Gemini (`@google/genai`) integration generates structured multi-scene storyboards (`16:9`, `9:16`, `1:1`) with duration estimates, narration scripts, and visual prompts.
- **AI Editorial Assistant:** Natural-language timeline assistant returning Zod-validated edit plans (`AiEditPlan`) with explicit confirmation previews before applying destructive operations.
- **Storyboard Media Matching:** Browser IndexedDB media storage (`ai_studio_local_media_db`), PNG text-slide generation (`English`, `Hindi`, `Bengali`), and optional SSRF-guarded Pexels stock photo/video search (`STOCK_MEDIA_PROVIDER=pexels`).

### Video Editing
- **Multitrack Timeline (`T1`, `V2`, `V1`, `A1`):** Dedicated tracks for text overlays (`T1`), picture-in-picture/overlay media (`V2`), primary video/image clips (`V1`), and audio/voiceover (`A1`).
- **Precision Timeline Controls:** Clip trimming, splitting, snapping, reordering, track mute/lock, gap closing, zoom, and Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`).
- **Decoupled Preview Playback:** `TimelinePlaybackClock` drives `60 Hz` canvas/video preview playback and Web Audio synchronization without forcing full timeline React re-renders.

### Captions and Voiceovers
- **Automatic Captions (`faster-whisper`):** Offline CPU `int8` speech-to-text caption generation alongside instant script-aligned captions.
- **Editable Subtitles & Export:** Per-cue text and timing editing, styling controls, `.srt`/`.vtt` export, and ASS subtitle burn-in during MP4 rendering.
- **Local Offline Voiceover (TTS):** Per-scene narration synthesized locally via `eSpeak NG`, optional `Piper` ONNX neural voices, or optional Windows `SAPI5` (`TTS_PROVIDER=auto`).

### Effects and Export
- **Visual Effects & Transitions:** Normalized brightness, contrast, saturation, blur, and grayscale presets plus `xfade` edge transitions across clips.
- **Ken Burns Camera Movement:** Border-safe zoom and pan keyframe motion applied to still images.
- **FFmpeg MP4 Export & FFprobe Verification:** Streams timeline media and `timelineSpec` through Express to Python FastAPI for rendering (`Fast Preview` 720p, `Balanced` 1080p, `High Quality` 1080p), FFprobe validation, cancellation, and bounded local export history caching (`5` files / `150 MB`).

### Security and User Experience
- **Authentication & Privacy Isolation:** Account-based access with `HttpOnly` JWT cookies, per-user database ownership checks, user-scoped browser export storage, and isolated backend export job tracking.
- **Responsive UI & Accessibility:** Mobile action menus (`<640px`), `1024px–1279px` workspace panel support, focus-trapped dialogs (`useDialogAccessibility`), semantic ARIA roles, Pointer Events, keyboard navigation, and `ConfirmDialog` safety gates.

---

## Technology Stack

| Category | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`, `motion`, IndexedDB, Web Audio API |
| **Backend API** | Node.js, Bun (`bun.lock`), Express 4 (`server.ts`, `tsx`), Zod, Multer, `cookie-parser`, `bcryptjs`, `jsonwebtoken` |
| **Database** | MongoDB, Mongoose (`9.13.2`) — stores accounts, projects, media metadata, storyboard drafts, and job records |
| **Video Processing** | Python 3.11+, FastAPI, Uvicorn, Pydantic |
| **AI Integration** | Google Gemini API (`@google/genai`, server-side), optional Pexels API (SSRF-validated proxy) |
| **Speech Recognition and TTS** | `faster-whisper` (CPU `int8`), local TTS (`eSpeak NG`, optional `Piper` ONNX, optional Windows `SAPI5`) |
| **Media Engine** | FFmpeg, FFprobe (`libx264` CPU fallback + hardware H.264 capability probing) |
| **Development Tools** | Git, GitHub, VS Code, Windows PowerShell |

> *Note: Redis + BullMQ (`ioredis`) queue hooks exist in the codebase as an optional integration and remain inactive by default when `REDIS_URL` is unset.*

---

## Architecture Overview

AI Studio separates UI editing, API/security orchestration, and CPU-heavy media rendering across three local application layers:

1. **React + TypeScript + Vite Frontend (`src/`):** Manages the multi-track timeline editor, AI storyboard UI, 60 Hz preview playback, and browser IndexedDB persistence for user-supplied media Blobs and cached MP4 exports.
2. **Express Backend & MongoDB (`server.ts`, `server/`, Port `3000`):** Serves the React SPA (`vite.middlewares` in development, `dist/` in production), enforces authentication/CSRF/CORS/validation, persists project and job metadata in MongoDB, calls Gemini and Pexels APIs server-side, and streams multipart media jobs to Python.
3. **Python FastAPI Media-Processing Service (`video-processor/`, `127.0.0.1:8001`):** Executes FFmpeg/FFprobe exports, `faster-whisper` transcription, and local TTS synthesis inside bounded concurrency semaphores with temporary-file cleanup.

### Component Communication
- The browser sends authenticated API requests and multipart export uploads to Express over same-origin `/api/*` routes.
- Express authenticates the user, validates payloads and uploaded media headers, translates per-user client export IDs into isolated server-generated UUIDs, and forwards processing requests to loopback FastAPI (`X-Processor-Key`).
- Raw user video, audio, and image binaries remain local to the user's browser IndexedDB and temporary local processing directories rather than paid cloud object storage.

See **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** for full Mermaid system diagrams, request flows, security boundaries, and subsystem details.

---

## Security Considerations

Implemented application-level security controls across the Express gateway, Python processor boundary, and browser storage:

- **Password Hashing:** `bcryptjs` password hashing for user accounts.
- **JWT Authentication:** `HS256`-enforced JWT tokens stored in `HttpOnly` cookies (`SameSite`/`Secure` aware for local HTTP vs. HTTPS proxy).
- **CSRF & CORS Protections:** Origin/allowlist CORS checks, custom-header / `Sec-Fetch-Site` CSRF protections, and restricted security headers.
- **Input Validation & Sanitization:** Zod schemas (Express), Pydantic validation (FastAPI), and recursive NoSQL `$`-operator and prototype-key sanitization (`__proto__`, `constructor`, `prototype`).
- **Rate Limiting:** Endpoint-specific rate limiters with `Retry-After` responses across auth, AI, media, and export routes.
- **Secure Upload Validation:** Multer file size/MIME/extension limits paired with server-side file magic-byte verification, SSRF-guarded external stock-media URL checks, and `X-Processor-Key` verification between Express and FastAPI.
- **Per-User Resource & Export Isolation:** Authenticated `req.userId` ownership checks on MongoDB queries, user-scoped browser IndexedDB/`localStorage` export records, composite `(userId, clientJobId)` backend export tracking, and server-generated `processorJobId` UUIDs sent to FastAPI.

*No independent external security certification or third-party penetration test is claimed.*

---

## Engineering Highlights

- **Local-First Media Processing:** Designed for zero cloud storage or cloud render fees by keeping raw media Blobs in IndexedDB and executing FFmpeg/Whisper/TTS locally on the host workstation.
- **Structured AI Output Validation:** Gemini storyboard outputs and editor `AiEditPlan` operations pass strict runtime validation and surface explicit confirmation dialogs before modifying timeline state.
- **Decoupled Timeline & Playback Sync:** `TimelinePlaybackClock` and bounded LRU media caches drive smooth 60 Hz preview playback and Web Audio synchronization independently of React tree re-renders.
- **Streaming FFmpeg Export Pipeline:** Streams multipart media files via `FileHandle` streams to Python FFmpeg, validates resulting MP4 containers with FFprobe, and supports race-free upload/render cancellation and temp-file cleanup.
- **Offline Captions & TTS:** Integrates `faster-whisper` and multi-provider local TTS (`eSpeak NG`, `Piper`, `Windows SAPI5`) with Indic font support (`Hindi`, `Bengali`, `English`).
- **Responsive UI & Accessibility:** Supports `<640px` mobile action drawers, `1024px–1279px` studio panels, Escape/focus-trapped modals, ARIA landmarks, and keyboard-operable timeline/canvas controls.
- **Cross-User Export Privacy Isolation:** Separates export history, MP4 caches, pre-cancellation tombstones, active export streams, and FastAPI job IDs per authenticated account to prevent shared-browser leaks or job-ID collisions.

---

## Project Scope

This is an independently developed **student portfolio project** built to apply full-stack software engineering, structured generative AI integration, and local media-processing pipelines in a realistic application.

AI-assisted coding tools were used alongside project planning, architecture design, implementation, cross-service integration, automated verification scripting, testing, and debugging.

### Development Status & Roadmap
- **Completed (`v1.0.0`):** Core multitrack studio, Gemini storyboard and editorial assistant, local TTS and `faster-whisper` captions, effects/transitions/Ken Burns keyframes, FFprobe-validated MP4 export, MongoDB/JWT authentication, cross-system security hardening, responsive/accessibility polish, and cross-user export isolation.
- **Portfolio & Interview Prep (Active):** Finalizing project screenshots, demonstration materials, and architecture walkthrough notes.
- **Post-`v1.0.0` Backlog (Not Implemented):** Public cloud deployment, distributed Redis/BullMQ worker + object storage architecture, and external generative video / Image Animation (`Soon`) integration.

---

## Developer

**Dipak Hore**  
Student Developer | Computer Science & Engineering (AI & ML)

- **GitHub:** [https://github.com/dipakhore-dev](https://github.com/dipakhore-dev)

---

## Repository and Usage Notice

This repository is published for educational, technical review, and portfolio evaluation so visitors, recruiters, and developers can inspect the architecture, implemented features, and engineering approach.

Unless explicit permission is granted by the author, please do not copy, redistribute, republish, or create derivative versions of this project's source code.

---

## Documentation and Local Setup

### Windows Local Setup & Quick Start (`D:\ai-native-video-editor`)

For complete Windows 10/11 prerequisites, PowerShell commands, Indic fonts (`Nirmala UI`), and offline `faster-whisper` caching, follow **[`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md)** and **[`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md)**.

1. **Prerequisites:** Node.js LTS, Bun, Python 3.11+, FFmpeg & FFprobe on `PATH`, MongoDB (local `127.0.0.1:27017` or free Atlas M0), and optional `eSpeak NG` for local voiceovers.
2. **Install dependencies:**
   ```powershell
   bun install
   cd video-processor
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. **Configure environment templates** *(never commit `.env` files)*:
   ```powershell
   Copy-Item .env.example .env
   Copy-Item video-processor\.env.example video-processor\.env
   ```
4. **Start both services in separate PowerShell terminals:**
   - **Terminal 1 — Express + Vite (`http://localhost:3000`):**
     ```powershell
     bun run dev
     ```
   - **Terminal 2 — Python FastAPI (`http://127.0.0.1:8001`):**
     ```powershell
     cd video-processor
     .\.venv\Scripts\Activate.ps1
     uvicorn app.main:app --host 127.0.0.1 --port 8001 --env-file .env --reload
     ```
5. **Production build & verification checks:**
   ```powershell
   npm run lint
   npm run build
   npm start
   ```

### Documentation Index

#### Architecture, Setup & Operations
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — End-to-end system architecture, Mermaid diagrams, frontend/backend/FastAPI/AI modules, security controls, and limitations
- [`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md) — Step-by-step Windows 10/11 PowerShell setup, Hindi/Bengali font notes, and offline Whisper setup
- [`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md) — Windows production startup, health endpoints, backups, recovery, and troubleshooting runbook

#### Backend & Media Subsystems
- [`docs/MERN_BACKEND.md`](docs/MERN_BACKEND.md) — Express, Mongoose schemas, auth cookies, and REST API guide
- [`docs/VIDEO_PROCESSING.md`](docs/VIDEO_PROCESSING.md) — Python FastAPI media microservice, FFmpeg/FFprobe endpoints, and security limits
- [`docs/FINAL_MP4_GENERATION.md`](docs/FINAL_MP4_GENERATION.md) — End-to-end timeline MP4 rendering, export profiles, progress polling, and FFprobe verification
- [`docs/STORYBOARD_MEDIA_INTEGRATION.md`](docs/STORYBOARD_MEDIA_INTEGRATION.md) — Storyboard visual media matching, Pexels proxy, and PNG slide generation
- [`docs/STORYBOARD_VOICEOVER_GENERATION.md`](docs/STORYBOARD_VOICEOVER_GENERATION.md) — Local offline TTS narration (`eSpeak NG` / `Piper` / `Windows SAPI`)
- [`docs/STORYBOARD_CAPTION_GENERATION.md`](docs/STORYBOARD_CAPTION_GENERATION.md) — Script timing and `faster-whisper` word-timestamp captions
- [`docs/STORYBOARD_TIMELINE_COMPOSITION.md`](docs/STORYBOARD_TIMELINE_COMPOSITION.md) — Deterministic storyboard-to-4-track timeline composer
- [`docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md`](docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md) — Normalized FX presets and `xfade` transition planning
- [`docs/AUTOMATIC_CAMERA_MOVEMENT.md`](docs/AUTOMATIC_CAMERA_MOVEMENT.md) — Border-safe Ken Burns keyframe animation on still images

#### Audits & Verification Records
- [`docs/PHASE_6_3_FINAL_PRODUCTION_READINESS_AUDIT.md`](docs/PHASE_6_3_FINAL_PRODUCTION_READINESS_AUDIT.md) — Final backend/infrastructure readiness audit (`READY WITH DOCUMENTED LIMITATIONS`)
- [`docs/PHASE_6_3_UI_UX_AUDIT.md`](docs/PHASE_6_3_UI_UX_AUDIT.md) — Responsive UI/UX, accessibility, interaction safety, and browser verification audit (`PASSED WITH MINOR LIMITATIONS`)
- [`docs/PHASE_6_1_DEPLOYMENT_ARCHITECTURE_AUDIT.md`](docs/PHASE_6_1_DEPLOYMENT_ARCHITECTURE_AUDIT.md) — Initial deployment architecture audit and blocker baseline
- [`docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md`](docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md) — Cross-system integration, backward compatibility, and security audit
- [`docs/PHASE_5_5_9_WORKFLOW_HARDENING.md`](docs/PHASE_5_5_9_WORKFLOW_HARDENING.md) — End-to-end pipeline state model and crash/refresh recovery notes
- [`walkthrough.md`](walkthrough.md) — Security hardening checklist and regression verification summary

---

## Known Limitations

- **Device-Local Media Blobs:** Source video, audio, and image binaries reside in browser IndexedDB rather than cloud buckets; signing into another browser or device syncs project timelines and metadata, but requires re-linking local media files.
- **Single-Host CPU Concurrency:** Heavy FFmpeg exports (`MAX_CONCURRENT_EXPORTS=2`), audio captions (`1`), and TTS synthesis (`1`) are CPU-bound and bounded sequentially for 8 GB RAM systems.
- **Unimplemented Generative Video Tabs:** `VIDEO_GEN_PROVIDER_URL` is disabled by default (`Free Mode`), and **Image Animation** in the AI Generator is marked **`Soon`**.
- **Local Hosting Only:** Designed for local single-host operation (`localhost:3000` + loopback `127.0.0.1:8001` behind Express); FastAPI should never be exposed directly to the public internet, and no public cloud deployment is provisioned.

---

## License & Rights Notice

No open-source license is currently granted for this repository.  
**All rights are reserved by the author (Dipak Hore).**
