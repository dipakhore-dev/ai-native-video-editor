import assert from "node:assert/strict";
import http from "node:http";
import express from "express";
import React from "react";
import { renderToString } from "react-dom/server";

import {
  deleteVideoJobController,
  getVideoJobController,
  listVideoJobsController,
} from "../server/controllers/videoProcessing.controller.ts";
import { VideoJobModel } from "../server/models/VideoJob.ts";
import { corsAllowlistMiddleware } from "../server/middleware/security.middleware.ts";
import { StoryboardCaptionPrepSection } from "../src/components/generator/StoryboardCaptionPrepSection.tsx";
import { StoryboardReviewPanel } from "../src/components/generator/StoryboardReviewPanel.tsx";
import { StoryboardVoiceoverPrepSection } from "../src/components/generator/StoryboardVoiceoverPrepSection.tsx";
import { StudioProvider } from "../src/context/StudioContext.tsx";
import { AiGeneratorPage } from "../src/pages/AiGeneratorPage.tsx";
import { ExportsPage } from "../src/pages/ExportsPage.tsx";
import type {
  ExportAttempt,
  MediaAsset,
  Project,
  VideoStoryboard,
} from "../src/types/studio.ts";
import { buildDefaultCompositionOptions, evaluateStoryboardCompositionReadiness } from "../src/utils/compositionValidation.ts";
import { composeStoryboardToProject } from "../src/utils/storyboardComposition.ts";
import {
  mapServerVideoJobToExportAttempt,
  upsertExportAttemptSafely,
} from "../src/utils/exportHistoryStorage.ts";
import {
  LOCAL_STORYBOARD_DRAFT_STORAGE_KEY,
  loadLocalStoryboardDraft,
  saveLocalStoryboardDraft,
} from "../src/utils/storyboard.ts";
import {
  computeStoryboardCaptionsSummary,
  generateScriptCaptionsForScene,
  getDefaultCaptionSettings,
} from "../src/utils/storyboardCaptions.ts";
import {
  computeStoryboardMediaSummary,
  createAssignmentFromAsset,
} from "../src/utils/storyboardMedia.ts";
import {
  computeNarrationFingerprint,
  computeStoryboardVoiceoverSummary,
  createSceneVoiceoverRecord,
} from "../src/utils/storyboardVoiceover.ts";
import { deriveWorkflowStageSummary } from "../src/utils/workflowStatus.ts";

let passed = 0;
function pass(label: string) {
  passed += 1;
  console.log(`[PASS] ${label}`);
}

function makeAsset(overrides: Partial<MediaAsset>): MediaAsset {
  const id = overrides.id || "asset_vid_1";
  const kind = overrides.kind || "video";
  return {
    id,
    name: overrides.name || `${id}.${kind === "audio" ? "wav" : kind === "image" ? "png" : "mp4"}`,
    kind,
    sizeBytes: overrides.sizeBytes ?? 120_000,
    duration: overrides.duration ?? (kind === "image" ? 0 : 8),
    mimeType:
      overrides.mimeType ??
      (kind === "audio" ? "audio/wav" : kind === "image" ? "image/png" : "video/mp4"),
    objectUrl: "",
    addedAt: "2026-12-06T00:00:00.000Z",
    width: kind === "audio" ? undefined : 1280,
    height: kind === "audio" ? undefined : 720,
    ...overrides,
  };
}

