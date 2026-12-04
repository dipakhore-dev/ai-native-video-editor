import type {
  ClipTransition,
  ClipVisualEffects,
  CompositionEffectMode,
  CompositionTransitionMode,
  EffectPreset,
  StoryboardScene,
  TimelineClip,
  TransitionType,
} from "../types/studio";
import {
  DEFAULT_CLIP_EFFECTS,
  EFFECT_PRESETS,
  normalizeEffects,
  normalizeTransition,
  TRANSITION_OPTIONS,
} from "./effects";

export const DEFAULT_COMPOSITION_TRANSITION_DURATION_SEC = 0.5;
export const MIN_COMPOSITION_TRANSITION_DURATION_SEC = 0.2;
export const MAX_COMPOSITION_TRANSITION_DURATION_SEC = 2.0;

const VALID_EFFECT_SET = new Set<EffectPreset>(EFFECT_PRESETS.map((p) => p.value));
const VALID_TRANSITION_SET = new Set<TransitionType>(TRANSITION_OPTIONS.map((t) => t.value));

const EFFECT_ALIAS_MAP: Record<string, EffectPreset> = {
  none: "none",
  original: "none",
  neutral: "none",
  clean: "none",
  natural: "none",
  default: "none",
  cinematic: "cinematic",
  film: "cinematic",
  filmic: "cinematic",
  dramatic: "cinematic",
  movie: "cinematic",
  bw: "bw",
  b_w: "bw",
  b_and_w: "bw",
  black_and_white: "bw",
  black_white: "bw",
  blackwhite: "bw",
  monochrome: "bw",
  noir: "bw",
  grayscale: "bw",
  greyscale: "bw",
  vintage: "vintage",
  retro: "vintage",
  sepia: "vintage",
  nostalgic: "vintage",
  warm: "warm",
  golden: "warm",
  sunny: "warm",
  amber: "warm",
  cool: "cool",
  cold: "cool",
  crisp: "cool",
  teal: "cool",
  vivid: "vivid",
  vibrant: "vivid",
  punchy: "vivid",
  saturated: "vivid",
};

const TRANSITION_ALIAS_MAP: Record<string, TransitionType> = {
  none: "none",
  cut: "none",
  direct: "none",
  direct_cut: "none",
  hard_cut: "none",
  hardcut: "none",
  fade: "fade",
  fade_in: "fade",
  fadein: "fade",
  fade_out: "fade",
  fadeout: "fade",
  fade_black: "fade",
  fadeblack: "fade",
  dip_to_black: "fade",
  dissolve: "dissolve",
  crossfade: "dissolve",
  cross_fade: "dissolve",
  cross_dissolve: "dissolve",
  crossdissolve: "dissolve",
  blend: "dissolve",
  wipeleft: "wipeleft",
  wipe_left: "wipeleft",
  wiperight: "wiperight",
  wipe_right: "wiperight",
  slideleft: "slideleft",
  slide_left: "slideleft",
  push_left: "slideleft",
  slideright: "slideright",
  slide_right: "slideright",
  push_right: "slideright",
  zoomin: "zoomin",
  zoom_in: "zoomin",
  zoom: "zoomin",
};

function normalizeToken(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return raw
    .trim()
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/[\s-]+/g, "_")
    .replace(/_+/g, "_")
    .slice(0, 64);
}

export function clampCompositionTransitionDuration(
  rawDurationSec: unknown,
  fallback = DEFAULT_COMPOSITION_TRANSITION_DURATION_SEC
): number {
  const num = Number(rawDurationSec);
  if (!Number.isFinite(num)) return fallback;
  return Number(
    Math.min(
      MAX_COMPOSITION_TRANSITION_DURATION_SEC,
      Math.max(MIN_COMPOSITION_TRANSITION_DURATION_SEC, num)
    ).toFixed(2)
  );
}

