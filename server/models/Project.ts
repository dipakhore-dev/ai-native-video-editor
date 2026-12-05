import mongoose, { Schema, type Document, type Model } from "mongoose";

export interface ITimelineTrackSubdoc {
  id: string;
  name: string;
  type: "video" | "overlay" | "text" | "audio";
  muted: boolean;
  locked: boolean;
}

export interface ITextOverlayStyleSubdoc {
  text: string;
  fontSize: number;
  color: string;
  backgroundColor: string;
  backgroundOpacity: number;
  x: number;
  y: number;
  align: "left" | "center" | "right";
}

export interface IClipTransitionSubdoc {
  type: "none" | "fade" | "dissolve" | "wipeleft" | "wiperight" | "slideleft" | "slideright" | "zoomin";
  durationSec: number;
}

export interface IClipVisualEffectsSubdoc {
  preset: "none" | "cinematic" | "bw" | "vintage" | "warm" | "cool" | "vivid";
  brightness: number;
  contrast: number;
  saturation: number;
  blur: number;
}

export interface IOverlayTransformSubdoc {
  x: number;
  y: number;
  widthPct: number;
  heightPct: number;
  scale: number;
  lockAspectRatio: boolean;
}

export interface IClipKeyframeSubdoc {
  id: string;
  timeSec: number;
  property: "x" | "y" | "scale" | "rotation" | "opacity" | "volume";
  value: number;
  easing: "linear" | "ease-in" | "ease-out" | "ease-in-out" | "hold";
}

export type CameraMotionActionSubdoc =
  | "none"
  | "zoom_in"
  | "zoom_out"
  | "pan_left"
  | "pan_right"
  | "pan_up"
  | "pan_down"
  | "zoom_in_pan_left"
  | "zoom_in_pan_right"
  | "zoom_in_pan_up"
  | "zoom_in_pan_down";

export interface ITimelineClipSubdoc {
  id: string;
  assetId: string;
  trackId: string;
  name: string;
  kind: "video" | "image" | "audio" | "text";
  startTime: number;
  duration: number;
  inPoint: number;
  sourceDuration: number;
  volume: number;
  muted?: boolean;
  fadeInSec?: number;
  fadeOutSec?: number;
  duckingEnabled?: boolean;
  duckingAmount?: number;
  speed: number;
  opacity: number;
  rotation?: number;
  keyframes?: IClipKeyframeSubdoc[];
  transitionIn?: IClipTransitionSubdoc;
  transitionOut?: IClipTransitionSubdoc;
  effects?: IClipVisualEffectsSubdoc;
  overlayTransform?: IOverlayTransformSubdoc;
  sourceWidth?: number;
  sourceHeight?: number;
  sourceName?: string;
  sourceSizeBytes?: number;
  sourceMimeType?: string;
  textStyle?: ITextOverlayStyleSubdoc;
  sceneId?: string;
  effectOrigin?: "ai_storyboard" | "manual";
  transitionInOrigin?: "ai_storyboard" | "manual";
  transitionOutOrigin?: "ai_storyboard" | "manual";
  cameraMotionOrigin?: "ai_storyboard" | "manual";
  cameraMotionAction?: CameraMotionActionSubdoc;
}

export interface ISubtitleSegmentSubdoc {
  id: string;
  start: number;
  end: number;
  text: string;
  clipId?: string;
}

export interface ISubtitleStyleSubdoc {
  enabled: boolean;
  fontSize: number;
  color: string;
  position: "bottom" | "middle" | "top";
  backgroundColor: string;
  backgroundOpacity: number;
}

export interface ISubtitleMetaSubdoc {
  language?: string;
  model?: string;
  generatedAt?: string;
}

