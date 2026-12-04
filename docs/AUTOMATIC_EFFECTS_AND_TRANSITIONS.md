# AI Studio — Phase 5.5.6: Automatic Effects & Transitions

Phase 5.5.6 extends Phase 5.5.5 timeline composition so validated AI storyboard `effect` and `transition` recommendations automatically become real, editable `TimelineClip.effects`, `TimelineClip.transitionIn`, and `TimelineClip.transitionOut` properties inside **Timeline Editor** (`EditorPage`), persisted in MongoDB, previewed in `EditorPreviewStage`, and rendered cleanly in sync through the existing **FFmpeg** MP4 exporter—at **₹0 cost**, **zero extra Gemini calls**, and **zero GPU requirements**.

> **Honest Scope Boundary:** Phase 5.5.6 **only** automates visual color/effect presets (`effects`) and clip transitions (`transitionIn` / `transitionOut`). Still-image Ken Burns pan/zoom keyframes and `cameraMotion` automation remain explicitly disabled here and preserved inside `Project.compositionProvenance.preservedRecommendations` for **Phase 5.5.7**. One-click Storyboard-to-MP4 export is reserved for **Phase 5.5.8**.

---

## 1. Whitelist Mapping, Modes & Anti-Double-Application Rules

Implemented in `src/utils/compositionEffectsTransitions.ts`:

1. **Whitelist Effect Normalization (`normalizeWhitelistEffectPreset`)**:
   - Allowed presets: `none`, `cinematic`, `bw`, `vintage`, `warm`, `cool`, `vivid`.
   - Common synonyms (e.g., `B&W` / `Black & White` / `monochrome` -> `bw`, `filmic` -> `cinematic`, `sepia` / `retro` -> `vintage`, `crossfade` -> `dissolve`, `dip to black` -> `fade`, `hard-cut` -> `none`) map deterministically.
   - Any unknown or unsafe token safely falls back to `"none"` (`Original`) and attaches a non-blocking warning (`EFFECT_PRESET_FALLBACK`) during composition readiness & plan preview.
   - `buildBaselineEffectsForPreset(preset)` sets `{ preset, brightness: 0, contrast: 1, saturation: 1, blur: 0 }` so CSS filters (`buildPreviewCssFilter`) and FFmpeg filter graphs (`_build_clip_effects_filters`) never double-apply preset deltas.

2. **Whitelist Transition Normalization & Seam Placement (`normalizeWhitelistTransitionType`, `resolveStoryboardEffectsAndTransitions`)**:
   - Allowed transitions: `none`, `fade`, `dissolve`, `wipeleft`, `wiperight`, `slideleft`, `slideright`, `zoomin`.
   - **Clean Seam Model (No Double Black-Flash)**:
     - Scene `0`: `transitionIn = fade` (if `fadeInFirstScene: true`), `transitionOut = none`.
     - Seam between Scene `i - 1` and Scene `i` (`i >= 1`): attaches to `clip[i].transitionIn` while `clip[i - 1].transitionOut` remains `"none"`.
     - Last Scene (`N - 1`): `transitionOut = fade` (if `fadeOutLastScene: true`). For `N = 1`, `transitionIn = fade` and `transitionOut = fade` with `0s` seam overlap.
   - **Bounds & Short-Clip Fallback**:
     - Global user duration clamps to `[0.20s, 2.00s]` (`default: 0.50s`).
     - Each seam clamps safely to `min(baseDuration, min(prevDuration, curDuration) * 0.45)`.
     - Clips too short for a `0.20s` minimum transition (`clipDur * 0.45 < 0.20s`, i.e., `< ~0.45s`) skip transition cleanly (`none`) with a `TRANSITION_ADJUSTED` warning.

