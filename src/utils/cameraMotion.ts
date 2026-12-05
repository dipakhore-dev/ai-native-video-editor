import type {
  AspectRatioOption,
  CameraMotionAction,
  ClipKeyframe,
  CompositionCameraMotionMode,
  CompositionIssue,
  KeyframeProperty,
  ProjectCompositionProvenance,
  StoryboardAppliedSceneCameraMotionPlan,
  StoryboardScene,
  TimelineClip,
} from "../types/studio";
import {
  clampKeyframeTime,
  clampPropertyValue,
  sortAndDedupeKeyframes,
} from "./keyframes";

export const CAMERA_MOTION_MAX_SCALE = 1.12;
export const CAMERA_MOTION_SHORT_SCALE = 1.06;
export const CAMERA_MOTION_COMBINED_START_SCALE = 1.02;
export const CAMERA_MOTION_PAN_OFFSET = 4; // +/-4% around center 50%
export const CAMERA_MOTION_SHORT_PAN_OFFSET = 2; // +/-2% for 0.4s..0.8s clips
export const CAMERA_MOTION_MIN_DURATION_SEC = 0.4;
export const CAMERA_MOTION_SHORT_DURATION_THRESHOLD_SEC = 0.8;

export const SUPPORTED_CAMERA_MOTION_ACTIONS: ReadonlyArray<CameraMotionAction> = [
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
];

const CAMERA_MOTION_ALIASES: Record<string, CameraMotionAction> = {
  "": "none",
  none: "none",
  static: "none",
  still: "none",
  no_motion: "none",
  nomotion: "none",
  fixed: "none",
  locked: "none",
  tripod: "none",

  zoom_in: "zoom_in",
  zoomin: "zoom_in",
  slow_dolly_in: "zoom_in",
  slowdollyin: "zoom_in",
  dolly_in: "zoom_in",
  dollyin: "zoom_in",
  push_in: "zoom_in",
  pushin: "zoom_in",
  ken_burns_in: "zoom_in",
  ken_burns_zoom_in: "zoom_in",
  subtle_zoom_in: "zoom_in",
  handheld_subtle: "zoom_in",
  handheldsubtle: "zoom_in",

  zoom_out: "zoom_out",
  zoomout: "zoom_out",
  slow_dolly_out: "zoom_out",
  slowdollyout: "zoom_out",
  dolly_out: "zoom_out",
  dollyout: "zoom_out",
  pull_out: "zoom_out",
  pullout: "zoom_out",
  ken_burns_out: "zoom_out",
  ken_burns_zoom_out: "zoom_out",
  subtle_zoom_out: "zoom_out",

  pan_left: "pan_left",
  panleft: "pan_left",
  slide_left: "pan_left",
  dolly_left: "pan_left",
  truck_left: "pan_left",
  ken_burns_pan_left: "pan_left",

  pan_right: "pan_right",
  panright: "pan_right",
  slide_right: "pan_right",
  dolly_right: "pan_right",
  truck_right: "pan_right",
  ken_burns_pan_right: "pan_right",

  pan_up: "pan_up",
  panup: "pan_up",
  tilt_up: "pan_up",
  tiltup: "pan_up",
  pedestal_up: "pan_up",
  ken_burns_pan_up: "pan_up",

  pan_down: "pan_down",
  pandown: "pan_down",
  tilt_down: "pan_down",
  tiltdown: "pan_down",
  pedestal_down: "pan_down",
  ken_burns_pan_down: "pan_down",

  zoom_in_pan_left: "zoom_in_pan_left",
  zoomin_panleft: "zoom_in_pan_left",
  zoom_and_pan_left: "zoom_in_pan_left",
  ken_burns_zoom_pan_left: "zoom_in_pan_left",

  zoom_in_pan_right: "zoom_in_pan_right",
  zoomin_panright: "zoom_in_pan_right",
  zoom_and_pan_right: "zoom_in_pan_right",
  ken_burns_zoom_pan_right: "zoom_in_pan_right",
  aerial_orbit: "zoom_in_pan_right",
  aerialorbit: "zoom_in_pan_right",
  orbit: "zoom_in_pan_right",

  zoom_in_pan_up: "zoom_in_pan_up",
  zoomin_panup: "zoom_in_pan_up",
  zoom_and_pan_up: "zoom_in_pan_up",
  ken_burns_zoom_pan_up: "zoom_in_pan_up",

  zoom_in_pan_down: "zoom_in_pan_down",
  zoomin_pandown: "zoom_in_pan_down",
  zoom_and_pan_down: "zoom_in_pan_down",
  ken_burns_zoom_pan_down: "zoom_in_pan_down",
};

