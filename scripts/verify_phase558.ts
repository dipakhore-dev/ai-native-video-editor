import assert from "node:assert/strict";
import fs from "node:fs";
import fsp from "node:fs/promises";
import http from "node:http";
import os from "node:os";
import path from "node:path";
import express from "express";
import React from "react";
import { renderToString } from "react-dom/server";

import type { AuthenticatedRequest } from "../server/middleware/auth.middleware.ts";
import {
  exportMp4VideoController,
  getExportProgressController,
} from "../server/controllers/videoProcessing.controller.ts";
import {
  handleExportUploadMiddleware,
  preRegisterExportUploadMiddleware,
} from "../server/routes/videoProcessing.routes.ts";
import { VideoJobModel } from "../server/models/VideoJob.ts";
import { StudioProvider } from "../src/context/StudioContext.tsx";
import {
  ExportModal,
  MAX_LOCAL_MP4_EXPORT_DURATION_SEC,
  validateTimelineForLocalMp4,
} from "../src/components/editor/ExportModal.tsx";
import { ExportsPage } from "../src/pages/ExportsPage.tsx";
import { exportTimelineMp4 } from "../src/services/api.ts";
import type {
  EffectPreset,
  ExportAttempt,
  MediaAsset,
  Project,
  StoryboardCameraMotion,
  TimelineClip,
  TransitionType,
  VideoStoryboard,
} from "../src/types/studio.ts";
import { composeStoryboardToProject } from "../src/utils/storyboardComposition.ts";
import { buildDefaultCompositionOptions } from "../src/utils/compositionValidation.ts";
import { createSceneVoiceoverRecord } from "../src/utils/storyboardVoiceover.ts";
import {
  generateScriptCaptionsForScene,
  getDefaultCaptionSettings,
} from "../src/utils/storyboardCaptions.ts";
import { createAssignmentFromAsset } from "../src/utils/storyboardMedia.ts";
import {
  MAX_CACHED_EXPORT_FILES,
  MAX_CACHED_EXPORT_TOTAL_BYTES,
  canRetryExportAttempt,
  clearInMemoryExportBlobs,
  deleteExportFileBlob,
  getExportFileBlob,
  listAvailableExportFileIds,
  mapServerVideoJobToExportAttempt,
  saveExportFileBlob,
  upsertExportAttemptSafely,
} from "../src/utils/exportHistoryStorage.ts";
import {
  buildStructuredTimelineSpec,
  createDefaultTracks,
  resolveDimensions,
} from "../src/utils/timeline.ts";

let passedCount = 0;
function pass(label: string) {
  passedCount += 1;
  console.log(`[PASS] ${label}`);
}

const UPLOAD_TEMP_DIR = path.join(os.tmpdir(), "ai-studio-express-uploads");

function listExpressUploadFiles(): string[] {
  if (!fs.existsSync(UPLOAD_TEMP_DIR)) return [];
  return fs.readdirSync(UPLOAD_TEMP_DIR);
}

async function waitForCondition(
  predicate: () => boolean | Promise<boolean>,
  timeoutMs = 3000,
  stepMs = 25
): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    if (await predicate()) return true;
    await new Promise((r) => setTimeout(r, stepMs));
  }
  return Boolean(await predicate());
}

function makeAsset(overrides: Partial<MediaAsset>): MediaAsset {
  const id = overrides.id || "asset_1";
  const kind = overrides.kind || "video";
  return {
    id,
    name:
      overrides.name ||
      `${id}.${kind === "audio" ? "wav" : kind === "image" ? "png" : "mp4"}`,
    kind,
    sizeBytes: overrides.sizeBytes ?? 180_000,
    duration: overrides.duration ?? (kind === "image" ? 0 : 12),
    width: overrides.width ?? (kind === "audio" ? undefined : 1920),
    height: overrides.height ?? (kind === "audio" ? undefined : 1080),
    mimeType:
      overrides.mimeType ??
      (kind === "audio" ? "audio/wav" : kind === "image" ? "image/png" : "video/mp4"),
    objectUrl: overrides.objectUrl ?? `blob:http://localhost:3000/${id}`,
    addedAt: "2026-12-05T00:00:00.000Z",
    sourceOrigin: overrides.sourceOrigin ?? "uploaded",
    ...overrides,
  };
}