3. **User Composition Modes (`CompositionOptionsModal`)**:
   - `effectMode`: `"ai_recommended"` (default) | `"global_preset"` (apply `globalEffectPreset` to every scene) | `"neutral"` (`"none"` across all scenes).
   - `transitionMode`: `"ai_recommended"` (default) | `"global_transition"` (`globalTransitionType` across seams) | `"direct_cuts"` (no transitions).
   - `transitionDurationSec` (`0.2s`–`2.0s`), `fadeInFirstScene` (`boolean`), and `fadeOutLastScene` (`boolean`).
   - All effect/transition options feed into `computeStoryboardFingerprint()` so changing modes produces a distinct idempotent project instead of silently reusing an older cut.

---

## 2. Origin Tracking, Mutation Reconciliation & Editor Controls

- **Origin Fields (`TimelineClip`)**: `sceneId`, `effectOrigin`, `transitionInOrigin`, `transitionOutOrigin` (`"ai_storyboard" | "manual"`).
- **Manual Override Detection & Restore AI (`StudioContext.tsx`, `AiAssistantPanel.tsx`)**:
  - Editing `effects`, `transitionIn`, or `transitionOut` in the Editor Inspector automatically sets the matching `*Origin` flag to `"manual"` (undoable/redoable via standard timeline snapshots).
  - Scenes originating from an AI storyboard show compact `AI` / `Manual` origin labels plus a one-click **`Restore AI`** button in both **Color & Effects** and **Transitions** to re-apply the saved `compositionProvenance` setting cleanly.
- **Post-Mutation Seam Guard (`reconcileTrackTransitionsAfterMutation`)**:
  - Automatically re-runs on `track_v1` whenever clips are trimmed, speed-changed, deleted, duplicated, moved, reordered, packed, or altered via AI Edit Plans—clamping oversized durations, stripping orphaned AI outro black-fades when clips move earlier, and converting an AI wipe at index `0` to a clean fade-in.
- **Persistence & Security (`server/validators/project.validators.ts`, `server/models/Project.ts`, `server/services/project.service.ts`)**:
  - `ClipTransitionSchema` and `ClipVisualEffectsSchema` enforce `.finite()` numeric bounds and allowlisted enums.
  - `CompositionProvenanceSchema` keeps `"phase-5.5.5"` backward compatibility while adding `"phase-5.5.6"` applied summary fields and preserving original recommendations.
  - `duplicateUserProject()` preserves `sceneId`, effects, transitions, and origin badges while stripping `requestKey`.

---

## 3. FFmpeg Multi-Scene `xfade` Synchronization (`video-processor/app/services/ffmpeg_service.py`)

When V1 clips carry seam transitions (`dissolve`, `wipeleft`, etc.), FFmpeg joins scenes using `xfade`, which pulls Scene `i` earlier by the cumulative prior seam overlap (`renderedDuration = rawV1Duration - totalSeamOverlapSec`).

To prevent **A1 voiceovers**, **T1 text overlays**, **V2 overlays**, **burned subtitles**, and **ducking `speechIntervals`** from drifting out of sync on multi-scene exports:
1. `_build_v1_xfade_time_map()` computes `{ raw_start, raw_end, cum_overlap }` across sorted V1 clips.
2. `_map_point_for_xfade(t_raw, time_map, prefer_next_at_boundary)` shifts every timeline `start` (`prefer_next_at_boundary=True`) and `end` (`prefer_next_at_boundary=False`) cleanly across boundaries without shifting scene-0 start times.
3. Sequential **`T1` text overlays**, **subtitles**, and **`A1` narration clips** (`prev_raw_end <= cur_raw_start + 0.02`) have their mapped end clamped cleanly before the next scene's shifted start (with an automatic `0.08s–0.12s` micro fade-out on clamped `A1` speech) so consecutive scene narrations or titles never overlap during cross-dissolves, while parallel audio layers (such as full-length BGM) continue playing uninterrupted.

---

## 4. Automated Verification

Run from project root:

```bash
npx tsx scripts/verify_phase556.ts
```

And FFmpeg binary + multi-scene `xfade` sync verification:

```bash
python3 -m unittest discover -s video-processor/tests -t video-processor -v
```
