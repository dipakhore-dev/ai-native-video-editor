# AI Studio — Phase 5.5.5: Automatic Timeline Composition & Editable Video Project Generation

Phase 5.5.5 converts a prepared **AI `VideoStoryboard`** (from Phases 5.5.1–5.5.4) into a real, fully editable multi-track **`Project`** sequence that opens inside **Timeline Editor** (`EditorPage`), persists across refreshes in browser storage and MongoDB (`POST /api/projects/compose`), and exports cleanly through the existing local FFmpeg MP4 pipeline—at **₹0 cost**, **zero Gemini calls**, **zero FFmpeg rendering during composition**, and **zero IndexedDB binary duplication**.

> **Honest Scope Boundary:** Phase 5.5.5 deterministically assembles timeline tracks (`V1 Primary`, `A1 Audio`, `T1 Text`), timed subtitles, and provenance metadata (`effects: "none"` / `transitionIn/Out: "none"` when `effectMode: "neutral"` and `transitionMode: "direct_cuts"`). **Phase 5.5.6** (`docs/AUTOMATIC_EFFECTS_AND_TRANSITIONS.md`) automates validated storyboard effects and seam transitions with editor origin tracking and FFmpeg `xfade` audio/subtitle sync. **Phase 5.5.7** (`docs/AUTOMATIC_CAMERA_MOVEMENT.md`) converts storyboard `cameraMotion` cues into real, border-safe, editable `scale`/`x`/`y` Ken Burns keyframes on `V1` still images. One-click Storyboard-to-MP4 export is reserved for **Phase 5.5.8**.

---

## 1. Architecture & Data Flow

1. **Derived `compositionReady` State (`src/utils/compositionValidation.ts`)**:
   - Newly generated Gemini storyboards still start with `compositionReady: false` until visual assignments and storage checks pass.
   - `deriveStoryboardCompositionReady(storyboard, mediaAssets, isStorageReady)` dynamically computes readiness whenever scenes change, IndexedDB hydrates (`idbHydrating === false`), media assets relink, or composition succeeds.
   - `StoryboardDraft` (`POST /api/ai/storyboards`, `PATCH /api/ai/storyboards/:id`) persists `Boolean(storyboard.compositionReady)` plus `lastComposedProjectId`, `lastComposedAt`, and `lastCompositionFingerprint` (never `blob:` URLs).

2. **Pre-Composition Validation & User Options**:
   - **Blocking checks**:
     - `STORAGE_HYDRATING`: IndexedDB media restore still in progress (`idbHydrating === true`).
     - `STORYBOARD_INVARIANT_ERROR` / `INVALID_SCENE_DURATION`: Timing gaps, overlaps, or `< 0.1s` durations.
     - `MISSING_VISUAL_ASSIGNMENT` / `MISSING_VISUAL_ASSET` / `INVALID_VISUAL_MEDIA_KIND` / `MISSING_VISUAL_BINARY`: Every scene requires a local video, image, or PNG text slide present in IndexedDB.
     - `VIDEO_SHORTER_THAN_SCENE`: Default strict `"block"` policy prevents composing video clips shorter than `scene.duration` (users may opt into `"warn_use_available"` in **Composition Options** to clamp the scene slot cleanly and keep `V1` gapless).
     - `MISSING_VOICEOVER_ASSET` / `INVALID_VOICEOVER_KIND` / `MISSING_VOICEOVER_BINARY` (when `includeVoiceovers: true`).
   - **Non-blocking warnings & info notes**:
     - `VOICEOVER_LONGER_THAN_SCENE`: Caps `A1` clip duration to `min(voiceoverDuration, sceneDuration)` so sequential narrations never overlap.
     - `STALE_VOICEOVER`, `STALE_CAPTIONS`, `AUDIO_CAPTION_WITHOUT_VOICEOVER`, `AUDIO_CAPTION_VOICEOVER_MISMATCH`, `CAPTION_CUES_CLIPPED`.
     - `T1_TEXT_TRUNCATED` (safe truncation at 200 characters).
     - `SYNC_EXPORT_CLIP_LIMIT` (>8 clips per track or >24 clips total) and `SYNC_EXPORT_DURATION_LIMIT` (>300s) advisory notices for local synchronous FFmpeg MP4 export limits.

3. **Deterministic Composition Engine (`src/utils/storyboardComposition.ts`)**:
   - **Zero Drift Timing**: Accumulates sequential cursor offsets in **integer milliseconds** (`toMs` / `fromMs`) across up to 12 scenes.
   - **Track `track_v1` (`V1 Primary`)**: Gapless visual sequence referencing original IndexedDB `assetId` values (`needsRelink: false` locally). Explicitly sets neutral baseline (`effects.preset = "none"`, `transitionIn/Out = "none"`, `rotation = 0`, no auto keyframes).
   - **Track `track_a1` (`A1 Audio`)**: Places ready Phase 5.5.3 voiceovers aligned to each scene start, keeping `speed = 1` (since TTS rate is already baked into the normalized WAV/MP3) and applying configured `voiceoverGain` / optional `V1` ambient mute or ducked level.
   - **Track `track_t1` (`T1 Text`)**: Creates editable text overlays preserving NFC Unicode (English, Hindi Devanagari, Bengali) at safe vertical coordinates (`top = 16%`, `upper_third = 26%`, `center = 46%/50%`) above bottom subtitles.
   - **Subtitles & Transparent Style Mapping (`mapCaptionStyleToProjectSubtitleStyle`)**: Remaps scene-relative cues into global `Project.subtitles` clamped inside scene bounds and lists unsupported preset styling properties cleanly in `droppedCaptionStyleFields`.

---

## 2. Backend Endpoint, Idempotency & Security (`POST /api/projects/compose`)

- Mounted in `server/routes/project.routes.ts` behind `requireAuth`, `composeRateLimiter`, CSRF validation, prototype/NoSQL key sanitization, and `validateBody(ComposeProjectSchema)`.
- `ComposeProjectSchema` rejects `blob:` URLs, non-finite/NaN numbers, missing `track_v1` clips, or `track_v1` gaps (`> 0.15s`) / overlaps (`< -0.05s`).
- `composeUserProject()` (`server/services/project.service.ts`) checks `serverDraftId` ownership against `StoryboardDraftModel` (`404` on mismatch), enforces idempotency via sparse unique compound index `{ userId: 1, "compositionProvenance.requestKey": 1 }` (recovering from concurrent `E11000` inserts), and preserves `compositionProvenance` cleanly (stripping `requestKey` on `duplicateUserProject` copies).
- Frontend calls `sanitizeComposedProjectForPersistence()` before sending JSON to Express so `objectUrl` and `blob:` thumbnails are never saved to MongoDB or `localStorage`.

---

## 3. UI Integration & Asset Protection

- `src/components/generator/`: `StoryboardCompositionSection`, `CompositionReadinessPanel` (with **Jump to Scene N**), `CompositionPlanPreview`, `CompositionOptionsModal`, and `CompositionResultDialog`.
- `src/context/StudioContext.tsx`: `addComposedProject()` reconciles IndexedDB blob URLs immediately, sets `mongoSaveStatus = "saved"` on server persistence (preventing duplicate `createServerProject` autosave races), and updates `ProjectsPage` + `DashboardPage` with `"AI Composed"` provenance indicators.
- Deleting a composed project protects IndexedDB binaries referenced by active/saved `StoryboardDraft` assignments (`cleanupOrphanedAssets` + `loadAllLocalStoryboardDrafts`).
