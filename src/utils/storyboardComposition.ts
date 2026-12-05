import type {
  CompositionT1PositionPreset,
  MediaAsset,
  Project,
  StoryboardCompositionOptions,
  StoryboardCompositionPlan,
  StoryboardCompositionReadiness,
  SubtitleSegment,
  TimelineClip,
  VideoStoryboard,
} from "../types/studio";
import {
  buildProjectCompositionProvenance,
  buildStoryboardCompositionPlan,
  computeStoryboardFingerprint,
  mapCaptionStyleToProjectSubtitleStyle,
} from "./compositionPlan";
import { resolveStoryboardEffectsAndTransitions } from "./compositionEffectsTransitions";
import { resolveStoryboardCameraMotions } from "./cameraMotion";
import {
  buildDefaultCompositionOptions,
  evaluateStoryboardCompositionReadiness,
  fromMs,
  MAX_TEXT_OVERLAY_CHARS,
  resolveEffectiveSceneDurationMs,
  toMs,
} from "./compositionValidation";
import { createDefaultTracks } from "./timeline";

export class CompositionValidationError extends Error {
  readiness: StoryboardCompositionReadiness;

  constructor(message: string, readiness: StoryboardCompositionReadiness) {
    super(message);
    this.name = "CompositionValidationError";
    this.readiness = readiness;
  }
}

export interface ComposeStoryboardParams {
  storyboard: VideoStoryboard;
  mediaAssets: MediaAsset[];
  options?: Partial<StoryboardCompositionOptions>;
  isStorageReady?: boolean;
  requestKey?: string;
  idGenerator?: (prefix: string, index: number, sceneId?: string) => string;
  nowIso?: () => string;
}

export interface ComposeStoryboardOutput {
  project: Project;
  plan: StoryboardCompositionPlan;
  readiness: StoryboardCompositionReadiness;
  requestKey: string;
}

function defaultIdGenerator(prefix: string, index: number, sceneId?: string): string {
  const suffix = sceneId ? `_${sceneId.replace(/[^a-zA-Z0-9_-]/g, "").slice(0, 18)}` : "";
  const rand =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().slice(0, 8)
      : Math.random().toString(36).slice(2, 10);
  return `${prefix}_${index}_${Date.now().toString(36)}_${rand}${suffix}`;
}

function resolveT1SafeY(position: CompositionT1PositionPreset, hasSubtitles: boolean): number {
  if (position === "top") return 16;
  if (position === "upper_third") return 26;
  return hasSubtitles ? 46 : 50;
}

function normalizeTextSafe(value: string): string {
  return typeof value.normalize === "function" ? value.normalize("NFC") : value;
}

export function sanitizeComposedProjectForPersistence(project: Project): Project {
  return {
    ...project,
    clips: project.clips.map((clip) => ({
      ...clip,
      objectUrl: "",
      ...(clip.thumbnailUrl && /^blob:/i.test(clip.thumbnailUrl)
        ? { thumbnailUrl: undefined }
        : clip.thumbnailUrl
          ? { thumbnailUrl: clip.thumbnailUrl }
          : {}),
      waveformPeaks: undefined,
      needsRelink: clip.kind !== "text",
    })),
  };
}