function makeRichStoryboardProject(): {
  storyboard: VideoStoryboard;
  mediaAssets: MediaAsset[];
  project: Project;
} {
  const specs: Array<{
    duration: number;
    kind: "video" | "image";
    effect: EffectPreset;
    transition: TransitionType;
    cameraMotion: StoryboardCameraMotion;
    origin: MediaAsset["sourceOrigin"];
  }> = [
    {
      duration: 5.0,
      kind: "image",
      effect: "cinematic",
      transition: "fade",
      cameraMotion: "slow-dolly-in",
      origin: "stock",
    },
    {
      duration: 5.0,
      kind: "video",
      effect: "vivid",
      transition: "dissolve",
      cameraMotion: "static",
      origin: "uploaded",
    },
    {
      duration: 5.0,
      kind: "image",
      effect: "warm",
      transition: "wipeleft",
      cameraMotion: "pan-left",
      origin: "generated_slide",
    },
  ];

  const now = "2026-12-05T01:00:00.000Z";
  const mediaAssets: MediaAsset[] = [];
  const scenes: VideoStoryboard["scenes"] = [];
  let cursor = 0;

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const visualAsset = makeAsset({
      id: `asset_vis_${i + 1}`,
      name: spec.kind === "image" ? `slide_${i + 1}.png` : `clip_${i + 1}.mp4`,
      kind: spec.kind,
      duration: spec.kind === "image" ? 0 : 12,
      sourceOrigin: spec.origin,
    });
    const voAsset = makeAsset({
      id: `asset_vo_${i + 1}`,
      name: `voiceover_${i + 1}.wav`,
      kind: "audio",
      duration: 3.4,
      mimeType: "audio/wav",
      sourceOrigin: "generated_voiceover",
    });
    mediaAssets.push(visualAsset, voAsset);

    const scene: VideoStoryboard["scenes"][number] = {
      id: `scene_${i + 1}`,
      title: `Scene ${i + 1}`,
      startTime: Number(cursor.toFixed(2)),
      duration: spec.duration,
      narration: `Final MP4 narration line ${i + 1}.`,
      onScreenText: `Scene ${i + 1} Title`,
      visualDescription: `Visual description ${i + 1}`,
      mediaKeywords: ["cinematic", "studio"],
      mediaType: spec.kind,
      transition: spec.transition,
      effect: spec.effect,
      cameraMotion: spec.cameraMotion,
    };

    scene.mediaAssignment = createAssignmentFromAsset(scene, visualAsset, "16:9");
    scene.voiceover = createSceneVoiceoverRecord({
      scene,
      mediaAssetId: voAsset.id,
      provider: "espeak_ng",
      voiceId: "en-us",
      voiceLabel: "eSpeak English",
      language: "en",
      speakingRate: 1.0,
      pitch: 0,
      volume: 1.0,
      format: "wav",
      mimeType: "audio/wav",
      durationSeconds: voAsset.duration,
      sizeBytes: voAsset.sizeBytes,
      sampleRateHz: 22050,
      channels: 1,
    });
    scene.captions = generateScriptCaptionsForScene({
      scene,
      storyboard: { language: "English", aspectRatio: "16:9" },
      voiceoverAsset: voAsset,
    });
    scenes.push(scene);
    cursor += spec.duration;
  }

  const settings: VideoStoryboard["settings"] = {
    mode: "prompt-to-video",
    targetDurationSec: 15,
    aspectRatio: "16:9",
    style: "Cinematic",
    language: "English",
    voiceoverEnabled: true,
    voiceoverPreference: "natural_narrator",
    captionsEnabled: true,
    captionStyle: "clean_subtitles",
    targetAudience: "Creators",
    additionalInstructions: "",
  };

  const storyboard: VideoStoryboard = {
    id: "sb_phase558",
    title: "Phase 5.5.8 Final MP4 Storyboard",
    description: "End-to-end delivery verification storyboard.",
    targetAudience: "Creators",
    language: "English",
    totalDuration: 15,
    aspectRatio: "16:9",
    style: "Cinematic",
    fullNarrationScript: scenes.map((s) => s.narration).join(" "),
    backgroundMusicMood: "Ambient",
    captionText: scenes.map((s) => s.onScreenText).join("\n"),
    sourceMode: "prompt-to-video",
    model: "gemini-3.5-flash",
    compositionReady: true,
    createdAt: now,
    updatedAt: now,
    settings,
    captionSettings: {
      ...getDefaultCaptionSettings({ language: "English", settings }),
      enabled: true,
    },
    scenes,
  };

  const composed = composeStoryboardToProject({
    storyboard,
    mediaAssets,
    options: buildDefaultCompositionOptions(storyboard),
    isStorageReady: true,
  });

  // Add a V2 overlay clip & BGM A1 clip so all 4 tracks (V1, V2, T1, A1) are present
  const overlayAsset = makeAsset({
    id: "asset_v2_badge",
    name: "badge_overlay.png",
    kind: "image",
    duration: 0,
    width: 600,
    height: 300,
    mimeType: "image/png",
  });
  const bgmAsset = makeAsset({
    id: "asset_bgm",
    name: "bgm_track.wav",
    kind: "audio",
    duration: 12,
    mimeType: "audio/wav",
  });
  mediaAssets.push(overlayAsset, bgmAsset);

  const v2Clip: TimelineClip = {
    id: "clip_v2_overlay",
    assetId: overlayAsset.id,
    name: overlayAsset.name,
    kind: "image",
    trackId: "track_v2",
    startTime: 0.5,
    duration: 5.0,
    inPoint: 0,
    sourceDuration: 0,
    speed: 1,
    volume: 0,
    opacity: 0.85,
    rotation: 5,
    objectUrl: overlayAsset.objectUrl,
    overlayTransform: {
      x: 78,
      y: 22,
      widthPct: 24,
      heightPct: 24,
      scale: 1,
      lockAspectRatio: true,
    },
  };

  const bgmClip: TimelineClip = {
    id: "clip_a1_bgm",
    assetId: bgmAsset.id,
    name: bgmAsset.name,
    kind: "audio",
    trackId: "track_a1",
    startTime: 0,
    duration: 11.5,
    inPoint: 0,
    sourceDuration: 12,
    speed: 1,
    volume: 0.35,
    fadeInSec: 0.5,
    fadeOutSec: 0.5,
    duckingEnabled: true,
    duckingAmount: 0.55,
    opacity: 1,
    objectUrl: bgmAsset.objectUrl,
  };

  const project: Project = {
    ...composed.project,
    clips: [...composed.project.clips, v2Clip, bgmClip],
  };

  return { storyboard, mediaAssets, project };
}