const CAMERA_MOTION_LABELS: Record<CameraMotionAction, string> = {
  none: "Static",
  zoom_in: "Zoom In",
  zoom_out: "Zoom Out",
  pan_left: "Pan Left",
  pan_right: "Pan Right",
  pan_up: "Pan Up",
  pan_down: "Pan Down",
  zoom_in_pan_left: "Zoom In + Pan Left",
  zoom_in_pan_right: "Zoom In + Pan Right",
  zoom_in_pan_up: "Zoom In + Pan Up",
  zoom_in_pan_down: "Zoom In + Pan Down",
};

export interface CameraMotionNormalizationResult {
  action: CameraMotionAction;
  recognized: boolean;
  normalizedFrom: string;
}

export function normalizeWhitelistCameraMotion(raw: unknown): CameraMotionNormalizationResult {
  if (raw === undefined || raw === null) {
    return { action: "none", recognized: true, normalizedFrom: "" };
  }
  const rawStr = typeof raw === "string" ? raw : String(raw);
  const trimmed = rawStr.trim();
  if (!trimmed) {
    return { action: "none", recognized: true, normalizedFrom: "" };
  }
  const canonical = trimmed
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "");

  const matched = CAMERA_MOTION_ALIASES[canonical];
  if (matched) {
    return {
      action: matched,
      recognized: true,
      normalizedFrom: trimmed,
    };
  }
  return {
    action: "none",
    recognized: false,
    normalizedFrom: trimmed,
  };
}

export function resolveEffectiveCameraMotionMode(
  rawMode?: CompositionCameraMotionMode
): CompositionCameraMotionMode {
  return rawMode === "none" ? "none" : "ai_recommended";
}

export function formatCameraMotionLabel(action?: CameraMotionAction | string): string {
  if (!action) return "Static";
  if (action in CAMERA_MOTION_LABELS) {
    return CAMERA_MOTION_LABELS[action as CameraMotionAction];
  }
  const normalized = normalizeWhitelistCameraMotion(action);
  return CAMERA_MOTION_LABELS[normalized.action] ?? "Static";
}

export interface BuildCameraMotionKeyframesResult {
  keyframes: ClipKeyframe[];
  applied: boolean;
  properties: Array<"scale" | "x" | "y">;
  skippedShort: boolean;
  reducedAmplitude: boolean;
}

/**
 * Generates smooth, deterministic, border-safe Ken Burns keyframes for a still image.
 *
 * Invariant enforced at every endpoint (and throughout ease-in-out interpolation):
 *   scale(t) >= 1.0
 *   |x(t) - 50| <= 50 * (scale(t) - 1)
 *   |y(t) - 50| <= 50 * (scale(t) - 1)
 * This guarantees the scaled image covers 100% of the canvas on all frames with
 * zero black borders across 16:9, 9:16, and 1:1 aspect ratios.
 */
