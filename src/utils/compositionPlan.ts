import type {
  MediaAsset,
  ProjectCompositionProvenance,
  ProjectCompositionSceneProvenance,
  StoryboardCaptionSettings,
  StoryboardCompositionOptions,
  StoryboardCompositionPlan,
  StoryboardCompositionReadiness,
  StoryboardCompositionTrackItem,
  StoryboardCompositionTrackSummary,
  SubtitleStyle,
  VideoStoryboard,
} from "../types/studio";
import {
  buildDefaultCompositionOptions,
  fromMs,
  MAX_TEXT_OVERLAY_CHARS,
  resolveEffectiveSceneDurationMs,
  toMs,
} from "./compositionValidation";
import { DEFAULT_SUBTITLE_STYLE } from "./subtitles";

export function mapCaptionStyleToProjectSubtitleStyle(
  captionSettings?: StoryboardCaptionSettings
): { subtitleStyle: SubtitleStyle; droppedFields: string[] } {
  if (!captionSettings) {
    return {
      subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
      droppedFields: [],
    };
  }

  const raw = captionSettings.style;
  const droppedFields: string[] = [];

  const clampedFontSize = Math.min(72, Math.max(12, Math.round(raw.fontSize || 28)));
  if (clampedFontSize !== Math.round(raw.fontSize || 28)) {
    droppedFields.push(`fontSize clamped from ${raw.fontSize} to ${clampedFontSize}`);
  }

  if (raw.presetId && raw.presetId !== "classic") {
    droppedFields.push(`presetId (${raw.presetId})`);
  }
  if (raw.fontFamily) {
    droppedFields.push("fontFamily (editor uses default subtitle font)");
  }
  if (raw.fontWeight !== undefined && raw.fontWeight !== 600) {
    droppedFields.push(`fontWeight (${raw.fontWeight})`);
  }
  if (raw.outlineWidth > 0) {
    droppedFields.push(`outlineWidth (${raw.outlineWidth}px) & outlineColor (${raw.outlineColor})`);
  }
  if (raw.alignment && raw.alignment !== "center") {
    droppedFields.push(`alignment (${raw.alignment})`);
  }
  if (typeof raw.safeMarginBottomPct === "number" && raw.safeMarginBottomPct !== 8) {
    droppedFields.push(`safeMarginBottomPct (${raw.safeMarginBottomPct}%)`);
  }
  if (raw.maxLines && raw.maxLines !== 2) {
    droppedFields.push(`maxLines (${raw.maxLines})`);
  }

  const backgroundOpacity = raw.backgroundEnabled
    ? Math.max(0, Math.min(1, Number((raw.backgroundOpacity ?? 0.75).toFixed(2))))
    : 0;
  if (!raw.backgroundEnabled) {
    droppedFields.push("backgroundEnabled=false mapped to backgroundOpacity=0");
  }

  return {
    subtitleStyle: {
      enabled: Boolean(captionSettings.enabled && raw.enabled),
      fontSize: clampedFontSize,
      color: raw.color || "#FFFFFF",
      position: raw.position || "bottom",
      backgroundColor: raw.backgroundColor || "#09090B",
      backgroundOpacity,
    },
    droppedFields,
  };
}

export function computeStoryboardFingerprint(
  storyboard: VideoStoryboard,
  optionsInput?: Partial<StoryboardCompositionOptions>
): string {
  const options = buildDefaultCompositionOptions(storyboard, optionsInput);
  const canonical = JSON.stringify({
    id: storyboard.id,
    aspectRatio: storyboard.aspectRatio,
    language: storyboard.language,
    options: {
      projectTitle: options.projectTitle,
      resolution: options.resolution,
      fps: options.fps,
      includeVoiceovers: options.includeVoiceovers,
      voiceoverGain: options.voiceoverGain,
      muteOriginalVideoAudioWhenVoiceoverPresent:
        options.muteOriginalVideoAudioWhenVoiceoverPresent,
      originalVideoVolumeWithVoiceover: options.originalVideoVolumeWithVoiceover,
      includeSubtitles: options.includeSubtitles,
      includeOnScreenText: options.includeOnScreenText,
      onScreenTextPosition: options.onScreenTextPosition,
      aspectFitMode: options.aspectFitMode,
      shortVideoPolicy: options.shortVideoPolicy,
    },
    captionStyle: storyboard.captionSettings?.style ?? null,
    captionsEnabled: storyboard.captionSettings?.enabled ?? false,
    scenes: storyboard.scenes.map((scene) => ({
      id: scene.id,
      title: scene.title,
      duration: Number(scene.duration.toFixed(3)),
      onScreenText: scene.onScreenText.trim(),
      effect: scene.effect,
      transition: scene.transition,
      cameraMotion: scene.cameraMotion,
      mediaAssetId: scene.mediaAssignment?.mediaAssetId ?? null,
      voiceoverAssetId: scene.voiceover?.status === "ready" ? scene.voiceover.mediaAssetId ?? null : null,
      voiceoverVolume: scene.voiceover?.volume ?? 1,
      captions: (scene.captions?.segments ?? []).map((seg) => ({
        start: Number(seg.start.toFixed(3)),
        end: Number(seg.end.toFixed(3)),
        text: seg.text.trim(),
      })),
    })),
  });

  let h1 = 0x811c9dc5;
  let h2 = 0x9e3779b9;
  for (let i = 0; i < canonical.length; i += 1) {
    const code = canonical.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193) >>> 0;
    h2 ^= code;
    h2 = Math.imul(h2, 0x85ebca6b) >>> 0;
  }
  return `comp_${h1.toString(16).padStart(8, "0")}${h2.toString(16).padStart(8, "0")}`;
}

