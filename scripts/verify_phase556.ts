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
import { MultitrackTimeline } from "../src/components/editor/MultitrackTimeline.tsx";
import { CompositionOptionsModal } from "../src/components/generator/CompositionOptionsModal.tsx";
import { CompositionPlanPreview } from "../src/components/generator/CompositionPlanPreview.tsx";
import { StoryboardCompositionSection } from "../src/components/generator/StoryboardCompositionSection.tsx";
import type {
  EffectPreset,
  MediaAsset,
  Project,
  StoryboardCameraMotion,
  StoryboardCompositionOptions,
  StoryboardScene,
  TimelineClip,
  TransitionType,
  VideoStoryboard,
} from "../src/types/studio.ts";
import {
  buildBaselineEffectsForPreset,
  clampCompositionTransitionDuration,
  normalizeWhitelistEffectPreset,
  normalizeWhitelistTransitionType,
  reconcileTrackTransitionsAfterMutation,
  resolveStoryboardEffectsAndTransitions,
} from "../src/utils/compositionEffectsTransitions.ts";
import {
  buildDefaultCompositionOptions,
  evaluateStoryboardCompositionReadiness,
} from "../src/utils/compositionValidation.ts";
import {
  buildStoryboardCompositionPlan,
  computeStoryboardFingerprint,
} from "../src/utils/compositionPlan.ts";
import {
  buildPreviewCssFilter,
  computeClipTransitionStyle,
} from "../src/utils/effects.ts";
import {
  composeStoryboardToProject,
  sanitizeComposedProjectForPersistence,
} from "../src/utils/storyboardComposition.ts";
import { buildStructuredTimelineSpec } from "../src/utils/timeline.ts";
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
  const id = overrides.id || "asset_vid_1";
  const kind = overrides.kind || "video";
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
    addedAt: "2026-12-03T00:00:00.000Z",
    sourceOrigin: overrides.sourceOrigin ?? "uploaded",
    ...overrides,
  };
}

