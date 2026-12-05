import assert from "node:assert/strict";
import http from "node:http";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import React from "react";
import { renderToString } from "react-dom/server";

import { StudioProvider } from "../src/context/StudioContext.tsx";
import { AiAssistantPanel } from "../src/components/editor/AiAssistantPanel.tsx";
import { ClipKeyframeInspector } from "../src/components/editor/ClipKeyframeInspector.tsx";
import { MultitrackTimeline } from "../src/components/editor/MultitrackTimeline.tsx";
import { CompositionOptionsModal } from "../src/components/generator/CompositionOptionsModal.tsx";
import { CompositionPlanPreview } from "../src/components/generator/CompositionPlanPreview.tsx";
import { StoryboardCompositionSection } from "../src/components/generator/StoryboardCompositionSection.tsx";
import type {
  CameraMotionAction,
  EffectPreset,
  MediaAsset,
  Project,
  StoryboardCameraMotion,
  StoryboardCompositionOptions,
  TimelineClip,
  TransitionType,
  VideoStoryboard,
} from "../src/types/studio.ts";
import {
  SUPPORTED_CAMERA_MOTION_ACTIONS,
  buildCameraMotionKeyframes,
  formatCameraMotionLabel,
  normalizeWhitelistCameraMotion,
  resolveStoryboardCameraMotions,
  restoreAiCameraMotionForClip,
} from "../src/utils/cameraMotion.ts";
import { applyAiOperationsToProject } from "../src/utils/aiOperations.ts";
import { evaluateClipKeyframes } from "../src/utils/keyframes.ts";
import {
  duplicateClipWithoutOverlap,
  splitClipAtTimestamp,
  buildStructuredTimelineSpec,
  trimClipEnd,
  trimClipStart,
} from "../src/utils/timeline.ts";
import {
  buildDefaultCompositionOptions,
  evaluateStoryboardCompositionReadiness,
} from "../src/utils/compositionValidation.ts";
import {
  buildStoryboardCompositionPlan,
  computeStoryboardFingerprint,
} from "../src/utils/compositionPlan.ts";
import {
  composeStoryboardToProject,
  sanitizeComposedProjectForPersistence,
} from "../src/utils/storyboardComposition.ts";
import { createSceneVoiceoverRecord } from "../src/utils/storyboardVoiceover.ts";
import { generateScriptCaptionsForScene, getDefaultCaptionSettings } from "../src/utils/storyboardCaptions.ts";
import { createAssignmentFromAsset } from "../src/utils/storyboardMedia.ts";
import { mapServerProjectToStudioProject, serializeClipForServer } from "../src/services/api.ts";
import {
  ComposeProjectSchema,
  CreateProjectSchema,
  UpdateTimelineSchema,
} from "../server/validators/project.validators.ts";
import { ProjectModel } from "../server/models/Project.ts";
import { StoryboardDraftModel } from "../server/models/StoryboardDraft.ts";
import { UserModel } from "../server/models/User.ts";
import {
  composeUserProject,
  duplicateUserProject,
} from "../server/services/project.service.ts";
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  sanitizeRequestInputMiddleware,
  sanitizedErrorHandler,
} from "../server/middleware/security.middleware.ts";
import { apiRouter } from "../server/routes/index.ts";

function makeAsset(overrides: Partial<MediaAsset>): MediaAsset {
  const id = overrides.id || "asset_img_1";
  const kind = overrides.kind || "image";
  return {
    id,
    name: overrides.name || `${id}.${kind === "audio" ? "wav" : kind === "image" ? "png" : "mp4"}`,
    kind,
    sizeBytes: overrides.sizeBytes ?? 140_000,
    duration: overrides.duration ?? (kind === "image" ? 0 : 12),
    width: overrides.width ?? (kind === "audio" ? undefined : 1920),
    height: overrides.height ?? (kind === "audio" ? undefined : 1080),
    mimeType:
      overrides.mimeType ??
      (kind === "audio" ? "audio/wav" : kind === "image" ? "image/png" : "video/mp4"),
    objectUrl: overrides.objectUrl ?? `blob:http://localhost:3000/${id}`,
    addedAt: "2026-12-04T00:00:00.000Z",
    sourceOrigin: overrides.sourceOrigin ?? "uploaded",
    ...overrides,
  };
}