async function runTests() {
  console.log("=== Phase 5.5.8 Verification Suite (Final MP4 Generation & Delivery) ===");

  // ---------------------------------------------------------------------------
  // 1. Frontend Pre-Flight Validation Rules
  // ---------------------------------------------------------------------------
  {
    const { project } = makeRichStoryboardProject();
    assert.equal(validateTimelineForLocalMp4(project, "mp4", "1920x1080", 24), null);
    assert.equal(validateTimelineForLocalMp4(project, "mp4", "1280x720", 30), null);

    assert.match(
      validateTimelineForLocalMp4(project, "webm", "1920x1080", 24) || "",
      /MP4 \(H\.264\) only/i
    );
    assert.match(
      validateTimelineForLocalMp4(project, "mp4", "3840x2160", 24) || "",
      /4K export is not supported/i
    );
    assert.match(
      validateTimelineForLocalMp4(project, "mp4", "1920x1080", 15) || "",
      /Frame rate 15 fps/i
    );
    assert.match(
      validateTimelineForLocalMp4({ ...project, clips: [] }, "mp4", "1920x1080", 24) || "",
      /Timeline is empty/i
    );

    const missingMedia = {
      ...project,
      clips: project.clips.map((c, idx) => (idx === 0 ? { ...c, needsRelink: true } : c)),
    };
    assert.match(
      validateTimelineForLocalMp4(missingMedia, "mp4", "1920x1080", 24) || "",
      /missing from local IndexedDB/i
    );

    const negStart = {
      ...project,
      clips: project.clips.map((c, idx) => (idx === 0 ? { ...c, startTime: -0.2 } : c)),
    };
    assert.match(
      validateTimelineForLocalMp4(negStart, "mp4", "1920x1080", 24) || "",
      /invalid timeline start time/i
    );

    const zeroDur = {
      ...project,
      clips: project.clips.map((c, idx) => (idx === 0 ? { ...c, duration: 0 } : c)),
    };
    assert.match(
      validateTimelineForLocalMp4(zeroDur, "mp4", "1920x1080", 24) || "",
      /positive duration/i
    );

    const badRotation = {
      ...project,
      clips: project.clips.map((c, idx) => (idx === 0 ? { ...c, rotation: 500 } : c)),
    };
    assert.match(
      validateTimelineForLocalMp4(badRotation, "mp4", "1920x1080", 24) || "",
      /rotation must be between -360 and 360/i
    );

    const overCap = {
      ...project,
      clips: Array.from({ length: 9 }, (_, i) => ({
        ...project.clips[0],
        id: `v1_many_${i}`,
        startTime: i * 2,
        duration: 2,
      })),
    };
    assert.match(
      validateTimelineForLocalMp4(overCap, "mp4", "1920x1080", 24) || "",
      /up to 8 clips per track/i
    );

    const v1Gap = {
      ...project,
      clips: project.clips.map((c) =>
        c.trackId === "track_v1" && c.sceneId === "scene_2"
          ? { ...c, startTime: c.startTime + 0.6 }
          : c
      ),
    };
    assert.match(
      validateTimelineForLocalMp4(v1Gap, "mp4", "1920x1080", 24) || "",
      /Empty gaps between clips/i
    );

    const longClip = {
      ...project,
      clips: [
        {
          ...project.clips.find((c) => c.trackId === "track_v1")!,
          startTime: 0,
          duration: MAX_LOCAL_MP4_EXPORT_DURATION_SEC + 15,
        },
      ],
    };
    assert.match(
      validateTimelineForLocalMp4(longClip, "mp4", "1920x1080", 24) || "",
      /exceeds the 300s/i
    );

    pass("1. Frontend Pre-Flight: All timeline, relink, duration, gap, rotation & clip-limit guards verified");
  }

  // ---------------------------------------------------------------------------
  // 2. Profile Dimensions & Complete Multi-Track Spec Preservation
  // ---------------------------------------------------------------------------
  {
    assert.deepEqual(resolveDimensions("16:9", "720p"), { width: 1280, height: 720 });
    assert.deepEqual(resolveDimensions("16:9", "1080p"), { width: 1920, height: 1080 });
    assert.deepEqual(resolveDimensions("9:16", "720p"), { width: 720, height: 1280 });
    assert.deepEqual(resolveDimensions("9:16", "1080p"), { width: 1080, height: 1920 });
    assert.deepEqual(resolveDimensions("1:1", "720p"), { width: 720, height: 720 });
    assert.deepEqual(resolveDimensions("1:1", "1080p"), { width: 1080, height: 1080 });

    const { project } = makeRichStoryboardProject();
    const spec = buildStructuredTimelineSpec(project, "1280x720", 24);
    assert.equal(spec.project.width, 1280);
    assert.equal(spec.project.height, 720);
    assert.equal(spec.project.fps, 24);
    assert.ok(spec.clips.some((c) => c.trackId === "track_v1" && c.effects?.preset === "cinematic"));
    assert.ok(spec.clips.some((c) => c.trackId === "track_v1" && c.transitionIn?.type === "dissolve"));
    assert.ok(spec.clips.some((c) => c.trackId === "track_v1" && c.keyframes && c.keyframes.length >= 2));
    assert.ok(spec.clips.some((c) => c.trackId === "track_v2" && c.rotation === 5 && c.overlayTransform));
    assert.ok(spec.clips.some((c) => c.trackId === "track_t1" && c.textStyle?.text));
    assert.ok(spec.clips.some((c) => c.trackId === "track_a1" && c.duckingEnabled && c.volume === 0.35));
    assert.ok(Array.isArray(spec.speechIntervals) && spec.speechIntervals.length === 3);
    assert.ok(Array.isArray(project.subtitles) && project.subtitles.length >= 3);

    pass("2. Profile Dimensions & Spec Serialization: 16:9/9:16/1:1 + V1/V2/T1/A1 + FX/Transitions/Ken Burns/Ducking/Subtitles");
  }

  // ---------------------------------------------------------------------------
  // 3–5. Express HTTP End-to-End Validation, Header Propagation & Corrupt Reject
  // ---------------------------------------------------------------------------
  {
    const beforeFiles = new Set(listExpressUploadFiles());
    type MockMode = "valid_mp4" | "empty_body" | "corrupt_body" | "json_200_error";
    let mockMode: MockMode = "valid_mp4";
    let fastApiHits = 0;

    // Valid ISOBMFF MP4 box header (size 24 + 'ftyp' + 'isom') + padding
    const validMp4Bytes = Buffer.concat([
      Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d]),
      Buffer.from([0x00, 0x00, 0x02, 0x00, 0x69, 0x73, 0x6f, 0x6d, 0x6d, 0x70, 0x34, 0x31]),
      Buffer.alloc(1024, 0xab),
    ]);

    const mockFastApi = http.createServer((req, res) => {
      if (req.method === "POST" && req.url === "/api/v1/export-mp4") {
        fastApiHits += 1;
        req.on("data", () => undefined);
        req.on("end", () => {
          if (mockMode === "empty_body") {
            res.writeHead(200, { "Content-Type": "video/mp4" });
            res.end(Buffer.alloc(0));
            return;
          }
          if (mockMode === "corrupt_body") {
            res.writeHead(200, { "Content-Type": "video/mp4" });
            res.end(Buffer.from("CORRUPT_NON_MP4_PAYLOAD_BYTES"));
            return;
          }
          if (mockMode === "json_200_error") {
            res.writeHead(200, { "Content-Type": "application/json" });
            res.end(JSON.stringify({ error: "unexpected json body" }));
            return;
          }
          res.writeHead(200, {
            "Content-Type": "video/mp4",
            "Content-Disposition": 'attachment; filename="final_render.mp4"',
            "Content-Length": String(validMp4Bytes.length),
            "X-Processor-Job-Id": "proc_558_ok",
            "X-Export-Profile": "fast_preview",
            "X-Export-Encoder": "libx264",
            "X-Export-Fallback": "0",
            "X-Export-Validated": "1",
            "X-Export-Duration": "12.04",
            "X-Export-Dimensions": "1280x720",
          });
          res.end(validMp4Bytes);
        });
        return;
      }
      res.writeHead(404);
      res.end();
    });

    await new Promise<void>((resolve) => mockFastApi.listen(0, "127.0.0.1", resolve));
    const fastApiPort = (mockFastApi.address() as { port: number }).port;
    const prevProcessorUrl = process.env.VIDEO_PROCESSOR_URL;
    process.env.VIDEO_PROCESSOR_URL = `http://127.0.0.1:${fastApiPort}`;

    const createdJobs = new Map<string, Record<string, unknown>>();
    let seq = 1;
    const origCreate = VideoJobModel.create;
    const origFindOneAndUpdate = VideoJobModel.findOneAndUpdate;

    (VideoJobModel as unknown as Record<string, unknown>).create = async (
      doc: Record<string, unknown>
    ) => {
      const id = `66f0000000000000000000${String(seq++).padStart(2, "0")}`;
      const record: Record<string, unknown> = {
        _id: id,
        status: doc.status || "processing",
        progress: doc.progress ?? 15,
        startedAt: doc.startedAt || new Date(),
        save: async () => record,
      };
      createdJobs.set(id, record);
      return record;
    };
    (VideoJobModel as unknown as Record<string, unknown>).findOneAndUpdate = async (
      filter: { _id?: string },
      update: { $set?: Record<string, unknown> }
    ) => {
      const existing = filter?._id ? createdJobs.get(String(filter._id)) : undefined;
      if (existing && update?.$set) {
        Object.assign(existing, update.$set);
      }
      return existing ?? null;
    };

    const app = express();
    app.use((req, _res, next) => {
      (req as AuthenticatedRequest).userId = "user_558";
      next();
    });
    app.post(
      "/api/video/export-mp4",
      preRegisterExportUploadMiddleware,
      handleExportUploadMiddleware(),
      exportMp4VideoController
    );
    app.get("/api/video/export-progress/:jobId", getExportProgressController);

    const server = http.createServer(app);
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    const expressPort = (server.address() as { port: number }).port;
    const baseUrl = `http://127.0.0.1:${expressPort}`;

    try {
      const sendExportForm = async (jobId: string, specObj: Record<string, unknown>) => {
        const form = new FormData();
        form.append("format", "mp4");
        form.append("resolution", "720p");
        form.append("exportProfile", "fast_preview");
        form.append("encodingMode", "cpu");
        form.append("fps", "24");
        form.append("aspectRatio", "16:9");
        form.append("clientJobId", jobId);
        form.append("timelineSpec", JSON.stringify(specObj));
        form.append(
          "videos",
          new Blob(
            [Buffer.from([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70, 0x69, 0x73, 0x6f, 0x6d])],
            { type: "video/mp4" }
          ),
          "source.mp4"
        );
        return fetch(`${baseUrl}/api/video/export-mp4`, {
          method: "POST",
          headers: { "X-Export-Job-Id": jobId },
          body: form,
        });
      };

      // A. Successful validated MP4 export & header propagation
      {
        mockMode = "valid_mp4";
        const { project } = makeRichStoryboardProject();
        const spec = buildStructuredTimelineSpec(project, "1280x720", 24);
        const mappedSpec = {
          ...spec,
          clips: spec.clips.map((c) => (c.kind === "text" ? c : { ...c, fileIndex: 0 })),
        };
        const res = await sendExportForm("job_558_valid_01", mappedSpec);
        assert.equal(res.status, 200);
        assert.equal(res.headers.get("x-export-validated"), "1");
        assert.equal(res.headers.get("x-export-duration"), "12.04");
        assert.equal(res.headers.get("x-export-dimensions"), "1280x720");
        assert.equal(res.headers.get("x-export-encoder"), "libx264");
        const bodyBuf = Buffer.from(await res.arrayBuffer());
        assert.equal(bodyBuf.equals(validMp4Bytes), true);

        const jobIdHeader = res.headers.get("x-video-job-id") || "";
        const savedDoc = createdJobs.get(jobIdHeader);
        assert.equal(savedDoc?.status, "completed");
        const resultObj = savedDoc?.result as Record<string, unknown>;
        assert.equal(resultObj?.validated, true);
        assert.equal(resultObj?.outputDurationSeconds, 12.04);
        assert.equal(resultObj?.outputDimensions, "1280x720");

        const progressRes = await fetch(`${baseUrl}/api/video/export-progress/job_558_valid_01`);
        assert.equal(progressRes.status, 200);
        const progJson = (await progressRes.json()) as {
          progress: { status: string; progress: number };
        };
        assert.equal(progJson.progress.status, "completed");
        assert.equal(progJson.progress.progress, 100);
        pass("3. Express Validated Delivery: Propagates X-Export-Validated/Duration/Dimensions and VideoJob metadata");
      }

      // B. Post-render corrupt/empty/JSON 200 rejections -> HTTP 502 + failed VideoJob
      {
        const { project } = makeRichStoryboardProject();
        const spec = buildStructuredTimelineSpec(project, "1280x720", 24);
        const mappedSpec = {
          ...spec,
          clips: spec.clips.map((c) => (c.kind === "text" ? c : { ...c, fileIndex: 0 })),
        };

        for (const mode of ["empty_body", "corrupt_body", "json_200_error"] as const) {
          mockMode = mode;
          const res = await sendExportForm(`job_558_${mode}`, mappedSpec);
          assert.equal(res.status, 502, `Expected 502 for ${mode}, got ${res.status}`);
          const errJson = (await res.json()) as { jobId?: string; error?: string };
          assert.ok(errJson.error);
          if (errJson.jobId) {
            assert.equal(createdJobs.get(errJson.jobId)?.status, "failed");
          }
        }
        pass("4. Express Post-Render Integrity Guard: Rejects empty, non-MP4 & JSON-spoofed bodies with HTTP 502");
      }

      // C. Pre-flight controller rejection (duration > 300s, bad rotation, invalid keyframe) before reaching FastAPI
      {
        const hitsBefore = fastApiHits;
        const { project } = makeRichStoryboardProject();
        const baseSpec = buildStructuredTimelineSpec(project, "1280x720", 24);
        const validMapped = {
          ...baseSpec,
          clips: [
            {
              ...baseSpec.clips.find((c) => c.trackId === "track_v1")!,
              fileIndex: 0,
              timelineStartSec: 0,
              durationSec: 320,
              timelineEndSec: 320,
            },
          ],
        };
        const rDur = await sendExportForm("job_558_overdur", validMapped);
        assert.equal(rDur.status, 400);
        assert.match(((await rDur.json()) as { error: string }).error, /exceeds synchronous short-video limit/i);

        const badRot = {
          ...baseSpec,
          clips: [
            {
              ...baseSpec.clips.find((c) => c.trackId === "track_v1")!,
              fileIndex: 0,
              rotation: 420,
            },
          ],
        };
        const rRot = await sendExportForm("job_558_badrot", badRot);
        assert.equal(rRot.status, 400);
        assert.match(((await rRot.json()) as { error: string }).error, /rotation must be between -360 and 360/i);

        const badKf = {
          ...baseSpec,
          clips: [
            {
              ...baseSpec.clips.find((c) => c.trackId === "track_v1")!,
              fileIndex: 0,
              keyframes: [{ id: "bad", timeSec: 0, property: "scale", value: 9.0, easing: "linear" }],
            },
          ],
        };
        const rKf = await sendExportForm("job_558_badkf", badKf);
        assert.equal(rKf.status, 400);
        assert.match(((await rKf.json()) as { error: string }).error, /'scale' value must be between/i);

        assert.equal(fastApiHits, hitsBefore, "Invalid timelineSpec must be rejected before forwarding to FastAPI");

        const noLeakedUploads = await waitForCondition(
          () => listExpressUploadFiles().filter((f) => !beforeFiles.has(f)).length === 0,
          3000
        );
        assert.equal(noLeakedUploads, true, "Temp upload files must be unlinked on validation/processing errors");
        pass("5. Express Controller Pre-Flight & Cleanup: Rejects >300s, invalid rotation & bad keyframes with zero FastAPI calls");
      }
    } finally {
      (VideoJobModel as unknown as Record<string, unknown>).create = origCreate;
      (VideoJobModel as unknown as Record<string, unknown>).findOneAndUpdate = origFindOneAndUpdate;
      if (prevProcessorUrl === undefined) {
        delete process.env.VIDEO_PROCESSOR_URL;
      } else {
        process.env.VIDEO_PROCESSOR_URL = prevProcessorUrl;
      }
      server.close();
      mockFastApi.close();
    }
  }

  // ---------------------------------------------------------------------------
  // 6. Export History Deduplication, Retry & Bounded Local MP4 Blob Cache
  // ---------------------------------------------------------------------------
  {
    assert.equal(MAX_CACHED_EXPORT_FILES, 5);
    assert.equal(MAX_CACHED_EXPORT_TOTAL_BYTES, 150 * 1024 * 1024);

    clearInMemoryExportBlobs();
    const mp4Blob = new Blob([Buffer.from("ftypisom_mock_cached_mp4")], { type: "video/mp4" });
    await saveExportFileBlob("exp_local_1", mp4Blob, "test.mp4");
    const loaded = await getExportFileBlob("exp_local_1");
    assert.ok(loaded && loaded.size === mp4Blob.size);
    const availableSet = await listAvailableExportFileIds(["exp_local_1", "exp_missing"]);
    assert.equal(availableSet.has("exp_local_1"), true);
    assert.equal(availableSet.has("exp_missing"), false);
    await deleteExportFileBlob("exp_local_1");
    assert.equal(await getExportFileBlob("exp_local_1"), null);

    const cancelledAttempt: ExportAttempt = {
      id: "job_dedup_1",
      clientJobId: "job_dedup_1",
      projectId: "p1",
      projectName: "Demo",
      resolution: "1280x720",
      format: "mp4",
      fps: 24,
      clipCount: 3,
      totalDuration: 12,
      burnSubtitles: false,
      status: "cancelled",
      message: "Cancelled",
      requestedAt: "2026-12-05T00:00:00.000Z",
      timelineSnapshotJson: "{}",
    };
    const mergedAfterCancel = upsertExportAttemptSafely([cancelledAttempt], {
      ...cancelledAttempt,
      id: "srv_abc",
      serverJobId: "abc",
      status: "completed",
      message: "Completed late",
    });
    assert.equal(mergedAfterCancel.length, 1);
    assert.equal(mergedAfterCancel[0].status, "cancelled", "Cancelled status must remain immutable");
    assert.equal(mergedAfterCancel[0].id, "job_dedup_1", "Local blob ID must stay intact across server merge");
    assert.equal(canRetryExportAttempt(cancelledAttempt), false);
    assert.equal(canRetryExportAttempt({ ...cancelledAttempt, status: "failed" }), true);

    const mappedJob = mapServerVideoJobToExportAttempt({
      _id: "srv_id_99",
      operation: "export_mp4",
      status: "completed",
      sourceFilename: "clip1.mp4",
      inputParams: {
        resolution: "1080p",
        fps: 24,
        export_profile: "balanced",
        client_job_id: "cli_99",
      },
      result: {
        outputFilename: "out.mp4",
        outputSizeBytes: 54321,
        encoderUsed: "libx264",
        validated: true,
      },
    });
    assert.ok(mappedJob);
    assert.equal(mappedJob.clientJobId, "cli_99");
    assert.equal(mappedJob.outputSizeBytes, 54321);

    pass("6. Export History & Bounded Cache: Deduplication, cancel immutability, blob retrieval & server job mapping");
  }

  // ---------------------------------------------------------------------------
  // 7. Client exportTimelineMp4 Header Parsing & JSON Body Guard
  // ---------------------------------------------------------------------------
  {
    const g = globalThis as Record<string, unknown>;
    const origXhr = g.XMLHttpRequest;
    const origWindow = g.window;
    const origLocalStorage = g.localStorage;

    let responseHeaders: Record<string, string> = {
      "content-type": "video/mp4",
      "content-disposition": 'attachment; filename="final_render.mp4"',
      "x-video-job-id": "srv_job_558",
      "x-export-profile": "fast_preview",
      "x-export-encoder": "libx264",
      "x-export-fallback": "0",
      "x-export-validated": "1",
      "x-export-duration": "12.04",
      "x-export-dimensions": "1280x720",
    };
    let responseBlob: Blob = new Blob(
      [new Uint8Array([0x00, 0x00, 0x00, 0x18, 0x66, 0x74, 0x79, 0x70])],
      { type: "video/mp4" }
    );

    class MockSuccessXHR {
      public withCredentials = false;
      public responseType = "";
      public status = 200;
      public response: unknown = null;
      public upload = { onprogress: null as unknown, onload: null as (() => void) | null };
      public onabort: (() => void) | null = null;
      public onerror: (() => void) | null = null;
      public onload: (() => void) | null = null;
      open() {}
      setRequestHeader() {}
      getResponseHeader(name: string): string | null {
        return responseHeaders[name.toLowerCase()] ?? null;
      }
      abort() {}
      send() {
        queueMicrotask(() => {
          this.upload.onload?.();
          this.response = responseBlob;
          void this.onload?.();
        });
      }
    }

    g.XMLHttpRequest = MockSuccessXHR;
    g.window = { location: { origin: "http://localhost:3000" } };
    g.localStorage = { getItem: () => null, setItem: () => undefined, removeItem: () => undefined };

    try {
      const okRes = await exportTimelineMp4(new FormData(), { clientJobId: "cli_parse_1" });
      assert.equal(okRes.ok, true);
      assert.equal(okRes.data?.validated, true);
      assert.equal(okRes.data?.outputDurationSeconds, 12.04);
      assert.equal(okRes.data?.outputDimensions, "1280x720");
      assert.equal(okRes.data?.filename, "final_render.mp4");

      // JSON body masked with HTTP 200 must be rejected cleanly
      responseHeaders = { "content-type": "application/json" };
      responseBlob = new Blob([JSON.stringify({ error: "Corrupt MP4 proxy failure" })], {
        type: "application/json",
      });
      const jsonErrRes = await exportTimelineMp4(new FormData(), { clientJobId: "cli_parse_2" });
      assert.equal(jsonErrRes.ok, false);
      assert.equal(jsonErrRes.status, 502);
      assert.match(jsonErrRes.error || "", /non-video response instead of an MP4 file/i);

      pass("7. Client API Header & Guard Contract: Parses X-Export-Validated/Duration/Dimensions and blocks JSON 200 error payloads");
    } finally {
      g.XMLHttpRequest = origXhr;
      g.window = origWindow;
      g.localStorage = origLocalStorage;
    }
  }

  // ---------------------------------------------------------------------------
  // 8. React SSR Smoke Renders & UI Contract Verification
  // ---------------------------------------------------------------------------
  {
    const { project } = makeRichStoryboardProject();
    const modalHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(ExportModal, {
          project,
          totalDuration: 12.0,
          onClose: () => undefined,
        })
      )
    );
    assert.ok(modalHtml.includes("Export MP4"));
    assert.ok(modalHtml.includes("Fast Preview (720p)"));
    assert.ok(modalHtml.includes("Pipeline Check"));
    assert.ok(modalHtml.includes("12 captions") || modalHtml.includes("3 captions") || modalHtml.includes("Burn subtitles"));

    const exportsHtml = renderToString(
      React.createElement(StudioProvider, null, React.createElement(ExportsPage))
    );
    assert.ok(exportsHtml.includes("Export History"));
    assert.ok(exportsHtml.includes("Local MP4 Cache"));

    const exportsSrc = await fsp.readFile("src/pages/ExportsPage.tsx", "utf8");
    assert.ok(exportsSrc.includes("openMp4Preview"));
    assert.ok(exportsSrc.includes("URL.revokeObjectURL"));
    assert.ok(exportsSrc.includes("Play exported MP4 in browser"));

    const exportModalSrc = await fsp.readFile("src/components/editor/ExportModal.tsx", "utf8");
    assert.ok(exportModalSrc.includes("feedback.downloadUrl"));
    assert.ok(exportModalSrc.includes('e.key === "Escape" && !submitting'));

    pass("8. React SSR Smoke & UI Playback Contracts: ExportModal Pipeline Check + ExportsPage MP4 Preview Modal");
  }

  console.log(`\nSUMMARY: ${passedCount} automated Phase 5.5.8 verification groups passed.`);
  console.log(
    "WINDOWS / BROWSER MANUAL CHECKS STILL REQUIRED: real Chrome inline <video> playback across 16:9/9:16/1:1, real VLC/Windows Media Player playback, real Windows uvicorn FastAPI + FFmpeg/FFprobe render, and live MongoDB Atlas VideoJob inspection."
  );
}

runTests().catch((err) => {
  console.error("Phase 5.5.8 verification FAILED:", err);
  process.exit(1);
});