export interface ICompositionSceneProvenanceSubdoc {
  sceneId: string;
  title: string;
  startTime: number;
  duration: number;
  effect: string;
  transition: string;
  cameraMotion: string;
  appliedEffect?: "none" | "cinematic" | "bw" | "vintage" | "warm" | "cool" | "vivid";
  appliedTransitionIn?:
    | "none"
    | "fade"
    | "dissolve"
    | "wipeleft"
    | "wiperight"
    | "slideleft"
    | "slideright"
    | "zoomin";
  appliedTransitionInDurationSec?: number;
  appliedTransitionOut?:
    | "none"
    | "fade"
    | "dissolve"
    | "wipeleft"
    | "wiperight"
    | "slideleft"
    | "slideright"
    | "zoomin";
  appliedTransitionOutDurationSec?: number;
  appliedCameraMotion?: CameraMotionActionSubdoc;
  cameraMotionApplied?: boolean;
  cameraMotionProperties?: Array<"scale" | "x" | "y">;
  cameraMotionKeyframesCount?: number;
  cameraMotionSkipReason?: string;
  cameraMotionWarning?: string;
  effectWarning?: string;
  transitionWarning?: string;
  mediaOrigin?: string;
  hasVoiceover: boolean;
  captionCount: number;
}

export interface ICompositionProvenanceSubdoc {
  origin: "ai_storyboard";
  sourceStoryboardId: string;
  sourceStoryboardTitle: string;
  sourceMode: "prompt-to-video" | "script-to-video";
  compositionFingerprint: string;
  requestKey?: string;
  composedAt: string;
  composerVersion: "phase-5.5.5" | "phase-5.5.6" | "phase-5.5.7";
  sceneCount: number;
  optionsSnapshot: {
    resolution: "720p" | "1080p" | "4K";
    fps: 24 | 30 | 60;
    includeVoiceovers: boolean;
    includeSubtitles: boolean;
    includeOnScreenText: boolean;
    aspectFitMode: "fit" | "fill" | "preserve";
    effectMode?: "ai_recommended" | "neutral" | "global_preset";
    globalEffectPreset?: "none" | "cinematic" | "bw" | "vintage" | "warm" | "cool" | "vivid";
    transitionMode?: "ai_recommended" | "direct_cuts" | "global_transition";
    globalTransitionType?:
      | "none"
      | "fade"
      | "dissolve"
      | "wipeleft"
      | "wiperight"
      | "slideleft"
      | "slideright"
      | "zoomin";
    transitionDurationSec?: number;
    fadeInFirstScene?: boolean;
    fadeOutLastScene?: boolean;
    cameraMotionMode?: "ai_recommended" | "none";
  };
  preservedRecommendations: ICompositionSceneProvenanceSubdoc[];
}

export interface IProject extends Document {
  userId: mongoose.Types.ObjectId;
  name: string;
  description: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  resolution: "720p" | "1080p" | "4K";
  fps: 24 | 30 | 60;
  tracks: ITimelineTrackSubdoc[];
  clips: ITimelineClipSubdoc[];
  subtitles?: ISubtitleSegmentSubdoc[];
  subtitleStyle?: ISubtitleStyleSubdoc;
  subtitleMeta?: ISubtitleMetaSubdoc;
  compositionProvenance?: ICompositionProvenanceSubdoc;
  createdAt: Date;
  updatedAt: Date;
}

const TextOverlayStyleSchema = new Schema<ITextOverlayStyleSubdoc>(
  {
    text: { type: String, required: true, maxlength: 200 },
    fontSize: { type: Number, required: true, min: 12, max: 120 },
    color: { type: String, required: true },
    backgroundColor: { type: String, default: "#09090B" },
    backgroundOpacity: { type: Number, default: 0.6, min: 0, max: 1 },
    x: { type: Number, default: 50, min: 0, max: 100 },
    y: { type: Number, default: 80, min: 0, max: 100 },
    align: { type: String, enum: ["left", "center", "right"], default: "center" },
  },
  { _id: false }
);

const TimelineTrackSchema = new Schema<ITimelineTrackSubdoc>(
  {
    id: { type: String, required: true },
    name: { type: String, required: true },
    type: { type: String, enum: ["video", "overlay", "text", "audio"], required: true },
    muted: { type: Boolean, default: false },
    locked: { type: Boolean, default: false },
  },
  { _id: false }
);

