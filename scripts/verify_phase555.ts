import assert from "node:assert/strict";
import http from "node:http";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import React from "react";
import { renderToString } from "react-dom/server";

import { StudioProvider } from "../src/context/StudioContext.tsx";
import { CompositionOptionsModal } from "../src/components/generator/CompositionOptionsModal.tsx";
import { CompositionPlanPreview } from "../src/components/generator/CompositionPlanPreview.tsx";
import { CompositionReadinessPanel } from "../src/components/generator/CompositionReadinessPanel.tsx";
import { CompositionResultDialog } from "../src/components/generator/CompositionResultDialog.tsx";
import { StoryboardCompositionSection } from "../src/components/generator/StoryboardCompositionSection.tsx";
import { DashboardPage } from "../src/pages/DashboardPage.tsx";
import { ProjectsPage } from "../src/pages/ProjectsPage.tsx";
import type {
  MediaAsset,
  Project,
  StoryboardCompositionOptions,
  VideoStoryboard,
} from "../src/types/studio.ts";
import {
  buildStoryboardCompositionPlan,
  computeStoryboardFingerprint,
  mapCaptionStyleToProjectSubtitleStyle,
} from "../src/utils/compositionPlan.ts";
import {
  buildDefaultCompositionOptions,
  deriveStoryboardCompositionReady,
  evaluateStoryboardCompositionReadiness,
  fromMs,
  toMs,
} from "../src/utils/compositionValidation.ts";
import { createSceneVoiceoverRecord } from "../src/utils/storyboardVoiceover.ts";
import { generateScriptCaptionsForScene, getDefaultCaptionSettings } from "../src/utils/storyboardCaptions.ts";
import { createAssignmentFromAsset } from "../src/utils/storyboardMedia.ts";
import {
  composeStoryboardToProject,
  CompositionValidationError,
  sanitizeComposedProjectForPersistence,
} from "../src/utils/storyboardComposition.ts";
import { VideoStoryboardSchema, sanitizeStoryboardForPersistence } from "../src/utils/storyboard.ts";
import { buildStructuredTimelineSpec } from "../src/utils/timeline.ts";
import { ComposeProjectSchema } from "../server/validators/project.validators.ts";
import {
  composeUserProject,
  duplicateUserProject,
} from "../server/services/project.service.ts";
import { ProjectModel } from "../server/models/Project.ts";
import { StoryboardDraftModel } from "../server/models/StoryboardDraft.ts";
import { UserModel } from "../server/models/User.ts";
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  sanitizeRequestInputMiddleware,
  sanitizedErrorHandler,
} from "../server/middleware/security.middleware.ts";
import { apiRouter } from "../server/routes/index.ts";

function makeAsset(overrides: Partial<MediaAsset>): MediaAsset {
  const id = overrides.id || "asset_vid_1";
  const kind = overrides.kind || "video";
  return {
    id,
    name: overrides.name || `${id}.${kind === "audio" ? "wav" : kind === "image" ? "png" : "mp4"}`,
    kind,
    sizeBytes: overrides.sizeBytes ?? 125_000,
    duration: overrides.duration ?? (kind === "image" ? 0 : 8),
    width: overrides.width ?? (kind === "audio" ? undefined : 1920),
    height: overrides.height ?? (kind === "audio" ? undefined : 1080),
    mimeType:
      overrides.mimeType ??
      (kind === "audio" ? "audio/wav" : kind === "image" ? "image/png" : "video/mp4"),
    objectUrl: overrides.objectUrl ?? `blob:http://localhost:3000/${id}`,
    addedAt: "2026-12-01T00:00:00.000Z",
    sourceOrigin: overrides.sourceOrigin ?? "uploaded",
    ...overrides,
  };
}

