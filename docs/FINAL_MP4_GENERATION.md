# Phase 5.5.8 — Final MP4 Generation & End-to-End Video Delivery

Phase 5.5.8 audits and hardens the complete **₹0 CPU-first** end-to-end MP4 export pipeline from the multi-track editor through Express, Python FastAPI, FFmpeg/FFprobe, browser IndexedDB caching, and inline playback.

---

## 1. End-to-End Delivery Flow

```text
Storyboard -> Media Integration -> Voiceover -> Captions -> Timeline Composition
  -> Effects & Transitions -> Camera Movement -> Final Timeline Preview
  -> Pre-Flight Validation (ExportModal + Express)
  -> Streaming Multipart Upload (POST /api/video/export-mp4)
  -> Python FastAPI FFmpeg Render (Two-pass CPU visual + audio mux)
  -> Zero-Re-Encode Output Validation (FFprobe + ISOBMFF container header)
  -> Express Buffer Check + VideoJob Persistence + Headers
  -> Inline <video> Preview & Download (ExportModal) + Bounded Cache & History (ExportsPage)
```

---

## 2. Export Profiles & Hardware Fallback

| Profile ID | Label | Resolution Preset | x264 Preset / CRF |
| --- | --- | --- | --- |
| `fast_preview` | Fast Preview (720p) | `720p` (`1280x720`, `720x1280`, `720x720`) | `ultrafast`, CRF 26 |
| `balanced` | Balanced (1080p) | `1080p` (`1920x1080`, `1080x1920`, `1080x1080`) | `veryfast`, CRF 21 |
| `high_quality` | High Quality (1080p) | `1080p` (`1920x1080`, `1080x1920`, `1080x1080`) | `medium`, CRF 18 |

- **Aspect Ratios**: `16:9`, `9:16`, `1:1` (4K disabled in synchronous local export).
- **Encoding Modes**: `auto`, `cpu` (`libx264`), `gpu` (detected QSV / NVENC / AMF with automatic safe fallback to `libx264`).
- **Two-Pass CPU-Friendly Render (`export_timeline_mp4`)**: Renders unified visual tracks (`V1`, `V2`, `T1`, effects, transitions, still-image Ken Burns keyframes, and burned ASS subtitles) first into a temporary visual MP4, cleans filter graphs, and muxes mixed/ducked `A1` + embedded clip audio with `-c:v copy` (AAC stereo 44.1 kHz, `+faststart`, `yuv420p`) so Windows laptops (Intel Core i3-1115G4, 8 GB RAM) avoid simultaneous complex filter RAM spikes.

---

## 3. Pre-Flight & Post-Render Integrity Validation (Zero Re-Encode)

### Frontend Pre-Flight (`src/components/editor/ExportModal.tsx`)
- `validateTimelineForLocalMp4` verifies:
  - `mp4` format only, `720p`/`1080p` (`!== 3840x2160`), `fps` in `{24, 30, 60}`.
  - Non-empty timeline, `<= 24` total clips, `<= 8` clips per track, valid track/kind pairing (`V1`, `V2`, `T1`, `A1`).
  - No unresolved IndexedDB relinks (`needsRelink`) and locks export while local IDB hydration is still running (`idbHydrating`).
  - Finite `startTime >= 0`, `duration > 0`, `speed` in `0.5..2.0`, `volume` in `0..2`, `fadeInSec`/`fadeOutSec` in `0..30`, `opacity` in `0..1`, `rotation` in `-360..360`, `keyframes.length <= 256`, no V1 gaps/overlaps, and combined V1 duration `<= 300s` (`MAX_LOCAL_MP4_EXPORT_DURATION_SEC`).
  - Displays a live **Pipeline Check** summary (`FX`, `trans`, `Ken Burns`, `audio`, `captions`).

### Express Pre-Flight & Buffer Guard (`server/controllers/videoProcessing.controller.ts` & `server/services/videoProcessor.service.ts`)
- `validateTimelineExportSpec` enforces matching bounds (`timelineStartSec >= 0`, `durationSec > 0`, `rotation` `-360..360`, bounded keyframes, combined V1 duration `<= 300s` `MAX_SYNC_TIMELINE_DURATION_SEC`) and rejects invalid payloads with HTTP `400` before touching FastAPI.
- Progress tracking reports `"validating"` (`97%`) before returning.
- `validateExportedMp4Buffer` rejects 0-byte, truncated (`< 8` bytes), `application/json`/`text/*` spoofed responses, or missing ISOBMFF headers (`ftyp` / `moov` / `mdat` / `wide` / `free`), returning HTTP `502` and marking `VideoJobModel` `failed` (never `completed`).
- Propagates headers `X-Export-Validated`, `X-Export-Duration`, and `X-Export-Dimensions` plus persists `validated`, `outputDurationSeconds`, and `outputDimensions` in `VideoJobModel.result`.

### Python Output Integrity Check (`video-processor/app/services/ffmpeg_service.py`)
- `validate_rendered_mp4_output` runs immediately before `"finalizing"` (`progress_cb("validating", "Validating rendered MP4 output", ...)`):
  1. Verifies output exists and `size_bytes > 0`.
  2. Verifies ISOBMFF `ftyp` / container box header in first 32 bytes.
  3. Runs FFprobe (`-protocol_whitelist file,pipe`) and confirms container format (`mp4`/`mov`/`m4a`/`3gp`), `has_video == True`, positive non-zero `width`/`height` matching expected dimensions when specified, `has_audio == True` when `expect_audio=True`, and positive duration within sanity bounds.
  4. On failure, deletes corrupt partial output before raising `VideoProcessingError` (`500`). Zero re-encoding is performed.

---

## 4. In-App Playback, Download & History Cache

- **`ExportModal.tsx`**: Guarded non-empty MP4 Blob check -> auto-downloads MP4 -> renders inline `<video controls playsInline preload="metadata">` player with safe codec fallback notice (`previewPlaybackError`) and automatic `URL.revokeObjectURL` cleanup.
- **`ExportsPage.tsx`**: History table lists completed/failed/cancelled attempts (`X-Export` validation metadata `validated`, `outputDimensions`, and `outputDurationSeconds` persisted in `localStorage` + synced with MongoDB `VideoJob`, surfacing `Completed · Verified MP4`). Local MP4 binary cache in IndexedDB is bounded to **5 files / 150 MB** (`MAX_CACHED_EXPORT_FILES`, `MAX_CACHED_EXPORT_TOTAL_BYTES`).
- On-demand **Play** button loads `getExportFileBlob(item.id)` lazily on click (never preloaded on table mount), opens an Escape-dismissible preview `<video>` modal, and revokes ObjectURLs on close, delete, or unmount.
- For end-to-end workflow polish, refresh recovery, and error isolation, see `docs/PHASE_5_5_9_WORKFLOW_HARDENING.md`.

---

## 5. Verification Commands

Run in Windows PowerShell or Linux bash:

```powershell
npx tsx scripts/verify_phase558.ts
npx tsx scripts/verify_phase559.ts
```

```powershell
$env:PYTHONPATH = "video-processor"
python -m unittest discover -s video-processor/tests -t video-processor -v
```

