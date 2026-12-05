import { z } from "zod";

export const TextOverlayStyleSchema = z.object({
  text: z.string().min(1).max(200),
  fontSize: z.number().min(12).max(120),
  color: z.string().min(3).max(32),
  backgroundColor: z.string().min(3).max(32).default("#09090B"),
  backgroundOpacity: z.number().min(0).max(1).default(0.6),
  x: z.number().min(0).max(100).default(50),
  y: z.number().min(0).max(100).default(80),
  align: z.enum(["left", "center", "right"]).default("center"),
});

export const TimelineTrackSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  type: z.enum(["video", "overlay", "text", "audio"]),
  muted: z.boolean().default(false),
  locked: z.boolean().default(false),
});

export const ClipTransitionSchema = z.object({
  type: z
    .enum(["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"])
    .default("none"),
  durationSec: z.number().finite().min(0.2).max(2).default(0.6),
});

export const ClipVisualEffectsSchema = z.object({
  preset: z.enum(["none", "cinematic", "bw", "vintage", "warm", "cool", "vivid"]).default("none"),
  brightness: z.number().finite().min(-0.5).max(0.5).default(0),
  contrast: z.number().finite().min(0.5).max(1.8).default(1),
  saturation: z.number().finite().min(0).max(2).default(1),
  blur: z.number().finite().min(0).max(10).default(0),
});

export const OverlayTransformSchema = z.object({
  x: z.number().min(0).max(100).default(50),
  y: z.number().min(0).max(100).default(50),
  widthPct: z.number().min(5).max(100).default(100),
  heightPct: z.number().min(5).max(100).default(100),
  scale: z.number().min(0.1).max(2).default(1),
  lockAspectRatio: z.boolean().default(true),
});

export const ClipKeyframeSchema = z
  .object({
    id: z.string().min(1).max(120),
    timeSec: z.number().finite().min(0).max(86400),
    property: z.enum(["x", "y", "scale", "rotation", "opacity", "volume"]),
    value: z.number().finite(),
    easing: z.enum(["linear", "ease-in", "ease-out", "ease-in-out", "hold"]).default("linear"),
  })
  .superRefine((kf, ctx) => {
    const bounds: Record<string, [number, number]> = {
      x: [0, 100],
      y: [0, 100],
      scale: [0.1, 2],
      rotation: [-360, 360],
      opacity: [0, 1],
      volume: [0, 2],
    };
    const [min, max] = bounds[kf.property] ?? [-360, 360];
    if (kf.value < min || kf.value > max) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        message: `Keyframe value for ${kf.property} must be between ${min} and ${max}.`,
      });
    }
  });

export const CameraMotionActionSchema = z.enum([
  "none",
  "zoom_in",
  "zoom_out",
  "pan_left",
  "pan_right",
  "pan_up",
  "pan_down",
  "zoom_in_pan_left",
  "zoom_in_pan_right",
  "zoom_in_pan_up",
  "zoom_in_pan_down",
]);

export const TimelineClipSchema = z.object({
  id: z.string().min(1),
  assetId: z.string().min(1),
  trackId: z.string().min(1),
  name: z.string().min(1),
  kind: z.enum(["video", "image", "audio", "text"]),
  startTime: z.number().min(0),
  duration: z.number().min(0.1),
  inPoint: z.number().min(0).default(0),
  sourceDuration: z.number().min(0),
  volume: z.number().min(0).max(2).default(1),
  muted: z.boolean().optional().default(false),
  fadeInSec: z.number().min(0).max(30).optional().default(0),
  fadeOutSec: z.number().min(0).max(30).optional().default(0),
  duckingEnabled: z.boolean().optional().default(false),
  duckingAmount: z.number().min(0).max(0.95).optional().default(0.6),
  speed: z.number().min(0.5).max(2).default(1),
  opacity: z.number().min(0).max(1).default(1),
  rotation: z.number().min(-360).max(360).optional(),
  keyframes: z.array(ClipKeyframeSchema).max(256).optional(),
  transitionIn: ClipTransitionSchema.optional(),
  transitionOut: ClipTransitionSchema.optional(),
  effects: ClipVisualEffectsSchema.optional(),
  overlayTransform: OverlayTransformSchema.optional(),
  sourceWidth: z.number().int().positive().optional(),
  sourceHeight: z.number().int().positive().optional(),
  sourceName: z.string().optional(),
  sourceSizeBytes: z.number().min(0).optional(),
  sourceMimeType: z.string().optional(),
  textStyle: TextOverlayStyleSchema.optional(),
  sceneId: z.string().trim().min(1).max(80).optional(),
  effectOrigin: z.enum(["ai_storyboard", "manual"]).optional(),
  transitionInOrigin: z.enum(["ai_storyboard", "manual"]).optional(),
  transitionOutOrigin: z.enum(["ai_storyboard", "manual"]).optional(),
  cameraMotionOrigin: z.enum(["ai_storyboard", "manual"]).optional(),
  cameraMotionAction: CameraMotionActionSchema.optional(),
});