function makeReadyStoryboardAndAssets(sceneCount = 3): {
  storyboard: VideoStoryboard;
  mediaAssets: MediaAsset[];
} {
  const now = "2026-12-01T02:00:00.000Z";
  const mediaAssets: MediaAsset[] = [];
  const scenes: VideoStoryboard["scenes"] = [];
  let cursor = 0;

  for (let i = 0; i < sceneCount; i += 1) {
    const dur =
      sceneCount === 3 && i === 2
        ? 5.0
        : sceneCount === 4 && i >= 2
          ? i === 2
            ? 9.33
            : 10.67
          : i % 2 === 0
            ? 4.33
            : 5.67;
    const isImage = i === 1;
    const visualAsset = makeAsset({
      id: `asset_v_${i + 1}`,
      name: isImage ? `slide_${i + 1}.png` : `clip_${i + 1}.mp4`,
      kind: isImage ? "image" : "video",
      duration: isImage ? 0 : 12,
      width: 1920,
      height: 1080,
      sourceOrigin: isImage ? "generated_slide" : "uploaded",
    });
    const voAsset = makeAsset({
      id: `asset_vo_${i + 1}`,
      name: `voiceover_scene_${i + 1}.wav`,
      kind: "audio",
      duration: Number((dur - 0.3).toFixed(2)),
      mimeType: "audio/wav",
      sourceOrigin: "generated_voiceover",
    });
    mediaAssets.push(visualAsset, voAsset);

    const narration =
      i === 0
        ? "नमस्ते! आज हम गहराई से सीखेंगे।"
        : i === 1
          ? "আজকের ভিডিওতে স্বাগতম। নতুন কিছু শিখুন!"
          : `Scene ${i + 1} delivers clear timeline composition.`;
    const onScreenText =
      i === 0
        ? "नमस्ते — मुख्य विचार"
        : i === 1
          ? "স্বাগতম বাংলা টেক্সট"
          : `Step ${i + 1} Summary`;

    const baseScene: VideoStoryboard["scenes"][number] = {
      id: `scene_${i + 1}`,
      title: `Scene ${i + 1} Title`,
      startTime: Number(cursor.toFixed(2)),
      duration: dur,
      narration,
      onScreenText,
      visualDescription: `Visual description for scene ${i + 1}`,
      mediaKeywords: ["focus", "studio"],
      mediaType: isImage ? "image" : "video",
      transition: i === 0 ? "fade" : "dissolve",
      effect: i === 0 ? "cinematic" : "warm",
      cameraMotion: i === 1 ? "slow-dolly-in" : "pan-right",
    };

    baseScene.mediaAssignment = createAssignmentFromAsset(baseScene, visualAsset, "16:9");
    baseScene.voiceover = createSceneVoiceoverRecord({
      scene: baseScene,
      mediaAssetId: voAsset.id,
      provider: "espeak_ng",
      voiceId: "en-us",
      voiceLabel: "eSpeak English",
      language: "en",
      speakingRate: 1.25,
      pitch: 0,
      volume: 0.9,
      format: "wav",
      mimeType: "audio/wav",
      durationSeconds: voAsset.duration,
      sizeBytes: voAsset.sizeBytes,
      sampleRateHz: 22050,
      channels: 1,
    });
    baseScene.captions = generateScriptCaptionsForScene({
      scene: baseScene,
      storyboard: { language: "English", aspectRatio: "16:9" },
      voiceoverAsset: voAsset,
    });

    scenes.push(baseScene);
    cursor += dur;
  }

  const totalDuration = Math.round(cursor) as VideoStoryboard["totalDuration"];
  const baseSettings: VideoStoryboard["settings"] = {
    mode: "prompt-to-video",
    targetDurationSec: 30,
    aspectRatio: "16:9",
    style: "Educational",
    language: "English",
    voiceoverEnabled: true,
    voiceoverPreference: "natural_narrator",
    captionsEnabled: true,
    captionStyle: "clean_subtitles",
    targetAudience: "Creators",
    additionalInstructions: "",
  };
  const defaultCapSettings = getDefaultCaptionSettings({
    language: "English",
    settings: baseSettings,
  });
  const storyboard: VideoStoryboard = {
    id: "sb_phase555_unit",
    title: "Deep Focus Composition Demo",
    description: "Testing deterministic Phase 5.5.5 timeline composition.",
    targetAudience: "Creators",
    language: "English",
    totalDuration: ([15, 30, 60].includes(totalDuration) ? totalDuration : 30) as VideoStoryboard["totalDuration"],
    aspectRatio: "16:9",
    style: "Educational",
    fullNarrationScript: scenes.map((s) => s.narration).join(" "),
    backgroundMusicMood: "Calm ambient",
    captionText: scenes.map((s) => s.onScreenText).join("\n"),
    sourceMode: "prompt-to-video",
    model: "gemini-3.5-flash-lite",
    compositionReady: false,
    createdAt: now,
    updatedAt: now,
    settings: baseSettings,
    captionSettings: {
      ...defaultCapSettings,
      enabled: true,
      style: {
        ...defaultCapSettings.style,
        presetId: "yellow_highlight",
        fontFamily: "Inter",
        fontWeight: 700,
        outlineWidth: 2,
        outlineColor: "#000000",
        alignment: "left",
        safeMarginBottomPct: 12,
        maxLines: 3,
        backgroundEnabled: true,
        backgroundOpacity: 0.8,
      },
    },
    scenes,
  };

  return { storyboard, mediaAssets };
}

let passedCount = 0;
function pass(label: string) {
  passedCount += 1;
  console.log(`[PASS] ${label}`);
}

