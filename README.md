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

The platform is structured across three decoupled layers so timeline editing remains responsive while heavy media and speech workloads stay isolated:

- **Browser Client (React, TypeScript, Vite):** Delivers the multi-track editor, real-time preview canvas, and storyboard workspace while keeping source video, audio, and image files local in browser storage to eliminate cloud media hosting costs.
- **Application Backend (Express, MongoDB):** Serves the web workspace, handles user authentication and request validation, persists project timelines and job records in MongoDB, manages server-side AI requests, and coordinates media-processing jobs.
- **Media-Processing Service (Python FastAPI):** Runs FFmpeg, FFprobe, `faster-whisper`, and local TTS synthesis in a dedicated local service so compute-heavy rendering and transcription do not block interactive application requests.

---

## Security and Privacy Highlights

- **Secure Authentication and Session Handling:** Protects user accounts with password hashing and signed, server-managed session cookies kept inaccessible to client-side scripts.
- **Request Validation and Security Protections:** Enforces cross-origin and CSRF safeguards, endpoint rate limiting, structured schema validation, and defensive input sanitization across API boundaries.
- **Media Upload Validation:** Verifies uploaded files for supported formats, file signatures, and size bounds, paired with request safeguards for optional remote media integrations and internal service communication.
- **Cross-User Export and Account Isolation:** Enforces per-user ownership across persisted projects, partitions browser-side export history and cached MP4 files by account, and isolates concurrent active export lifecycles between users.

*Security controls reflect internal engineering verification; no external security audit or third-party certification is claimed.*

---

## Engineering Highlights

- **Asynchronous Media Processing:** Keeps the editing interface responsive by offloading long-running video rendering, speech transcription, and voiceover synthesis to bounded background workers suited for local hardware.
- **FFmpeg and FFprobe Integration:** Reliably renders multi-track compositions—including overlays, audio mixing, ducking, burned-in captions, transitions, and keyframed camera motion—and verifies exported MP4 containers before delivery.
- **Local-First Media Workflows:** Combines lightweight metadata persistence with browser-local binary storage so creators can edit full projects offline at zero cloud storage cost.
- **Error Handling and Cancellation:** Prevents invalid renders early, surfaces clear failure states, supports responsive mid-export cancellation across service boundaries, and cleans up temporary job artifacts automatically.
- **Responsive and Accessible UI:** Adapts complex editing controls across desktop, tablet, and mobile screens with keyboard navigation, accessible modal focus handling, and confirmation safeguards prior to destructive edits.
- **Account-Level Data Isolation:** Protects user privacy in shared-browser and multi-user scenarios by scoping saved exports, active job progress, and cancellation state strictly to the owning account.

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