function makeMixedStoryboard(
  sceneSpecs?: Array<{
    duration: number;
    effect: string;
    transition: string;
    cameraMotion: string;
    kind: "video" | "image";
    sourceOrigin?: MediaAsset["sourceOrigin"];
  }>
): { storyboard: VideoStoryboard; mediaAssets: MediaAsset[] } {
  const specs = sceneSpecs ?? [
    {
      duration: 3.5,
      effect: "cinematic",
      transition: "fade",
      cameraMotion: "slow-dolly-in",
      kind: "video",
      sourceOrigin: "uploaded",
    },
    {
      duration: 4.0,
      effect: "bw",
      transition: "dissolve",
      cameraMotion: "zoom_in",
      kind: "image",
      sourceOrigin: "stock",
    },
    {
      duration: 4.0,
      effect: "warm",
      transition: "wipeleft",
      cameraMotion: "pan-left",
      kind: "image",
      sourceOrigin: "generated_slide",
    },
    {
      duration: 3.5,
      effect: "vivid",
      transition: "fade",
      cameraMotion: "static",
      kind: "image",
      sourceOrigin: "uploaded",
    },
  ];

  const now = "2026-12-04T02:00:00.000Z";
  const mediaAssets: MediaAsset[] = [];
  const scenes: VideoStoryboard["scenes"] = [];
  let cursor = 0;

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const visualAsset = makeAsset({
      id: `asset_v_${i + 1}`,
      name: spec.kind === "image" ? `slide_${i + 1}.png` : `clip_${i + 1}.mp4`,
      kind: spec.kind,
      duration: spec.kind === "image" ? 0 : 15,
      sourceOrigin: spec.sourceOrigin ?? (spec.kind === "image" ? "uploaded" : "uploaded"),
    });
    const voAsset = makeAsset({
      id: `asset_vo_${i + 1}`,
      name: `vo_${i + 1}.wav`,
      kind: "audio",
      duration: Number(Math.max(0.2, spec.duration - 0.3).toFixed(2)),
      mimeType: "audio/wav",
      sourceOrigin: "generated_voiceover",
    });
    mediaAssets.push(visualAsset, voAsset);

    const scene: VideoStoryboard["scenes"][number] = {
      id: `scene_${i + 1}`,
      title: `Scene ${i + 1}`,
      startTime: Number(cursor.toFixed(2)),
      duration: spec.duration,
      narration: `Narration line for scene ${i + 1}.`,
      onScreenText: `Heading ${i + 1}`,
      visualDescription: `Visual scene ${i + 1}`,
      mediaKeywords: ["studio", "demo"],
      mediaType: spec.kind,
      transition: spec.transition as TransitionType,
      effect: spec.effect as EffectPreset,
      cameraMotion: spec.cameraMotion as StoryboardCameraMotion,
    };

    scene.mediaAssignment = createAssignmentFromAsset(scene, visualAsset, "16:9");
    scene.voiceover = createSceneVoiceoverRecord({
      scene,
      mediaAssetId: voAsset.id,
      provider: "espeak_ng",
      voiceId: "en-us",
      voiceLabel: "eSpeak English",
      language: "en",
      speakingRate: 1.2,
      pitch: 0,
      volume: 0.9,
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

  const baseSettings: VideoStoryboard["settings"] = {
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
  const capSettings = getDefaultCaptionSettings({ language: "English", settings: baseSettings });

  const storyboard: VideoStoryboard = {
    id: "sb_phase557_unit",
    title: "Phase 5.5.7 Ken Burns Storyboard",
    description: "Verifying automatic camera movement & Ken Burns animation.",
    targetAudience: "Creators",
    language: "English",
    totalDuration: 15,
    aspectRatio: "16:9",
    style: "Cinematic",
    fullNarrationScript: scenes.map((s) => s.narration).join(" "),
    backgroundMusicMood: "Lo-fi focus",
    captionText: scenes.map((s) => s.onScreenText).join("\n"),
    sourceMode: "prompt-to-video",
    model: "gemini-3.5-flash",
    compositionReady: false,
    createdAt: now,
    updatedAt: now,
    settings: baseSettings,
    captionSettings: {
      ...capSettings,
      enabled: true,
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
  console.log("=== Phase 5.5.7 Verification Suite (Automatic Camera Movement & Ken Burns) ===");

  // -------------------------------------------------------------------------
  // 1. Whitelist normalization, aliases, fallback on unsafe tokens, label formatting
  // -------------------------------------------------------------------------
  {
    assert.deepEqual(normalizeWhitelistCameraMotion("slow-dolly-in"), {
      action: "zoom_in",
      recognized: true,
      normalizedFrom: "slow-dolly-in",
    });
    assert.equal(normalizeWhitelistCameraMotion("slow-dolly-out").action, "zoom_out");
    assert.equal(normalizeWhitelistCameraMotion("pan-left").action, "pan_left");
    assert.equal(normalizeWhitelistCameraMotion("pan-right").action, "pan_right");
    assert.equal(normalizeWhitelistCameraMotion("tilt_up").action, "pan_up");
    assert.equal(normalizeWhitelistCameraMotion("tilt-down").action, "pan_down");
    assert.equal(normalizeWhitelistCameraMotion("aerial-orbit").action, "zoom_in_pan_right");
    assert.equal(normalizeWhitelistCameraMotion("handheld-subtle").action, "zoom_in");
    assert.equal(normalizeWhitelistCameraMotion("zoom_in_pan_left").action, "zoom_in_pan_left");
    assert.equal(normalizeWhitelistCameraMotion("static").action, "none");
    assert.equal(normalizeWhitelistCameraMotion("").action, "none");

    const bad = normalizeWhitelistCameraMotion("360_crazy_spin<script>");
    assert.equal(bad.action, "none");
    assert.equal(bad.recognized, false);

    assert.equal(formatCameraMotionLabel("zoom_in_pan_right"), "Zoom In + Pan Right");
    assert.equal(formatCameraMotionLabel("none"), "Static");

    pass("1. Pure Unit: Camera motion allowlist normalization, aliases, and unsafe-token static fallback");
  }

  // -------------------------------------------------------------------------
  // 2. Determinism, short-clip clamping/skip, and zero black-border math across 16:9, 9:16, 1:1
  // -------------------------------------------------------------------------
  {
    const aspectRatios: Array<"16:9" | "9:16" | "1:1"> = ["16:9", "9:16", "1:1"];
    const durations = [0.6, 3.0, 6.0];
    const sampleFractions = [0, 0.1, 0.25, 0.5, 0.75, 0.9, 1.0];

    for (const aspectRatio of aspectRatios) {
      for (const durationSec of durations) {
        for (const action of SUPPORTED_CAMERA_MOTION_ACTIONS) {
          const built1 = buildCameraMotionKeyframes({
            action,
            durationSec,
            idPrefix: "det_test",
            aspectRatio,
          });
          const built2 = buildCameraMotionKeyframes({
            action,
            durationSec,
            idPrefix: "det_test",
            aspectRatio,
          });
          assert.deepEqual(built1, built2, "Ken Burns keyframes must be strictly deterministic");

          if (action === "none") {
            assert.equal(built1.applied, false);
            assert.equal(built1.keyframes.length, 0);
            continue;
          }

          assert.equal(built1.applied, true);
          assert.ok(built1.keyframes.every((kf) => kf.easing === "ease-in-out"));

          const syntheticClip: Pick<
            TimelineClip,
            "kind" | "trackId" | "opacity" | "volume" | "rotation" | "overlayTransform" | "textStyle" | "keyframes"
          > = {
            kind: "image",
            trackId: "track_v1",
            opacity: 1,
            volume: 0,
            rotation: 0,
            keyframes: built1.keyframes,
          };

          for (const frac of sampleFractions) {
            const vals = evaluateClipKeyframes(syntheticClip, durationSec * frac);
            assert.ok(vals.scale >= 1.0, `scale=${vals.scale} must stay >= 1.0`);
            const maxSafePan = 50 * (vals.scale - 1);
            assert.ok(
              Math.abs(vals.x - 50) <= maxSafePan + 1e-6,
              `${aspectRatio} ${action} x=${vals.x} exceeded overscan bound 50±${maxSafePan} at scale=${vals.scale}`
            );
            assert.ok(
              Math.abs(vals.y - 50) <= maxSafePan + 1e-6,
              `${aspectRatio} ${action} y=${vals.y} exceeded overscan bound 50±${maxSafePan} at scale=${vals.scale}`
            );
          }
        }
      }
    }

    const micro = buildCameraMotionKeyframes({
      action: "zoom_in",
      durationSec: 0.35,
      idPrefix: "micro",
    });
    assert.equal(micro.applied, false);
    assert.equal(micro.skippedShort, true);
    assert.equal(micro.keyframes.length, 0);

    pass("2. Pure Math: Zero black-border overscan invariant verified across all curves, durations & 16:9/9:16/1:1");
  }

  // -------------------------------------------------------------------------
  // 3. End-to-End Composition: Image-Only Ken Burns, Video Preservation, Plan & Provenance
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeMixedStoryboard();
    const opts = buildDefaultCompositionOptions(storyboard);
    assert.equal(opts.cameraMotionMode, "ai_recommended");

    const readiness = evaluateStoryboardCompositionReadiness(storyboard, mediaAssets, opts, true);
    assert.equal(readiness.ready, true, JSON.stringify(readiness.blockingErrors));

    const plan = buildStoryboardCompositionPlan({ storyboard, mediaAssets, options: opts, readiness });
    assert.equal(plan.cameraMotionMode, "ai_recommended");
    assert.equal(plan.appliedSceneCameraMotions.length, 4);
    assert.equal(plan.compositionSummary.cameraMotionAppliedCount, 2); // Scene 2 & Scene 3
    assert.equal(plan.compositionSummary.cameraMotionSkippedVideoCount, 1); // Scene 1
    assert.equal(plan.compositionSummary.cameraMotionStaticImageCount, 1); // Scene 4

    const composed = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: opts,
      isStorageReady: true,
    });
    const v1 = composed.project.clips
      .filter((c) => c.trackId === "track_v1")
      .sort((a, b) => a.startTime - b.startTime);
    const a1 = composed.project.clips.filter((c) => c.trackId === "track_a1");
    const t1 = composed.project.clips.filter((c) => c.trackId === "track_t1");

    assert.equal(v1.length, 4);

    // Scene 1 = video -> MUST NOT have Ken Burns keyframes
    assert.equal(v1[0].kind, "video");
    assert.equal(v1[0].keyframes, undefined);
    assert.equal(v1[0].cameraMotionOrigin, undefined);
    assert.equal(v1[0].cameraMotionAction, undefined);
    assert.equal(v1[0].effects?.preset, "cinematic");
    assert.equal(v1[0].transitionIn?.type, "fade");

    // Scene 2 = stock image + zoom_in -> gets scale keyframes [1.0 -> 1.12]
    assert.equal(v1[1].kind, "image");
    assert.equal(v1[1].cameraMotionOrigin, "ai_storyboard");
    assert.equal(v1[1].cameraMotionAction, "zoom_in");
    assert.ok(v1[1].keyframes && v1[1].keyframes.length === 2);
    assert.equal(v1[1].keyframes[0].property, "scale");
    assert.equal(v1[1].keyframes[0].value, 1.0);
    assert.equal(v1[1].keyframes[1].value, 1.12);
    assert.equal(v1[1].effects?.preset, "bw");
    assert.equal(v1[1].transitionIn?.type, "dissolve");

    // Scene 3 = generated_slide image + pan-left -> gets scale=1.12 + x [54 -> 46]
    assert.equal(v1[2].kind, "image");
    assert.equal(v1[2].cameraMotionOrigin, "ai_storyboard");
    assert.equal(v1[2].cameraMotionAction, "pan_left");
    assert.ok(v1[2].keyframes && v1[2].keyframes.length === 4);
    assert.equal(v1[2].keyframes.filter((k) => k.property === "scale").length, 2);
    assert.equal(v1[2].keyframes.filter((k) => k.property === "x")[0].value, 54);
    assert.equal(v1[2].keyframes.filter((k) => k.property === "x")[1].value, 46);
    assert.equal(v1[2].effects?.preset, "warm");
    assert.equal(v1[2].transitionIn?.type, "wipeleft");

    // Scene 4 = static image -> stationary (no keyframes)
    assert.equal(v1[3].kind, "image");
    assert.equal(v1[3].keyframes, undefined);
    assert.equal(v1[3].cameraMotionOrigin, "ai_storyboard");
    assert.equal(v1[3].cameraMotionAction, "none");
    assert.equal(v1[3].transitionOut?.type, "fade");

    // Audio & Text clips remain completely clean
    for (const aClip of a1) {
      assert.equal(aClip.keyframes, undefined);
      assert.equal(aClip.cameraMotionOrigin, undefined);
      assert.equal(aClip.speed, 1);
    }
    for (const tClip of t1) {
      assert.equal(tClip.keyframes, undefined);
      assert.equal(tClip.cameraMotionOrigin, undefined);
    }

    // Provenance verification
    assert.equal(composed.project.compositionProvenance?.composerVersion, "phase-5.5.7");
    assert.equal(composed.project.compositionProvenance?.optionsSnapshot.cameraMotionMode, "ai_recommended");
    assert.equal(
      composed.project.compositionProvenance?.preservedRecommendations[0].cameraMotionApplied,
      false
    );
    assert.equal(
      composed.project.compositionProvenance?.preservedRecommendations[1].appliedCameraMotion,
      "zoom_in"
    );

    // Export timeline spec preserves Ken Burns keyframes
    const spec = buildStructuredTimelineSpec(composed.project);
    const specScene2 = spec.clips.find((c) => c.id === v1[1].id);
    assert.ok(specScene2?.keyframes && specScene2.keyframes.length === 2);

    // cameraMotionMode: "none" disables still-image Ken Burns keyframes
    const composedOff = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: { cameraMotionMode: "none" },
      isStorageReady: true,
    });
    for (const clip of composedOff.project.clips) {
      assert.equal(clip.keyframes, undefined);
    }

    // Fingerprint differentiates cameraMotionMode
    assert.notEqual(
      computeStoryboardFingerprint(storyboard, opts),
      computeStoryboardFingerprint(storyboard, { ...opts, cameraMotionMode: "none" })
    );

    // Warnings check for short still image + invalid token
    const warnCheck = resolveStoryboardCameraMotions({
      scenes: [
        {
          scene: { id: "short_img", title: "Flash", cameraMotion: "zoom_in" as StoryboardCameraMotion, duration: 0.3 },
          effectiveDurationSec: 0.3,
          mediaKind: "image",
        },
        {
          scene: { id: "bad_img", title: "Weird", cameraMotion: "barrel_roll" as StoryboardCameraMotion, duration: 4.0 },
          effectiveDurationSec: 4.0,
          mediaKind: "image",
        },
      ],
    });
    assert.equal(warnCheck.warnings.length, 2);
    assert.equal(warnCheck.warnings[0].code, "CAMERA_MOTION_SKIPPED_SHORT");
    assert.equal(warnCheck.warnings[1].code, "CAMERA_MOTION_FALLBACK");

    pass("3. End-to-End Composition: Image-only Ken Burns, video untouched, plan metrics, export spec & warnings");
  }

  // -------------------------------------------------------------------------
  // 4. Trim, Split, Duplicate, AI Assistant Override & Restore AI Flow
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeMixedStoryboard();
    const composed = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const imgClip = composed.project.clips.find(
      (c) => c.trackId === "track_v1" && c.sceneId === "scene_2"
    )!;
    assert.equal(imgClip.cameraMotionAction, "zoom_in");

    // Trim end to 2.5s
    const trimmedEnd = { ...imgClip, ...trimClipEnd(imgClip, 2.5) };
    assert.equal(trimmedEnd.duration, 2.5);
    assert.ok(trimmedEnd.keyframes && trimmedEnd.keyframes.every((kf) => kf.timeSec <= 2.5));

    // Trim start by +0.5s
    const trimmedStart = { ...trimmedEnd, ...trimClipStart(trimmedEnd, trimmedEnd.startTime + 0.5) };
    assert.equal(trimmedStart.duration, 2.0);
    assert.ok(trimmedStart.keyframes && trimmedStart.keyframes.every((kf) => kf.timeSec <= 2.0));

    // Split animated still-image clip in half
    const splitRes = splitClipAtTimestamp(
      [trimmedStart],
      trimmedStart.id,
      trimmedStart.startTime + trimmedStart.duration / 2
    );
    assert.equal(splitRes.didSplit, true);
    assert.equal(splitRes.clips.length, 2);
    assert.ok(splitRes.clips[0].keyframes && splitRes.clips[0].keyframes.length >= 2);
    assert.ok(splitRes.clips[1].keyframes && splitRes.clips[1].keyframes.length >= 2);
    assert.equal(splitRes.clips[0].sceneId, "scene_2");
    assert.equal(splitRes.clips[1].sceneId, "scene_2");

    // Duplicate clip preserves keyframes & origin
    const dupRes = duplicateClipWithoutOverlap(composed.project.clips, imgClip.id);
    assert.ok(dupRes.duplicated);
    assert.equal(dupRes.duplicated.cameraMotionOrigin, "ai_storyboard");
    assert.equal(dupRes.duplicated.keyframes?.length, imgClip.keyframes?.length);

    // AI Assistant keyframe edit marks cameraMotionOrigin -> "manual"
    const aiEditRes = applyAiOperationsToProject(
      composed.project,
      [
        {
          type: "set_clip_keyframes",
          clipId: imgClip.id,
          property: "scale",
          fromValue: 1.0,
          toValue: 1.35,
          easing: "linear",
          reason: "Stronger zoom",
        },
      ],
      imgClip.id
    );
    assert.equal(aiEditRes.appliedCount, 1);
    const editedClip = aiEditRes.project.clips.find((c) => c.id === imgClip.id)!;
    assert.equal(editedClip.cameraMotionOrigin, "manual");
    const lastScaleKf = editedClip.keyframes?.filter((k) => k.property === "scale").at(-1);
    assert.equal(lastScaleKf?.value, 1.35);

    // Restore AI resets keyframes for clip's current duration cleanly
    const restored = restoreAiCameraMotionForClip(
      { ...editedClip, duration: 2.5 },
      aiEditRes.project.compositionProvenance,
      "16:9"
    );
    assert.equal(restored.ok, true);
    assert.equal(restored.action, "zoom_in");
    assert.equal(restored.keyframes?.at(-1)?.timeSec, 2.5);
    assert.equal(restored.keyframes?.at(-1)?.value, 1.12);

    // Missing provenance / non-image fails gracefully without crash
    const missingProv = restoreAiCameraMotionForClip(editedClip, null, "16:9");
    assert.equal(missingProv.ok, false);
    const v1Video = composed.project.clips.find((c) => c.kind === "video")!;
    const nonImg = restoreAiCameraMotionForClip(
      v1Video,
      composed.project.compositionProvenance,
      "16:9"
    );
    assert.equal(nonImg.ok, false);

    // Serialize + map roundtrip preserves Phase 5.5.7 cameraMotion metadata
    const dto = {
      _id: "proj_557_rt",
      name: composed.project.name,
      description: composed.project.description,
      aspectRatio: composed.project.aspectRatio,
      resolution: composed.project.resolution,
      fps: composed.project.fps,
      tracks: composed.project.tracks,
      clips: sanitizeComposedProjectForPersistence(composed.project).clips.map(serializeClipForServer),
      subtitles: composed.project.subtitles,
      subtitleStyle: composed.project.subtitleStyle,
      subtitleMeta: composed.project.subtitleMeta,
      compositionProvenance: composed.project.compositionProvenance,
      createdAt: composed.project.createdAt,
      updatedAt: composed.project.updatedAt,
    };
    const remapped = mapServerProjectToStudioProject(dto as never);
    const remappedScene2 = remapped.clips.find((c) => c.sceneId === "scene_2" && c.trackId === "track_v1")!;
    assert.equal(remappedScene2.cameraMotionOrigin, "ai_storyboard");
    assert.equal(remappedScene2.cameraMotionAction, "zoom_in");

    pass("4. Timeline Mutations & Restore AI: Trim, split, duplicate, AI edit manual transition & graceful fallback");
  }

  // -------------------------------------------------------------------------
  // 5. Zod & Mongoose Schemas + Backward Compatibility (Phase 5.5.5 / 5.5.6) + HTTP
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeMixedStoryboard();
    const composed = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const sanitized = sanitizeComposedProjectForPersistence(composed.project);
    const serializedClips = sanitized.clips.map(serializeClipForServer);

    const composePayload = {
      serverDraftId: new mongoose.Types.ObjectId().toHexString(),
      forceRecompose: false,
      name: sanitized.name,
      description: sanitized.description,
      aspectRatio: sanitized.aspectRatio,
      resolution: sanitized.resolution,
      fps: sanitized.fps,
      tracks: sanitized.tracks,
      clips: serializedClips,
      subtitles: sanitized.subtitles,
      subtitleStyle: sanitized.subtitleStyle,
      subtitleMeta: sanitized.subtitleMeta,
      compositionProvenance: sanitized.compositionProvenance!,
    };

    assert.equal(ComposeProjectSchema.safeParse(composePayload).success, true);
    assert.equal(CreateProjectSchema.safeParse(composePayload).success, true);
    assert.equal(
      UpdateTimelineSchema.safeParse({
        aspectRatio: sanitized.aspectRatio,
        tracks: sanitized.tracks,
        clips: serializedClips.map((c) =>
          c.sceneId === "scene_2" ? { ...c, cameraMotionOrigin: "manual" as const } : c
        ),
        subtitles: sanitized.subtitles,
      }).success,
      true
    );

    const doc557 = new ProjectModel({
      userId: new mongoose.Types.ObjectId(),
      ...composePayload,
    });
    await doc557.validate();

    // Reject invalid cameraMotionAction and out-of-bounds scale
    assert.equal(
      ComposeProjectSchema.safeParse({
        ...composePayload,
        clips: composePayload.clips.map((c, idx) =>
          idx === 1 ? { ...c, cameraMotionAction: "helicopter_flip" } : c
        ),
      }).success,
      false
    );
    assert.equal(
      UpdateTimelineSchema.safeParse({
        tracks: composePayload.tracks,
        clips: serializedClips.map((c, idx) =>
          idx === 1
            ? {
                ...c,
                keyframes: [{ id: "bad_kf", timeSec: 0, property: "scale", value: 9.5, easing: "linear" }],
              }
            : c
        ),
      }).success,
      false
    );

    // Mocked Mongoose + Express HTTP roundtrip & duplicateUserProject
    const userId = new mongoose.Types.ObjectId().toHexString();
    const draftId = composePayload.serverDraftId;
    const storedDocs = new Map<string, Record<string, unknown>>();
    const origDraftFindOne = StoryboardDraftModel.findOne;
    const origProjFindOne = ProjectModel.findOne;
    const origProjCreate = ProjectModel.create;
    const origProjFindOneAndUpdate = ProjectModel.findOneAndUpdate;
    const origUserFindById = UserModel.findById;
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
        return Object.assign(Promise.resolve(match ?? null), { lean: async () => match ?? null });
      };
      // @ts-expect-error test mock
      ProjectModel.create = async (data: Record<string, unknown>) => {
        const oid = new mongoose.Types.ObjectId();
        const doc = {
          _id: oid,
          id: oid.toHexString(),
          createdAt: "2026-12-04T03:00:00.000Z",
          updatedAt: "2026-12-04T03:00:00.000Z",
          ...data,
        };
        storedDocs.set(oid.toHexString(), doc);
        return doc;
      };
      // @ts-expect-error test mock
      ProjectModel.findOneAndUpdate = async (
        query: { _id?: string; userId?: string },
        update: { $set?: Record<string, unknown> }
      ) => {
        const existing = Array.from(storedDocs.values()).find(
          (doc) => String(doc._id) === String(query._id) && String(doc.userId) === String(query.userId)
        );
        if (!existing) return null;
        const nextDoc = { ...existing, ...(update.$set ?? {}), updatedAt: "2026-12-04T03:05:00.000Z" };
        storedDocs.set(String(existing._id), nextDoc);
        return nextDoc;
      };
      UserModel.findById = (async (id: string) =>
        id === userId
          ? { _id: new mongoose.Types.ObjectId(userId), email: "tester@studio.local", fullName: "Tester" }
          : null) as unknown as typeof UserModel.findById;

      process.env.JWT_SECRET = process.env.JWT_SECRET || "phase557_test_jwt_secret_minimum_32chars!";
      const token = jwt.sign(
        { sub: userId, email: "tester@studio.local" },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );

      const composedRes = await composeUserProject(userId, composePayload);
      assert.equal(composedRes.reused, false);
      const firstId = String(composedRes.project._id);

      const duplicated = await duplicateUserProject(userId, firstId, "Ken Burns Remix");
      assert.ok(duplicated);
      const dupScene2 = duplicated.clips.find((c) => c.sceneId === "scene_2" && c.trackId === "track_v1");
      assert.equal(dupScene2?.cameraMotionOrigin, "ai_storyboard");
      assert.equal(dupScene2?.cameraMotionAction, "zoom_in");
      assert.ok(dupScene2?.keyframes && dupScene2.keyframes.length === 2);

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
        const res = await fetch(`${baseUrl}/api/projects/${firstId}/timeline`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
            Cookie: `${cookieName}=${token}`,
          },
          body: JSON.stringify({
            aspectRatio: "16:9",
            tracks: composePayload.tracks,
            clips: composePayload.clips.map((c) =>
              c.sceneId === "scene_2" ? { ...c, cameraMotionOrigin: "manual" } : c
            ),
            subtitles: composePayload.subtitles,
          }),
        });
        assert.equal(res.status, 200);
        const body = (await res.json()) as {
          project: { clips: Array<{ sceneId?: string; trackId: string; cameraMotionOrigin?: string }> };
        };
        const updatedScene2 = body.project.clips.find(
          (c) => c.sceneId === "scene_2" && c.trackId === "track_v1"
        );
        assert.equal(updatedScene2?.cameraMotionOrigin, "manual");
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }
    } finally {
      connObj.readyState = prevReadyState;
      StoryboardDraftModel.findOne = origDraftFindOne;
      ProjectModel.findOne = origProjFindOne;
      ProjectModel.create = origProjCreate;
      ProjectModel.findOneAndUpdate = origProjFindOneAndUpdate;
      UserModel.findById = origUserFindById;
    }

    pass("5. Backend Validation & Mocked Express/Mongoose: Zod, Mongoose, duplicate preservation & manual override PUT");
  }

  // -------------------------------------------------------------------------
  // 6. React SSR Smoke Renders: Options Modal, Plan Preview, Section, Timeline & Keyframe Inspector
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeMixedStoryboard();
    const opts: StoryboardCompositionOptions = buildDefaultCompositionOptions(storyboard);
    const readiness = evaluateStoryboardCompositionReadiness(storyboard, mediaAssets, opts, true);
    const plan = buildStoryboardCompositionPlan({ storyboard, mediaAssets, options: opts, readiness });
    const composed = composeStoryboardToProject({ storyboard, mediaAssets, options: opts, isStorageReady: true });

    const modalHtml = renderToString(
      React.createElement(CompositionOptionsModal, {
        open: true,
        options: opts,
        hasMatchingLastFingerprint: false,
        onClose: () => {},
        onApply: () => {},
      })
    );
    assert.ok(modalHtml.includes("Camera Motion / Ken Burns Mode"));
    assert.ok(modalHtml.includes("Existing video clips and manual animations are preserved."));

    const planHtml = renderToString(React.createElement(CompositionPlanPreview, { plan }));
    assert.ok(planHtml.includes("Scene Camera Motion &amp; Ken Burns Plan"));
    assert.ok(planHtml.includes("Skipped (Video)"));
    assert.ok(planHtml.includes("Zoom In"));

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
    assert.ok(sectionHtml.includes("Motion AI"));

    const imgScene2 = composed.project.clips.find(
      (c) => c.sceneId === "scene_2" && c.trackId === "track_v1"
    )!;
    const manualProject: Project = {
      ...composed.project,
      clips: composed.project.clips.map((c) =>
        c.id === imgScene2.id ? { ...c, cameraMotionOrigin: "manual" } : c
      ),
    };
    const manualClip = manualProject.clips.find((c) => c.id === imgScene2.id)!;

    const timelineHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(MultitrackTimeline, {
          project: composed.project,
          playheadTime: 0,
          onSeek: () => {},
          selectedClipId: imgScene2.id,
          onSelectClip: () => {},
          activeTool: "select",
          onToolChange: () => {},
          totalDuration: 15.0,
        })
      )
    );
    assert.ok(timelineHtml.includes("KB"));

    const kfInspectorHtml = renderToString(
      React.createElement(ClipKeyframeInspector, {
        clip: manualClip,
        playheadTime: manualClip.startTime,
        onSeek: () => {},
        onUpdateClip: () => {},
        cameraMotionOrigin: manualClip.cameraMotionOrigin,
        cameraMotionAction: manualClip.cameraMotionAction,
        canRestoreAiCameraMotion: true,
        onRestoreAiCameraMotion: () => ({ ok: true, notice: "Restored" }),
      })
    );
    assert.ok(kfInspectorHtml.includes("Manual"));
    assert.ok(kfInspectorHtml.includes("Restore AI"));

    const aiPanelHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(AiAssistantPanel, {
          project: manualProject,
          selectedClip: manualClip,
          totalDuration: 15.0,
          playheadTime: manualClip.startTime,
          onSeek: () => {},
          activeTab: "inspector",
        })
      )
    );
    assert.ok(aiPanelHtml.includes("Restore AI"));

    pass("6. React SSR Smoke: OptionsModal, PlanPreview, CompositionSection, Timeline KB & Keyframe Restore AI");
  }

  console.log(`\nSUMMARY: ${passedCount} automated Phase 5.5.7 verification groups passed.`);
  console.log(
    "MANUAL BROWSER / WINDOWS ONLY (not executed in headless Node): real browser playback canvas inspection, MongoDB Atlas live persistence, and Windows MP4 playback in VLC/Media Player."
  );
}

runTests().catch((err) => {
  console.error("Phase 5.5.7 verification FAILED:", err);
  process.exit(1);
});
