# AI Studio — Phase 5.5.7: Automatic Camera Movement & Ken Burns Animation

Phase 5.5.7 converts validated AI storyboard `cameraMotion` recommendations into **real, editable `TimelineClip.keyframes` (`scale`, `x`, `y`)** on composed **still-image V1 clips** inside **Timeline Editor** (`EditorPage`), previews them smoothly in `EditorPreviewStage` (including across seam transitions), persists them across browser storage and MongoDB (`composerVersion: "phase-5.5.7"`), and renders them cleanly in **FFmpeg MP4 export**—at **₹0 cost**, **zero extra Gemini API calls**, and **zero duplicate animation/export engines**.

> **Honest Scope Boundary:** Phase 5.5.7 **only** animates still-image primary clips on `track_v1` (`kind === "image"`, including uploaded images, Pexels stock photos, and `generated_slide` PNGs). Native `video`, `audio` (`A1`), `text` (`T1`), `subtitle`, and `V2` overlay clips never receive automatic Ken Burns keyframes. One-click Storyboard-to-MP4 export remains reserved for **Phase 5.5.8**.

---

## 1. Deterministic Camera Motion & Keyframe Engine (`src/utils/cameraMotion.ts`)

1. **Whitelist Normalization (`normalizeWhitelistCameraMotion`)**:
   - Canonical actions (`CameraMotionAction`):
     - `"none"` (`static`, `still`, `no_motion`, `fixed`, `locked`, `tripod`)
     - `"zoom_in"` (`slow_dolly_in`, `dolly_in`, `push_in`, `ken_burns_in`, `subtle_zoom_in`, `handheld_subtle`)
     - `"zoom_out"` (`slow_dolly_out`, `dolly_out`, `pull_out`, `ken_burns_out`, `subtle_zoom_out`)
     - `"pan_left"`, `"pan_right"`, `"pan_up"`, `"pan_down"` (plus `slide_*`, `dolly_*`, `truck_*`, `tilt_*`, `pedestal_*` aliases)
     - `"zoom_in_pan_left"`, `"zoom_in_pan_right"`, `"zoom_in_pan_up"`, `"zoom_in_pan_down"` (`aerial_orbit` / `orbit` -> `zoom_in_pan_right`)
   - Unrecognized tokens safely fall back to `"none"` (`Static`) and surface a non-blocking `CAMERA_MOTION_FALLBACK` warning in composition readiness & plan preview.

2. **Image-Only Scoping & Short-Clip Rules (`resolveStoryboardCameraMotions`)**:
   - **Still images (`kind === "image"`)**: Receive `keyframes` (`ease-in-out`, `timeSec: 0` and `endTime`) on `track_v1`, tagged with `cameraMotionOrigin: "ai_storyboard"` and `cameraMotionAction`.
   - **Videos (`kind === "video"`)**: Always skipped (`skippedVideoCount` tracked; no artificial crop/zoom on live-action clips).
   - **Short clips**:
     - `< 0.4s` (`CAMERA_MOTION_MIN_DURATION_SEC`): Skipped with non-blocking `CAMERA_MOTION_SKIPPED_SHORT` warning.
     - `0.4s .. < 0.8s` (`CAMERA_MOTION_SHORT_DURATION_THRESHOLD_SEC`): Automatically uses gentle amplitude (`scale = 1.06`, `pan = ±2%`).
     - `>= 0.8s`: Uses standard subtle amplitude (`scale = 1.12`, `pan = ±4%`).

3. **Zero-Black-Border Overscan Invariant (`buildCameraMotionKeyframes`)**:
   - Every keyframe endpoint enforces:
     - `scale(t) >= 1.0`
     - `|x(t) - 50| <= 50 * (scale(t) - 1)`
     - `|y(t) - 50| <= 50 * (scale(t) - 1)`
   - At `scale = 1.12` and `pan = ±4%`, scaled coverage overhang (`6%` on each side) exceeds maximum pan shift (`4%`), leaving at least `2%` overscan margin (`1%` for short `1.06 / ±2%` clips) across `16:9`, `9:16`, and `1:1` aspect ratios.
   - Because pure pans keep `scale` constant (`1.12 -> 1.12`), FFmpeg's `_is_prop_animated()` automatically optimizes pan-only clips to a single static `scale` before animated `overlay`, avoiding unnecessary per-frame `eval=frame` rescaling while still surfacing start/end `scale` keyframes cleanly in the Editor Inspector.

---

## 2. Composition Options, Provenance & Editor Controls

1. **Composition Options & Plan Preview (`CompositionOptionsModal`, `CompositionPlanPreview`, `StoryboardCompositionSection`)**:
   - `cameraMotionMode`: `"ai_recommended"` (default) | `"none"` (`Static` across all still images).
   - `cameraMotionMode` is included in `computeStoryboardFingerprint()` (`src/utils/compositionPlan.ts`) so toggling AI Ken Burns vs. Static creates a distinct idempotent composed project rather than reusing an old cut.
   - `ProjectCompositionProvenance` (`composerVersion: "phase-5.5.7"`) records `optionsSnapshot.cameraMotionMode`, per-scene `appliedAction`, `appliedCount`, `staticImageCount`, and `skippedVideoCount` alongside `preservedRecommendations` (while keeping `"phase-5.5.5"` and `"phase-5.5.6"` documents fully loadable).

2. **Editor Inspector, Timeline Badge, Preview & Restore AI**:
   - **Timeline (`MultitrackTimeline.tsx`)**: V1 still-image clips with `scale`/`x`/`y` keyframes display a compact `KB` badge when wide enough (`widthPx > 104`).
   - **Inspector (`ClipKeyframeInspector.tsx` via `AiAssistantPanel.tsx`)**: Shows `AI` vs `Manual` badge and an undoable **`Restore AI`** button using `restoreAiCameraMotionForClip()`, plus inline non-crashing notices/errors when a clip isn't an AI storyboard image or is under `0.4s`.
   - **Manual Override Tracking (`StudioContext.tsx`, `aiOperations.ts`)**: Any user keyframe edit or AI Assistant `set_clip_keyframes` / `clear_clip_keyframes` mutation (including removing the final keyframe so `keyframes` becomes `undefined`) marks `cameraMotionOrigin = "manual"`.
   - **Preview Stage (`EditorPreviewStage.tsx`)**: Renders `scale`/`x`/`y` CSS transforms smoothly in real time and preserves outgoing Ken Burns end transforms across `xfade` seam transitions (`activeTransitionBackdropTransform`).

---

## 3. Automated Verification

Run from project root:

```bash
npx tsx scripts/verify_phase557.ts
```

And FFmpeg Ken Burns `16:9` + `9:16` pixel-edge & motion verification:

```bash
PYTHONPATH=video-processor python3 -m unittest discover -s video-processor/tests -v
```