function makeSampleStoryboard(): VideoStoryboard {
  return {
    id: "sb_phase559_1",
    title: "Phase 5.5.9 Polish Test",
    description: "End-to-end polish storyboard",
    targetAudience: "Creators",
    sourceMode: "prompt-to-video",
    totalDuration: 15,
    aspectRatio: "16:9",
    style: "Cinematic",
    language: "English",
    backgroundMusicMood: "Ambient clean",
    fullNarrationScript: "Opening hook scene. Second explanatory scene.",
    captionText: "Opening hook. Second scene.",
    compositionReady: false,
    settings: {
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
    },
    scenes: [
      {
        id: "sc_1",
        title: "Opening Hook",
        duration: 7,
        startTime: 0,
        visualDescription: "Minimal studio workspace",
        mediaType: "image",
        mediaKeywords: ["studio", "workspace"],
        narration: "Opening hook scene.",
        onScreenText: "Opening hook.",
        cameraMotion: "slow-dolly-in",
        transition: "dissolve",
        effect: "cinematic",
      },
      {
        id: "sc_2",
        title: "Core Workflow",
        duration: 8,
        startTime: 7,
        visualDescription: "Timeline editing station",
        mediaType: "video",
        mediaKeywords: ["timeline", "editor"],
        narration: "Second explanatory scene.",
        onScreenText: "Second scene.",
        cameraMotion: "static",
        transition: "fade",
        effect: "none",
      },
    ],
    createdAt: "2026-12-06T00:00:00.000Z",
    updatedAt: "2026-12-06T00:01:00.000Z",
  };
}

function createMemoryWindowLocalStorage() {
  const store = new Map<string, string>();
  return {
    get length() {
      return store.size;
    },
    key(index: number) {
      return Array.from(store.keys())[index] ?? null;
    },
    getItem(k: string) {
      return store.get(k) ?? null;
    },
    setItem(k: string, v: string) {
      store.set(k, String(v));
    },
    removeItem(k: string) {
      store.delete(k);
    },
  };
}