export const SubtitleSegmentSchema = z
  .object({
    id: z.string().min(1),
    start: z.number().min(0),
    end: z.number().min(0),
    text: z.string().trim().min(1).max(500),
    clipId: z.string().optional(),
  })
  .refine((seg) => seg.end > seg.start, {
    message: "Subtitle end time must be greater than start time.",
  });

export const SubtitleStyleSchema = z.object({
  enabled: z.boolean().default(true),
  fontSize: z.number().min(12).max(72).default(28),
  color: z.string().min(3).max(32).default("#FFFFFF"),
  position: z.enum(["bottom", "middle", "top"]).default("bottom"),
  backgroundColor: z.string().min(3).max(32).default("#09090B"),
  backgroundOpacity: z.number().min(0).max(1).default(0.75),
});

export const SubtitleMetaSchema = z.object({
  language: z.string().max(32).optional(),
  model: z.string().max(64).optional(),
  generatedAt: z.string().max(64).optional(),
});

export const CompositionSceneProvenanceSchema = z.object({
  sceneId: z.string().trim().min(1).max(80),
  title: z.string().trim().min(1).max(140),
  startTime: z.number().finite().min(0).max(86400),
  duration: z.number().finite().min(0.1).max(3600),
  effect: z.string().trim().min(1).max(40),
  transition: z.string().trim().min(1).max(40),
  cameraMotion: z.string().trim().min(1).max(40),
  appliedEffect: z
    .enum(["none", "cinematic", "bw", "vintage", "warm", "cool", "vivid"])
    .optional(),
  appliedTransitionIn: z
    .enum(["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"])
    .optional(),
  appliedTransitionInDurationSec: z.number().finite().min(0.2).max(2).optional(),
  appliedTransitionOut: z
    .enum(["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"])
    .optional(),
  appliedTransitionOutDurationSec: z.number().finite().min(0.2).max(2).optional(),
  appliedCameraMotion: CameraMotionActionSchema.optional(),
  cameraMotionApplied: z.boolean().optional(),
  cameraMotionProperties: z.array(z.enum(["scale", "x", "y"])).max(3).optional(),
  cameraMotionKeyframesCount: z.number().int().min(0).max(32).optional(),
  cameraMotionSkipReason: z.string().trim().max(240).optional(),
  cameraMotionWarning: z.string().trim().max(240).optional(),
  effectWarning: z.string().trim().max(240).optional(),
  transitionWarning: z.string().trim().max(240).optional(),
  mediaOrigin: z.string().trim().max(40).optional(),
  hasVoiceover: z.boolean().default(false),
  captionCount: z.number().int().min(0).max(500).default(0),
});

export const CompositionProvenanceSchema = z.object({
  origin: z.literal("ai_storyboard"),
  sourceStoryboardId: z.string().trim().min(1).max(120),
  sourceStoryboardTitle: z.string().trim().min(1).max(140),
  sourceMode: z.enum(["prompt-to-video", "script-to-video"]),
  compositionFingerprint: z.string().trim().min(1).max(120),
  requestKey: z.string().trim().min(1).max(140).optional(),
  composedAt: z.string().trim().min(1).max(64),
  composerVersion: z.enum(["phase-5.5.5", "phase-5.5.6", "phase-5.5.7"]),
  sceneCount: z.number().int().min(1).max(12),
  optionsSnapshot: z.object({
    resolution: z.enum(["720p", "1080p", "4K"]),
    fps: z.union([z.literal(24), z.literal(30), z.literal(60)]),
    includeVoiceovers: z.boolean(),
    includeSubtitles: z.boolean(),
    includeOnScreenText: z.boolean(),
    aspectFitMode: z.enum(["fit", "fill", "preserve"]),
    effectMode: z.enum(["ai_recommended", "neutral", "global_preset"]).optional(),
    globalEffectPreset: z
      .enum(["none", "cinematic", "bw", "vintage", "warm", "cool", "vivid"])
      .optional(),
    transitionMode: z.enum(["ai_recommended", "direct_cuts", "global_transition"]).optional(),
    globalTransitionType: z
      .enum(["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"])
      .optional(),
    transitionDurationSec: z.number().finite().min(0.2).max(2).optional(),
    fadeInFirstScene: z.boolean().optional(),
    fadeOutLastScene: z.boolean().optional(),
    cameraMotionMode: z.enum(["ai_recommended", "none"]).optional(),
  }),
  preservedRecommendations: z.array(CompositionSceneProvenanceSchema).max(12),
});