export function normalizeWhitelistEffectPreset(raw: unknown): {
  preset: EffectPreset;
  recognized: boolean;
  normalizedFrom: string;
} {
  const token = normalizeToken(raw);
  if (!token) {
    return { preset: "none", recognized: raw === "" || raw === undefined || raw === null, normalizedFrom: "" };
  }
  if (Object.prototype.hasOwnProperty.call(EFFECT_ALIAS_MAP, token)) {
    return { preset: EFFECT_ALIAS_MAP[token], recognized: true, normalizedFrom: String(raw) };
  }
  if (VALID_EFFECT_SET.has(token as EffectPreset)) {
    return { preset: token as EffectPreset, recognized: true, normalizedFrom: String(raw) };
  }
  return { preset: "none", recognized: false, normalizedFrom: String(raw) };
}

export function normalizeWhitelistTransitionType(raw: unknown): {
  type: TransitionType;
  recognized: boolean;
  normalizedFrom: string;
} {
  const token = normalizeToken(raw);
  if (!token) {
    return { type: "none", recognized: raw === "" || raw === undefined || raw === null, normalizedFrom: "" };
  }
  if (Object.prototype.hasOwnProperty.call(TRANSITION_ALIAS_MAP, token)) {
    return { type: TRANSITION_ALIAS_MAP[token], recognized: true, normalizedFrom: String(raw) };
  }
  if (VALID_TRANSITION_SET.has(token as TransitionType)) {
    return { type: token as TransitionType, recognized: true, normalizedFrom: String(raw) };
  }
  return { type: "none", recognized: false, normalizedFrom: String(raw) };
}

export function buildBaselineEffectsForPreset(preset: EffectPreset): ClipVisualEffects {
  // Always keep brightness=0, contrast=1, saturation=1, blur=0 because preset adjustments are resolved dynamically in preview & FFmpeg
  const safePreset = VALID_EFFECT_SET.has(preset) ? preset : "none";
  return {
    ...DEFAULT_CLIP_EFFECTS,
    preset: safePreset,
  };
}

export function resolveEffectiveEffectMode(rawMode: unknown): CompositionEffectMode {
  if (rawMode === "neutral" || rawMode === "global_preset" || rawMode === "ai_recommended") {
    return rawMode;
  }
  return "ai_recommended";
}

export function resolveEffectiveTransitionMode(rawMode: unknown): CompositionTransitionMode {
  if (rawMode === "direct_cuts" || rawMode === "global_transition" || rawMode === "ai_recommended") {
    return rawMode;
  }
  return "ai_recommended";
}

export interface ResolvedSceneEffectAndTransition {
  sceneId: string;
  sceneTitle: string;
  recommendedEffect: string;
  appliedEffect: EffectPreset;
  effects: ClipVisualEffects;
  effectAdjusted: boolean;
  effectWarning?: string;
  recommendedTransition: string;
  transitionIn: ClipTransition;
  transitionOut: ClipTransition;
  transitionAdjusted: boolean;
  transitionWarning?: string;
  seamOverlapWithPreviousSec: number;
}

export interface ResolveStoryboardEffectsTransitionsInput {
  scenes: ReadonlyArray<{
    scene: Pick<StoryboardScene, "id" | "title" | "effect" | "transition">;
    effectiveDurationSec: number;
  }>;
  effectMode?: CompositionEffectMode;
  globalEffectPreset?: EffectPreset;
  transitionMode?: CompositionTransitionMode;
  globalTransitionType?: TransitionType;
  transitionDurationSec?: number;
  fadeInFirstScene?: boolean;
  fadeOutLastScene?: boolean;
}

export interface ResolveStoryboardEffectsTransitionsResult {
  effectMode: CompositionEffectMode;
  globalEffectPreset: EffectPreset;
  transitionMode: CompositionTransitionMode;
  globalTransitionType: TransitionType;
  transitionDurationSec: number;
  fadeInFirstScene: boolean;
  fadeOutLastScene: boolean;
  perScene: ResolvedSceneEffectAndTransition[];
  totalSeamOverlapSec: number;
  summary: {
    effectsAppliedCount: number;
    neutralEffectsCount: number;
    transitionsAppliedCount: number;
    directCutsCount: number;
    warningsCount: number;
  };
}