const ClipTransitionSchema = new Schema<IClipTransitionSubdoc>(
  {
    type: {
      type: String,
      enum: ["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"],
      default: "none",
    },
    durationSec: { type: Number, default: 0.6, min: 0.2, max: 2 },
  },
  { _id: false }
);

const ClipVisualEffectsSchema = new Schema<IClipVisualEffectsSubdoc>(
  {
    preset: {
      type: String,
      enum: ["none", "cinematic", "bw", "vintage", "warm", "cool", "vivid"],
      default: "none",
    },
    brightness: { type: Number, default: 0, min: -0.5, max: 0.5 },
    contrast: { type: Number, default: 1, min: 0.5, max: 1.8 },
    saturation: { type: Number, default: 1, min: 0, max: 2 },
    blur: { type: Number, default: 0, min: 0, max: 10 },
  },
  { _id: false }
);

const OverlayTransformSchema = new Schema<IOverlayTransformSubdoc>(
  {
    x: { type: Number, default: 50, min: 0, max: 100 },
    y: { type: Number, default: 50, min: 0, max: 100 },
    widthPct: { type: Number, default: 100, min: 5, max: 100 },
    heightPct: { type: Number, default: 100, min: 5, max: 100 },
    scale: { type: Number, default: 1, min: 0.1, max: 2 },
    lockAspectRatio: { type: Boolean, default: true },
  },
  { _id: false }
);

const ClipKeyframeSchema = new Schema<IClipKeyframeSubdoc>(
  {
    id: { type: String, required: true },
    timeSec: { type: Number, required: true, min: 0 },
    property: {
      type: String,
      enum: ["x", "y", "scale", "rotation", "opacity", "volume"],
      required: true,
    },
    value: { type: Number, required: true },
    easing: {
      type: String,
      enum: ["linear", "ease-in", "ease-out", "ease-in-out", "hold"],
      default: "linear",
    },
  },
  { _id: false }
);

const TimelineClipSchema = new Schema<ITimelineClipSubdoc>(
  {
    id: { type: String, required: true },
    assetId: { type: String, required: true },
    trackId: { type: String, required: true },
    name: { type: String, required: true },
    kind: { type: String, enum: ["video", "image", "audio", "text"], required: true },
    startTime: { type: Number, required: true, min: 0 },
    duration: { type: Number, required: true, min: 0.1 },
    inPoint: { type: Number, default: 0, min: 0 },
    sourceDuration: { type: Number, required: true, min: 0 },
    volume: { type: Number, default: 1, min: 0, max: 2 },
    muted: { type: Boolean, default: false },
    fadeInSec: { type: Number, default: 0, min: 0, max: 30 },
    fadeOutSec: { type: Number, default: 0, min: 0, max: 30 },
    duckingEnabled: { type: Boolean, default: false },
    duckingAmount: { type: Number, default: 0.6, min: 0, max: 0.95 },
    speed: { type: Number, default: 1, min: 0.5, max: 2 },
    opacity: { type: Number, default: 1, min: 0, max: 1 },
    rotation: { type: Number, default: 0, min: -360, max: 360 },
    keyframes: { type: [ClipKeyframeSchema], required: false, default: undefined },
    transitionIn: { type: ClipTransitionSchema, required: false },
    transitionOut: { type: ClipTransitionSchema, required: false },
    effects: { type: ClipVisualEffectsSchema, required: false },
    overlayTransform: { type: OverlayTransformSchema, required: false },
    sourceWidth: { type: Number },
    sourceHeight: { type: Number },
    sourceName: { type: String },
    sourceSizeBytes: { type: Number },
    sourceMimeType: { type: String },
    textStyle: { type: TextOverlayStyleSchema, required: false },
    sceneId: { type: String, required: false, maxlength: 80 },
    effectOrigin: { type: String, enum: ["ai_storyboard", "manual"], required: false },
    transitionInOrigin: { type: String, enum: ["ai_storyboard", "manual"], required: false },
    transitionOutOrigin: { type: String, enum: ["ai_storyboard", "manual"], required: false },
    cameraMotionOrigin: { type: String, enum: ["ai_storyboard", "manual"], required: false },
    cameraMotionAction: {
      type: String,
      enum: [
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
      ],
      required: false,
    },
  },
  { _id: false }
);