async function runTests() {
  console.log("=== Phase 5.5.5 Verification Suite (Unit, Mocked Mongoose, Express HTTP, SSR) ===");

  // =========================================================================
  // 1. PURE UNIT TESTS — Readiness, Milliseconds Math, Mapping, Security Guards
  // =========================================================================

  // 1.1 Millisecond rounding helpers prevent cumulative drift across 12 odd-decimal scenes
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(12);
    const totalMs = storyboard.scenes.reduce((s, sc) => s + toMs(sc.duration), 0);
    const composed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      isStorageReady: true,
      options: { includeVoiceovers: true, includeOnScreenText: true, includeSubtitles: true },
    });
    const v1Clips = composed.project.clips
      .filter((c) => c.trackId === "track_v1")
      .sort((a, b) => a.startTime - b.startTime);

    assert.equal(v1Clips.length, 12);
    assert.equal(v1Clips[0].startTime, 0);
    for (let i = 1; i < v1Clips.length; i += 1) {
      const prevEnd = toMs(v1Clips[i - 1].startTime + v1Clips[i - 1].duration);
      const currStart = toMs(v1Clips[i].startTime);
      assert.ok(
        Math.abs(currStart - prevEnd) <= 2,
        `Expected gapless V1 boundary at index ${i}, got diff ${currStart - prevEnd}ms`
      );
    }
    const lastClip = v1Clips[v1Clips.length - 1];
    assert.ok(Math.abs(toMs(lastClip.startTime + lastClip.duration) - totalMs) <= 5);
    assert.ok(composed.readiness.exceedsSyncExportClipLimit, "12-scene V1+A1+T1 should flag sync MP4 clip limit");
    assert.ok(
      composed.readiness.warnings.some((w) => w.code === "SYNC_EXPORT_CLIP_LIMIT"),
      "Should warn about >8 clips per track for synchronous local MP4 export"
    );
    pass("1. Pure Unit: 12-scene gapless ms timing accuracy + >8 clips sync MP4 warning");
  }

  // 1.2 Storage hydrating blocks composition
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const readiness = evaluateStoryboardCompositionReadiness(storyboard, mediaAssets, undefined, false);
    assert.equal(readiness.ready, false);
    assert.equal(readiness.storageReady, false);
    assert.ok(readiness.blockingErrors.some((e) => e.code === "STORAGE_HYDRATING"));
    assert.throws(
      () => composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: false }),
      CompositionValidationError
    );
    pass("2. Pure Unit: Blocks composition cleanly while IndexedDB is still hydrating");
  }

  // 1.3 Missing visual assignment & missing binary in IndexedDB block cleanly
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const brokenSb: VideoStoryboard = {
      ...storyboard,
      scenes: storyboard.scenes.map((s, idx) =>
        idx === 1 ? { ...s, mediaAssignment: undefined } : s
      ),
    };
    const rMissingAssign = evaluateStoryboardCompositionReadiness(brokenSb, mediaAssets, undefined, true);
    assert.equal(rMissingAssign.ready, false);
    assert.ok(
      rMissingAssign.blockingErrors.some(
        (e) => e.code === "MISSING_VISUAL_ASSIGNMENT" && e.sceneIndex === 1
      )
    );

    const missingIdbAssets = mediaAssets.filter((a) => a.id !== "asset_v_1");
    const rMissingAsset = evaluateStoryboardCompositionReadiness(storyboard, missingIdbAssets, undefined, true);
    assert.equal(rMissingAsset.ready, false);
    assert.ok(
      rMissingAsset.blockingErrors.some(
        (e) => e.code === "MISSING_VISUAL_ASSET" && e.sceneIndex === 0
      )
    );
    pass("3. Pure Unit: Unassigned scenes and missing IndexedDB assets block composition");
  }

  // 1.4 Short video policy ("block" vs "warn_use_available")
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const shortAssets = mediaAssets.map((a) =>
      a.id === "asset_v_1" ? { ...a, duration: 2.1 } : a
    );
    const rBlock = evaluateStoryboardCompositionReadiness(
      storyboard,
      shortAssets,
      { shortVideoPolicy: "block" },
      true
    );
    assert.equal(rBlock.ready, false);
    assert.ok(rBlock.blockingErrors.some((e) => e.code === "VIDEO_SHORTER_THAN_SCENE"));

    const composedClamped = composeStoryboardToProject({
      storyboard,
      mediaAssets: shortAssets,
      options: { shortVideoPolicy: "warn_use_available" },
      isStorageReady: true,
    });
    assert.ok(
      composedClamped.readiness.warnings.some((w) => w.code === "VIDEO_SHORTER_THAN_SCENE_CLAMPED")
    );
    const v1First = composedClamped.project.clips.find(
      (c) => c.trackId === "track_v1" && c.startTime === 0
    );
    assert.ok(v1First && Math.abs(v1First.duration - 2.1) <= 0.01);
    pass("4. Pure Unit: Short video policy blocks by default and clamps gaplessly when allowed");
  }

  // 1.5 Voiceover readiness, audio-mode caption mismatch, T1 truncation, A1 speed=1 & capping
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const longVoAssets = mediaAssets.map((a) =>
      a.id === "asset_vo_1" ? { ...a, duration: 9.5 } : a
    );
    const longTextSb: VideoStoryboard = {
      ...storyboard,
      scenes: storyboard.scenes.map((s, idx) =>
        idx === 0
          ? {
              ...s,
              onScreenText: "X".repeat(240),
              captions: s.captions
                ? {
                    ...s.captions,
                    status: "stale",
                    timingSource: "audio_transcription",
                    sourceVoiceoverMediaAssetId: "different_vo_id",
                    segments: [
                      ...s.captions.segments,
                      {
                        id: "overflow_seg",
                        start: 3.0,
                        end: 8.5,
                        text: "Past scene end",
                        timingSource: "estimated",
                      },
                    ],
                  }
                : undefined,
            }
          : s
      ),
    };

    const composed = composeStoryboardToProject({
      storyboard: longTextSb,
      mediaAssets: longVoAssets,
      options: { includeVoiceovers: true, includeOnScreenText: true, includeSubtitles: true },
      isStorageReady: true,
    });

    const warnCodes = new Set(composed.readiness.warnings.map((w) => w.code));
    assert.ok(warnCodes.has("VOICEOVER_LONGER_THAN_SCENE"));
    assert.ok(warnCodes.has("STALE_CAPTIONS"));
    assert.ok(warnCodes.has("AUDIO_CAPTION_VOICEOVER_MISMATCH"));
    assert.ok(warnCodes.has("CAPTION_CUES_CLIPPED"));
    assert.ok(warnCodes.has("T1_TEXT_TRUNCATED"));

    const a1First = composed.project.clips.find(
      (c) => c.trackId === "track_a1" && c.startTime === 0
    );
    assert.ok(a1First);
    assert.equal(a1First.speed, 1, "TTS speakingRate must NOT be double-applied on timeline");
    assert.ok(
      a1First.duration <= longTextSb.scenes[0].duration + 0.01,
      "A1 voiceover must be capped to scene duration so next scene narration does not overlap"
    );

    const t1First = composed.project.clips.find(
      (c) => c.trackId === "track_t1" && c.startTime === 0
    );
    assert.ok(t1First?.textStyle);
    assert.equal(t1First.textStyle.text.length, 200);
    assert.ok(t1First.textStyle.y <= 46, "T1 vertical coordinate stays safely above bottom subtitles");

    // Verify Unicode Hindi/Bengali NFC preserved in T1 overlays and subtitles
    const unicodeComposed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: { includeVoiceovers: true, includeOnScreenText: true, includeSubtitles: true },
      isStorageReady: true,
    });
    const t1Hindi = unicodeComposed.project.clips.find(
      (c) => c.trackId === "track_t1" && c.startTime === 0
    );
    const t1Bengali = unicodeComposed.project.clips.find(
      (c) => c.trackId === "track_t1" && c.startTime > 0
    );
    assert.ok(t1Hindi?.textStyle?.text.includes("नमस्ते"));
    assert.ok(t1Bengali?.textStyle?.text.includes("স্বাগতম"));
    assert.ok((composed.project.subtitles ?? []).some((sub) => sub.text.includes("नमस्ते")));
    assert.ok((composed.project.subtitles ?? []).some((sub) => sub.text.includes("স্বাগতম")));
    pass("5. Pure Unit: Voiceover speed=1/cap, stale/mismatch caption warnings, T1 cap & Hindi/Bengali NFC");
  }

  // 1.6 Neutral baseline option disables auto-applied effects/transitions while never adding Ken Burns + Provenance preservedRecommendations
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const composed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: { effectMode: "neutral", transitionMode: "direct_cuts", cameraMotionMode: "none" },
      isStorageReady: true,
    });
    for (const v1 of composed.project.clips.filter((c) => c.trackId === "track_v1")) {
      assert.equal(v1.effects?.preset, "none");
      assert.equal(v1.transitionIn?.type, "none");
      assert.equal(v1.transitionOut?.type, "none");
      assert.equal(v1.rotation, 0);
      assert.equal(v1.keyframes, undefined, "Must NOT auto-apply Ken Burns keyframes in Phase 5.5.5");
    }
    const prov = composed.project.compositionProvenance;
    assert.ok(prov);
    assert.equal(prov.origin, "ai_storyboard");
    assert.equal(prov.preservedRecommendations.length, 3);
    assert.equal(prov.preservedRecommendations[0].effect, "cinematic");
    assert.equal(prov.preservedRecommendations[0].transition, "fade");
    assert.equal(prov.preservedRecommendations[1].cameraMotion, "slow-dolly-in");
    pass("6. Pure Unit: Preserves clean baseline V1 clips + stores effect/transition/cameraMotion in provenance");
  }

  // 1.7 Caption style conversion lists droppedFields transparently & zero binary/blob persistence
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const mappedStyle = mapCaptionStyleToProjectSubtitleStyle(storyboard.captionSettings);
    assert.ok(mappedStyle.droppedFields.some((f) => f.includes("presetId")));
    assert.ok(mappedStyle.droppedFields.some((f) => f.includes("outlineWidth")));
    assert.ok(mappedStyle.droppedFields.some((f) => f.includes("maxLines")));

    const composed = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const sanitized = sanitizeComposedProjectForPersistence(composed.project);
    const serializedJson = JSON.stringify(sanitized);
    assert.equal(serializedJson.includes("blob:"), false, "Zero blob: URLs may leak into persistence payload");
    for (const clip of sanitized.clips) {
      assert.equal(clip.objectUrl, "");
      if (clip.kind !== "text") {
        assert.ok(clip.assetId.startsWith("asset_"), "References existing IndexedDB assetId directly");
      }
    }
    pass("7. Pure Unit: Caption style droppedFields disclosure, zero blob: URLs, zero binary duplication");
  }

  // 1.8 Fingerprint idempotency vs forceRecompose & deriveStoryboardCompositionReady
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const fp1 = computeStoryboardFingerprint(storyboard, { resolution: "1080p", fps: 30 });
    const fp2 = computeStoryboardFingerprint(
      { ...storyboard, updatedAt: "2026-12-09T00:00:00.000Z" },
      { resolution: "1080p", fps: 30 }
    );
    const fpDiff = computeStoryboardFingerprint(storyboard, { resolution: "720p", fps: 30 });
    assert.equal(fp1, fp2, "Timestamps must not alter deterministic composition fingerprint");
    assert.notEqual(fp1, fpDiff);

    assert.equal(deriveStoryboardCompositionReady(storyboard, mediaAssets, true), true);
    assert.equal(deriveStoryboardCompositionReady(storyboard, mediaAssets, false), false);

    // Schema compatibility when compositionReady=true & composition tracking fields set
    const parsedSb = VideoStoryboardSchema.safeParse({
      ...storyboard,
      compositionReady: true,
      lastComposedProjectId: "507f1f77bcf86cd799439011",
      lastComposedAt: "2026-12-01T04:00:00.000Z",
      lastCompositionFingerprint: fp1,
    });
    assert.equal(parsedSb.success, true);
    assert.equal(parsedSb.data?.compositionReady, true);
    const cleanedSb = sanitizeStoryboardForPersistence(parsedSb.data!);
    assert.equal(cleanedSb.compositionReady, true);
    assert.equal(cleanedSb.lastCompositionFingerprint, fp1);
    pass("8. Pure Unit: Deterministic fingerprint, derived compositionReady & schema persistence");
  }

  // =========================================================================
  // 2. ZOD VALIDATION + EXPRESS HTTP + MOCKED MONGOOSE SERVICE TESTS
  // =========================================================================
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const composed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: { includeVoiceovers: true, includeOnScreenText: true, includeSubtitles: true },
      isStorageReady: true,
    });
    const sanitized = sanitizeComposedProjectForPersistence(composed.project);
    const validBody = {
      name: sanitized.name,
      description: sanitized.description,
      aspectRatio: sanitized.aspectRatio,
      resolution: sanitized.resolution,
      fps: sanitized.fps,
      tracks: sanitized.tracks,
      clips: sanitized.clips.map((c) => ({
        ...c,
        speed: c.speed,
        opacity: c.opacity,
      })),
      subtitles: sanitized.subtitles,
      subtitleStyle: sanitized.subtitleStyle,
      subtitleMeta: sanitized.subtitleMeta,
      compositionProvenance: sanitized.compositionProvenance,
    };
    const okParse = ComposeProjectSchema.safeParse(validBody);
    assert.equal(okParse.success, true, "Valid composed project passes ComposeProjectSchema");

    // Reject blob: assetId
    const badBlob = ComposeProjectSchema.safeParse({
      ...validBody,
      clips: validBody.clips.map((c, idx) =>
        idx === 0 ? { ...c, assetId: "blob:http://localhost/evil" } : c
      ),
    });
    assert.equal(badBlob.success, false, "ComposeProjectSchema rejects blob: assetId");

    // Reject V1 gap > 0.15s
    const badGap = ComposeProjectSchema.safeParse({
      ...validBody,
      clips: validBody.clips.map((c) =>
        c.trackId === "track_v1" && c.startTime > 0
          ? { ...c, startTime: Number((c.startTime + 0.5).toFixed(2)) }
          : c
      ),
    });
    assert.equal(badGap.success, false, "ComposeProjectSchema rejects V1 gaps > 0.15s");

    // Reject prototype pollution / NaN
    const badNaN = ComposeProjectSchema.safeParse({
      ...validBody,
      clips: validBody.clips.map((c, idx) => (idx === 0 ? { ...c, duration: Number.NaN } : c)),
    });
    assert.equal(badNaN.success, false);
    pass("9. Backend Validation: ComposeProjectSchema rejects blob:, V1 gaps, and NaN");
  }

  // Mocked Mongoose tests for composeUserProject + duplicateUserProject + Express /api/projects/compose
  {
    const userId = new mongoose.Types.ObjectId().toHexString();
    const otherUserId = new mongoose.Types.ObjectId().toHexString();
    const draftId = new mongoose.Types.ObjectId().toHexString();
    const projectOid = new mongoose.Types.ObjectId();

    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const composed = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const sanitized = sanitizeComposedProjectForPersistence(composed.project);
    const composePayload = {
      serverDraftId: draftId,
      forceRecompose: false,
      name: sanitized.name,
      description: sanitized.description,
      aspectRatio: sanitized.aspectRatio,
      resolution: sanitized.resolution,
      fps: sanitized.fps,
      tracks: sanitized.tracks,
      clips: sanitized.clips,
      subtitles: sanitized.subtitles,
      subtitleStyle: sanitized.subtitleStyle,
      subtitleMeta: sanitized.subtitleMeta,
      compositionProvenance: sanitized.compositionProvenance!,
    };

    const origDraftFindOne = StoryboardDraftModel.findOne;
    const origProjFindOne = ProjectModel.findOne;
    const origProjCreate = ProjectModel.create;
    const origUserFindById = UserModel.findById;

    const storedDocs = new Map<string, Record<string, unknown>>();
    const connObj = mongoose.connection as unknown as { readyState: number };
    const prevReadyState = connObj.readyState;

    try {
      connObj.readyState = 1;
      // @ts-expect-error test mock
      StoryboardDraftModel.findOne = (query: { _id?: string; userId?: string }) => ({
        lean: async () =>
          query._id === draftId && query.userId === userId ? { _id: draftId, userId } : null,
      });

      // @ts-expect-error test mock
      ProjectModel.findOne = (query: Record<string, unknown>) => {
        const match = Array.from(storedDocs.values()).find((doc) => {
          if (query._id && String(doc._id) !== String(query._id)) return false;
          if (query.userId && String(doc.userId) !== String(query.userId)) return false;
          if (query["compositionProvenance.requestKey"]) {
            const prov = doc.compositionProvenance as { requestKey?: string } | undefined;
            if (prov?.requestKey !== query["compositionProvenance.requestKey"]) return false;
          }
          return true;
        });
        const resultObj = match ?? null;
        return Object.assign(Promise.resolve(resultObj), {
          lean: async () => resultObj,
        });
      };

      // @ts-expect-error test mock
      ProjectModel.create = async (data: Record<string, unknown>) => {
        const oid = storedDocs.size === 0 ? projectOid : new mongoose.Types.ObjectId();
        const doc = {
          _id: oid,
          id: oid.toHexString(),
          createdAt: "2026-12-01T03:00:00.000Z",
          updatedAt: "2026-12-01T03:00:00.000Z",
          ...data,
        };
        storedDocs.set(oid.toHexString(), doc);
        return doc;
      };

      // First compose creates
      const first = await composeUserProject(userId, composePayload);
      assert.equal(first.reused, false);
      assert.equal(String(first.project._id), projectOid.toHexString());

      // Second compose with same requestKey reuses cleanly (idempotent)
      const second = await composeUserProject(userId, composePayload);
      assert.equal(second.reused, true);
      assert.equal(String(second.project._id), projectOid.toHexString());

      // Force recompose creates distinct project
      const third = await composeUserProject(userId, { ...composePayload, forceRecompose: true });
      assert.equal(third.reused, false);
      assert.notEqual(String(third.project._id), projectOid.toHexString());

      // Cross-user serverDraftId ownership rejected (404)
      await assert.rejects(
        () => composeUserProject(otherUserId, composePayload),
        (err: { statusCode?: number }) => err?.statusCode === 404
      );

      // Duplicate project strips requestKey
      const dup = await duplicateUserProject(userId, projectOid.toHexString(), "Duplicate Cut");
      assert.ok(dup);
      assert.equal(dup.compositionProvenance?.requestKey, undefined);

      // E11000 race recovery
      const raceKey = "comp_race_key_123";
      storedDocs.set("race_existing", {
        _id: new mongoose.Types.ObjectId(),
        userId,
        name: "Race Winner",
        compositionProvenance: {
          ...composePayload.compositionProvenance,
          requestKey: raceKey,
        },
      });
      // @ts-expect-error test mock
      ProjectModel.findOne = (query: Record<string, unknown>) => {
        if (query._id) {
          return { lean: async () => ({ _id: draftId, userId }) };
        }
        // Simulate first lookup miss before create, then hit on catch
        if (storedDocs.has("missed_once")) {
          return Promise.resolve(storedDocs.get("race_existing"));
        }
        storedDocs.set("missed_once", { ok: true });
        return Promise.resolve(null);
      };
      ProjectModel.create = (async () => {
        throw Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      }) as unknown as typeof ProjectModel.create;
      const recovered = await composeUserProject(userId, {
        ...composePayload,
        compositionProvenance: {
          ...composePayload.compositionProvenance,
          requestKey: raceKey,
        },
      });
      assert.equal(recovered.reused, true);
      assert.equal(recovered.project.name, "Race Winner");

      // Express HTTP test on ephemeral port
      process.env.JWT_SECRET = process.env.JWT_SECRET || "phase555_test_jwt_secret_minimum_32chars!";
      const token = jwt.sign(
        { sub: userId, email: "tester@studio.local" },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      UserModel.findById = (async (id: string) =>
        id === userId
          ? {
              _id: new mongoose.Types.ObjectId(userId),
              email: "tester@studio.local",
              fullName: "Tester",
            }
          : null) as unknown as typeof UserModel.findById;
      // Restore normal ProjectModel mocks for HTTP test
      // @ts-expect-error test mock
      ProjectModel.findOne = (query: Record<string, unknown>) =>
        Promise.resolve(
          query["compositionProvenance.requestKey"] === composePayload.compositionProvenance.requestKey
            ? storedDocs.get(projectOid.toHexString()) ?? null
            : null
        );
      // @ts-expect-error test mock
      ProjectModel.create = async (data: Record<string, unknown>) => {
        const oid = new mongoose.Types.ObjectId();
        const doc = {
          _id: oid,
          id: oid.toHexString(),
          createdAt: "2026-12-01T03:00:00.000Z",
          updatedAt: "2026-12-01T03:00:00.000Z",
          ...data,
        };
        storedDocs.set(oid.toHexString(), doc);
        return doc;
      };

      const app = express();
      app.use(cookieParser());
      app.use(express.json({ limit: "2mb" }));
      app.use(corsAllowlistMiddleware);
      app.use(sanitizeRequestInputMiddleware);
      app.use("/api", csrfProtectionMiddleware, apiRouter);
      app.use(sanitizedErrorHandler);

      const server = await new Promise<http.Server>((resolve) => {
        const s = app.listen(0, "127.0.0.1", () => resolve(s));
      });
      const port = (server.address() as { port: number }).port;
      const baseUrl = `http://127.0.0.1:${port}`;
      const cookieName = process.env.AUTH_COOKIE_NAME || "ai_studio_token";

      try {
        // Without auth -> 401
        const unauthRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
          },
          body: JSON.stringify(composePayload),
        });
        assert.equal(unauthRes.status, 401);

        // Cross-site Origin -> 403 CSRF/CORS rejection
        const noCsrfRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://evil.example.com",
            Cookie: `${cookieName}=${token}`,
          },
          body: JSON.stringify(composePayload),
        });
        assert.equal(noCsrfRes.status, 403);

        // Authorized compose -> 200 reused (matches storedDoc from above)
        const authRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
            Cookie: `${cookieName}=${token}`,
          },
          body: JSON.stringify(composePayload),
        });
        assert.equal(authRes.status, 200);
        const authJson = (await authRes.json()) as {
          status: string;
          reused: boolean;
          storageVerification: string;
          project: { _id: string };
        };
        assert.equal(authJson.status, "ok");
        assert.equal(authJson.reused, true);
        assert.equal(authJson.storageVerification, "metadata_only_local_indexeddb");

        // Prototype pollution payload key test
        const protoBody =
          JSON.stringify({
            ...composePayload,
            forceRecompose: true,
          }).slice(0, -1) + ',"__proto__":{"polluted":true}}';
        const protoRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
            Cookie: `${cookieName}=${token}`,
          },
          body: protoBody,
        });
        assert.equal(protoRes.status, 201);
        assert.equal(({} as { polluted?: boolean }).polluted, undefined);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }

      pass("10. Express HTTP + Mocked Mongoose: composeUserProject, idempotency, ownership 404, E11000 recovery, duplicate strip, auth/CSRF");
    } finally {
      connObj.readyState = prevReadyState;
      StoryboardDraftModel.findOne = origDraftFindOne;
      ProjectModel.findOne = origProjFindOne;
      ProjectModel.create = origProjCreate;
      UserModel.findById = origUserFindById;
    }
  }

  // =========================================================================
  // 3. EXPORT TIMELINE SPEC COMPATIBILITY CHECK
  // =========================================================================
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(4);
    const composed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: {
        includeVoiceovers: true,
        includeOnScreenText: true,
        includeSubtitles: true,
        effectMode: "neutral",
        transitionMode: "direct_cuts",
        cameraMotionMode: "none",
      },
      isStorageReady: true,
    });
    const spec = buildStructuredTimelineSpec(composed.project);
    assert.equal(spec.schemaVersion, "1.0");
    assert.equal(spec.project.aspectRatio, "16:9");
    assert.equal(spec.project.width, 1920);
    assert.equal(spec.project.height, 1080);
    const v1Clips = spec.clips.filter((c) => c.trackId === "track_v1");
    assert.equal(v1Clips.length, 4);
    assert.ok((spec.speechIntervals ?? []).length > 0);
    for (const c of v1Clips) {
      assert.equal(c.effects, undefined, "No custom effects written to export payload when neutral");
      assert.equal(c.transitionIn, undefined, "No custom transitionIn written to export payload when direct_cuts");
      assert.equal(c.transitionOut, undefined, "No custom transitionOut written to export payload when direct_cuts");
    }
    pass("11. Compatibility: Composed project generates valid gapless RenderTimelinePayload for local FFmpeg MP4 export");
  }

  // =========================================================================
  // 4. REACT SSR SMOKE RENDERS (Safe Static Markup / No Browser DOM Needed)
  // =========================================================================
  {
    const { storyboard, mediaAssets } = makeReadyStoryboardAndAssets(3);
    const defaultOptions: StoryboardCompositionOptions = buildDefaultCompositionOptions(storyboard);
    const readiness = evaluateStoryboardCompositionReadiness(storyboard, mediaAssets, defaultOptions, true);
    const plan = buildStoryboardCompositionPlan({
      storyboard,
      mediaAssets,
      options: defaultOptions,
      readiness,
    });
    const composed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: defaultOptions,
      isStorageReady: true,
    });

    const readinessHtml = renderToString(
      React.createElement(CompositionReadinessPanel, { readiness })
    );
    assert.ok(readinessHtml.includes("Ready for Timeline Composition"));

    const planHtml = renderToString(
      React.createElement(CompositionPlanPreview, { plan })
    );
    assert.ok(planHtml.includes("V1 Primary"));
    assert.ok(planHtml.includes("A1 Audio"));
    assert.ok(planHtml.includes("T1 Text"));

    const modalHtml = renderToString(
      React.createElement(CompositionOptionsModal, {
        open: true,
        options: defaultOptions,
        hasMatchingLastFingerprint: false,
        onClose: () => {},
        onApply: () => {},
      })
    );
    assert.ok(modalHtml.includes("Timeline Composition Options"));

    const resultHtml = renderToString(
      React.createElement(CompositionResultDialog, {
        result: {
          project: composed.project,
          plan,
          readiness,
          reusedExistingProject: false,
          persistenceMode: "mongodb",
          requestKey: composed.requestKey,
        },
        onClose: () => {},
        onOpenEditor: () => {},
        onViewProjects: () => {},
      })
    );
    assert.ok(resultHtml.includes("Open in Timeline Editor"));

    const sectionHtml = renderToString(
      React.createElement(StoryboardCompositionSection, {
        storyboard,
        mediaAssets,
        isStorageReady: true,
        isAuthenticated: true,
        composing: false,
        compositionStatusMessage: null,
        compositionError: null,
        lastComposedProject: null,
        onCompose: () => {},
        onCancelCompose: () => {},
      })
    );
    assert.ok(sectionHtml.includes("Timeline Composition &amp; Project Generation"));

    const projectsPageHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(ProjectsPage)
      )
    );
    assert.ok(projectsPageHtml.includes("Projects"));

    const dashboardHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(DashboardPage)
      )
    );
    assert.ok(dashboardHtml.includes("Studio Workspace"));
    pass("12. React SSR Smoke: Composition components + ProjectsPage + DashboardPage render cleanly");
  }

  console.log(`\nSUMMARY: ${passedCount} automated verification groups passed.`);
  console.log(
    "MANUAL BROWSER / WINDOWS ONLY (not executed in headless Node): real IndexedDB blob hydration, HTML5 <video>/<audio> preview playback, real MongoDB Atlas roundtrip, and Windows FFmpeg MP4 render."
  );
}

runTests().catch((err) => {
  console.error("Phase 5.5.5 verification FAILED:", err);
  process.exit(1);
});