export function buildProjectCompositionProvenance(params: {
  storyboard: VideoStoryboard;
  options: StoryboardCompositionOptions;
  fingerprint: string;
  requestKey?: string;
  composedAt: string;
}): ProjectCompositionProvenance {
  const { storyboard, options, fingerprint, requestKey, composedAt } = params;
  const preservedRecommendations: ProjectCompositionSceneProvenance[] = storyboard.scenes.map(
    (scene) => ({
      sceneId: scene.id,
      title: scene.title,
      startTime: Number(scene.startTime.toFixed(3)),
      duration: Number(scene.duration.toFixed(3)),
      effect: scene.effect,
      transition: scene.transition,
      cameraMotion: scene.cameraMotion,
      ...(scene.mediaAssignment?.mediaSource
        ? { mediaOrigin: scene.mediaAssignment.mediaSource }
        : {}),
      hasVoiceover: Boolean(
        options.includeVoiceovers &&
          scene.voiceover?.status === "ready" &&
          scene.voiceover.mediaAssetId
      ),
      captionCount: options.includeSubtitles ? (scene.captions?.segments.length ?? 0) : 0,
    })
  );

  return {
    origin: "ai_storyboard",
    sourceStoryboardId: storyboard.id,
    sourceStoryboardTitle: storyboard.title.slice(0, 120),
    sourceMode: storyboard.sourceMode,
    compositionFingerprint: fingerprint,
    ...(requestKey ? { requestKey } : {}),
    composedAt,
    composerVersion: "phase-5.5.5",
    sceneCount: storyboard.scenes.length,
    optionsSnapshot: {
      resolution: options.resolution,
      fps: options.fps,
      includeVoiceovers: options.includeVoiceovers,
      includeSubtitles: options.includeSubtitles,
      includeOnScreenText: options.includeOnScreenText,
      aspectFitMode: options.aspectFitMode,
    },
    preservedRecommendations,
  };
}