const SubtitleSegmentSchema = new Schema<ISubtitleSegmentSubdoc>(
  {
    id: { type: String, required: true },
    start: { type: Number, required: true, min: 0 },
    end: { type: Number, required: true, min: 0 },
    text: { type: String, required: true, maxlength: 500 },
    clipId: { type: String },
  },
  { _id: false }
);

const SubtitleStyleSchema = new Schema<ISubtitleStyleSubdoc>(
  {
    enabled: { type: Boolean, default: true },
    fontSize: { type: Number, default: 28, min: 12, max: 72 },
    color: { type: String, default: "#FFFFFF" },
    position: { type: String, enum: ["bottom", "middle", "top"], default: "bottom" },
    backgroundColor: { type: String, default: "#09090B" },
    backgroundOpacity: { type: Number, default: 0.75, min: 0, max: 1 },
  },
  { _id: false }
);

const SubtitleMetaSchema = new Schema<ISubtitleMetaSubdoc>(
  {
    language: { type: String },
    model: { type: String },
    generatedAt: { type: String },
  },
  { _id: false }
);

const CompositionSceneProvenanceSchema = new Schema<ICompositionSceneProvenanceSubdoc>(
  {
    sceneId: { type: String, required: true, maxlength: 80 },
    title: { type: String, required: true, maxlength: 140 },
    startTime: { type: Number, required: true, min: 0 },
    duration: { type: Number, required: true, min: 0.1 },
    effect: { type: String, required: true, maxlength: 40 },
    transition: { type: String, required: true, maxlength: 40 },
    cameraMotion: { type: String, required: true, maxlength: 40 },
    appliedEffect: {
      type: String,
      enum: ["none", "cinematic", "bw", "vintage", "warm", "cool", "vivid"],
      required: false,
    },
    appliedTransitionIn: {
      type: String,
      enum: ["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"],
      required: false,
    },
    appliedTransitionInDurationSec: { type: Number, min: 0.2, max: 2, required: false },
    appliedTransitionOut: {
      type: String,
      enum: ["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"],
      required: false,
    },
    appliedTransitionOutDurationSec: { type: Number, min: 0.2, max: 2, required: false },
    appliedCameraMotion: {
      type: String,
      enum: [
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
      ],
      required: false,
    },
    cameraMotionApplied: { type: Boolean, required: false },
    cameraMotionProperties: {
      type: [String],
      enum: ["scale", "x", "y"],
      required: false,
      default: undefined,
    },
    cameraMotionKeyframesCount: { type: Number, min: 0, max: 32, required: false },
    cameraMotionSkipReason: { type: String, maxlength: 240, required: false },
    cameraMotionWarning: { type: String, maxlength: 240, required: false },
    effectWarning: { type: String, maxlength: 240, required: false },
    transitionWarning: { type: String, maxlength: 240, required: false },
    mediaOrigin: { type: String, maxlength: 40 },
    hasVoiceover: { type: Boolean, default: false },
    captionCount: { type: Number, default: 0, min: 0 },
  },
  { _id: false }
);