export function resolveStoryboardEffectsAndTransitions(
  input: ResolveStoryboardEffectsTransitionsInput
): ResolveStoryboardEffectsTransitionsResult {
  const effectMode = resolveEffectiveEffectMode(input.effectMode);
  const globalEffectPreset = normalizeWhitelistEffectPreset(input.globalEffectPreset).preset;
  const transitionMode = resolveEffectiveTransitionMode(input.transitionMode);
  const globalTransitionType = normalizeWhitelistTransitionType(input.globalTransitionType ?? "dissolve").type;
  const baseDur = clampCompositionTransitionDuration(
    input.transitionDurationSec,
    DEFAULT_COMPOSITION_TRANSITION_DURATION_SEC
  );
  const fadeInFirstScene =
    transitionMode === "direct_cuts" ? false : input.fadeInFirstScene ?? true;
  const fadeOutLastScene =
    transitionMode === "direct_cuts" ? false : input.fadeOutLastScene ?? true;

  const perScene: ResolvedSceneEffectAndTransition[] = [];
  let totalSeamOverlapSec = 0;
  let effectsAppliedCount = 0;
  let neutralEffectsCount = 0;
  let transitionsAppliedCount = 0;
  let directCutsCount = 0;
  let warningsCount = 0;

  const totalCount = input.scenes.length;

  for (let i = 0; i < totalCount; i += 1) {
    const { scene, effectiveDurationSec } = input.scenes[i];
    const clipDur = Math.max(0.1, Number.isFinite(effectiveDurationSec) ? effectiveDurationSec : 1);
    const prevDur =
      i > 0
        ? Math.max(0.1, Number.isFinite(input.scenes[i - 1].effectiveDurationSec) ? input.scenes[i - 1].effectiveDurationSec : 1)
        : clipDur;

    // 1. Resolve visual effect preset
    let appliedEffect: EffectPreset = "none";
    let effectAdjusted = false;
    let effectWarning: string | undefined;
    const rawRecEffect = typeof scene.effect === "string" ? scene.effect : String(scene.effect ?? "");

    if (effectMode === "neutral") {
      appliedEffect = "none";
      const mappedRec = normalizeWhitelistEffectPreset(rawRecEffect);
      if (mappedRec.preset !== "none") {
        effectAdjusted = true;
      }
    } else if (effectMode === "global_preset") {
      appliedEffect = globalEffectPreset;
      const mappedRec = normalizeWhitelistEffectPreset(rawRecEffect);
      if (mappedRec.preset !== globalEffectPreset) {
        effectAdjusted = true;
      }
    } else {
      const mapped = normalizeWhitelistEffectPreset(rawRecEffect);
      appliedEffect = mapped.preset;
      if (!mapped.recognized) {
        effectAdjusted = true;
        effectWarning = `Scene ${i + 1} ("${scene.title}") recommended unsupported effect "${rawRecEffect}"; defaulted to Original (none).`;
        warningsCount += 1;
      }
    }

    if (appliedEffect !== "none") {
      effectsAppliedCount += 1;
    } else {
      neutralEffectsCount += 1;
    }

    // 2. Resolve transitionIn / transitionOut
    const rawRecTr = typeof scene.transition === "string" ? scene.transition : String(scene.transition ?? "");
    let transitionIn: ClipTransition = { type: "none", durationSec: baseDur };
    let transitionOut: ClipTransition = { type: "none", durationSec: baseDur };
    let transitionAdjusted = false;
    let transitionWarning: string | undefined;
    let seamOverlapWithPreviousSec = 0;

    if (transitionMode === "direct_cuts") {
      transitionIn = { type: "none", durationSec: baseDur };
      transitionOut = { type: "none", durationSec: baseDur };
      const mappedRecTr = normalizeWhitelistTransitionType(rawRecTr);
      if (mappedRecTr.type !== "none") {
        transitionAdjusted = true;
      }
      if (i > 0) {
        directCutsCount += 1;
      }
    } else {
      if (i === 0) {
        // First clip: intro fade-in only (non-shortening in FFmpeg)
        if (fadeInFirstScene) {
          const maxIntro = Number((clipDur * 0.45).toFixed(2));
          if (maxIntro >= MIN_COMPOSITION_TRANSITION_DURATION_SEC) {
            const clampedIntro = Number(
              Math.max(
                MIN_COMPOSITION_TRANSITION_DURATION_SEC,
                Math.min(baseDur, MAX_COMPOSITION_TRANSITION_DURATION_SEC, maxIntro)
              ).toFixed(2)
            );
            transitionIn = { type: "fade", durationSec: clampedIntro };
            if (clampedIntro < baseDur - 0.02) {
              transitionAdjusted = true;
              transitionWarning = `Scene 1 intro fade duration clamped to ${clampedIntro.toFixed(2)}s for ${clipDur.toFixed(1)}s scene length.`;
              warningsCount += 1;
            }
          } else {
            transitionAdjusted = true;
            transitionWarning = `Scene 1 (${clipDur.toFixed(1)}s) is too short for a ${MIN_COMPOSITION_TRANSITION_DURATION_SEC}s fade-in; skipped intro fade.`;
            warningsCount += 1;
          }
        }
      } else {
        // Adjacent seam between clip[i-1] and clip[i]: attach to clip[i].transitionIn
        let desiredType: TransitionType = "none";
        if (transitionMode === "global_transition") {
          desiredType = globalTransitionType;
          const mappedRecTr = normalizeWhitelistTransitionType(rawRecTr);
          if (mappedRecTr.type !== desiredType) {
            transitionAdjusted = true;
          }
        } else {
          const mapped = normalizeWhitelistTransitionType(rawRecTr);
          desiredType = mapped.type;
          if (!mapped.recognized) {
            transitionAdjusted = true;
            transitionWarning = `Scene ${i + 1} ("${scene.title}") recommended unsupported transition "${rawRecTr}"; fell back to direct cut (none).`;
            warningsCount += 1;
          }
        }

        if (desiredType !== "none") {
          // FFmpeg xfade caps seam duration to min(left * 0.45, right * 0.45)
          const maxSeam = Number(Math.min(prevDur * 0.45, clipDur * 0.45).toFixed(2));
          if (maxSeam >= MIN_COMPOSITION_TRANSITION_DURATION_SEC) {
            const clampedSeam = Number(
              Math.max(
                MIN_COMPOSITION_TRANSITION_DURATION_SEC,
                Math.min(baseDur, MAX_COMPOSITION_TRANSITION_DURATION_SEC, maxSeam)
              ).toFixed(2)
            );
            transitionIn = { type: desiredType, durationSec: clampedSeam };
            seamOverlapWithPreviousSec = clampedSeam;
            totalSeamOverlapSec = Number((totalSeamOverlapSec + clampedSeam).toFixed(3));
            transitionsAppliedCount += 1;
            if (clampedSeam < baseDur - 0.02) {
              transitionAdjusted = true;
              transitionWarning = `Scene ${i + 1} transition "${desiredType}" clamped from ${baseDur.toFixed(2)}s to ${clampedSeam.toFixed(2)}s to fit adjacent scene length cleanly.`;
              warningsCount += 1;
            }
          } else {
            transitionAdjusted = true;
            directCutsCount += 1;
            transitionWarning = `Scene ${i + 1} seam is too short (${Math.min(prevDur, clipDur).toFixed(2)}s clip) for a ${MIN_COMPOSITION_TRANSITION_DURATION_SEC}s transition; fell back to direct cut.`;
            warningsCount += 1;
          }
        } else {
          directCutsCount += 1;
        }
      }

      // Last clip: outro fade-out only (non-shortening in FFmpeg)
      if (i === totalCount - 1 && fadeOutLastScene) {
        const maxOutro = Number((clipDur * 0.45).toFixed(2));
        if (maxOutro >= MIN_COMPOSITION_TRANSITION_DURATION_SEC) {
          const clampedOutro = Number(
            Math.max(
              MIN_COMPOSITION_TRANSITION_DURATION_SEC,
              Math.min(baseDur, MAX_COMPOSITION_TRANSITION_DURATION_SEC, maxOutro)
            ).toFixed(2)
          );
          transitionOut = { type: "fade", durationSec: clampedOutro };
          if (clampedOutro < baseDur - 0.02 && !transitionWarning) {
            transitionAdjusted = true;
            transitionWarning = `Final scene outro fade clamped to ${clampedOutro.toFixed(2)}s for ${clipDur.toFixed(1)}s scene length.`;
            warningsCount += 1;
          }
        } else if (!transitionWarning) {
          transitionAdjusted = true;
          transitionWarning = `Final scene (${clipDur.toFixed(1)}s) is too short for outro fade-out; skipped.`;
          warningsCount += 1;
        }
      }
    }

    perScene.push({
      sceneId: scene.id,
      sceneTitle: scene.title,
      recommendedEffect: rawRecEffect || "none",
      appliedEffect,
      effects: buildBaselineEffectsForPreset(appliedEffect),
      effectAdjusted,
      ...(effectWarning ? { effectWarning } : {}),
      recommendedTransition: rawRecTr || "none",
      transitionIn,
      transitionOut,
      transitionAdjusted,
      ...(transitionWarning ? { transitionWarning } : {}),
      seamOverlapWithPreviousSec,
    });
  }

  return {
    effectMode,
    globalEffectPreset,
    transitionMode,
    globalTransitionType,
    transitionDurationSec: baseDur,
    fadeInFirstScene,
    fadeOutLastScene,
    perScene,
    totalSeamOverlapSec,
    summary: {
      effectsAppliedCount,
      neutralEffectsCount,
      transitionsAppliedCount,
      directCutsCount,
      warningsCount,
    },
  };
}