export function buildCameraMotionKeyframes(params: {
  action: CameraMotionAction;
  durationSec: number;
  idPrefix?: string;
  aspectRatio?: AspectRatioOption;
}): BuildCameraMotionKeyframesResult {
  const { action, durationSec, idPrefix = "kb" } = params;

  if (
    action === "none" ||
    !Number.isFinite(durationSec) ||
    durationSec < CAMERA_MOTION_MIN_DURATION_SEC
  ) {
    return {
      keyframes: [],
      applied: false,
      properties: [],
      skippedShort: Number.isFinite(durationSec) && durationSec < CAMERA_MOTION_MIN_DURATION_SEC,
      reducedAmplitude: false,
    };
  }

  const endTime = clampKeyframeTime(durationSec, durationSec);
  if (endTime < CAMERA_MOTION_MIN_DURATION_SEC) {
    return {
      keyframes: [],
      applied: false,
      properties: [],
      skippedShort: true,
      reducedAmplitude: false,
    };
  }

  const reducedAmplitude = endTime < CAMERA_MOTION_SHORT_DURATION_THRESHOLD_SEC;
  const maxScale = reducedAmplitude ? CAMERA_MOTION_SHORT_SCALE : CAMERA_MOTION_MAX_SCALE;
  const panOffset = reducedAmplitude
    ? CAMERA_MOTION_SHORT_PAN_OFFSET
    : CAMERA_MOTION_PAN_OFFSET;

  // Compute safe curves
  let scaleStart = 1.0;
  let scaleEnd = 1.0;
  let xStart: number | null = null;
  let xEnd: number | null = null;
  let yStart: number | null = null;
  let yEnd: number | null = null;

  switch (action) {
    case "zoom_in":
      scaleStart = 1.0;
      scaleEnd = maxScale;
      break;
    case "zoom_out":
      scaleStart = maxScale;
      scaleEnd = 1.0;
      break;
    case "pan_left":
      scaleStart = maxScale;
      scaleEnd = maxScale;
      xStart = 50 + panOffset;
      xEnd = 50 - panOffset;
      break;
    case "pan_right":
      scaleStart = maxScale;
      scaleEnd = maxScale;
      xStart = 50 - panOffset;
      xEnd = 50 + panOffset;
      break;
    case "pan_up":
      scaleStart = maxScale;
      scaleEnd = maxScale;
      yStart = 50 + panOffset;
      yEnd = 50 - panOffset;
      break;
    case "pan_down":
      scaleStart = maxScale;
      scaleEnd = maxScale;
      yStart = 50 - panOffset;
      yEnd = 50 + panOffset;
      break;
    case "zoom_in_pan_left":
      scaleStart = CAMERA_MOTION_COMBINED_START_SCALE;
      scaleEnd = maxScale;
      xStart = 50;
      xEnd = 50 - panOffset;
      break;
    case "zoom_in_pan_right":
      scaleStart = CAMERA_MOTION_COMBINED_START_SCALE;
      scaleEnd = maxScale;
      xStart = 50;
      xEnd = 50 + panOffset;
      break;
    case "zoom_in_pan_up":
      scaleStart = CAMERA_MOTION_COMBINED_START_SCALE;
      scaleEnd = maxScale;
      yStart = 50;
      yEnd = 50 - panOffset;
      break;
    case "zoom_in_pan_down":
      scaleStart = CAMERA_MOTION_COMBINED_START_SCALE;
      scaleEnd = maxScale;
      yStart = 50;
      yEnd = 50 + panOffset;
      break;
  }

  // Enforce strict border-coverage invariant at endpoints
  scaleStart = clampPropertyValue("scale", Math.max(1.0, scaleStart));
  scaleEnd = clampPropertyValue("scale", Math.max(1.0, scaleEnd));

  const clampPanAtScale = (pos: number, scaleVal: number, prop: KeyframeProperty): number => {
    const maxSafeDelta = Math.max(0, 50 * (scaleVal - 1));
    const delta = Math.max(-maxSafeDelta, Math.min(maxSafeDelta, pos - 50));
    return clampPropertyValue(prop, 50 + delta);
  };

  const rawKeyframes: ClipKeyframe[] = [];
  const usedProps: Array<"scale" | "x" | "y"> = [];

  const pushPair = (prop: "scale" | "x" | "y", v0: number, v1: number) => {
    usedProps.push(prop);
    rawKeyframes.push(
      {
        id: `${idPrefix}_${prop}_0`,
        property: prop,
        timeSec: 0,
        value: clampPropertyValue(prop, v0),
        easing: "ease-in-out",
      },
      {
        id: `${idPrefix}_${prop}_1`,
        property: prop,
        timeSec: endTime,
        value: clampPropertyValue(prop, v1),
        easing: "ease-in-out",
      }
    );
  };

  pushPair("scale", scaleStart, scaleEnd);

  if (xStart !== null && xEnd !== null) {
    pushPair(
      "x",
      clampPanAtScale(xStart, scaleStart, "x"),
      clampPanAtScale(xEnd, scaleEnd, "x")
    );
  }
  if (yStart !== null && yEnd !== null) {
    pushPair(
      "y",
      clampPanAtScale(yStart, scaleStart, "y"),
      clampPanAtScale(yEnd, scaleEnd, "y")
    );
  }

  const keyframes = sortAndDedupeKeyframes(rawKeyframes, endTime);
  return {
    keyframes,
    applied: keyframes.length >= 2,
    properties: usedProps,
    skippedShort: false,
    reducedAmplitude,
  };
}

