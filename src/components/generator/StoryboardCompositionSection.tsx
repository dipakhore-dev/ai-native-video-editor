import React, { useMemo, useState } from "react";
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  Film,
  Layers,
  RefreshCw,
  SlidersHorizontal,
  X,
} from "lucide-react";
import type {
  MediaAsset,
  Project,
  StoryboardCompositionOptions,
  VideoStoryboard,
} from "../../types/studio";
import { buildStoryboardCompositionPlan, computeStoryboardFingerprint } from "../../utils/compositionPlan";
import {
  buildDefaultCompositionOptions,
  evaluateStoryboardCompositionReadiness,
} from "../../utils/compositionValidation";
import { CompositionOptionsModal } from "./CompositionOptionsModal";
import { CompositionPlanPreview } from "./CompositionPlanPreview";
import { CompositionReadinessPanel } from "./CompositionReadinessPanel";

interface StoryboardCompositionSectionProps {
  storyboard: VideoStoryboard;
  mediaAssets: MediaAsset[];
  isStorageReady: boolean;
  isAuthenticated: boolean;
  composing: boolean;
  compositionStatusMessage: string | null;
  compositionError: string | null;
  lastComposedProject: Project | null;
  onJumpToScene?: (sceneId: string) => void;
  onCompose: (
    options: StoryboardCompositionOptions,
    openInEditorImmediately: boolean
  ) => Promise<void> | void;
  onCancelCompose: () => void;
  onOpenLastComposedProject?: (projectId: string) => void;
}