const CompositionProvenanceSchema = new Schema<ICompositionProvenanceSubdoc>(
  {
    origin: { type: String, enum: ["ai_storyboard"], required: true },
    sourceStoryboardId: { type: String, required: true, maxlength: 120 },
    sourceStoryboardTitle: { type: String, required: true, maxlength: 140 },
    sourceMode: { type: String, enum: ["prompt-to-video", "script-to-video"], required: true },
    compositionFingerprint: { type: String, required: true, maxlength: 120 },
    requestKey: { type: String, required: false, maxlength: 140 },
    composedAt: { type: String, required: true, maxlength: 64 },
    composerVersion: {
      type: String,
      enum: ["phase-5.5.5", "phase-5.5.6", "phase-5.5.7"],
      required: true,
    },
    sceneCount: { type: Number, required: true, min: 1, max: 12 },
    optionsSnapshot: {
      resolution: { type: String, enum: ["720p", "1080p", "4K"], required: true },
      fps: { type: Number, enum: [24, 30, 60], required: true },
      includeVoiceovers: { type: Boolean, required: true },
      includeSubtitles: { type: Boolean, required: true },
      includeOnScreenText: { type: Boolean, required: true },
      aspectFitMode: { type: String, enum: ["fit", "fill", "preserve"], required: true },
      effectMode: {
        type: String,
        enum: ["ai_recommended", "neutral", "global_preset"],
        required: false,
      },
      globalEffectPreset: {
        type: String,
        enum: ["none", "cinematic", "bw", "vintage", "warm", "cool", "vivid"],
        required: false,
      },
      transitionMode: {
        type: String,
        enum: ["ai_recommended", "direct_cuts", "global_transition"],
        required: false,
      },
      globalTransitionType: {
        type: String,
        enum: ["none", "fade", "dissolve", "wipeleft", "wiperight", "slideleft", "slideright", "zoomin"],
        required: false,
      },
      transitionDurationSec: { type: Number, min: 0.2, max: 2, required: false },
      fadeInFirstScene: { type: Boolean, required: false },
      fadeOutLastScene: { type: Boolean, required: false },
      cameraMotionMode: {
        type: String,
        enum: ["ai_recommended", "none"],
        required: false,
      },
    },
    preservedRecommendations: {
      type: [CompositionSceneProvenanceSchema],
      default: [],
    },
  },
  { _id: false }
);

const ProjectSchema = new Schema<IProject>(
  {
    userId: {
      type: Schema.Types.ObjectId,
      ref: "User",
      required: true,
    },
    name: {
      type: String,
      required: true,
      trim: true,
      maxlength: 140,
    },
    description: {
      type: String,
      default: "",
      trim: true,
      maxlength: 500,
    },
    aspectRatio: {
      type: String,
      enum: ["16:9", "9:16", "1:1"],
      default: "16:9",
    },
    resolution: {
      type: String,
      enum: ["720p", "1080p", "4K"],
      default: "1080p",
    },
    fps: {
      type: Number,
      enum: [24, 30, 60],
      default: 24,
    },
    tracks: {
      type: [TimelineTrackSchema],
      default: [
        { id: "track_t1", name: "T1 Text", type: "text", muted: false, locked: false },
        { id: "track_v2", name: "V2 Overlay", type: "overlay", muted: false, locked: false },
        { id: "track_v1", name: "V1 Primary", type: "video", muted: false, locked: false },
        { id: "track_a1", name: "A1 Audio", type: "audio", muted: false, locked: false },
      ],
    },
    clips: {
      type: [TimelineClipSchema],
      default: [],
    },
    subtitles: {
      type: [SubtitleSegmentSchema],
      default: [],
    },
    subtitleStyle: {
      type: SubtitleStyleSchema,
      default: () => ({
        enabled: true,
        fontSize: 28,
        color: "#FFFFFF",
        position: "bottom",
        backgroundColor: "#09090B",
        backgroundOpacity: 0.75,
      }),
    },
    subtitleMeta: {
      type: SubtitleMetaSchema,
      required: false,
    },
    compositionProvenance: {
      type: CompositionProvenanceSchema,
      required: false,
    },
  },
  {
    timestamps: true,
  }
);

ProjectSchema.index({ userId: 1, updatedAt: -1 });
ProjectSchema.index(
  { userId: 1, "compositionProvenance.requestKey": 1 },
  { unique: true, sparse: true }
);

export const ProjectModel: Model<IProject> =
  mongoose.models.Project || mongoose.model<IProject>("Project", ProjectSchema);