export const CreateProjectSchema = z.object({
  name: z.string().trim().min(1, "Project name is required.").max(140),
  description: z.string().trim().max(500).optional().default(""),
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]).default("16:9"),
  resolution: z.enum(["720p", "1080p", "4K"]).default("1080p"),
  fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).default(24),
  tracks: z.array(TimelineTrackSchema).optional(),
  clips: z.array(TimelineClipSchema).optional(),
  subtitles: z.array(SubtitleSegmentSchema).optional(),
  subtitleStyle: SubtitleStyleSchema.optional(),
  subtitleMeta: SubtitleMetaSchema.optional(),
  compositionProvenance: CompositionProvenanceSchema.optional(),
});

export const ComposeProjectSchema = z
  .object({
    serverDraftId: z.string().trim().max(64).optional(),
    forceRecompose: z.boolean().optional().default(false),
    name: z.string().trim().min(1, "Project name is required.").max(140),
    description: z.string().trim().max(500).optional().default(""),
    aspectRatio: z.enum(["16:9", "9:16", "1:1"]),
    resolution: z.enum(["720p", "1080p", "4K"]),
    fps: z.union([z.literal(24), z.literal(30), z.literal(60)]),
    tracks: z.array(TimelineTrackSchema).min(1).max(8),
    clips: z.array(TimelineClipSchema).min(1).max(60),
    subtitles: z.array(SubtitleSegmentSchema).max(500).optional().default([]),
    subtitleStyle: SubtitleStyleSchema.optional(),
    subtitleMeta: SubtitleMetaSchema.optional(),
    compositionProvenance: CompositionProvenanceSchema,
  })
  .superRefine((data, ctx) => {
    const v1Clips = data.clips
      .filter((c) => c.trackId === "track_v1" && (c.kind === "video" || c.kind === "image"))
      .sort((a, b) => a.startTime - b.startTime);

    if (v1Clips.length === 0) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["clips"],
        message: "Composed project must contain at least one V1 video or image clip.",
      });
    } else {
      if (v1Clips[0].startTime > 0.05) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clips"],
          message: "First V1 clip must start at 0s without an empty leading gap.",
        });
      }
      for (let i = 0; i < v1Clips.length - 1; i += 1) {
        const curEnd = v1Clips[i].startTime + v1Clips[i].duration;
        const gap = v1Clips[i + 1].startTime - curEnd;
        if (Math.abs(gap) > 0.05) {
          ctx.addIssue({
            code: z.ZodIssueCode.custom,
            path: ["clips"],
            message: `V1 clips must be sequential without gaps or overlaps (gap=${gap.toFixed(3)}s).`,
          });
          break;
        }
      }
    }

    for (let i = 0; i < data.clips.length; i += 1) {
      const clip = data.clips[i];
      if (/^blob:/i.test(clip.assetId) || (clip.sourceName && /^blob:/i.test(clip.sourceName))) {
        ctx.addIssue({
          code: z.ZodIssueCode.custom,
          path: ["clips", i],
          message: "Temporary blob URLs cannot be persisted in composed projects.",
        });
      }
    }
  });

export const UpdateProjectSchema = z
  .object({
    name: z.string().trim().min(1).max(140).optional(),
    description: z.string().trim().max(500).optional(),
    aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional(),
    resolution: z.enum(["720p", "1080p", "4K"]).optional(),
    fps: z.union([z.literal(24), z.literal(30), z.literal(60)]).optional(),
  })
  .refine((obj) => Object.keys(obj).length > 0, {
    message: "Provide at least one project field to update.",
  });

export const UpdateTimelineSchema = z.object({
  aspectRatio: z.enum(["16:9", "9:16", "1:1"]).optional(),
  tracks: z.array(TimelineTrackSchema).min(1),
  clips: z.array(TimelineClipSchema),
  subtitles: z.array(SubtitleSegmentSchema).optional(),
  subtitleStyle: SubtitleStyleSchema.optional(),
  subtitleMeta: SubtitleMetaSchema.optional(),
});

export const UpdateSubtitlesSchema = z.object({
  subtitles: z.array(SubtitleSegmentSchema),
  subtitleStyle: SubtitleStyleSchema.optional(),
  subtitleMeta: SubtitleMetaSchema.optional(),
});