export function composeStoryboardToProject(
  params: ComposeStoryboardParams
): ComposeStoryboardOutput {
  const {
    storyboard,
    mediaAssets,
    options: rawOptions,
    isStorageReady = true,
    idGenerator = defaultIdGenerator,
    nowIso = () => new Date().toISOString(),
  } = params;

  const options = buildDefaultCompositionOptions(storyboard, rawOptions);
  const readiness = evaluateStoryboardCompositionReadiness(
    storyboard,
    mediaAssets,
    options,
    isStorageReady
  );

  if (!readiness.ready) {
    const firstMsg =
      readiness.blockingErrors[0]?.message ||
      "Storyboard is not ready for timeline composition.";
    throw new CompositionValidationError(firstMsg, readiness);
  }

  const assetsById = new Map(mediaAssets.map((a) => [a.id, a]));
  const fingerprint = computeStoryboardFingerprint(storyboard, options);
  const requestKey =
    params.requestKey ||
    (options.forceRecompose ? `${fingerprint}_${Date.now().toString(36)}` : fingerprint);
  const timestamp = nowIso();
  const plan = buildStoryboardCompositionPlan({
    storyboard,
    mediaAssets,
    options,
    readiness,
  });

  const sceneEntries = storyboard.scenes.map((scene, idx) => {
    const visualAssetId = scene.mediaAssignment?.mediaAssetId;
    const visualAsset = visualAssetId ? assetsById.get(visualAssetId) : undefined;
    if (!visualAsset || (visualAsset.kind !== "video" && visualAsset.kind !== "image")) {
      throw new CompositionValidationError(
        `Scene ${idx + 1} ("${scene.title}") is missing a valid video or image asset.`,
        readiness
      );
    }
    const { durationMs: effectiveSceneDurMs } = resolveEffectiveSceneDurationMs(
      scene,
      visualAsset,
      options
    );
    return {
      scene,
      visualAsset,
      effectiveSceneDurMs,
      effectiveDurationSec: fromMs(effectiveSceneDurMs),
    };
  });

  const resolvedFx = resolveStoryboardEffectsAndTransitions({
    scenes: sceneEntries.map((entry) => ({
      scene: entry.scene,
      effectiveDurationSec: entry.effectiveDurationSec,
    })),
    effectMode: options.effectMode,
    globalEffectPreset: options.globalEffectPreset,
    transitionMode: options.transitionMode,
    globalTransitionType: options.globalTransitionType,
    transitionDurationSec: options.transitionDurationSec,
    fadeInFirstScene: options.fadeInFirstScene,
    fadeOutLastScene: options.fadeOutLastScene,
  });

  const resolvedCamera = resolveStoryboardCameraMotions({
    scenes: sceneEntries.map((entry) => ({
      scene: entry.scene,
      effectiveDurationSec: entry.effectiveDurationSec,
      mediaKind: entry.visualAsset.kind === "image" ? "image" : "video",
    })),
    cameraMotionMode: options.cameraMotionMode,
    aspectRatio: storyboard.aspectRatio,
  });

  const clips: TimelineClip[] = [];
  const subtitles: SubtitleSegment[] = [];
  let cursorMs = 0;

  const hasSubtitlesForProject = options.includeSubtitles && readiness.captionReadyScenes > 0;
  let subtitleLanguage: string | undefined;

  for (let i = 0; i < sceneEntries.length; i += 1) {
    const { scene, visualAsset, effectiveSceneDurMs, effectiveDurationSec: durSec } = sceneEntries[i];
    const sceneFx = resolvedFx.perScene[i];
    const sceneCam = resolvedCamera.perScene[i];
    const startSec = fromMs(cursorMs);

    const voAsset =
      options.includeVoiceovers &&
      scene.voiceover?.status === "ready" &&
      scene.voiceover.mediaAssetId
        ? assetsById.get(scene.voiceover.mediaAssetId)
        : undefined;
    const sceneHasVoiceover = Boolean(voAsset && voAsset.kind === "audio");

    const v1ClipId = idGenerator("clip_v1", i + 1, scene.id);
    const v1Volume =
      visualAsset.kind === "image"
        ? 0
        : sceneHasVoiceover
          ? options.muteOriginalVideoAudioWhenVoiceoverPresent
            ? 0
            : options.originalVideoVolumeWithVoiceover
          : 1;
    const v1Muted =
      visualAsset.kind === "image"
        ? true
        : sceneHasVoiceover && options.muteOriginalVideoAudioWhenVoiceoverPresent;

    clips.push({
      id: v1ClipId,
      assetId: visualAsset.id,
      trackId: "track_v1",
      name: visualAsset.name || scene.title,
      kind: visualAsset.kind,
      startTime: startSec,
      duration: durSec,
      inPoint: 0,
      sourceDuration:
        visualAsset.kind === "image"
          ? durSec
          : Number(Math.max(durSec, visualAsset.duration || durSec).toFixed(3)),
      volume: Number(Math.max(0, Math.min(2, v1Volume)).toFixed(3)),
      muted: v1Muted,
      fadeInSec: 0,
      fadeOutSec: 0,
      speed: 1,
      opacity: 1,
      rotation: 0,
      // Phase 5.5.6: Automatic effects & transitions + Phase 5.5.7: Ken Burns keyframes on still-image V1 clips only
      ...(visualAsset.kind === "image" && sceneCam?.applied && sceneCam.keyframes.length > 0
        ? {
            keyframes: sceneCam.keyframes,
            cameraMotionOrigin: "ai_storyboard" as const,
            cameraMotionAction: sceneCam.appliedAction,
          }
        : visualAsset.kind === "image"
          ? {
              cameraMotionOrigin: "ai_storyboard" as const,
              cameraMotionAction: "none" as const,
            }
          : {}),
      effects: sceneFx.effects,
      transitionIn: sceneFx.transitionIn,
      transitionOut: sceneFx.transitionOut,
      sceneId: scene.id,
      effectOrigin: "ai_storyboard",
      transitionInOrigin: "ai_storyboard",
      transitionOutOrigin: "ai_storyboard",
      ...(visualAsset.width && visualAsset.width > 0
        ? { sourceWidth: Math.round(visualAsset.width) }
        : {}),
      ...(visualAsset.height && visualAsset.height > 0
        ? { sourceHeight: Math.round(visualAsset.height) }
        : {}),
      ...(visualAsset.thumbnailUrl ? { thumbnailUrl: visualAsset.thumbnailUrl } : {}),
      ...(visualAsset.waveformPeaks ? { waveformPeaks: visualAsset.waveformPeaks } : {}),
      objectUrl: visualAsset.objectUrl || "",
      sourceName: visualAsset.name,
      sourceSizeBytes: visualAsset.sizeBytes,
      sourceMimeType: visualAsset.mimeType,
      needsRelink: false,
    });

    if (sceneHasVoiceover && voAsset && scene.voiceover) {
      const rawVoDurationSec =
        Number.isFinite(voAsset.duration) && voAsset.duration > 0
          ? voAsset.duration
          : scene.voiceover.durationSeconds;
      const voDurationMs = Math.min(
        effectiveSceneDurMs,
        Math.max(100, toMs(rawVoDurationSec || durSec))
      );
      const a1Volume = Math.max(
        0,
        Math.min(2, Number(((scene.voiceover.volume ?? 1) * options.voiceoverGain).toFixed(3)))
      );

      clips.push({
        id: idGenerator("clip_a1", i + 1, scene.id),
        assetId: voAsset.id,
        trackId: "track_a1",
        name: voAsset.name || `Voiceover — ${scene.title}`,
        kind: "audio",
        startTime: startSec,
        duration: fromMs(voDurationMs),
        inPoint: 0,
        sourceDuration: Number(Math.max(0.1, rawVoDurationSec || fromMs(voDurationMs)).toFixed(3)),
        volume: a1Volume,
        muted: false,
        fadeInSec: 0,
        fadeOutSec: 0,
        duckingEnabled: false,
        duckingAmount: 0.6,
        // TTS audio speed is already baked into generated WAV/MP3; keep 1.0x
        speed: 1,
        opacity: 1,
        sceneId: scene.id,
        ...(voAsset.waveformPeaks ? { waveformPeaks: voAsset.waveformPeaks } : {}),
        objectUrl: voAsset.objectUrl || "",
        sourceName: voAsset.name,
        sourceSizeBytes: voAsset.sizeBytes,
        sourceMimeType: voAsset.mimeType,
        needsRelink: false,
      });
    }

    const cleanOnScreen = normalizeTextSafe(scene.onScreenText).trim();
    if (options.includeOnScreenText && cleanOnScreen.length > 0) {
      const clippedText = cleanOnScreen.slice(0, MAX_TEXT_OVERLAY_CHARS);
      clips.push({
        id: idGenerator("clip_t1", i + 1, scene.id),
        assetId: "text_overlay",
        trackId: "track_t1",
        name: clippedText.slice(0, 60),
        kind: "text",
        startTime: startSec,
        duration: durSec,
        inPoint: 0,
        sourceDuration: durSec,
        volume: 0,
        muted: false,
        speed: 1,
        opacity: 1,
        objectUrl: "",
        needsRelink: false,
        sceneId: scene.id,
        textStyle: {
          text: clippedText,
          fontSize: storyboard.aspectRatio === "9:16" ? 36 : 40,
          color: "#FFFFFF",
          backgroundColor: "#09090B",
          backgroundOpacity: 0.65,
          x: 50,
          y: resolveT1SafeY(options.onScreenTextPosition, hasSubtitlesForProject),
          align: "center",
        },
      });
    }

    if (options.includeSubtitles && scene.captions?.segments?.length) {
      if (!subtitleLanguage && scene.captions.language) {
        subtitleLanguage = scene.captions.language;
      }
      for (let cIdx = 0; cIdx < scene.captions.segments.length; cIdx += 1) {
        const seg = scene.captions.segments[cIdx];
        const cleanCue = normalizeTextSafe(seg.text).trim().slice(0, 500);
        if (!cleanCue) continue;
        const relStartMs = Math.max(0, toMs(seg.start));
        const relEndMs = Math.min(effectiveSceneDurMs, toMs(seg.end));
        if (relEndMs - relStartMs < 50) continue;

        subtitles.push({
          id: idGenerator("sub", subtitles.length + 1, scene.id),
          start: fromMs(cursorMs + relStartMs),
          end: fromMs(cursorMs + relEndMs),
          text: cleanCue,
          clipId: v1ClipId,
        });
      }
    }

    cursorMs += effectiveSceneDurMs;
  }

  const { subtitleStyle } = hasSubtitlesForProject
    ? mapCaptionStyleToProjectSubtitleStyle(storyboard.captionSettings)
    : { subtitleStyle: { ...mapCaptionStyleToProjectSubtitleStyle(storyboard.captionSettings).subtitleStyle, enabled: false } };

  const provenance = buildProjectCompositionProvenance({
    storyboard,
    mediaAssets,
    options,
    fingerprint,
    requestKey,
    composedAt: timestamp,
    resolvedFx,
    resolvedCamera,
  });

  const project: Project = {
    id: idGenerator("proj_comp", 1, storyboard.id),
    name: options.projectTitle,
    description: `Composed from AI storyboard "${storyboard.title}" (${storyboard.scenes.length} scenes, ${fromMs(cursorMs).toFixed(1)}s).`.slice(0, 500),
    aspectRatio: storyboard.aspectRatio,
    resolution: options.resolution,
    fps: options.fps,
    createdAt: timestamp,
    updatedAt: timestamp,
    tracks: createDefaultTracks(),
    clips,
    subtitles,
    subtitleStyle,
    ...(subtitles.length > 0
      ? {
          subtitleMeta: {
            language: subtitleLanguage || storyboard.language,
            model: "storyboard-composition",
            generatedAt: timestamp,
          },
        }
      : {}),
    compositionProvenance: provenance,
  };

  return {
    project,
    plan,
    readiness,
    requestKey,
  };
}