/**
 * Re-normalizes clip transitions on a track (primarily V1) after delete, reorder, move, or trim/speed edits:
 * - Ensures transitionIn/transitionOut durations stay safely within clip & adjacent neighbor bounds.
 * - Cleans orphaned auto-generated edge fades when the first/last clip shifts position.
 * - Preserves manually customized transitions safely while clamping overly long durations.
 */
export function reconcileTrackTransitionsAfterMutation(
  allClips: TimelineClip[],
  trackId = "track_v1"
): TimelineClip[] {
  const trackClips = allClips
    .filter((c) => c.trackId === trackId && c.kind !== "audio")
    .sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));

  if (trackClips.length === 0) return allClips;

  const updatedById = new Map<string, TimelineClip>();

  for (let i = 0; i < trackClips.length; i += 1) {
    const clip = trackClips[i];
    const prevClip = i > 0 ? trackClips[i - 1] : null;
    const isAdjacentPrev =
      Boolean(prevClip) &&
      Math.abs(clip.startTime - (prevClip!.startTime + prevClip!.duration)) <= 0.15;
    const isLast = i === trackClips.length - 1;

    let nextIn = clip.transitionIn
      ? normalizeTransition(
          clip.transitionIn,
          isAdjacentPrev && prevClip
            ? Math.min(prevClip.duration, clip.duration)
            : clip.duration
        )
      : undefined;

    let nextOut = clip.transitionOut
      ? normalizeTransition(clip.transitionOut, clip.duration)
      : undefined;

    if (nextIn && nextIn.type !== "none") {
      const boundDur = isAdjacentPrev && prevClip ? Math.min(prevClip.duration, clip.duration) : clip.duration;
      if (boundDur * 0.45 < MIN_COMPOSITION_TRANSITION_DURATION_SEC) {
        nextIn = { type: "none", durationSec: nextIn.durationSec };
      } else if (i === 0 && clip.transitionInOrigin === "ai_storyboard" && nextIn.type !== "fade") {
        // If a middle AI clip became the very first clip, keep leading transition clean (fade) instead of wipe-from-black
        nextIn = { type: "fade", durationSec: nextIn.durationSec };
      }
    }

    if (nextOut && nextOut.type !== "none") {
      if (clip.duration * 0.45 < MIN_COMPOSITION_TRANSITION_DURATION_SEC) {
        nextOut = { type: "none", durationSec: nextOut.durationSec };
      } else if (!isLast && clip.transitionOutOrigin === "ai_storyboard") {
        // Previous last clip's AI outro fade should not black-fade in the middle of the timeline if moved earlier
        nextOut = { type: "none", durationSec: nextOut.durationSec };
      }
    }

    const nextEffects = clip.effects ? normalizeEffects(clip.effects) : undefined;

    updatedById.set(clip.id, {
      ...clip,
      ...(nextIn ? { transitionIn: nextIn } : {}),
      ...(nextOut ? { transitionOut: nextOut } : {}),
      ...(nextEffects ? { effects: nextEffects } : {}),
    });
  }

  return allClips.map((c) => updatedById.get(c.id) ?? c);
}