export interface ResolvedSceneCameraMotion {
  sceneId: string;
  sceneTitle: string;
  mediaKind: "image" | "video" | "unknown";
  recommendedRaw: string;
  appliedAction: CameraMotionAction;
  applied: boolean;
  keyframes: ClipKeyframe[];
  properties: Array<"scale" | "x" | "y">;
  skipReason?: string;
  warning?: string;
}

export interface ResolveStoryboardCameraMotionsResult {
  effectiveMode: CompositionCameraMotionMode;
  perScene: ResolvedSceneCameraMotion[];
  planEntries: StoryboardAppliedSceneCameraMotionPlan[];
  warnings: CompositionIssue[];
  summary: {
    appliedCount: number;
    staticImageCount: number;
    skippedVideoCount: number;
    warningsCount: number;
  };
}

export function resolveStoryboardCameraMotions(params: {
  scenes: Array<{
    scene: Pick<StoryboardScene, "id" | "title" | "cameraMotion" | "duration">;
    effectiveDurationSec: number;
    mediaKind: "image" | "video" | "unknown";
  }>;
  cameraMotionMode?: CompositionCameraMotionMode;
  aspectRatio?: AspectRatioOption;
}): ResolveStoryboardCameraMotionsResult {
  const effectiveMode = resolveEffectiveCameraMotionMode(params.cameraMotionMode);
  const perScene: ResolvedSceneCameraMotion[] = [];
  const planEntries: StoryboardAppliedSceneCameraMotionPlan[] = [];
  const warnings: CompositionIssue[] = [];

  let appliedCount = 0;
  let staticImageCount = 0;
  let skippedVideoCount = 0;

  for (let i = 0; i < params.scenes.length; i += 1) {
    const item = params.scenes[i];
    const { scene, effectiveDurationSec, mediaKind } = item;
    const rawRec = typeof scene.cameraMotion === "string" ? scene.cameraMotion : "";
    const normalized = normalizeWhitelistCameraMotion(rawRec);

    let appliedAction: CameraMotionAction = "none";
    let keyframes: ClipKeyframe[] = [];
    let properties: Array<"scale" | "x" | "y"> = [];
    let applied = false;
    let skipReason: string | undefined;
    let warning: string | undefined;

    if (mediaKind === "video") {
      skippedVideoCount += 1;
      skipReason = "Skipped (video clip preserves native footage without artificial crop)";
    } else if (mediaKind !== "image") {
      skipReason = "Skipped (still-image visual asset required for Ken Burns animation)";
    } else if (effectiveMode === "none") {
      staticImageCount += 1;
      skipReason = "Disabled (Camera Motion Mode set to None / Static)";
    } else {
      if (!normalized.recognized) {
        warning = `Scene ${i + 1} ("${scene.title}"): unsupported cameraMotion "${normalized.normalizedFrom}"; defaulted to static.`;
        warnings.push({
          code: "CAMERA_MOTION_FALLBACK",
          severity: "warning",
          sceneId: scene.id,
          sceneIndex: i,
          sceneTitle: scene.title,
          message: warning,
          remediation:
            "Supported Ken Burns actions are static, zoom_in, zoom_out, pan_left/right/up/down, and zoom_in_pan_*.",
        });
        staticImageCount += 1;
        skipReason = "Unrecognized camera motion value defaulted to static";
      } else if (normalized.action === "none") {
        staticImageCount += 1;
        skipReason = "Static scene recommendation";
      } else if (!Number.isFinite(effectiveDurationSec) || effectiveDurationSec < CAMERA_MOTION_MIN_DURATION_SEC) {
        warning = `Scene ${i + 1} ("${scene.title}"): clip duration (${effectiveDurationSec.toFixed(2)}s) is under ${CAMERA_MOTION_MIN_DURATION_SEC}s; skipped Ken Burns animation.`;
        warnings.push({
          code: "CAMERA_MOTION_SKIPPED_SHORT",
          severity: "warning",
          sceneId: scene.id,
          sceneIndex: i,
          sceneTitle: scene.title,
          message: warning,
        });
        staticImageCount += 1;
        skipReason = `Skipped (clip duration under ${CAMERA_MOTION_MIN_DURATION_SEC}s)`;
      } else {
        const built = buildCameraMotionKeyframes({
          action: normalized.action,
          durationSec: effectiveDurationSec,
          idPrefix: `kb_${scene.id}`,
          aspectRatio: params.aspectRatio,
        });
        appliedAction = normalized.action;
        keyframes = built.keyframes;
        properties = built.properties;
        applied = built.applied;
        if (applied) {
          appliedCount += 1;
          if (built.reducedAmplitude) {
            warning = `Scene ${i + 1} ("${scene.title}"): gentle Ken Burns amplitude used for short (${effectiveDurationSec.toFixed(2)}s) still image.`;
          }
        } else {
          staticImageCount += 1;
        }
      }
    }

    perScene.push({
      sceneId: scene.id,
      sceneTitle: scene.title,
      mediaKind,
      recommendedRaw: rawRec || "static",
      appliedAction,
      applied,
      keyframes,
      properties,
      skipReason,
      warning,
    });

    planEntries.push({
      sceneId: scene.id,
      sceneTitle: scene.title,
      mediaKind,
      recommendedCameraMotion: rawRec || "static",
      appliedCameraMotion: appliedAction,
      applied,
      properties,
      keyframesCount: keyframes.length,
      ...(skipReason ? { skipReason } : {}),
      ...(warning ? { warning } : {}),
    });
  }

  return {
    effectiveMode,
    perScene,
    planEntries,
    warnings,
    summary: {
      appliedCount,
      staticImageCount,
      skippedVideoCount,
      warningsCount: warnings.length,
    },
  };
}