export function buildStoryboardCompositionPlan(params: {
  storyboard: VideoStoryboard;
  mediaAssets: MediaAsset[];
  options?: Partial<StoryboardCompositionOptions>;
  readiness: StoryboardCompositionReadiness;
}): StoryboardCompositionPlan {
  const { storyboard, mediaAssets, readiness } = params;
  const options = buildDefaultCompositionOptions(storyboard, params.options);
  const assetsById = new Map(mediaAssets.map((a) => [a.id, a]));
  const fingerprint = computeStoryboardFingerprint(storyboard, options);

  const v1Items: StoryboardCompositionTrackItem[] = [];
  const a1Items: StoryboardCompositionTrackItem[] = [];
  const t1Items: StoryboardCompositionTrackItem[] = [];
  const reusedAssetsSet = new Set<string>();

  let cursorMs = 0;
  let subtitleCount = 0;
  let subtitleLanguage: string | undefined;

  for (let i = 0; i < storyboard.scenes.length; i += 1) {
    const scene = storyboard.scenes[i];
    const visualAssetId = scene.mediaAssignment?.mediaAssetId;
    const visualAsset = visualAssetId ? assetsById.get(visualAssetId) : undefined;
    const { durationMs: effectiveSceneDurMs } = resolveEffectiveSceneDurationMs(
      scene,
      visualAsset,
      options
    );
    const startSec = fromMs(cursorMs);
    const durSec = fromMs(effectiveSceneDurMs);

    if (visualAsset && (visualAsset.kind === "video" || visualAsset.kind === "image")) {
      reusedAssetsSet.add(visualAsset.id);
      v1Items.push({
        clipId: `plan_v1_${i + 1}`,
        sceneId: scene.id,
        sceneTitle: scene.title,
        name: visualAsset.name,
        kind: visualAsset.kind,
        startTime: startSec,
        duration: durSec,
        sourceAssetId: visualAsset.id,
      });
    }

    if (
      options.includeVoiceovers &&
      scene.voiceover?.status === "ready" &&
      scene.voiceover.mediaAssetId
    ) {
      const voAsset = assetsById.get(scene.voiceover.mediaAssetId);
      if (voAsset && voAsset.kind === "audio") {
        reusedAssetsSet.add(voAsset.id);
        const rawVoMs = Math.max(
          100,
          toMs(
            Number.isFinite(voAsset.duration) && voAsset.duration > 0
              ? voAsset.duration
              : scene.voiceover.durationSeconds
          )
        );
        const clippedVoMs = Math.min(effectiveSceneDurMs, rawVoMs);
        a1Items.push({
          clipId: `plan_a1_${i + 1}`,
          sceneId: scene.id,
          sceneTitle: scene.title,
          name: voAsset.name,
          kind: "audio",
          startTime: startSec,
          duration: fromMs(clippedVoMs),
          sourceAssetId: voAsset.id,
        });
      }
    }

    const cleanOnScreen = scene.onScreenText.trim();
    if (options.includeOnScreenText && cleanOnScreen.length > 0) {
      t1Items.push({
        clipId: `plan_t1_${i + 1}`,
        sceneId: scene.id,
        sceneTitle: scene.title,
        name: cleanOnScreen.slice(0, MAX_TEXT_OVERLAY_CHARS),
        kind: "text",
        startTime: startSec,
        duration: durSec,
      });
    }

    if (options.includeSubtitles && scene.captions?.segments?.length) {
      if (!subtitleLanguage && scene.captions.language) {
        subtitleLanguage = scene.captions.language;
      }
      for (const seg of scene.captions.segments) {
        if (!seg.text.trim()) continue;
        const relStartMs = Math.max(0, toMs(seg.start));
        const relEndMs = Math.min(effectiveSceneDurMs, toMs(seg.end));
        if (relEndMs - relStartMs >= 50) {
          subtitleCount += 1;
        }
      }
    }

    cursorMs += effectiveSceneDurMs;
  }

  const { droppedFields } = options.includeSubtitles
    ? mapCaptionStyleToProjectSubtitleStyle(storyboard.captionSettings)
    : { droppedFields: [] };

  const tracks: StoryboardCompositionTrackSummary[] = [
    {
      trackId: "track_v1",
      trackName: "V1 Primary",
      clipCount: v1Items.length,
      totalDurationSec: fromMs(cursorMs),
      items: v1Items,
    },
    {
      trackId: "track_a1",
      trackName: "A1 Audio",
      clipCount: a1Items.length,
      totalDurationSec: Number(a1Items.reduce((s, item) => s + item.duration, 0).toFixed(3)),
      items: a1Items,
    },
    {
      trackId: "track_t1",
      trackName: "T1 Text",
      clipCount: t1Items.length,
      totalDurationSec: Number(t1Items.reduce((s, item) => s + item.duration, 0).toFixed(3)),
      items: t1Items,
    },
  ];

  return {
    fingerprint,
    projectTitle: options.projectTitle,
    aspectRatio: storyboard.aspectRatio,
    resolution: options.resolution,
    fps: options.fps,
    totalDurationSec: fromMs(cursorMs),
    sceneCount: storyboard.scenes.length,
    tracks,
    subtitleCount,
    ...(subtitleLanguage ? { subtitleLanguage } : {}),
    reusedAssetIds: Array.from(reusedAssetsSet),
    droppedCaptionStyleFields: droppedFields,
    preservedSceneRecommendations: storyboard.scenes.map((scene) => ({
      sceneId: scene.id,
      sceneTitle: scene.title,
      effect: scene.effect,
      transition: scene.transition,
      cameraMotion: scene.cameraMotion,
    })),
    warnings: [...readiness.warnings, ...readiness.infoNotes],
  };
}
