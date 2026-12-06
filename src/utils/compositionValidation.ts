import type {
  CompositionIssue,
  CompositionTargetResolution,
  MediaAsset,
  StoryboardCompositionOptions,
  StoryboardCompositionReadiness,
  StoryboardScene,
  VideoStoryboard,
} from "../types/studio";
import { validateStoryboardInvariants } from "./storyboard";
import {
  clampCompositionTransitionDuration,
  normalizeWhitelistEffectPreset,
  normalizeWhitelistTransitionType,
  resolveEffectiveEffectMode,
  resolveEffectiveTransitionMode,
  resolveStoryboardEffectsAndTransitions,
} from "./compositionEffectsTransitions";
import {
  resolveEffectiveCameraMotionMode,
  resolveStoryboardCameraMotions,
} from "./cameraMotion";

export const SYNC_MP4_MAX_CLIPS_PER_TRACK = 8;
export const SYNC_MP4_MAX_TOTAL_CLIPS = 24;
export const SYNC_MP4_MAX_DURATION_SEC = 300;
export const MAX_TEXT_OVERLAY_CHARS = 200;

export function toMs(seconds: number): number {
  if (!Number.isFinite(seconds)) return 0;
  return Math.max(0, Math.round(seconds * 1000));
}

export function fromMs(ms: number): number {
  if (!Number.isFinite(ms)) return 0;
  return Number((Math.max(0, ms) / 1000).toFixed(3));
}

export function sanitizeCompositionProjectTitle(rawTitle: string | undefined, fallback = "Composed Storyboard"): string {
  const cleaned = (rawTitle || "").trim().replace(/\s+/g, " ");
  return (cleaned || fallback).slice(0, 140);
}

export function buildDefaultCompositionOptions(
  storyboard: VideoStoryboard,
  overrides?: Partial<StoryboardCompositionOptions>
): StoryboardCompositionOptions {
  const hasReadyVoiceovers = storyboard.scenes.some(
    (scene) => scene.voiceover?.status === "ready" && Boolean(scene.voiceover.mediaAssetId)
  );
  const hasReadyCaptions = storyboard.scenes.some(
    (scene) => Boolean(scene.captions && scene.captions.segments.length > 0)
  );
  const hasOnScreenText = storyboard.scenes.some(
    (scene) => (scene.onScreenText || "").trim().length > 0
  );

  const recommendedResolution: CompositionTargetResolution =
    overrides?.resolution === "720p" ||
    overrides?.resolution === "1080p" ||
    overrides?.resolution === "4K"
      ? overrides.resolution
      : "1080p";

  const rawGain =
    typeof overrides?.voiceoverGain === "number" && Number.isFinite(overrides.voiceoverGain)
      ? overrides.voiceoverGain
      : 1;
  const rawOriginalVol =
    typeof overrides?.originalVideoVolumeWithVoiceover === "number" &&
    Number.isFinite(overrides.originalVideoVolumeWithVoiceover)
      ? overrides.originalVideoVolumeWithVoiceover
      : 0.2;

  return {
    projectTitle: sanitizeCompositionProjectTitle(
      overrides?.projectTitle ?? `${storyboard.title} — Timeline`,
      "Composed Storyboard"
    ),
    resolution: recommendedResolution,
    fps:
      overrides?.fps === 24 || overrides?.fps === 30 || overrides?.fps === 60
        ? overrides.fps
        : 30,
    includeVoiceovers: overrides?.includeVoiceovers ?? hasReadyVoiceovers,
    voiceoverGain: Math.max(0.2, Math.min(2, Number(rawGain.toFixed(2)))),
    muteOriginalVideoAudioWhenVoiceoverPresent:
      overrides?.muteOriginalVideoAudioWhenVoiceoverPresent ?? true,
    originalVideoVolumeWithVoiceover: Math.max(0, Math.min(1, Number(rawOriginalVol.toFixed(2)))),
    includeSubtitles:
      overrides?.includeSubtitles ?? (storyboard.captionSettings?.enabled !== false && hasReadyCaptions),
    includeOnScreenText: overrides?.includeOnScreenText ?? hasOnScreenText,
    onScreenTextPosition: overrides?.onScreenTextPosition ?? "top",
    aspectFitMode: overrides?.aspectFitMode ?? "fit",
    shortVideoPolicy: overrides?.shortVideoPolicy ?? "block",
    effectMode: resolveEffectiveEffectMode(overrides?.effectMode),
    globalEffectPreset: normalizeWhitelistEffectPreset(overrides?.globalEffectPreset).preset,
    transitionMode: resolveEffectiveTransitionMode(overrides?.transitionMode),
    globalTransitionType: normalizeWhitelistTransitionType(
      overrides?.globalTransitionType ?? "dissolve"
    ).type,
    transitionDurationSec: clampCompositionTransitionDuration(overrides?.transitionDurationSec),
    fadeInFirstScene: overrides?.fadeInFirstScene ?? true,
    fadeOutLastScene: overrides?.fadeOutLastScene ?? true,
    cameraMotionMode: resolveEffectiveCameraMotionMode(overrides?.cameraMotionMode),
    forceRecompose: Boolean(overrides?.forceRecompose),
  };
}