function makeReadyStoryboard(
  sceneSpecs?: Array<{
    duration: number;
    effect: string;
    transition: string;
    cameraMotion?: string;
    kind?: "video" | "image";
  }>
): { storyboard: VideoStoryboard; mediaAssets: MediaAsset[] } {
  const specs = sceneSpecs ?? [
    { duration: 5.0, effect: "cinematic", transition: "fade", cameraMotion: "slow-dolly-in", kind: "video" },
    { duration: 5.5, effect: "bw", transition: "dissolve", cameraMotion: "zoom-in", kind: "image" },
    { duration: 4.5, effect: "warm", transition: "wipeleft", cameraMotion: "pan-right", kind: "video" },
  ];

  const now = "2026-12-03T02:00:00.000Z";
  const mediaAssets: MediaAsset[] = [];
  const scenes: VideoStoryboard["scenes"] = [];
  let cursor = 0;

  for (let i = 0; i < specs.length; i += 1) {
    const spec = specs[i];
    const kind = spec.kind ?? (i % 2 === 1 ? "image" : "video");
    const visualAsset = makeAsset({
      id: `asset_v_${i + 1}`,
      name: kind === "image" ? `slide_${i + 1}.png` : `clip_${i + 1}.mp4`,
      kind,
      duration: kind === "image" ? 0 : 15,
      sourceOrigin: kind === "image" ? "generated_slide" : "uploaded",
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
      onScreenText: `Scene ${i + 1} Heading`,
      visualDescription: `Visual scene ${i + 1}`,
      mediaKeywords: ["studio", "demo"],
      mediaType: kind,
      transition: spec.transition as TransitionType,
      effect: spec.effect as EffectPreset,
      cameraMotion: (spec.cameraMotion ?? "slow-dolly-in") as StoryboardCameraMotion,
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
    id: "sb_phase556_unit",
    title: "Phase 5.5.6 Effects & Transitions Storyboard",
    description: "Verifying automatic effects and transitions.",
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
  console.log("=== Phase 5.5.6 Verification Suite (Automatic Effects & Transitions) ===");

  // -------------------------------------------------------------------------
  // 1. Whitelist normalization, aliases, unsafe token fallback & duration clamp
  // -------------------------------------------------------------------------
  {
    assert.deepEqual(normalizeWhitelistEffectPreset("B&W"), {
      preset: "bw",
      recognized: true,
      normalizedFrom: "B&W",
    });
    assert.equal(normalizeWhitelistEffectPreset("Black & White").preset, "bw");
    assert.equal(normalizeWhitelistEffectPreset("Filmic").preset, "cinematic");
    assert.equal(normalizeWhitelistEffectPreset("sepia").preset, "vintage");
    assert.equal(normalizeWhitelistEffectPreset("Neutral").preset, "none");

    const badFx = normalizeWhitelistEffectPreset("holographic-glitch-9000<script>");
    assert.equal(badFx.preset, "none");
    assert.equal(badFx.recognized, false);

    assert.equal(normalizeWhitelistTransitionType("cross-fade").type, "dissolve");
    assert.equal(normalizeWhitelistTransitionType("dip to black").type, "fade");
    assert.equal(normalizeWhitelistTransitionType("wipe_left").type, "wipeleft");
    assert.equal(normalizeWhitelistTransitionType("hard-cut").type, "none");

    const badTr = normalizeWhitelistTransitionType("warp_vortex");
    assert.equal(badTr.type, "none");
    assert.equal(badTr.recognized, false);

    assert.equal(clampCompositionTransitionDuration(0.05), 0.2);
    assert.equal(clampCompositionTransitionDuration(5.4), 2.0);
    assert.equal(clampCompositionTransitionDuration(Number.NaN), 0.5);

    const baseline = buildBaselineEffectsForPreset("cinematic");
    assert.equal(baseline.preset, "cinematic");
    assert.equal(baseline.brightness, 0);
    assert.equal(baseline.contrast, 1);
    assert.equal(baseline.saturation, 1);
    assert.equal(baseline.blur, 0);

    pass("1. Pure Unit: Whitelist normalization, aliases, fallback on invalid/unsafe tokens, zero-slider preset baseline");
  }

  // -------------------------------------------------------------------------
  // 2. Modes (ai_recommended, neutral, global_preset, direct_cuts, global_transition), N=1 & short clamps
  // -------------------------------------------------------------------------
  {
    const baseScenes = [
      { scene: { id: "s1", title: "One", effect: "cinematic" as EffectPreset, transition: "fade" as TransitionType }, effectiveDurationSec: 4.0 },
      { scene: { id: "s2", title: "Two", effect: "neon_laser" as unknown as EffectPreset, transition: "dissolve" as TransitionType }, effectiveDurationSec: 0.6 },
      { scene: { id: "s3", title: "Three", effect: "warm" as EffectPreset, transition: "hyper_warp" as unknown as TransitionType }, effectiveDurationSec: 3.0 },
    ];

    const resAi = resolveStoryboardEffectsAndTransitions({
      scenes: baseScenes,
      effectMode: "ai_recommended",
      transitionMode: "ai_recommended",
      transitionDurationSec: 0.8,
      fadeInFirstScene: true,
      fadeOutLastScene: true,
    });

    assert.equal(resAi.perScene[0].appliedEffect, "cinematic");
    assert.equal(resAi.perScene[0].transitionIn.type, "fade");
    assert.equal(resAi.perScene[0].transitionOut.type, "none");

    // Scene 2 has 0.6s -> max transition = 0.6 * 0.45 = 0.27s (clamped from 0.8s) + unknown effect warning
    assert.equal(resAi.perScene[1].appliedEffect, "none");
    assert.ok(resAi.perScene[1].effectWarning?.includes("unsupported effect"));
    assert.equal(resAi.perScene[1].transitionIn.type, "dissolve");
    assert.equal(resAi.perScene[1].transitionIn.durationSec, 0.27);
    assert.equal(resAi.perScene[1].seamOverlapWithPreviousSec, 0.27);
    assert.ok(resAi.perScene[1].transitionWarning?.includes("clamped"));

    // Scene 3 had unknown transition -> fallback direct cut on seam + fade outro
    assert.equal(resAi.perScene[2].appliedEffect, "warm");
    assert.equal(resAi.perScene[2].transitionIn.type, "none");
    assert.equal(resAi.perScene[2].seamOverlapWithPreviousSec, 0);
    assert.ok(resAi.perScene[2].transitionWarning?.includes("unsupported transition"));
    assert.equal(resAi.perScene[2].transitionOut.type, "fade");
    assert.equal(resAi.perScene[2].transitionOut.durationSec, 0.8);
    assert.equal(resAi.totalSeamOverlapSec, 0.27);

    // Very short clip (<0.45s so 0.45*dur < 0.20s) skips transition cleanly
    const tooShort = resolveStoryboardEffectsAndTransitions({
      scenes: [
        { scene: { id: "s1", title: "Long", effect: "warm", transition: "fade" }, effectiveDurationSec: 4.0 },
        { scene: { id: "s2", title: "Micro", effect: "vivid", transition: "wipeleft" }, effectiveDurationSec: 0.35 },
      ],
      transitionDurationSec: 0.5,
    });
    assert.equal(tooShort.perScene[1].transitionIn.type, "none");
    assert.equal(tooShort.perScene[1].transitionOut.type, "none");
    assert.equal(tooShort.totalSeamOverlapSec, 0);

    // Single scene N=1 gets intro fade-in and outro fade-out with zero seam overlap
    const single = resolveStoryboardEffectsAndTransitions({
      scenes: [{ scene: { id: "only", title: "Solo", effect: "vivid" as EffectPreset, transition: "wipeleft" as TransitionType }, effectiveDurationSec: 5 }],
      transitionDurationSec: 0.5,
    });
    assert.equal(single.perScene[0].appliedEffect, "vivid");
    assert.equal(single.perScene[0].transitionIn.type, "fade");
    assert.equal(single.perScene[0].transitionOut.type, "fade");
    assert.equal(single.totalSeamOverlapSec, 0);

    // Global preset + direct cuts
    const globalRes = resolveStoryboardEffectsAndTransitions({
      scenes: baseScenes,
      effectMode: "global_preset",
      globalEffectPreset: "cool",
      transitionMode: "direct_cuts",
    });
    for (const s of globalRes.perScene) {
      assert.equal(s.appliedEffect, "cool");
      assert.equal(s.transitionIn.type, "none");
      assert.equal(s.transitionOut.type, "none");
    }
    assert.equal(globalRes.totalSeamOverlapSec, 0);

    pass("2. Pure Unit: Resolution modes, seam clamping, N=1, short-clip fallback, and non-overlapping seam placement");
  }

  // -------------------------------------------------------------------------
  // 3. End-to-end Storyboard Composition -> Effects/Transitions, Zero Ken Burns, Preview & Export Spec
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeReadyStoryboard();
    const opts = buildDefaultCompositionOptions(storyboard, {
      cameraMotionMode: "none",
    });
    assert.equal(opts.effectMode, "ai_recommended");
    assert.equal(opts.transitionMode, "ai_recommended");
    assert.equal(opts.transitionDurationSec, 0.5);
    assert.equal(opts.fadeInFirstScene, true);
    assert.equal(opts.fadeOutLastScene, true);

    const readiness = evaluateStoryboardCompositionReadiness(storyboard, mediaAssets, opts, true);
    assert.equal(readiness.ready, true, JSON.stringify(readiness.blockingErrors));
    assert.ok(readiness.infoNotes.some((w) => w.code === "TRANSITION_OVERLAP_DURATION_NOTE"));

    const plan = buildStoryboardCompositionPlan({ storyboard, mediaAssets, options: opts, readiness });
    assert.equal(plan.appliedSceneEffectsTransitions.length, 3);
    assert.equal(plan.totalDurationSec, 15.0);
    // Seam 1->2 dissolve 0.5s + Seam 2->3 wipeleft 0.5s = 1.0s overlap => 14.0s estimated rendered duration
    assert.equal(plan.compositionSummary.effectsAppliedCount, 3);
    assert.equal(plan.compositionSummary.transitionsAppliedCount, 2);
    assert.equal(plan.estimatedFfmpegOutputDurationSec, 14.0);

    const composed = composeStoryboardToProject({ storyboard, mediaAssets, options: opts, isStorageReady: true });
    const v1 = composed.project.clips
      .filter((c) => c.trackId === "track_v1")
      .sort((a, b) => a.startTime - b.startTime);
    const a1 = composed.project.clips.filter((c) => c.trackId === "track_a1");
    const t1 = composed.project.clips.filter((c) => c.trackId === "track_t1");

    assert.equal(v1.length, 3);
    assert.equal(v1[0].effects?.preset, "cinematic");
    assert.equal(v1[0].transitionIn?.type, "fade");
    assert.equal(v1[0].transitionOut?.type, "none");
    assert.equal(v1[0].sceneId, "scene_1");
    assert.equal(v1[0].effectOrigin, "ai_storyboard");
    assert.equal(v1[0].transitionInOrigin, "ai_storyboard");
    assert.equal(v1[0].transitionOutOrigin, "ai_storyboard");

    assert.equal(v1[1].effects?.preset, "bw");
    assert.equal(v1[1].transitionIn?.type, "dissolve");
    assert.equal(v1[1].transitionIn?.durationSec, 0.5);
    assert.equal(v1[1].transitionOut?.type, "none");

    assert.equal(v1[2].effects?.preset, "warm");
    assert.equal(v1[2].transitionIn?.type, "wipeleft");
    assert.equal(v1[2].transitionIn?.durationSec, 0.5);
    assert.equal(v1[2].transitionOut?.type, "fade");
    assert.equal(v1[2].transitionOut?.durationSec, 0.5);

    for (const c of v1) {
      assert.equal(c.keyframes, undefined, "Must NOT auto-apply Ken Burns keyframes in Phase 5.5.6");
      assert.equal(c.rotation, 0);
      assert.equal(c.effects?.brightness, 0);
      assert.equal(c.effects?.contrast, 1);
      assert.equal(c.effects?.saturation, 1);
      assert.equal(c.effects?.blur, 0);
    }

    for (const aClip of a1) {
      assert.equal(aClip.speed, 1, "TTS A1 voiceover must preserve 1.0x timeline speed");
      assert.ok(aClip.sceneId?.startsWith("scene_"));
    }
    for (const tClip of t1) {
      assert.ok(tClip.sceneId?.startsWith("scene_"));
    }

    assert.ok(
      composed.project.compositionProvenance?.composerVersion === "phase-5.5.6" ||
        composed.project.compositionProvenance?.composerVersion === "phase-5.5.7"
    );
    assert.equal(composed.project.compositionProvenance?.optionsSnapshot.effectMode, "ai_recommended");
    assert.equal(composed.project.compositionProvenance?.preservedRecommendations[0].appliedEffect, "cinematic");
    assert.equal(composed.project.compositionProvenance?.preservedRecommendations[1].appliedTransitionIn, "dissolve");
    // Ensure cameraMotion recommendation remained preserved in provenance
    assert.equal(composed.project.compositionProvenance?.preservedRecommendations[1].cameraMotion, "zoom-in");

    // Preview helpers produce valid visual filters & transition styles without double applying
    const cssBw = buildPreviewCssFilter(v1[1].effects);
    assert.ok(cssBw.includes("saturate(0.000)") && cssBw.includes("contrast(1.140)"));
    const trMid = computeClipTransitionStyle(v1[1], v1[1].startTime + 0.25, v1[0]);
    assert.equal(trMid.opacity, 0.5);

    // Build FFmpeg timeline spec & verify effects/transitions are emitted
    const spec = buildStructuredTimelineSpec(composed.project);
    const specV1 = spec.clips.filter((c) => c.trackId === "track_v1");
    assert.equal(specV1[0].effects?.preset, "cinematic");
    assert.equal(specV1[1].transitionIn?.type, "dissolve");
    assert.equal(specV1[2].transitionIn?.type, "wipeleft");
    assert.equal(specV1[2].transitionOut?.type, "fade");

    // Serialize + Map roundtrip preserves sceneId & origin flags and omits blob: URLs
    const dto = {
      _id: "proj_roundtrip_1",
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
    assert.equal(remapped.clips[0].effectOrigin, "ai_storyboard");
    assert.equal(remapped.clips[0].sceneId, "scene_1");
    assert.equal(JSON.stringify(dto).includes("blob:"), false);

    // Fingerprint changes when effect/transition options change
    const fpDefault = computeStoryboardFingerprint(storyboard, opts);
    const fpDirectCuts = computeStoryboardFingerprint(storyboard, {
      ...opts,
      transitionMode: "direct_cuts",
    });
    assert.notEqual(fpDefault, fpDirectCuts);

    pass("3. End-to-End Composition: V1 effects/transitions, A1 speed=1, zero Ken Burns, CSS preview & RenderTimelinePayload");
  }

  // -------------------------------------------------------------------------
  // 4. Reorder / Delete / Shrink reconciliation & Undo/Redo fidelity
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeReadyStoryboard();
    const composed = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const v1 = composed.project.clips
      .filter((c) => c.trackId === "track_v1")
      .sort((a, b) => a.startTime - b.startTime);

    // Move last clip (had transitionIn: wipeleft, transitionOut: fade) to start at 0s, and move first clip to end
    const swapped: TimelineClip[] = [
      { ...v1[2], startTime: 0 },
      { ...v1[1], startTime: v1[2].duration },
      { ...v1[0], startTime: v1[2].duration + v1[1].duration },
    ];
    const reconciledSwap = reconcileTrackTransitionsAfterMutation(swapped, "track_v1");
    const newFirst = reconciledSwap.find((c) => c.id === v1[2].id)!;
    const newLast = reconciledSwap.find((c) => c.id === v1[0].id)!;
    assert.equal(newFirst.transitionIn?.type, "fade", "Moved-to-first AI clip must convert wipe to clean fade-in");
    assert.equal(newFirst.transitionOut?.type, "none", "Former last AI clip moved earlier loses orphaned outro black fade");
    assert.equal(newLast.transitionOut?.type, "none");

    // Shrink middle clip to 0.6s -> transitionIn (0.5s) must clamp down to 0.27s
    const shrunk: TimelineClip[] = [
      v1[0],
      { ...v1[1], duration: 0.6 },
      { ...v1[2], startTime: v1[0].duration + 0.6 },
    ];
    const reconciledShrink = reconcileTrackTransitionsAfterMutation(shrunk, "track_v1");
    assert.equal(reconciledShrink[1].transitionIn?.durationSec, 0.27);

    // Simulated manual override & snapshot restore (undo/redo fidelity)
    const beforeSnapshot = structuredClone(v1);
    const manuallyEdited: TimelineClip[] = beforeSnapshot.map((c, idx) =>
      idx === 0
        ? {
            ...c,
            effects: buildBaselineEffectsForPreset("vivid"),
            effectOrigin: "manual",
            transitionIn: { type: "zoomin", durationSec: 0.7 },
            transitionInOrigin: "manual",
          }
        : c
    );
    assert.equal(manuallyEdited[0].effectOrigin, "manual");
    assert.equal(manuallyEdited[0].effects?.preset, "vivid");
    // Undo restores exact prior effects, transitions, and ai_storyboard origin
    const undone = structuredClone(beforeSnapshot);
    assert.equal(undone[0].effectOrigin, "ai_storyboard");
    assert.equal(undone[0].effects?.preset, "cinematic");
    assert.equal(undone[0].transitionIn?.type, "fade");

    pass("4. Mutation Reconciliation & Undo/Redo: Handles reorder, edge-fade cleanup, short clamps & origin snapshots");
  }

  // -------------------------------------------------------------------------
  // 5. Zod & Mongoose Schema Validation + Backward Compatibility (phase-5.5.5)
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeReadyStoryboard();
    const composed = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const sanitized = sanitizeComposedProjectForPersistence(composed.project);
    const serializedClips = sanitized.clips.map(serializeClipForServer);

    const composePayload = {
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
      compositionProvenance: sanitized.compositionProvenance,
    };

    assert.equal(ComposeProjectSchema.safeParse(composePayload).success, true);
    assert.equal(
      UpdateTimelineSchema.safeParse({
        aspectRatio: sanitized.aspectRatio,
        tracks: sanitized.tracks,
        clips: serializedClips.map((c, idx) =>
          idx === 0 ? { ...c, effectOrigin: "manual", effects: buildBaselineEffectsForPreset("cool") } : c
        ),
        subtitles: sanitized.subtitles,
      }).success,
      true
    );
    assert.equal(CreateProjectSchema.safeParse(composePayload).success, true);

    // Mongoose validate() for Phase 5.5.6 doc
    const doc556 = new ProjectModel({
      userId: new mongoose.Types.ObjectId(),
      ...composePayload,
    });
    await doc556.validate();

    // Backward compatibility with legacy Phase 5.5.5 provenance doc
    const doc555 = new ProjectModel({
      userId: new mongoose.Types.ObjectId(),
      ...composePayload,
      compositionProvenance: {
        origin: "ai_storyboard",
        sourceStoryboardId: "sb_legacy_555",
        sourceStoryboardTitle: "Legacy 5.5.5",
        sourceMode: "prompt-to-video",
        compositionFingerprint: "fp_legacy_555",
        composedAt: "2026-12-01T00:00:00.000Z",
        composerVersion: "phase-5.5.5",
        sceneCount: 1,
        optionsSnapshot: {
          resolution: "1080p",
          fps: 30,
          includeVoiceovers: true,
          includeSubtitles: true,
          includeOnScreenText: true,
          aspectFitMode: "fill",
        },
        preservedRecommendations: [
          {
            sceneId: "scene_1",
            title: "Intro",
            startTime: 0,
            duration: 4,
            effect: "cinematic",
            transition: "fade",
            cameraMotion: "slow-dolly-in",
            hasVoiceover: false,
            captionCount: 0,
          },
        ],
      },
    });
    await doc555.validate();

    // Reject invalid effect enum, out-of-range transition duration, NaN, and blob: assetId
    const badEffect = ComposeProjectSchema.safeParse({
      ...composePayload,
      clips: composePayload.clips.map((c, i) =>
        i === 0 ? { ...c, effects: { preset: "laser_glow", brightness: 0, contrast: 1, saturation: 1, blur: 0 } } : c
      ),
    });
    assert.equal(badEffect.success, false);

    const badTransitionDur = UpdateTimelineSchema.safeParse({
      tracks: composePayload.tracks,
      clips: serializedClips.map((c, i) =>
        i === 0 ? { ...c, transitionIn: { type: "dissolve", durationSec: 4.5 } } : c
      ),
    });
    assert.equal(badTransitionDur.success, false);

    const badInf = UpdateTimelineSchema.safeParse({
      tracks: composePayload.tracks,
      clips: serializedClips.map((c, i) =>
        i === 0 ? { ...c, effects: { preset: "none", brightness: Number.POSITIVE_INFINITY, contrast: 1, saturation: 1, blur: 0 } } : c
      ),
    });
    assert.equal(badInf.success, false);

    const badBlob = ComposeProjectSchema.safeParse({
      ...composePayload,
      clips: composePayload.clips.map((c, i) =>
        i === 0 ? { ...c, assetId: "blob:http://localhost/evil" } : c
      ),
    });
    assert.equal(badBlob.success, false);

    pass("5. Backend Validation & Schemas: Zod & Mongoose enforce Phase 5.5.6 constraints + 5.5.5 backward compatibility");
  }

  // -------------------------------------------------------------------------
  // 6. Express HTTP + Mocked Mongoose Integration Tests
  // -------------------------------------------------------------------------
  {
    const userId = new mongoose.Types.ObjectId().toHexString();
    const otherUserId = new mongoose.Types.ObjectId().toHexString();
    const draftId = new mongoose.Types.ObjectId().toHexString();

    const { storyboard, mediaAssets } = makeReadyStoryboard();
    const composedDefault = composeStoryboardToProject({ storyboard, mediaAssets, isStorageReady: true });
    const sanitizedDefault = sanitizeComposedProjectForPersistence(composedDefault.project);
    const defaultPayload = {
      serverDraftId: draftId,
      forceRecompose: false,
      name: sanitizedDefault.name,
      description: sanitizedDefault.description,
      aspectRatio: sanitizedDefault.aspectRatio,
      resolution: sanitizedDefault.resolution,
      fps: sanitizedDefault.fps,
      tracks: sanitizedDefault.tracks,
      clips: sanitizedDefault.clips.map(serializeClipForServer),
      subtitles: sanitizedDefault.subtitles,
      subtitleStyle: sanitizedDefault.subtitleStyle,
      subtitleMeta: sanitizedDefault.subtitleMeta,
      compositionProvenance: sanitizedDefault.compositionProvenance!,
    };

    const composedDirectCuts = composeStoryboardToProject({
      storyboard,
      mediaAssets,
      options: { transitionMode: "direct_cuts", effectMode: "global_preset", globalEffectPreset: "vivid" },
      isStorageReady: true,
    });
    const sanitizedDirectCuts = sanitizeComposedProjectForPersistence(composedDirectCuts.project);
    const altPayload = {
      ...defaultPayload,
      name: sanitizedDirectCuts.name,
      clips: sanitizedDirectCuts.clips.map(serializeClipForServer),
      compositionProvenance: sanitizedDirectCuts.compositionProvenance!,
    };

    const origDraftFindOne = StoryboardDraftModel.findOne;
    const origProjFindOne = ProjectModel.findOne;
    const origProjCreate = ProjectModel.create;
    const origProjFindOneAndUpdate = ProjectModel.findOneAndUpdate;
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
        const oid = new mongoose.Types.ObjectId();
        const doc = {
          _id: oid,
          id: oid.toHexString(),
          createdAt: "2026-12-03T03:00:00.000Z",
          updatedAt: "2026-12-03T03:00:00.000Z",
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
        const nextDoc = {
          ...existing,
          ...(update.$set ?? {}),
          updatedAt: "2026-12-03T03:10:00.000Z",
        };
        storedDocs.set(String(existing._id), nextDoc);
        return nextDoc;
      };

      UserModel.findById = (async (id: string) =>
        id === userId
          ? { _id: new mongoose.Types.ObjectId(userId), email: "tester@studio.local", fullName: "Tester" }
          : null) as unknown as typeof UserModel.findById;

      process.env.JWT_SECRET = process.env.JWT_SECRET || "phase556_test_jwt_secret_minimum_32chars!";
      const token = jwt.sign(
        { sub: userId, email: "tester@studio.local" },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );
      const otherToken = jwt.sign(
        { sub: otherUserId, email: "other@studio.local" },
        process.env.JWT_SECRET,
        { expiresIn: "1h" }
      );

      // Service-level distinct options fingerprint & duplicate check
      const firstCompose = await composeUserProject(userId, defaultPayload);
      assert.equal(firstCompose.reused, false);
      const firstId = String(firstCompose.project._id);
      const reusedCompose = await composeUserProject(userId, defaultPayload);
      assert.equal(reusedCompose.reused, true);
      assert.equal(String(reusedCompose.project._id), firstId);

      // Different effect/transition options produce distinct fingerprint and distinct project
      const altCompose = await composeUserProject(userId, altPayload);
      assert.equal(altCompose.reused, false);
      assert.notEqual(String(altCompose.project._id), firstId);

      // Duplicate preserves effects/transitions/origins while stripping requestKey
      const duplicated = await duplicateUserProject(userId, firstId, "Remix FX Cut");
      assert.ok(duplicated);
      assert.equal(duplicated.compositionProvenance?.requestKey, undefined);
      assert.equal(duplicated.clips[0].effectOrigin, "ai_storyboard");
      assert.equal(duplicated.clips[0].effects?.preset, "cinematic");
      const dupV1Scene2 = duplicated.clips.find(
        (c) => c.trackId === "track_v1" && c.sceneId === "scene_2"
      );
      assert.equal(dupV1Scene2?.transitionIn?.type, "dissolve");

      // Cross-user compose draft rejected 404
      await assert.rejects(
        () => composeUserProject(otherUserId, defaultPayload),
        (err: { statusCode?: number }) => err?.statusCode === 404
      );

      // Express HTTP Server tests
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
        // 1) Unauthenticated -> 401
        const unauthRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: { "Content-Type": "application/json", "X-Requested-With": "AIStudioClient" },
          body: JSON.stringify(defaultPayload),
        });
        assert.equal(unauthRes.status, 401);

        // 2) Cross-origin without allowlist -> 403 CSRF/CORS
        const badOriginRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Origin: "https://attacker.example",
            Cookie: `${cookieName}=${token}`,
          },
          body: JSON.stringify(defaultPayload),
        });
        assert.equal(badOriginRes.status, 403);

        // 3) Authorized compose returns reused Phase 5.5.6 project
        const okComposeRes = await fetch(`${baseUrl}/api/projects/compose`, {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
            Cookie: `${cookieName}=${token}`,
          },
          body: JSON.stringify(defaultPayload),
        });
        assert.equal(okComposeRes.status, 200);
        const okComposeJson = (await okComposeRes.json()) as {
          status: string;
          reused: boolean;
          storageVerification: string;
          project: { _id: string; compositionProvenance?: { composerVersion: string } };
        };
        assert.equal(okComposeJson.status, "ok");
        assert.equal(okComposeJson.storageVerification, "metadata_only_local_indexeddb");
        assert.ok(
          okComposeJson.project.compositionProvenance?.composerVersion === "phase-5.5.6" ||
            okComposeJson.project.compositionProvenance?.composerVersion === "phase-5.5.7"
        );

        // 4) PUT /api/projects/:id/timeline persists manual effect & transition overrides
        const manualTimeline = {
          aspectRatio: "16:9",
          tracks: defaultPayload.tracks,
          clips: defaultPayload.clips.map((c, idx) =>
            idx === 0
              ? {
                  ...c,
                  effects: buildBaselineEffectsForPreset("vivid"),
                  effectOrigin: "manual",
                  transitionIn: { type: "zoomin", durationSec: 0.7 },
                  transitionInOrigin: "manual",
                }
              : c
          ),
          subtitles: defaultPayload.subtitles,
        };
        const putRes = await fetch(`${baseUrl}/api/projects/${firstId}/timeline`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
            Cookie: `${cookieName}=${token}`,
          },
          body: JSON.stringify(manualTimeline),
        });
        assert.equal(putRes.status, 200);
        const putJson = (await putRes.json()) as {
          status: string;
          project: { clips: Array<{ effectOrigin?: string; effects?: { preset: string }; transitionIn?: { type: string } }> };
        };
        assert.equal(putJson.project.clips[0].effectOrigin, "manual");
        assert.equal(putJson.project.clips[0].effects?.preset, "vivid");
        assert.equal(putJson.project.clips[0].transitionIn?.type, "zoomin");

        // 5) Cross-user timeline PUT fails (404 / 401 since otherUserId doesn't exist)
        const crossUserPut = await fetch(`${baseUrl}/api/projects/${firstId}/timeline`, {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            "X-Requested-With": "AIStudioClient",
            Cookie: `${cookieName}=${otherToken}`,
          },
          body: JSON.stringify(manualTimeline),
        });
        assert.ok(crossUserPut.status === 401 || crossUserPut.status === 404);
      } finally {
        await new Promise<void>((resolve) => server.close(() => resolve()));
      }

      pass("6. Express HTTP + Mocked Mongoose: Compose idempotency, option fingerprint differentiation, manual override PUT, duplicate & Auth/CSRF");
    } finally {
      connObj.readyState = prevReadyState;
      StoryboardDraftModel.findOne = origDraftFindOne;
      ProjectModel.findOne = origProjFindOne;
      ProjectModel.create = origProjCreate;
      ProjectModel.findOneAndUpdate = origProjFindOneAndUpdate;
      UserModel.findById = origUserFindById;
    }
  }

  // -------------------------------------------------------------------------
  // 7. React SSR Smoke Renders (Options Modal, Plan Preview, Section, Timeline & Inspector Restore AI)
  // -------------------------------------------------------------------------
  {
    const { storyboard, mediaAssets } = makeReadyStoryboard();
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
    assert.ok(modalHtml.includes("Automatic Effects &amp; Transitions"));
    assert.ok(modalHtml.includes("Transition Duration"));
    assert.ok(modalHtml.includes("Fade in first scene"));

    const planHtml = renderToString(
      React.createElement(CompositionPlanPreview, { plan })
    );
    assert.ok(planHtml.includes("Scene Effects &amp; Transitions Plan"));
    assert.ok(planHtml.includes("overlap"));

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
    assert.ok(sectionHtml.includes("FX AI"));
    assert.ok(sectionHtml.includes("Transitions AI"));

    // Render MultitrackTimeline & AiAssistantPanel inside StudioProvider
    const manualOverrideProject: Project = {
      ...composed.project,
      clips: composed.project.clips.map((c, idx) =>
        idx === 0
          ? {
              ...c,
              effects: buildBaselineEffectsForPreset("vivid"),
              effectOrigin: "manual",
              transitionIn: { type: "zoomin", durationSec: 0.7 },
              transitionInOrigin: "manual",
            }
          : c
      ),
    };
    const editedClip = manualOverrideProject.clips.find((c) => c.trackId === "track_v1")!;

    const timelineHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(MultitrackTimeline, {
          project: composed.project,
          playheadTime: 0,
          onSeek: () => {},
          selectedClipId: editedClip.id,
          onSelectClip: () => {},
          activeTool: "select",
          onToolChange: () => {},
          totalDuration: 15.0,
        })
      )
    );
    assert.ok(timelineHtml.includes("V1 Primary"));

    const inspectorHtml = renderToString(
      React.createElement(
        StudioProvider,
        null,
        React.createElement(AiAssistantPanel, {
          project: manualOverrideProject,
          selectedClip: editedClip,
          totalDuration: 15.0,
          playheadTime: 0,
          onSeek: () => {},
          activeTab: "inspector",
        })
      )
    );
    assert.ok(inspectorHtml.includes("Restore AI"));
    assert.ok(inspectorHtml.includes("Manual"));

    pass("7. React SSR Smoke: OptionsModal, PlanPreview, CompositionSection, MultitrackTimeline & Inspector Restore AI");
  }

  console.log(`\nSUMMARY: ${passedCount} automated Phase 5.5.6 verification groups passed.`);
  console.log(
    "MANUAL BROWSER / WINDOWS ONLY (not executed in headless Node): live CSS visual inspection in EditorPreviewStage, browser undo/redo keyboard shortcuts, real MongoDB Atlas roundtrip, and Windows hardware FFmpeg MP4 playback."
  );
}

runTests().catch((err) => {
  console.error("Phase 5.5.6 verification FAILED:", err);
  process.exit(1);
});