export interface RestoreAiCameraMotionResult {
  ok: boolean;
  action?: CameraMotionAction;
  keyframes?: ClipKeyframe[];
  applied?: boolean;
  notice?: string;
  error?: string;
}

/**
 * Safely restores AI-recommended Ken Burns keyframes onto an edited V1 still-image clip
 * using its stored ProjectCompositionProvenance without mutating any other clips.
 */
export function restoreAiCameraMotionForClip(
  clip: Pick<TimelineClip, "id" | "kind" | "trackId" | "duration" | "sceneId">,
  provenance?: ProjectCompositionProvenance | null,
  aspectRatio?: AspectRatioOption
): RestoreAiCameraMotionResult {
  if (clip.trackId !== "track_v1" || clip.kind !== "image") {
    return {
      ok: false,
      error: "AI camera movement restoration is available only for V1 still-image clips.",
    };
  }
  if (!provenance || !Array.isArray(provenance.preservedRecommendations)) {
    return {
      ok: false,
      error: "No AI composition camera-motion provenance was found for this project.",
    };
  }
  const sceneRec = clip.sceneId
    ? provenance.preservedRecommendations.find((entry) => entry.sceneId === clip.sceneId)
    : undefined;
  if (!sceneRec) {
    return {
      ok: false,
      error: "Could not locate the matching storyboard scene recommendation for this clip.",
    };
  }

  const normalized = normalizeWhitelistCameraMotion(
    sceneRec.cameraMotion || sceneRec.appliedCameraMotion || "static"
  );
  if (normalized.action === "none") {
    return {
      ok: true,
      action: "none",
      keyframes: [],
      applied: false,
      notice: normalized.recognized
        ? "AI scene recommendation is Static; camera keyframes cleared."
        : "Unrecognized AI camera motion defaulted to Static; camera keyframes cleared.",
    };
  }

  const built = buildCameraMotionKeyframes({
    action: normalized.action,
    durationSec: clip.duration,
    idPrefix: `kb_${clip.id}`,
    aspectRatio,
  });

  if (!built.applied) {
    return {
      ok: false,
      error: `Clip duration (${clip.duration.toFixed(2)}s) is too short (<${CAMERA_MOTION_MIN_DURATION_SEC}s) for Ken Burns animation.`,
    };
  }

  return {
    ok: true,
    action: normalized.action,
    keyframes: built.keyframes,
    applied: true,
    notice: `Restored AI ${formatCameraMotionLabel(normalized.action)} keyframes.`,
  };
}