function getAspectNumeric(aspectRatio: "16:9" | "9:16" | "1:1"): number {
  if (aspectRatio === "9:16") return 9 / 16;
  if (aspectRatio === "1:1") return 1;
  return 16 / 9;
}

export function resolveEffectiveSceneDurationMs(
  scene: StoryboardScene,
  visualAsset: MediaAsset | undefined,
  options: StoryboardCompositionOptions
): { durationMs: number; clampedFromShortVideo: boolean } {
  const targetMs = Math.max(100, toMs(scene.duration));
  if (
    visualAsset &&
    visualAsset.kind === "video" &&
    Number.isFinite(visualAsset.duration) &&
    visualAsset.duration > 0 &&
    toMs(visualAsset.duration) < targetMs - 100 &&
    options.shortVideoPolicy === "warn_use_available"
  ) {
    return {
      durationMs: Math.max(100, toMs(visualAsset.duration)),
      clampedFromShortVideo: true,
    };
  }
  return {
    durationMs: targetMs,
    clampedFromShortVideo: false,
  };
}

export function evaluateStoryboardCompositionReadiness(
  storyboard: VideoStoryboard,
  mediaAssets: MediaAsset[],
  optionsInput?: Partial<StoryboardCompositionOptions>,
  isStorageReady = true
): StoryboardCompositionReadiness {
  const options = buildDefaultCompositionOptions(storyboard, optionsInput);
  const assetsById = new Map(mediaAssets.map((a) => [a.id, a]));
  const blockingErrors: CompositionIssue[] = [];
  const warnings: CompositionIssue[] = [];
  const infoNotes: CompositionIssue[] = [];

  if (!isStorageReady) {
    blockingErrors.push({
      code: "STORAGE_HYDRATING",
      severity: "error",
      message: "Local browser media storage (IndexedDB) is still restoring assets.",
      remediation: "Wait a moment for IndexedDB hydration to complete before composing.",
    });
  }

  const invariantCheck = validateStoryboardInvariants(storyboard);
  if (!invariantCheck.valid) {
    for (const errMsg of invariantCheck.errors) {
      blockingErrors.push({
        code: "STORYBOARD_INVARIANT_ERROR",
        severity: "error",
        message: errMsg,
        remediation: "Review scene durations and timing alignment in the storyboard editor.",
      });
    }
  }

  const targetCanvasRatio = getAspectNumeric(storyboard.aspectRatio);
  const isBrowser = typeof window !== "undefined";

  let visualReadyScenes = 0;
  let voiceoverReadyScenes = 0;
  let captionReadyScenes = 0;
  let onScreenTextScenes = 0;

  let estimatedV1ClipCount = 0;
  let estimatedA1ClipCount = 0;
  let estimatedT1ClipCount = 0;
  let estimatedSubtitleCount = 0;
  let totalDurationMs = 0;
  const sceneDescriptors: Array<{
    scene: StoryboardScene;
    effectiveDurationSec: number;
    mediaKind: "image" | "video" | "unknown";
  }> = [];

  for (let i = 0; i < storyboard.scenes.length; i += 1) {
    const scene = storyboard.scenes[i];
    const sceneLabel = `Scene ${i + 1} ("${scene.title}")`;

    if (!Number.isFinite(scene.duration) || scene.duration < 0.1) {
      blockingErrors.push({
        code: "INVALID_SCENE_DURATION",
        severity: "error",
        sceneId: scene.id,
        sceneIndex: i,
        sceneTitle: scene.title,
        message: `${sceneLabel} has invalid duration (${scene.duration}s). Minimum is 0.1s.`,
        remediation: "Adjust the scene duration to at least 0.5s.",
      });
    }

    const assignment = scene.mediaAssignment;
    const visualAssetId = assignment?.mediaAssetId;
    const visualAsset = visualAssetId ? assetsById.get(visualAssetId) : undefined;

    if (!assignment || assignment.assignmentStatus === "unassigned" || !visualAssetId) {
      blockingErrors.push({
        code: "MISSING_VISUAL_ASSIGNMENT",
        severity: "error",
        sceneId: scene.id,
        sceneIndex: i,
        sceneTitle: scene.title,
        message: `${sceneLabel} has no visual video, image, or generated slide assigned.`,
        remediation: "Assign a local file, stock asset, or generate a text slide for this scene.",
      });
    } else if (!visualAsset) {
      blockingErrors.push({
        code: "MISSING_VISUAL_ASSET",
        severity: "error",
        sceneId: scene.id,
        sceneIndex: i,
        sceneTitle: scene.title,
        assetId: visualAssetId,
        message: `${sceneLabel} references media "${assignment.assetTitle || visualAssetId}" which is missing from IndexedDB.`,
        remediation: "Re-link the missing media file or choose a replacement in the scene card.",
      });
    } else if (visualAsset.kind !== "video" && visualAsset.kind !== "image") {
      blockingErrors.push({
        code: "INVALID_VISUAL_MEDIA_KIND",
        severity: "error",
        sceneId: scene.id,
        sceneIndex: i,
        sceneTitle: scene.title,
        assetId: visualAsset.id,
        message: `${sceneLabel} assigned "${visualAsset.name}" (${visualAsset.kind}), but V1 requires video or image media.`,
        remediation: "Select a video, photo, or generated slide for this scene.",
      });
    } else if (
      (isBrowser && !visualAsset.objectUrl && !visualAsset.sourceFile) ||
      (typeof visualAsset.sizeBytes === "number" && visualAsset.sizeBytes <= 0)
    ) {
      blockingErrors.push({
        code: "MISSING_VISUAL_BINARY",
        severity: "error",
        sceneId: scene.id,
        sceneIndex: i,
        sceneTitle: scene.title,
        assetId: visualAsset.id,
        message: `${sceneLabel} visual file "${visualAsset.name}" has no active local binary in this browser.`,
        remediation: "Re-link the original file or generate a fresh slide for this scene.",
      });
    } else {
      visualReadyScenes += 1;
      estimatedV1ClipCount += 1;

      if (
        visualAsset.kind === "video" &&
        Number.isFinite(visualAsset.duration) &&
        visualAsset.duration > 0 &&
        toMs(visualAsset.duration) < toMs(scene.duration) - 100
      ) {
        if (options.shortVideoPolicy === "block") {
          blockingErrors.push({
            code: "VIDEO_SHORTER_THAN_SCENE",
            severity: "error",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            assetId: visualAsset.id,
            message: `${sceneLabel} video "${visualAsset.name}" is ${visualAsset.duration.toFixed(1)}s long, shorter than the ${scene.duration.toFixed(1)}s scene duration.`,
            remediation:
              "Trim the scene duration, choose a longer video, or allow short-video clamping in Composition Options.",
          });
        } else {
          warnings.push({
            code: "VIDEO_SHORTER_THAN_SCENE_CLAMPED",
            severity: "warning",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            assetId: visualAsset.id,
            message: `${sceneLabel} video "${visualAsset.name}" (${visualAsset.duration.toFixed(1)}s) is shorter than ${scene.duration.toFixed(1)}s; composed slot duration will clamp to ${visualAsset.duration.toFixed(1)}s to keep V1 gapless.`,
          });
        }
      }

      if (
        visualAsset.width &&
        visualAsset.height &&
        visualAsset.width > 0 &&
        visualAsset.height > 0
      ) {
        const mediaRatio = visualAsset.width / visualAsset.height;
        if (Math.abs(mediaRatio - targetCanvasRatio) > 0.28) {
          infoNotes.push({
            code: "ASPECT_RATIO_MISMATCH",
            severity: "info",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            assetId: visualAsset.id,
            message: `${sceneLabel} media (${visualAsset.width}×${visualAsset.height}) differs from canvas aspect ratio (${storyboard.aspectRatio}); editor preview & multi-clip export contain-fit cleanly.`,
          });
        }
      }
    }

    const { durationMs: effectiveSceneDurMs } = resolveEffectiveSceneDurationMs(
      scene,
      visualAsset,
      options
    );
    totalDurationMs += effectiveSceneDurMs;
    sceneDescriptors.push({
      scene,
      effectiveDurationSec: fromMs(effectiveSceneDurMs),
      mediaKind:
        visualAsset?.kind === "image"
          ? "image"
          : visualAsset?.kind === "video"
            ? "video"
            : "unknown",
    });

    // Voiceover checks
    const vo = scene.voiceover;
    if (options.includeVoiceovers) {
      if (vo?.status === "ready" && vo.mediaAssetId) {
        const voAsset = assetsById.get(vo.mediaAssetId);
        if (!voAsset) {
          blockingErrors.push({
            code: "MISSING_VOICEOVER_ASSET",
            severity: "error",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            assetId: vo.mediaAssetId,
            message: `${sceneLabel} voiceover audio is missing from IndexedDB.`,
            remediation:
              "Regenerate voiceover for this scene or uncheck Include Voiceovers in Composition Options.",
          });
        } else if (voAsset.kind !== "audio") {
          blockingErrors.push({
            code: "INVALID_VOICEOVER_KIND",
            severity: "error",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            assetId: voAsset.id,
            message: `${sceneLabel} voiceover asset "${voAsset.name}" is not an audio file.`,
            remediation: "Regenerate voiceover audio for this scene.",
          });
        } else if (isBrowser && !voAsset.objectUrl && !voAsset.sourceFile) {
          blockingErrors.push({
            code: "MISSING_VOICEOVER_BINARY",
            severity: "error",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            assetId: voAsset.id,
            message: `${sceneLabel} voiceover binary is unavailable in browser storage.`,
            remediation: "Regenerate voiceover audio or disable Include Voiceovers.",
          });
        } else {
          voiceoverReadyScenes += 1;
          estimatedA1ClipCount += 1;
          const voDur =
            Number.isFinite(voAsset.duration) && voAsset.duration > 0
              ? voAsset.duration
              : vo.durationSeconds;
          if (toMs(voDur) > effectiveSceneDurMs + 150) {
            warnings.push({
              code: "VOICEOVER_LONGER_THAN_SCENE",
              severity: "warning",
              sceneId: scene.id,
              sceneIndex: i,
              sceneTitle: scene.title,
              assetId: voAsset.id,
              message: `${sceneLabel} voiceover (${voDur.toFixed(1)}s) is longer than the ${fromMs(effectiveSceneDurMs).toFixed(1)}s visual clip; A1 clip duration will be capped to ${fromMs(effectiveSceneDurMs).toFixed(1)}s to prevent narration overlap.`,
            });
          }
        }
      } else if (vo?.status === "stale") {
        warnings.push({
          code: "STALE_VOICEOVER",
          severity: "warning",
          sceneId: scene.id,
          sceneIndex: i,
          sceneTitle: scene.title,
          message: `${sceneLabel} voiceover is stale relative to edited narration script.`,
        });
      } else if (scene.narration.trim() && (vo?.status === "missing" || vo?.status === "failed")) {
        warnings.push({
          code: "VOICEOVER_UNAVAILABLE",
          severity: "warning",
          sceneId: scene.id,
          sceneIndex: i,
          sceneTitle: scene.title,
          message: `${sceneLabel} voiceover is not ready (${vo.status}); scene will have no voiceover clip on track A1.`,
        });
      }
    }

    // Caption checks
    if (options.includeSubtitles && scene.captions && scene.captions.segments.length > 0) {
      const cap = scene.captions;
      if (cap.status === "stale") {
        warnings.push({
          code: "STALE_CAPTIONS",
          severity: "warning",
          sceneId: scene.id,
          sceneIndex: i,
          sceneTitle: scene.title,
          message: `${sceneLabel} captions are marked stale after scene edits.`,
        });
      }
      if (cap.timingSource === "audio_transcription") {
        if (!options.includeVoiceovers || !vo || vo.status !== "ready" || !vo.mediaAssetId) {
          warnings.push({
            code: "AUDIO_CAPTION_WITHOUT_VOICEOVER",
            severity: "warning",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            message: `${sceneLabel} uses audio-transcribed captions, but voiceover audio is excluded or missing from track A1.`,
          });
        } else if (
          cap.sourceVoiceoverMediaAssetId &&
          cap.sourceVoiceoverMediaAssetId !== vo.mediaAssetId
        ) {
          warnings.push({
            code: "AUDIO_CAPTION_VOICEOVER_MISMATCH",
            severity: "warning",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            message: `${sceneLabel} captions were transcribed from a different voiceover audio file than the current scene voiceover.`,
          });
        }
      }

      let validSceneCues = 0;
      let clippedOrDroppedCues = 0;
      for (const seg of cap.segments) {
        if (!seg.text.trim()) continue;
        const startMs = Math.max(0, toMs(seg.start));
        const endMs = Math.min(effectiveSceneDurMs, toMs(seg.end));
        if (toMs(seg.end) > effectiveSceneDurMs + 50 || startMs >= effectiveSceneDurMs) {
          clippedOrDroppedCues += 1;
        }
        if (endMs - startMs >= 50) {
          validSceneCues += 1;
        }
      }
      if (validSceneCues > 0) {
        captionReadyScenes += 1;
        estimatedSubtitleCount += validSceneCues;
      }
      if (clippedOrDroppedCues > 0) {
        warnings.push({
          code: "CAPTION_CUES_CLIPPED",
          severity: "warning",
          sceneId: scene.id,
          sceneIndex: i,
          sceneTitle: scene.title,
          message: `${sceneLabel} has ${clippedOrDroppedCues} subtitle cue(s) extending past the ${fromMs(effectiveSceneDurMs).toFixed(1)}s scene boundary; cues will be clamped cleanly inside the scene.`,
        });
      }
    }

    // On-screen text T1 checks
    const trimmedOnScreen = scene.onScreenText.trim();
    if (trimmedOnScreen.length > 0) {
      onScreenTextScenes += 1;
      if (options.includeOnScreenText) {
        estimatedT1ClipCount += 1;
        if (trimmedOnScreen.length > MAX_TEXT_OVERLAY_CHARS) {
          warnings.push({
            code: "T1_TEXT_TRUNCATED",
            severity: "warning",
            sceneId: scene.id,
            sceneIndex: i,
            sceneTitle: scene.title,
            message: `${sceneLabel} on-screen text exceeds ${MAX_TEXT_OVERLAY_CHARS} characters and will be truncated cleanly on track T1.`,
          });
        }
      }
    }
  }

  const totalClips = estimatedV1ClipCount + estimatedA1ClipCount + estimatedT1ClipCount;
  const exceedsSyncExportClipLimit =
    estimatedV1ClipCount > SYNC_MP4_MAX_CLIPS_PER_TRACK ||
    estimatedA1ClipCount > SYNC_MP4_MAX_CLIPS_PER_TRACK ||
    estimatedT1ClipCount > SYNC_MP4_MAX_CLIPS_PER_TRACK ||
    totalClips > SYNC_MP4_MAX_TOTAL_CLIPS;

  if (exceedsSyncExportClipLimit) {
    warnings.push({
      code: "SYNC_EXPORT_CLIP_LIMIT",
      severity: "warning",
      message: `Composed timeline will have ${estimatedV1ClipCount} V1 / ${estimatedA1ClipCount} A1 / ${estimatedT1ClipCount} T1 clips (${totalClips} total). Editing works normally, while synchronous local FFmpeg MP4 export supports up to ${SYNC_MP4_MAX_CLIPS_PER_TRACK} clips per track (${SYNC_MP4_MAX_TOTAL_CLIPS} total).`,
      remediation: "Consolidate or remove extra T1 overlays in the Editor before local MP4 export if needed.",
    });
  }

  const estimatedDurationSec = fromMs(totalDurationMs);
  if (estimatedDurationSec > SYNC_MP4_MAX_DURATION_SEC) {
    warnings.push({
      code: "SYNC_EXPORT_DURATION_LIMIT",
      severity: "warning",
      message: `Total timeline duration (${estimatedDurationSec.toFixed(1)}s) exceeds synchronous local FFmpeg MP4 export limit (${SYNC_MP4_MAX_DURATION_SEC}s).`,
    });
  }

  if (options.resolution === "4K") {
    infoNotes.push({
      code: "SYNC_EXPORT_4K_NOTE",
      severity: "info",
      message: "Project resolution is set to 4K for editing; synchronous local MP4 export renders at 1080p or 720p.",
    });
  }

  if (sceneDescriptors.length > 0) {
    const resolvedFx = resolveStoryboardEffectsAndTransitions({
      scenes: sceneDescriptors,
      effectMode: options.effectMode,
      globalEffectPreset: options.globalEffectPreset,
      transitionMode: options.transitionMode,
      globalTransitionType: options.globalTransitionType,
      transitionDurationSec: options.transitionDurationSec,
      fadeInFirstScene: options.fadeInFirstScene,
      fadeOutLastScene: options.fadeOutLastScene,
    });

    for (let i = 0; i < resolvedFx.perScene.length; i += 1) {
      const fx = resolvedFx.perScene[i];
      if (fx.effectWarning) {
        warnings.push({
          code: "EFFECT_PRESET_FALLBACK",
          severity: "warning",
          sceneId: fx.sceneId,
          sceneIndex: i,
          sceneTitle: fx.sceneTitle,
          message: fx.effectWarning,
        });
      }
      if (fx.transitionWarning) {
        warnings.push({
          code: "TRANSITION_ADJUSTED",
          severity: "warning",
          sceneId: fx.sceneId,
          sceneIndex: i,
          sceneTitle: fx.sceneTitle,
          message: fx.transitionWarning,
        });
      }
    }

    if (resolvedFx.totalSeamOverlapSec > 0) {
      const estimatedExportDur = Math.max(
        0.1,
        estimatedDurationSec - resolvedFx.totalSeamOverlapSec
      );
      infoNotes.push({
        code: "TRANSITION_OVERLAP_DURATION_NOTE",
        severity: "info",
        message: `Adjacent scene transitions overlap seams by ${resolvedFx.totalSeamOverlapSec.toFixed(2)}s during MP4 export (estimated rendered duration: ${estimatedExportDur.toFixed(1)}s).`,
      });
    }

    const resolvedCamera = resolveStoryboardCameraMotions({
      scenes: sceneDescriptors,
      cameraMotionMode: options.cameraMotionMode,
      aspectRatio: storyboard.aspectRatio,
    });
    for (const camWarning of resolvedCamera.warnings) {
      warnings.push(camWarning);
    }
  }

  const ready = blockingErrors.length === 0 && visualReadyScenes > 0;

  return {
    ready,
    storageReady: isStorageReady,
    canCompose: ready,
    blockingErrors,
    warnings,
    infoNotes,
    totalScenes: storyboard.scenes.length,
    visualReadyScenes,
    voiceoverReadyScenes,
    captionReadyScenes,
    onScreenTextScenes,
    exceedsSyncExportClipLimit,
    estimatedV1ClipCount,
    estimatedA1ClipCount,
    estimatedT1ClipCount,
    estimatedSubtitleCount,
    estimatedDurationSec,
    recommendedResolution: "1080p",
  };
}

export function deriveStoryboardCompositionReady(
  storyboard: VideoStoryboard,
  mediaAssets: MediaAsset[],
  isStorageReady = true
): boolean {
  return evaluateStoryboardCompositionReadiness(
    storyboard,
    mediaAssets,
    undefined,
    isStorageReady
  ).ready;
}