export function StoryboardCompositionSection({
  storyboard,
  mediaAssets,
  isStorageReady,
  isAuthenticated,
  composing,
  compositionStatusMessage,
  compositionError,
  lastComposedProject,
  onJumpToScene,
  onCompose,
  onCancelCompose,
  onOpenLastComposedProject,
}: StoryboardCompositionSectionProps) {
  const [optionsOverride, setOptionsOverride] = useState<Partial<StoryboardCompositionOptions>>({});
  const [optionsModalOpen, setOptionsModalOpen] = useState(false);
  const [showPlanPreview, setShowPlanPreview] = useState(false);
  const [manualValidationNonce, setManualValidationNonce] = useState(0);

  const effectiveOptions = useMemo(
    () => buildDefaultCompositionOptions(storyboard, optionsOverride),
    [optionsOverride, storyboard]
  );

  const readiness = useMemo(() => {
    void manualValidationNonce;
    return evaluateStoryboardCompositionReadiness(
      storyboard,
      mediaAssets,
      effectiveOptions,
      isStorageReady
    );
  }, [effectiveOptions, isStorageReady, manualValidationNonce, mediaAssets, storyboard]);

  const currentFingerprint = useMemo(
    () => computeStoryboardFingerprint(storyboard, effectiveOptions),
    [effectiveOptions, storyboard]
  );

  const plan = useMemo(
    () =>
      buildStoryboardCompositionPlan({
        storyboard,
        mediaAssets,
        options: effectiveOptions,
        readiness,
      }),
    [effectiveOptions, mediaAssets, readiness, storyboard]
  );

  const hasMatchingLastFingerprint = Boolean(
    storyboard.lastCompositionFingerprint &&
      storyboard.lastCompositionFingerprint === currentFingerprint
  );

  return (
    <div
      role="region"
      aria-label="Automatic Timeline Composition"
      className="rounded-xl border border-zinc-800 bg-[#09090B] p-4 space-y-3.5"
    >
      {/* Header & Main Composition Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="space-y-1 min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            {readiness.ready ? (
              <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            ) : (
              <Layers className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
            )}
            <h3 className="text-xs font-semibold text-white">
              Timeline Composition &amp; Project Generation
            </h3>
            <span
              className={`font-mono text-[11px] tabular-nums ${
                readiness.ready ? "text-emerald-400" : "text-amber-300"
              }`}
            >
              {readiness.ready
                ? "Ready to Compose"
                : `${readiness.blockingErrors.length} blocker(s)`}
            </span>
          </div>
          <p className="text-[11px] text-zinc-400 leading-relaxed break-words">
            Assemble a multi-track Project (V1, A1, T1, Subtitles, Effects &amp; Transitions)
            referencing your IndexedDB media cleanly — ₹0 cost, zero Gemini calls, zero blob copies.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => setManualValidationNonce((n) => n + 1)}
            disabled={composing}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white disabled:opacity-50"
          >
            <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
            <span>Validate</span>
          </button>

          <button
            type="button"
            onClick={() => setShowPlanPreview((prev) => !prev)}
            disabled={composing}
            aria-expanded={showPlanPreview}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white disabled:opacity-50"
          >
            {showPlanPreview ? (
              <EyeOff className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            ) : (
              <Eye className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            )}
            <span>{showPlanPreview ? "Hide Plan" : "Preview Plan"}</span>
          </button>

          <button
            type="button"
            onClick={() => setOptionsModalOpen(true)}
            disabled={composing}
            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white disabled:opacity-50"
          >
            <SlidersHorizontal className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
            <span>Options</span>
          </button>

          {composing ? (
            <button
              type="button"
              onClick={onCancelCompose}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/15 px-3.5 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-rose-200 hover:bg-rose-500/25"
            >
              <X className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Cancel Compose</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                disabled={!readiness.ready}
                onClick={() => void onCompose(effectiveOptions, false)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3.5 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-45 disabled:cursor-not-allowed"
              >
                <Layers className="h-3.5 w-3.5 text-violet-400" aria-hidden="true" />
                <span>Compose Project</span>
              </button>

              <button
                type="button"
                disabled={!readiness.ready}
                onClick={() => void onCompose(effectiveOptions, true)}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 py-2 sm:py-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-white disabled:opacity-45 disabled:cursor-not-allowed transition-colors"
              >
                <Film className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Compose &amp; Open Editor</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Options Snapshot Strip + Reopen Last Composed Shortcut */}
      <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-zinc-400">
        <span className="font-mono tabular-nums break-words min-w-0">
          Target: {effectiveOptions.resolution} · {effectiveOptions.fps}fps ·{" "}
          {effectiveOptions.effectMode === "neutral"
            ? "FX Neutral"
            : effectiveOptions.effectMode === "global_preset"
              ? `FX ${effectiveOptions.globalEffectPreset || "none"}`
              : "FX AI"}{" "}
          ·{" "}
          {effectiveOptions.transitionMode === "direct_cuts"
            ? "Direct Cuts"
            : effectiveOptions.transitionMode === "global_transition"
              ? `Seam ${effectiveOptions.globalTransitionType || "dissolve"} ${(effectiveOptions.transitionDurationSec ?? 0.5).toFixed(1)}s`
              : `Transitions AI ${(effectiveOptions.transitionDurationSec ?? 0.5).toFixed(1)}s`}{" "}
          · {effectiveOptions.cameraMotionMode === "none" ? "Motion Off" : "Motion AI"} ·{" "}
          {effectiveOptions.includeVoiceovers ? "A1 On" : "A1 Off"} ·{" "}
          {effectiveOptions.includeSubtitles ? "Subtitles On" : "Subtitles Off"} ·{" "}
          {effectiveOptions.includeOnScreenText
            ? `T1 (${effectiveOptions.onScreenTextPosition})`
            : "T1 Off"} ·{" "}
          {isAuthenticated ? "Saves to MongoDB + Local" : "Saves Locally"}
        </span>

        {lastComposedProject && onOpenLastComposedProject && (
          <button
            type="button"
            onClick={() => onOpenLastComposedProject(lastComposedProject.id)}
            className="inline-flex items-center min-h-[44px] sm:min-h-[28px] text-violet-400 hover:text-violet-300 font-medium break-words text-left"
          >
            Open Last Composed: {lastComposedProject.name}
          </button>
        )}
      </div>

      {compositionStatusMessage && (
        <div
          role="status"
          aria-live="polite"
          className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300 flex items-start sm:items-center gap-2 min-w-0"
        >
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{compositionStatusMessage}</span>
        </div>
      )}

      {compositionError && (
        <div
          role="alert"
          className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-200 flex items-start sm:items-center gap-2 min-w-0"
        >
          <AlertCircle className="h-3.5 w-3.5 shrink-0 mt-0.5 sm:mt-0 text-rose-400" aria-hidden="true" />
          <span className="min-w-0 break-words">{compositionError}</span>
        </div>
      )}

      <CompositionReadinessPanel readiness={readiness} onJumpToScene={onJumpToScene} />

      {showPlanPreview && <CompositionPlanPreview plan={plan} />}

      <CompositionOptionsModal
        open={optionsModalOpen}
        options={effectiveOptions}
        hasMatchingLastFingerprint={hasMatchingLastFingerprint}
        onClose={() => setOptionsModalOpen(false)}
        onApply={(nextOpts, triggerCompose) => {
          setOptionsOverride(nextOpts);
          setOptionsModalOpen(false);
          if (triggerCompose) {
            void onCompose(nextOpts, false);
          }
        }}
      />
    </div>
  );
}
