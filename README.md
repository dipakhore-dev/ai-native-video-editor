# AI-Native Video Creation & Editing Platform 🎬

### Local-First AI Video Creation and Multitrack Editing Workspace

An independently developed, student-built video creation and editing platform that brings together AI storyboarding, multi-track timeline editing, offline captions, local voiceover synthesis, visual effects, and FFmpeg MP4 export in a single local-first workspace—built to eliminate paid cloud rendering and cloud media storage dependencies.

- **Repository:** [`dipakhore-dev/ai-native-video-editor`](https://github.com/dipakhore-dev/ai-native-video-editor)
- **Release Tag:** `v1.0.0` *(local development application; not publicly deployed)*

---

## Project Preview

<table>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/01-main-dashboard.png" alt="Main Dashboard showing workspace overview and project cards" width="100%" />
      <br />
      <strong>Main Dashboard</strong> — Workspace overview, project cards, and service readiness indicators
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/02-ai-storyboard-generator.png" alt="AI Storyboard Generator showing prompt-to-video scenes, voiceover, and caption controls" width="100%" />
      <br />
      <strong>AI Storyboard Generator</strong> — Prompt and script-to-video scene generation with voiceover and caption preparation
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/03-captions-subtitles.png" alt="Captions & Subtitles panel showing editable cues, styling, and export options" width="100%" />
      <br />
      <strong>Captions & Subtitles</strong> — Editable subtitle cues, timing controls, styling, and SRT/VTT export
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/04-ai-assistant.png" alt="AI Assistant panel showing natural-language timeline editing plan previews" width="100%" />
      <br />
      <strong>AI Assistant</strong> — Natural-language timeline assistant with structured edit-plan previews
    </td>
  </tr>
  <tr>
    <td width="50%" align="center">
      <img src="docs/screenshots/05-effects-transitions.png" alt="Effects & Transitions inspector showing visual adjustments, transitions, and camera motion controls" width="100%" />
      <br />
      <strong>Effects & Transitions</strong> — Visual filters, clip transitions, and Ken Burns camera motion controls
    </td>
    <td width="50%" align="center">
      <img src="docs/screenshots/06-video-export.png" alt="Video Export interface showing MP4 quality profiles and render progress" width="100%" />
      <br />
      <strong>Video Export</strong> — MP4 export quality presets, live render progress, and export history management
    </td>
  </tr>
</table>

---

## Key Features

### AI Storyboard Generation
Generates structured multi-scene storyboards (`16:9`, `9:16`, and `1:1`) from short prompts or scripts using server-side Google Gemini integration, including scene durations, narration scripts, visual prompts, multilingual text-slide generation (`English`, `Hindi`, `Bengali`), and optional stock media search.

### AI Assistant
Provides an embedded natural-language editorial assistant inside the video editor that translates user requests into validated timeline edit plans and displays clear confirmation previews before applying destructive changes.

### Captions and Subtitles
Supports script-aligned caption generation as well as offline speech-to-text transcription using `faster-whisper`, paired with an interactive cue editor, styling controls, `.srt`/`.vtt` export, and subtitle burn-in during MP4 rendering.

### Text-to-Speech and Voiceover
Synthesizes per-scene voiceover audio locally using `eSpeak NG`, with optional support for `Piper` neural voices and Windows `SAPI5` speech synthesis so narration can be generated offline.

### Timeline-Based Video Editing
Offers a four-track timeline supporting text overlays, picture-in-picture overlays, primary video/image sequences, and audio/voiceover tracks with clip trimming, splitting, snapping, reordering, track mute/lock, gap closing, zoom, and undo/redo history.

### Effects and Transitions
Includes normalized visual adjustments (brightness, contrast, saturation, blur, and preset color grades) alongside edge transitions between sequential timeline clips.

### Camera Movement and Ken Burns Effects
Supports keyframe animation and border-safe Ken Burns zoom and pan motion on still images across both real-time preview playback and final rendered exports.

### Video Export
Renders multi-track timeline compositions into H.264 MP4 videos (`720p` and `1080p` quality profiles) via FFmpeg and FFprobe validation, with live progress feedback, mid-render cancellation, and local export history caching.

### User Authentication and Account Isolation
Provides user registration and login with hashed credentials, session-scoped workspace persistence, and strict per-user isolation across saved projects, browser export caches, and active export jobs.

---

## Technology Stack

| Category | Technologies |
|---|---|
| **Frontend** | React 19, TypeScript, Vite, Tailwind CSS, IndexedDB, Web Audio API |
| **Backend** | Node.js, Express, Zod, Multer, bcryptjs, JSON Web Tokens (JWT) |
| **AI and Media Processing** | Google Gemini API, Python, FastAPI, FFmpeg, FFprobe, faster-whisper, eSpeak NG *(plus optional Piper, Windows SAPI5, and Pexels integration)* |
| **Database and Infrastructure** | MongoDB (Mongoose), Browser IndexedDB & local storage *(plus optional Redis / BullMQ queue support)* |

---

## Architecture Overview

The platform is organized into three decoupled layers to keep timeline editing responsive while isolating CPU-intensive video and speech workloads:

- **Browser Client (React + TypeScript + Vite):** Manages the multitrack timeline editor, real-time preview playback, and storyboard review UI, while keeping large video, audio, and image binaries local in browser IndexedDB rather than cloud object storage.
- **Application Backend (Express + MongoDB):** Acts as the security and orchestration gateway—serving the web application, authenticating user sessions, validating requests and media uploads, persisting project and job metadata in MongoDB, invoking Gemini on the server side, and coordinating media jobs.
- **Media-Processing Service (Python FastAPI):** Wraps FFmpeg, FFprobe, `faster-whisper`, and local TTS engines in a dedicated processing service so heavy transcoding and speech workloads execute outside the Node.js event loop.

---

## Security and Privacy Highlights

- **Authentication & Session Handling:** Credentials are hashed with `bcryptjs`, and authenticated sessions use signed `HttpOnly` JWT cookies rather than storing auth tokens in browser Web Storage.
- **Gateway & Input Protections:** Enforces CORS allowlists, CSRF origin/header checks, endpoint rate limiting, strict schema validation, and sanitization against query-operator and prototype-key injection.
- **Upload & Service Validation:** Uploaded media undergoes size, extension, MIME, and file-header magic-byte verification, while optional remote media requests are checked against SSRF risks and internal media-service calls require shared service authentication.
- **Cross-User Export & Data Isolation:** Database queries verify authenticated user ownership, browser-side export histories and cached MP4 files are partitioned by account for shared-browser safety, and backend export tracking isolates active jobs per user with server-generated processor identifiers.

*Security controls reflect internal engineering checks; no external audit or third-party certification is claimed.*

---

## Engineering Highlights

- **Asynchronous & Bounded Media Processing:** Offloads CPU-heavy rendering, transcription, and TTS synthesis from the API gateway using bounded concurrency controls suited for local developer hardware.
- **FFmpeg & FFprobe Pipeline Integration:** Translates structured multitrack timelines—covering overlays, audio mixing, ducking, burned-in captions, transitions, and keyframed camera motion—into container-verified MP4 outputs with optional hardware probing and CPU fallback.
- **Local-First Media Workflows:** Pairs cloud-optional database persistence for lightweight project metadata with browser-local binary storage so media editing works without cloud storage bills.
- **Error Handling & Race-Free Cancellation:** Handles streaming uploads, pre-render validation, graceful cancellation across client, gateway, and worker boundaries, and automatic temporary-file cleanup.
- **Responsive & Accessible UI:** Adapts dense editing panels across desktop, tablet, and narrow mobile viewports with keyboard navigation, modal focus management, ARIA semantics, and confirmation gates before destructive operations.
- **Account-Level Data Isolation:** Prevents cross-user exposure or job-ID interference across shared browsers and concurrent backend export requests.

---

## Project Scope and Limitations

- **Portfolio & Development Context:** Independently created as a student portfolio project to explore full-stack architecture, generative AI workflows, and media engineering. AI-assisted coding tools were used alongside project planning, design, integration, testing, and debugging.
- **Local Windows & CPU-First Focus:** Designed primarily for local Windows development and CPU-first processing (`720p`/`1080p` short-form timelines) with conservative concurrency limits for standard developer laptops.
- **Implemented vs. Optional Integrations:** Core editing, MP4 export, `faster-whisper` captions, and `eSpeak NG` voiceovers work locally; integrations such as Pexels stock media, `Piper` neural voices, Windows `SAPI5`, hardware video encoders, and Redis/BullMQ queues are optional and inactive unless configured. Generative video-clip creation and image-animation features are not active in the default local configuration.
- **No Public Deployment or Cloud Rendering:** The application is not publicly deployed and does not perform distributed cloud video rendering; source media files remain local to the user's browser device.

---

## Developer Information

**Dipak Hore**  
Computer Science & Engineering (AI & ML) — Student Developer

- **GitHub:** [https://github.com/dipakhore-dev](https://github.com/dipakhore-dev)

---

## Copyright and Repository Notice

This repository is made available for portfolio inspection and technical evaluation by recruiters, interviewers, and visitors.

**Copyright © 2026 Dipak Hore. All Rights Reserved.**

This repository and its contents are proprietary. No permission is granted to copy, modify, distribute, or use the source code without prior written permission from the copyright holder.