async function runTests() {
  // 1. Workflow readiness transitions across full pipeline
  {
    const img = makeAsset({ id: "img_1", kind: "image" });
    const vid = makeAsset({ id: "vid_1", kind: "video", duration: 10 });
    const vo1 = makeAsset({ id: "vo_1", kind: "audio", duration: 3.5 });
    const vo2 = makeAsset({ id: "vo_2", kind: "audio", duration: 4.0 });
    const assets = [img, vid, vo1, vo2];

    const sb = makeSampleStoryboard();
    const initialOptions = buildDefaultCompositionOptions(sb);

    // Stage 1: Unassigned media
    const s1 = deriveWorkflowStageSummary({
      storyboard: sb,
      durationValid: true,
      mediaSummary: computeStoryboardMediaSummary(sb, assets, true),
      voiceoverSummary: computeStoryboardVoiceoverSummary(sb, assets, true),
      captionSummary: computeStoryboardCaptionsSummary(sb, assets),
      compositionReadiness: evaluateStoryboardCompositionReadiness(sb, assets, initialOptions, true),
      lastComposedProject: null,
      exportAttempts: [],
    });
    assert.equal(s1.stages.find((s) => s.id === "storyboard")?.state, "complete");
    assert.equal(s1.stages.find((s) => s.id === "media")?.state, "action_needed");
    assert.equal(s1.stages.find((s) => s.id === "composition")?.state, "action_needed");
    assert.equal(s1.overallLabel, "Prepare Storyboard Assets");

    // Assign visuals + voiceovers + captions
    sb.captionSettings = getDefaultCaptionSettings(sb);
    sb.scenes[0].mediaAssignment = createAssignmentFromAsset(sb.scenes[0], img, "16:9");
    sb.scenes[1].mediaAssignment = createAssignmentFromAsset(sb.scenes[1], vid, "16:9");
    sb.scenes[0].voiceover = createSceneVoiceoverRecord({
      scene: sb.scenes[0],
      mediaAssetId: vo1.id,
      provider: "espeak_ng",
      voiceId: "en",
      voiceLabel: "English",
      language: "en",
      speakingRate: 1.0,
      pitch: 0,
      volume: 1,
      format: "wav",
      mimeType: "audio/wav",
      durationSeconds: vo1.duration,
      sizeBytes: vo1.sizeBytes,
      sampleRateHz: 22050,
      channels: 1,
    });
    sb.scenes[1].voiceover = createSceneVoiceoverRecord({
      scene: sb.scenes[1],
      mediaAssetId: vo2.id,
      provider: "espeak_ng",
      voiceId: "en",
      voiceLabel: "English",
      language: "en",
      speakingRate: 1.0,
      pitch: 0,
      volume: 1,
      format: "wav",
      mimeType: "audio/wav",
      durationSeconds: vo2.duration,
      sizeBytes: vo2.sizeBytes,
      sampleRateHz: 22050,
      channels: 1,
    });
    sb.scenes[0].captions = generateScriptCaptionsForScene({
      scene: sb.scenes[0],
      storyboard: sb,
      voiceoverAsset: vo1,
      maxLines: 2,
    });
    sb.scenes[1].captions = generateScriptCaptionsForScene({
      scene: sb.scenes[1],
      storyboard: sb,
      voiceoverAsset: vo2,
      maxLines: 2,
    });
    sb.compositionReady = true;

    // Even when storyboard.compositionReady === true, if composed project was deleted -> NOT complete
    const deletedProjCheck = deriveWorkflowStageSummary({
      storyboard: sb,
      durationValid: true,
      mediaSummary: computeStoryboardMediaSummary(sb, assets, true),
      voiceoverSummary: computeStoryboardVoiceoverSummary(sb, assets, true),
      captionSummary: computeStoryboardCaptionsSummary(sb, assets),
      compositionReadiness: evaluateStoryboardCompositionReadiness(sb, assets, initialOptions, true),
      lastComposedProject: null,
      exportAttempts: [],
    });
    assert.equal(deletedProjCheck.stages.find((s) => s.id === "media")?.state, "complete");
    assert.equal(deletedProjCheck.stages.find((s) => s.id === "voiceover")?.state, "complete");
    assert.equal(deletedProjCheck.stages.find((s) => s.id === "captions")?.state, "complete");
    assert.equal(deletedProjCheck.stages.find((s) => s.id === "composition")?.state, "action_needed");
    assert.equal(deletedProjCheck.overallLabel, "Ready to Compose Timeline");

    // Compose timeline
    const composed = composeStoryboardToProject({
      storyboard: sb,
      mediaAssets: assets,
      options: initialOptions,
      isStorageReady: true,
    });
    const project: Project = composed.project;
    sb.lastComposedProjectId = project.id;
    sb.updatedAt = project.updatedAt;

    const afterCompose = deriveWorkflowStageSummary({
      storyboard: sb,
      durationValid: true,
      mediaSummary: computeStoryboardMediaSummary(sb, assets, true),
      voiceoverSummary: computeStoryboardVoiceoverSummary(sb, assets, true),
      captionSummary: computeStoryboardCaptionsSummary(sb, assets),
      compositionReadiness: evaluateStoryboardCompositionReadiness(sb, assets, initialOptions, true),
      lastComposedProject: project,
      exportAttempts: [],
    });
    assert.equal(afterCompose.stages.find((s) => s.id === "composition")?.state, "complete");
    assert.equal(afterCompose.stages.find((s) => s.id === "export")?.state, "action_needed");
    assert.equal(afterCompose.overallLabel, "Ready to Export MP4");

    // Edited storyboard after compose -> flags needsRecompose
    const editedSb: VideoStoryboard = {
      ...sb,
      updatedAt: new Date(Date.parse(project.updatedAt) + 5000).toISOString(),
    };
    const staleComposeCheck = deriveWorkflowStageSummary({
      storyboard: editedSb,
      durationValid: true,
      mediaSummary: computeStoryboardMediaSummary(editedSb, assets, true),
      voiceoverSummary: computeStoryboardVoiceoverSummary(editedSb, assets, true),
      captionSummary: computeStoryboardCaptionsSummary(editedSb, assets),
      compositionReadiness: evaluateStoryboardCompositionReadiness(editedSb, assets, initialOptions, true),
      lastComposedProject: project,
      exportAttempts: [],
    });
    assert.equal(staleComposeCheck.needsRecompose, true);
    assert.equal(staleComposeCheck.stages.find((s) => s.id === "composition")?.state, "action_needed");

    // Failed export -> export failed, earlier completed stages remain complete
    const failedExportAttempt: ExportAttempt = {
      id: "exp_fail_1",
      projectId: project.id,
      projectName: project.name,
      resolution: "1080p",
      format: "mp4",
      fps: 24,
      clipCount: project.clips.length,
      totalDuration: 15,
      status: "failed",
      message: "FFmpeg worker timed out",
      requestedAt: "2026-12-06T00:05:00.000Z",
      timelineSnapshotJson: "{}",
    };
    const afterFailedExport = deriveWorkflowStageSummary({
      storyboard: sb,
      durationValid: true,
      mediaSummary: computeStoryboardMediaSummary(sb, assets, true),
      voiceoverSummary: computeStoryboardVoiceoverSummary(sb, assets, true),
      captionSummary: computeStoryboardCaptionsSummary(sb, assets),
      compositionReadiness: evaluateStoryboardCompositionReadiness(sb, assets, initialOptions, true),
      lastComposedProject: project,
      exportAttempts: [failedExportAttempt],
    });
    assert.equal(afterFailedExport.stages.find((s) => s.id === "media")?.state, "complete");
    assert.equal(afterFailedExport.stages.find((s) => s.id === "composition")?.state, "complete");
    assert.equal(afterFailedExport.stages.find((s) => s.id === "export")?.state, "failed");
    assert.equal(afterFailedExport.overallState, "failed");

    // Retried Verified MP4 completed export
    const verifiedExportAttempt: ExportAttempt = {
      id: "exp_ok_1",
      projectId: project.id,
      projectName: project.name,
      resolution: "1080p",
      format: "mp4",
      fps: 24,
      clipCount: project.clips.length,
      totalDuration: 15,
      status: "completed",
      message: "Exported cleanly",
      requestedAt: "2026-12-06T00:06:00.000Z",
      timelineSnapshotJson: "{}",
      outputFilename: "final.mp4",
      outputSizeBytes: 980_000,
      validated: true,
      outputDurationSeconds: 14.5,
      outputDimensions: "1920x1080",
    };
    const afterVerifiedExport = deriveWorkflowStageSummary({
      storyboard: sb,
      durationValid: true,
      mediaSummary: computeStoryboardMediaSummary(sb, assets, true),
      voiceoverSummary: computeStoryboardVoiceoverSummary(sb, assets, true),
      captionSummary: computeStoryboardCaptionsSummary(sb, assets),
      compositionReadiness: evaluateStoryboardCompositionReadiness(sb, assets, initialOptions, true),
      lastComposedProject: project,
      exportAttempts: [verifiedExportAttempt, failedExportAttempt],
    });
    assert.equal(afterVerifiedExport.hasVerifiedMp4, true);
    assert.equal(afterVerifiedExport.overallState, "complete");
    assert.equal(afterVerifiedExport.overallLabel, "Verified MP4 Delivered");
    pass("1. Workflow stage transitions, deleted project check, stale compose check, failure isolation & Verified MP4 detection");
  }

  // 2. Refresh / persistence recovery strips stale "generating" and "queued" states on loadLocalStoryboardDraft
  {
    const prevWindow = (globalThis as { window?: unknown }).window;
    const memStorage = createMemoryWindowLocalStorage();
    (globalThis as { window?: { localStorage: unknown } }).window = {
      localStorage: memStorage,
    };

    try {
      const sb = makeSampleStoryboard();
      sb.scenes[0].voiceover = {
        sceneId: "sc_1",
        provider: "espeak_ng",
        voiceId: "en",
        voiceLabel: "English",
        language: "en",
        speakingRate: 1,
        pitch: 0,
        volume: 1,
        format: "wav",
        mimeType: "audio/wav",
        durationSeconds: 0,
        sizeBytes: 0,
        sampleRateHz: 22050,
        channels: 1,
        narrationFingerprint: computeNarrationFingerprint({
          text: sb.scenes[0].narration,
          language: "en",
          provider: "espeak_ng",
          voiceId: "en",
          speakingRate: 1,
          pitch: 0,
        }),
        generatedAt: "2026-12-06T00:00:00.000Z",
        status: "generating",
      };
      sb.scenes[0].captions = {
        sceneId: "sc_1",
        mode: "audio",
        timingSource: "audio_transcription",
        language: "en",
        status: "queued",
        segments: [],
        fingerprint: "fp_1",
        sourceNarrationSnapshot: sb.scenes[0].narration,
        generatedAt: "2026-12-06T00:00:00.000Z",
        hasManualEdits: false,
      };
      // Write raw unsanitized JSON to simulate a sudden tab close mid-request
      memStorage.setItem(
        `${LOCAL_STORYBOARD_DRAFT_STORAGE_KEY}:local`,
        JSON.stringify({
          id: sb.id,
          title: sb.title,
          status: "draft",
          storyboard: sb,
          savedAt: sb.updatedAt,
        })
      );

      const loaded = loadLocalStoryboardDraft("local");
      assert.ok(loaded, "Draft must restore from storage");
      assert.equal(loaded.storyboard.scenes[0].voiceover?.status, "failed");
      assert.equal(loaded.storyboard.scenes[0].captions?.status, "none");

      // Also verify saveLocalStoryboardDraft + load roundtrip cleanly preserves ready state
      sb.scenes[0].voiceover!.mediaAssetId = "vo_asset_1";
      sb.scenes[0].voiceover!.status = "generating";
      saveLocalStoryboardDraft(
        {
          id: sb.id,
          title: sb.title,
          status: "draft",
          storyboard: sb,
          savedAt: sb.updatedAt,
        },
        "local"
      );
      const reloaded = loadLocalStoryboardDraft("local");
      assert.equal(reloaded?.storyboard.scenes[0].voiceover?.status, "ready");
      pass("2. Crash/refresh persistence recovery sanitizes stale generating/queued states cleanly on both save and load");
    } finally {
      if (prevWindow === undefined) {
        delete (globalThis as { window?: unknown }).window;
      } else {
        (globalThis as { window?: unknown }).window = prevWindow;
      }
    }
  }

  // 3. ExportAttempt validated/outputDimensions/outputDurationSeconds mapping & upsert deduplication
  {
    const mapped = mapServerVideoJobToExportAttempt({
      _id: "657000000000000000000999",
      operation: "export_mp4",
      status: "completed",
      sourceFilename: "scene.mp4",
      projectId: "proj_1",
      inputParams: {
        client_job_id: "exp_local_123",
        resolution: "1080p",
        fps: 24,
        export_profile: "balanced",
        timeline_spec: JSON.stringify({
          project: { name: "Polish Demo", aspectRatio: "16:9", durationSeconds: 14.5 },
          clips: [{ id: "c1" }],
          burnSubtitles: true,
        }),
      },
      result: {
        outputFilename: "polish-demo.mp4",
        outputSizeBytes: 512_000,
        encoderUsed: "libx264",
        exportProfile: "balanced",
        validated: true,
        outputDurationSeconds: 14.48,
        outputDimensions: "1920x1080",
      },
      createdAt: "2026-12-06T01:00:00.000Z",
    });

    assert.ok(mapped);
    assert.equal(mapped.validated, true);
    assert.equal(mapped.outputDurationSeconds, 14.48);
    assert.equal(mapped.outputDimensions, "1920x1080");

    // Upserting duplicate server/local records merges cleanly without duplicates
    const localInitial: ExportAttempt = {
      id: "exp_local_123",
      clientJobId: "exp_local_123",
      projectId: "proj_1",
      projectName: "Polish Demo",
      resolution: "1080p",
      format: "mp4",
      fps: 24,
      clipCount: 1,
      totalDuration: 14.5,
      status: "completed",
      message: "Saved",
      requestedAt: "2026-12-06T01:00:00.000Z",
      timelineSnapshotJson: "{}",
      validated: true,
      outputDurationSeconds: 14.48,
      outputDimensions: "1920x1080",
    };
    const merged = upsertExportAttemptSafely([localInitial], mapped);
    assert.equal(merged.length, 1);
    assert.equal(merged[0].id, "exp_local_123");
    assert.equal(merged[0].validated, true);
    assert.equal(merged[0].outputDimensions, "1920x1080");
    pass("3. ExportAttempt validated metadata persistence, server job mapping & deduplicated upsert");
  }

  // 4. CORS Expose-Headers includes X-Export-Validated, X-Export-Duration, X-Export-Dimensions
  {
    const app = express();
    app.use(corsAllowlistMiddleware);
    app.get("/api/ping", (_req, res) => {
      res.json({ ok: true });
    });

    const server = await new Promise<http.Server>((resolve) => {
      const s = app.listen(0, "127.0.0.1", () => resolve(s));
    });
    try {
      const addr = server.address() as { port: number };
      const resp = await fetch(`http://127.0.0.1:${addr.port}/api/ping`, {
        headers: { Origin: `http://127.0.0.1:${addr.port}` },
      });
      assert.equal(resp.status, 200);
      const expose = (resp.headers.get("access-control-expose-headers") || "").toLowerCase();
      assert.ok(expose.includes("x-export-validated"), "Must expose X-Export-Validated");
      assert.ok(expose.includes("x-export-duration"), "Must expose X-Export-Duration");
      assert.ok(expose.includes("x-export-dimensions"), "Must expose X-Export-Dimensions");
      pass("4. CORS Access-Control-Expose-Headers exposes MP4 verification & dimension headers");
    } finally {
      await new Promise<void>((resolve) => server.close(() => resolve()));
    }
  }

  // 5. Video job controllers sanitize internal 500 error details
  {
    const origFind = VideoJobModel.find;
    (VideoJobModel as unknown as { find: () => unknown }).find = () => {
      throw new Error("EACCES C:\\Users\\Admin\\secret\\db.key internal stack");
    };
    try {
      let statusCode = 200;
      let payload: Record<string, unknown> = {};
      await listVideoJobsController(
        { userId: "657000000000000000000001", query: {} } as never,
        {
          status(code: number) {
            statusCode = code;
            return this;
          },
          json(body: Record<string, unknown>) {
            payload = body;
            return this;
          },
        } as never
      );
      assert.equal(statusCode, 500);
      assert.equal(payload.error, "Failed to list video processing jobs.");
      assert.ok(!String(payload.error).includes("C:\\Users"));
    } finally {
      (VideoJobModel as unknown as { find: unknown }).find = origFind;
    }

    const origFindOne = VideoJobModel.findOne;
    (VideoJobModel as unknown as { findOne: () => unknown }).findOne = () => {
      throw new Error("Mongo internal URI mongodb+srv://user:pass@cluster");
    };
    try {
      let statusCode = 200;
      let payload: Record<string, unknown> = {};
      await getVideoJobController(
        { userId: "657000000000000000000001", params: { id: "657000000000000000000002" } } as never,
        {
          status(code: number) {
            statusCode = code;
            return this;
          },
          json(body: Record<string, unknown>) {
            payload = body;
            return this;
          },
        } as never
      );
      assert.equal(statusCode, 500);
      assert.equal(payload.error, "Failed to fetch video processing job.");
      assert.ok(!String(payload.error).includes("mongodb+srv"));
    } finally {
      (VideoJobModel as unknown as { findOne: unknown }).findOne = origFindOne;
    }

    const origDeleteFindOne = VideoJobModel.findOne;
    (VideoJobModel as unknown as { findOne: () => unknown }).findOne = () => {
      throw new Error("/tmp/private-path stack error");
    };
    try {
      let statusCode = 200;
      let payload: Record<string, unknown> = {};
      await deleteVideoJobController(
        { userId: "657000000000000000000001", params: { id: "657000000000000000000002" } } as never,
        {
          status(code: number) {
            statusCode = code;
            return this;
          },
          json(body: Record<string, unknown>) {
            payload = body;
            return this;
          },
        } as never
      );
      assert.equal(statusCode, 500);
      assert.equal(payload.error, "Failed to delete video processing job.");
      assert.ok(!String(payload.error).includes("/tmp/private-path"));
    } finally {
      (VideoJobModel as unknown as { findOne: unknown }).findOne = origDeleteFindOne;
    }
    pass("5. VideoJob list/get/delete controllers return sanitized fallback errors on 500");
  }

  // 6. UI SSR checks (legacy isolated props preserved + live workflow strip + Verified MP4)
  {
    const sb = makeSampleStoryboard();
    const img = makeAsset({ id: "img_1", kind: "image" });

    // Voiceover Prep: default vs compositionSupported=true
    const voDefaultHtml = renderToString(
      React.createElement(StoryboardVoiceoverPrepSection, {
        storyboard: sb,
        summary: computeStoryboardVoiceoverSummary(sb, [img], true),
        ttsStatus: null,
        ttsLoading: false,
        ttsError: null,
        voices: [],
        isAuthenticated: true,
        batchState: {
          active: false,
          currentSceneId: null,
          completedCount: 0,
          totalCount: 0,
          statusMessage: null,
        },
        onRefreshTts: () => undefined,
        onChangeGlobalSettings: () => undefined,
        onGenerateMissingOrStale: () => undefined,
        onRegenerateAll: () => undefined,
        onCancelBatch: () => undefined,
        onClearAllVoiceovers: () => undefined,
      })
    );
    assert.ok(voDefaultHtml.includes("Composition Ready: No (Phase 5.5.4+)"));

    const voLiveHtml = renderToString(
      React.createElement(StoryboardVoiceoverPrepSection, {
        storyboard: sb,
        summary: computeStoryboardVoiceoverSummary(sb, [img], true),
        ttsStatus: null,
        ttsLoading: false,
        ttsError: null,
        voices: [],
        isAuthenticated: true,
        batchState: {
          active: false,
          currentSceneId: null,
          completedCount: 0,
          totalCount: 0,
          statusMessage: null,
        },
        onRefreshTts: () => undefined,
        onChangeGlobalSettings: () => undefined,
        onGenerateMissingOrStale: () => undefined,
        onRegenerateAll: () => undefined,
        onCancelBatch: () => undefined,
        onClearAllVoiceovers: () => undefined,
        compositionSupported: true,
      })
    );
    assert.ok(voLiveHtml.includes("Composition: Ready below"));

    // Caption Prep: default vs compositionSupported=true
    const capDefaultHtml = renderToString(
      React.createElement(StoryboardCaptionPrepSection, {
        storyboard: sb,
        summary: computeStoryboardCaptionsSummary(sb, [img]),
        captionsStatus: null,
        captionsLoading: false,
        captionsError: null,
        isAuthenticated: true,
        readyVoiceoverCount: 0,
        batchState: {
          active: false,
          mode: "script",
          currentSceneId: null,
          completedCount: 0,
          totalCount: 0,
          statusMessage: null,
        },
        onRefreshCaptionsStatus: () => undefined,
        onChangeCaptionSettings: () => undefined,
        onGenerateMissingOrStale: () => undefined,
        onRegenerateAll: () => undefined,
        onCancelBatch: () => undefined,
        onClearAllCaptions: () => undefined,
      })
    );
    assert.ok(capDefaultHtml.includes("Composition Ready: No (Phase 5.5.5)"));

    const capLiveHtml = renderToString(
      React.createElement(StoryboardCaptionPrepSection, {
        storyboard: sb,
        summary: computeStoryboardCaptionsSummary(sb, [img]),
        captionsStatus: null,
        captionsLoading: false,
        captionsError: null,
        isAuthenticated: true,
        readyVoiceoverCount: 0,
        batchState: {
          active: false,
          mode: "script",
          currentSceneId: null,
          completedCount: 0,
          totalCount: 0,
          statusMessage: null,
        },
        onRefreshCaptionsStatus: () => undefined,
        onChangeCaptionSettings: () => undefined,
        onGenerateMissingOrStale: () => undefined,
        onRegenerateAll: () => undefined,
        onCancelBatch: () => undefined,
        onClearAllCaptions: () => undefined,
        compositionSupported: true,
      })
    );
    assert.ok(capLiveHtml.includes("Composition: Ready below"));

    // StoryboardReviewPanel renders workflow strip + Open Composed Editor + View Exports + Composition: Ready below
    sb.scenes[0].mediaAssignment = createAssignmentFromAsset(sb.scenes[0], img, "16:9");
    sb.scenes[1].mediaAssignment = createAssignmentFromAsset(
      sb.scenes[1],
      makeAsset({ id: "vid_1", kind: "video", duration: 10 }),
      "16:9"
    );
    const composed = composeStoryboardToProject({
      storyboard: sb,
      mediaAssets: [img, makeAsset({ id: "vid_1", kind: "video", duration: 10 })],
      options: buildDefaultCompositionOptions(sb),
      isStorageReady: true,
    });
    const exportAttempt: ExportAttempt = {
      id: "exp_ssr_1",
      projectId: composed.project.id,
      projectName: composed.project.name,
      resolution: "1080p",
      format: "mp4",
      fps: 24,
      clipCount: composed.project.clips.length,
      totalDuration: 15,
      status: "completed",
      message: "Verified",
      requestedAt: "2026-12-06T01:00:00.000Z",
      timelineSnapshotJson: "{}",
      validated: true,
      outputDurationSeconds: 14.8,
      outputDimensions: "1920x1080",
    };

    const panelHtml = renderToString(
      React.createElement(StoryboardReviewPanel, {
        storyboard: sb,
        mediaAssets: [img, makeAsset({ id: "vid_1", kind: "video", duration: 10 })],
        idbHydrating: false,
        onChange: () => undefined,
        onSaveDraft: () => undefined,
        onRegenerate: () => undefined,
        savingDraft: false,
        saveStatusMessage: null,
        saveError: null,
        regenerating: false,
        isAuthenticated: true,
        lastComposedProject: composed.project,
        exportAttempts: [exportAttempt],
        onComposeStoryboard: async () => undefined,
        onOpenLastComposedProject: () => undefined,
        onOpenExports: () => undefined,
      })
    ).replace(/<!--\s*-->/g, "");
    assert.ok(panelHtml.includes("Pipeline Progress"));
    assert.ok(panelHtml.includes("1. Storyboard"));
    assert.ok(panelHtml.includes("6. MP4 Delivery"));
    assert.ok(panelHtml.includes("Verified MP4 Delivered"));
    assert.ok(panelHtml.includes("Open Composed Editor"));
    assert.ok(panelHtml.includes("View Exports"));
    assert.ok(panelHtml.includes("Composition: Ready below"));

    const aiPageHtml = renderToString(
      React.createElement(StudioProvider, null, React.createElement(AiGeneratorPage))
    );
    assert.ok(aiPageHtml.includes("AI Script &amp; Storyboard Generator"));

    const exportsPageHtml = renderToString(
      React.createElement(StudioProvider, null, React.createElement(ExportsPage))
    );
    assert.ok(exportsPageHtml.includes("Export History"));

    pass("6. SSR checks verify Workflow Progress Strip, backward-compatible prep props, and Studio pages");
  }

  console.log(`\nPhase 5.5.9 Verification Summary: ${passed} passed, 0 failed.`);
}

runTests().catch((err) => {
  console.error("Phase 5.5.9 verification failed:", err);
  process.exit(1);
});
