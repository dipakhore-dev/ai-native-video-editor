# AI-Native Video Creation & Editing Platform (AI Studio)

**An independently developed student project exploring AI-powered video creation, multi-track editing, and local media automation.**

An AI-assisted video creation and editing application designed to help users create, customize, caption, voice over, and export videos through an integrated local-first editing workspace. The project brings together modern web development, backend engineering, database persistence, AI integrations, and local FFmpeg/Python video-processing tools at **zero cloud storage cost**—both to provide a usable video editor and to demonstrate practical full-stack engineering skills.

- **Repository:** [`https://github.com/dipakhore-dev/ai-native-video-editor`](https://github.com/dipakhore-dev/ai-native-video-editor)
- **Verified Release Tag:** `v1.0.0`

---

## Table of Contents

1. [About the Project & Purpose](#about-the-project--purpose)
2. [Key Features](#key-features)
3. [Technology Stack](#technology-stack)
4. [Architecture Overview](#architecture-overview)
5. [Application Screenshots (Planned — Phase 6.6)](#application-screenshots-planned--phase-66)
6. [Local Windows Setup & Quick Start](#local-windows-setup--quick-start)
7. [Documentation Index](#documentation-index)
8. [Who Can Use This Project?](#who-can-use-this-project)
9. [Project Status & Roadmap](#project-status--roadmap)
10. [Known Limitations](#known-limitations)
11. [Repository and Usage Notice](#repository-and-usage-notice)
12. [Developer](#developer)

---

## About the Project & Purpose

The **AI-Native Video Creation & Editing Platform** is an independently developed student project built as part of my learning, practical software development, experimentation, and portfolio showcase.

The application allows users to work on their own video projects, organize local or stock media, edit across multiple timeline tracks, apply visual effects and transitions, generate AI-assisted storyboards and editing plans, synthesize local offline voiceovers and captions, and export finished MP4 videos.

This project was developed to:

- Learn and apply full-stack software engineering across React, TypeScript, Express, MongoDB, and Python FastAPI.
- Explore practical, structured generative AI integration (`@google/genai`) alongside deterministic timeline tooling.
- Understand local CPU-first video-processing workflows using FFmpeg, FFprobe, and `faster-whisper`.
- Provide a real application where users can create and edit their own videos without paid cloud rendering or cloud storage subscriptions.
- Present a documented, security-hardened codebase for technical evaluation.

---

## Key Features

- **AI Storyboard Generation (`prompt-to-video` & `script-to-video`):** Uses server-side Gemini (`@google/genai`) to generate structured multi-scene storyboards (`16:9`, `9:16`, `1:1`) with duration estimates, narration scripts, visual prompts, and timeline-ready scene editing.
- **Multitrack Timeline (`T1`, `V2`, `V1`, `A1`):** Separate tracks for editable text overlays (`T1`), picture-in-picture/overlay media (`V2`), primary video/image sequences (`V1`), and voiceover/music (`A1`), with clip trim, split, snap, reorder, track mute/lock, gap closing, zoom, and Undo/Redo (`Ctrl+Z` / `Ctrl+Shift+Z`).
- **AI-Assisted Editorial Panel:** Natural-language timeline assistant in the editor returning Zod-validated edit plans (`AiEditPlan`) with explicit safety previews before applying destructive operations.
- **Media Management:** Local video, image, and audio files persist in browser IndexedDB (`ai_studio_local_media_db`) alongside PNG text-slide generation (`English`, `Hindi`, `Bengali`) and optional SSRF-guarded Pexels stock photo/video search (`STOCK_MEDIA_PROVIDER=pexels`).
- **Local Offline Voiceover (TTS):** Synthesizes per-scene narration locally via `eSpeak NG`, optional `Piper` ONNX neural voices, or optional Windows `SAPI5` (`TTS_PROVIDER=auto`).
- **Automatic Captions & Subtitles:** Generates instant script-aligned captions or offline speech-to-text captions via `faster-whisper` (`cpu` / `int8`), with per-cue editing, `.srt`/`.vtt` export, and ASS burn-in.
- **Video Effects, Transitions & Ken Burns Motion:** Normalized brightness/contrast/saturation/blur/grayscale filters, `xfade` edge transitions, and border-safe zoom/pan keyframes on still images.
- **Decoupled Real-Time Preview:** `TimelinePlaybackClock` drives `60 Hz` preview playback and Web Audio synchronization without forcing full timeline React re-renders.
- **MP4 Export & History:** Streams timeline media and `timelineSpec` through Express to Python FastAPI for FFmpeg rendering (`Fast Preview` 720p, `Balanced` 1080p, `High Quality` 1080p) and FFprobe verification, with cancellation support and bounded IndexedDB export caching (`5` files / `150 MB`).
- **Authentication & Security Controls:** `bcryptjs` password hashing, HS256 JWT tokens in `HttpOnly` cookies, CSRF header/origin checks, CORS allowlist, input `$`-operator/prototype sanitization, rate limiting, magic-byte upload inspection, and `X-Processor-Key` HMAC verification.
- **Responsive Workspace & Accessibility:** Mobile editor action menu (`<640px`), `1024px–1279px` panel layout support, focus-trapped modals (`useDialogAccessibility`), semantic ARIA roles, Pointer Events, keyboard timeline/canvas navigation, and `ConfirmDialog` safety gates.

---

## Technology Stack

| Area | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite 8, Tailwind CSS v4, `lucide-react`, `motion`, IndexedDB, Web Audio API |
| **Backend API & Gateway** | Node.js, Bun (`bun.lock`), Express 4 (`server.ts`, `tsx`), Zod, Multer, `cookie-parser`, `bcryptjs`, `jsonwebtoken` |
| **Database** | MongoDB, Mongoose (`9.13.2`) — stores accounts, projects, media metadata, storyboard drafts, and job records |
| **Video Processing Service** | Python 3.11+, FastAPI, Uvicorn, Pydantic |
| **Media Engine** | FFmpeg, FFprobe (`libx264` CPU fallback + hardware H.264 capability probing) |
| **AI & Stock Integrations** | Google Gemini API (`@google/genai`, server-side), optional Pexels API (SSRF-validated proxy) |
| **Speech Recognition & TTS** | `faster-whisper` (CPU `int8`), local TTS (`eSpeak NG`, optional `Piper` ONNX, optional Windows `SAPI5`) |
| **Optional Queue Hook** | Redis + BullMQ (`ioredis`) — inactive by default when `REDIS_URL` is unset |
| **Development Tools** | Git, GitHub, VS Code, Windows PowerShell |

---

## Architecture Overview

AI Studio separates UI editing, API/security orchestration, and CPU-heavy media processing across three local runtimes:

1. **React SPA (`src/`):** Handles timeline editing, live preview playback, and IndexedDB storage for raw video/image/audio Blobs and cached MP4 exports.
2. **Express Server (`server.ts`, `server/`, Port `3000`):** Serves the frontend (`vite.middlewares` in dev, `dist/` in production), manages authentication/CORS/CSRF/validation, persists structured metadata to MongoDB, calls Gemini and Pexels server-side, and streams multipart jobs to Python.
3. **Python FastAPI Microservice (`video-processor/`, `127.0.0.1:8001`):** Runs FFmpeg/FFprobe exports, `faster-whisper` transcription, and local TTS synthesis inside bounded semaphores with automatic temporary directory cleanup.

See **[`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md)** for full Mermaid system diagrams, request flows, security boundaries, and subsystem details.

---

## Application Screenshots (Planned — Phase 6.6)

> **Status:** Application screenshots have **not yet been captured** and are scheduled for **Phase 6.6 (Portfolio and Demonstration)**. No synthetic or placeholder image files are committed yet; the screens below are designated for capture:

| Screen / Subject | What Will Be Highlighted | Planned Capture Path |
|---|---|---|
| **Main Dashboard** | Workspace overview, project cards, storage/integration readiness, quick actions | `docs/screenshots/01-main-dashboard.png` *(Pending Capture)* |
| **AI Storyboard Generator** | `Prompt to Video` / `Script to Video`, 6-stage pipeline readiness, voiceover & caption cards | `docs/screenshots/02-ai-storyboard-generator.png` *(Pending Capture)* |
| **Multitrack Video Editor** | Overall editor layout, media bin, inspector, and visible playback transport controls | `docs/screenshots/03-multitrack-video-editor.png` *(Pending Capture)* |
| **Timeline with Multiple Media Tracks** | Stacked `T1 Text`, `V2 Overlay`, `V1 Primary`, and `A1 Audio` clips with waveforms | `docs/screenshots/04-timeline-multitrack.png` *(Pending Capture)* |
| **Effects and Transitions** | Visual FX adjustments, `xfade` transitions, and Ken Burns motion keyframe controls | `docs/screenshots/05-effects-transitions.png` *(Pending Capture)* |
| **Export Interface** | Quality profiles, live FFmpeg/FFprobe progress tracking, and Export History playback | `docs/screenshots/06-export-interface.png` *(Pending Capture)* |

---

## Local Windows Setup & Quick Start

For complete Windows 10/11 prerequisites, PowerShell snippets, Indic fonts (`Nirmala UI`), and offline `faster-whisper` model caching, follow **[`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md)** and **[`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md)**.

### Quick Start Summary (`D:\ai-native-video-editor`)

1. **Prerequisites:** Node.js LTS, Bun, Python 3.11+, FFmpeg & FFprobe on `PATH`, MongoDB (local `127.0.0.1:27017` or free Atlas M0), and optional `eSpeak NG` for local voiceovers.
2. **Install dependencies:**
   ```powershell
   bun install
   cd video-processor
   python -m venv .venv
   .\.venv\Scripts\Activate.ps1
   pip install -r requirements.txt
   ```
3. **Configure environment templates** (never commit `.env` files):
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

---

## Documentation Index

### Architecture, Setup & Operations
- [`docs/ARCHITECTURE.md`](docs/ARCHITECTURE.md) — End-to-end system architecture, Mermaid diagrams, frontend/backend/FastAPI/AI modules, security controls, and limitations
- [`docs/WINDOWS_LOCAL_SETUP.md`](docs/WINDOWS_LOCAL_SETUP.md) — Step-by-step Windows 10/11 PowerShell setup, Hindi/Bengali font notes, and offline Whisper setup
- [`docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md`](docs/PHASE_6_5_PRODUCTION_OPERATIONS_GUIDE.md) — Windows production startup, health endpoints, backups, recovery, and troubleshooting runbook

### Backend & Media Subsystems
- [`docs/MERN_BACKEND.md`](docs/MERN_BACKEND.md) — Express, Mongoose schemas, auth cookies, and REST API guide
- [`docs/VIDEO_PROCESSING.md`](docs/VIDEO_PROCESSING.md) — Python FastAPI media microservice, FFmpeg/FFprobe endpoints, and security limits
- [`docs/FINAL_MP4_GENERATION.md`](docs/FINAL_MP4_GENERATION.md) — End-to-end timeline MP4 rendering, export profiles, progress polling, and FFprobe verification
- [`docs/STORYBOARD_MEDIA_INTEGRATION.md`](docs/STORYBOARD_MEDIA_INTEGRATION.md) — Storyboard visual media matching, Pexels proxy, and PNG slide generation
- [`docs/STORYBOARD_VOICEOVER_GENERATION.md`](docs/STORYBOARD_VOICEOVER_GENERATION.md) — Local offline TTS narration (`eSpeak NG` / `Piper` / `Windows SAPI`)
- [`docs/STORYBOARD_CAPTION_GENERATION.md`](docs/STORYBOARD_CAPTION_GENERATION.md) — Script timing and `faster-whisper` word-timestamp captions
- [`docs/STORYBOARD_TIMELINE_COMPOSITION.md`](docs/STORYBOARD_TIMELINE_COMPOSITION.md) — Deterministic storyboard-to-4-track timeline composer
- [`docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md`](docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md) — Normalized FX presets and `xfade` transition planning
- [`docs/AUTOMATIC_CAMERA_MOVEMENT.md`](docs/AUTOMATIC_CAMERA_MOVEMENT.md) — Border-safe Ken Burns keyframe animation on still images

### Audits & Verification Records
- [`docs/PHASE_6_3_FINAL_PRODUCTION_READINESS_AUDIT.md`](docs/PHASE_6_3_FINAL_PRODUCTION_READINESS_AUDIT.md) — Final backend/infrastructure readiness audit (`READY WITH DOCUMENTED LIMITATIONS`)
- [`docs/PHASE_6_3_UI_UX_AUDIT.md`](docs/PHASE_6_3_UI_UX_AUDIT.md) — Responsive UI/UX, accessibility, interaction safety, and browser verification audit (`PASSED WITH MINOR LIMITATIONS`)
- [`docs/PHASE_6_1_DEPLOYMENT_ARCHITECTURE_AUDIT.md`](docs/PHASE_6_1_DEPLOYMENT_ARCHITECTURE_AUDIT.md) — Initial deployment architecture audit and blocker baseline
- [`docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md`](docs/PHASE_5_5_10_FINAL_INTEGRATION_AUDIT.md) — Cross-system integration, backward compatibility, and security audit
- [`docs/PHASE_5_5_9_WORKFLOW_HARDENING.md`](docs/PHASE_5_5_9_WORKFLOW_HARDENING.md) — End-to-end pipeline state model and crash/refresh recovery notes
- [`walkthrough.md`](walkthrough.md) — Security hardening checklist and regression verification summary

---

## Who Can Use This Project?

The application is built for anyone who wants to create or edit videos locally as well as inspect a full-stack AI-integrated codebase:

- **Students** exploring multi-track video editing, FFmpeg pipelines, and practical AI integrations.
- **Developers and technical reviewers** evaluating React, Express, MongoDB, and Python FastAPI system design.
- **Creators** experimenting with local-first storyboards, voiceovers, captions, and MP4 exports without paid subscriptions.

---

## Project Status & Roadmap

This is an actively maintained student project. Core editing, AI planning, local FFmpeg/Whisper/TTS processing, UI/UX polish, and local Windows testing are implemented; **public cloud hosting is not deployed or claimed complete**.

### Completed Phases
- **Phases 1 – 5.5.10 (Core Studio & Hardening):** Multi-track timeline editor, Gemini storyboard & editorial assistant, local TTS & `faster-whisper` captions, effects/transitions/Ken Burns keyframes, FFprobe-validated MP4 export, MongoDB/JWT auth, and cross-system security hardening.
- **Original Phase 6.1 – 6.2 (Configuration & Infrastructure Prep):** Cross-platform Windows startup (`scripts/start-prod.mjs`), scoped `/api/integrations/status`, optional CPU-only Python `Dockerfile`, and dependency security alignment.
- **Original Phase 6.3 – 6.4 (UI/UX Polish & Playback Verification):** Responsive layout fixes (`<640px` and `1024px–1279px`), modal/drawer focus traps, ARIA/contrast fixes, Pointer Events, keyboard timeline/canvas controls, and preview playback transport visibility verified in browser checks.

### Active & Remaining Milestones
- **Original Phase 6.5 (GitHub Repository Preparation — Concluding):** Completed production operations documentation (`6.5`), architecture documentation (`6.5.2`), repository hygiene/`.gitignore` audit (`6.5.4`), package metadata & cross-platform `clean` script (`6.5.4.1`), and README repository presentation (`6.5.5`).
- **Phase 6.6 (Planned — Portfolio & Demonstration):** Capture application screenshots and prepare demonstration walkthrough materials.
- **Phase 6.7 (Planned — Interview Preparation):** Curate architecture deep-dives and engineering trade-off notes.
- **Post-`v1.0.0` Engineering Backlog (Not Implemented):** Public cloud deployment, distributed Redis/BullMQ render workers + cloud object storage (Phase 7), and external generative video / Image Animation (`Soon`) integration (Phase 8).

---

## Known Limitations

- **Device-Local Media Blobs:** Source video/audio/image files reside in browser IndexedDB rather than cloud buckets; signing into another browser or device syncs project timelines and metadata, but requires re-linking local media binaries.
- **Single-Host CPU Concurrency:** Heavy FFmpeg exports (`MAX_CONCURRENT_EXPORTS=2`), audio captions (`1`), and TTS synthesis (`1`) are CPU-bound and bounded sequentially for 8 GB RAM laptops.
- **Unimplemented Generative Video Tabs:** `VIDEO_GEN_PROVIDER_URL` is disabled by default (`Free Mode`), and **Image Animation** in the AI Generator is marked **`Soon`**.
- **Public Hosting Not Provisioned:** Intended for local single-host operation (`localhost:3000` + loopback `127.0.0.1:8001` behind Express); FastAPI should never be exposed directly to the public internet.

---

## Repository and Usage Notice

This project is independently developed for educational, practical, and portfolio purposes.

The public repository is intended to allow visitors, recruiters, developers, and other interested people to:

- Explore the project and its architecture.
- Review the implemented features.
- Understand the technologies and development approach.
- Evaluate the project as part of a portfolio.

Unless explicit permission is granted, please do not copy, redistribute, republish, or create derivative versions of this project's source code.

No open-source license is currently granted. All rights are reserved by the author.

---

## Developer

**Dipak Hore**

Student Developer | Computer Science & Engineering (AI & ML)

Interested in full-stack development, artificial intelligence, generative AI, and building practical software applications.

- GitHub: [https://github.com/dipakhore-dev](https://github.com/dipakhore-dev)

---

*Built as a student project to learn, experiment, and explore the possibilities of AI-powered video creation and editing.*
