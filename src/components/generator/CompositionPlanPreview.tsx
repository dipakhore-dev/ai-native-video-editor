import React from "react";
import { Captions, Film, Layers, Move, Music, Sparkles, Type } from "lucide-react";
import type { StoryboardCompositionPlan } from "../../types/studio";
import { formatCameraMotionLabel } from "../../utils/cameraMotion";

interface CompositionPlanPreviewProps {
  plan: StoryboardCompositionPlan;
}

export function CompositionPlanPreview({ plan }: CompositionPlanPreviewProps) {
  const seamOverlapSec = Math.max(
    0,
    Number((plan.totalDurationSec - plan.estimatedFfmpegOutputDurationSec).toFixed(2))
  );

  return (
    <div
      role="region"
      aria-label="Timeline composition plan preview"
      className="rounded-lg border border-zinc-800/90 bg-[#111114] p-4 space-y-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
        <div className="flex items-center gap-2 min-w-0 flex-1">
          <Layers className="h-4 w-4 text-violet-400 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-white truncate">{plan.projectTitle}</p>
            <p className="text-[11px] font-mono text-zinc-400 tabular-nums break-words">
              {plan.aspectRatio} · {plan.resolution} · {plan.fps}fps ·{" "}
              {plan.totalDurationSec.toFixed(1)}s timeline
              {seamOverlapSec > 0.02
                ? ` · ~${plan.estimatedFfmpegOutputDurationSec.toFixed(1)}s rendered (${seamOverlapSec.toFixed(1)}s seam overlaps)`
                : ""}
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400 tabular-nums min-w-0 break-words">
          <span>{plan.reusedAssetIds.length} IndexedDB assets reused</span>
          <span>·</span>
          <span>{plan.subtitleCount} subtitle cues</span>
          <span>·</span>
          <span>
            {plan.compositionSummary.effectsAppliedCount} FX /{" "}
            {plan.compositionSummary.transitionsAppliedCount} seam transitions /{" "}
            {plan.compositionSummary.cameraMotionAppliedCount} Ken Burns
          </span>
        </div>
      </div>

      {/* Track Summary */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-2.5">
        {plan.tracks.map((track) => {
          const Icon =
            track.trackId === "track_a1"
              ? Music
              : track.trackId === "track_t1"
                ? Type
                : Film;
          return (
            <div
              key={track.trackId}
              className="rounded-md border border-zinc-800 bg-[#09090B] p-3 space-y-2"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="inline-flex items-center gap-1.5 font-medium text-zinc-200">
                  <Icon className="h-3.5 w-3.5 text-violet-400" />
                  {track.trackName}
                </span>
                <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                  {track.clipCount} clips
                </span>
              </div>

              {track.items.length === 0 ? (
                <p className="text-[11px] text-zinc-400">No clips scheduled on this track.</p>
              ) : (
                <ul className="space-y-1 max-h-40 overflow-y-auto pr-1">
                  {track.items.map((item) => (
                    <li
                      key={item.clipId}
                      className="text-[11px] text-zinc-400 space-y-0.5 min-w-0"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="truncate">{item.name}</span>
                        <span className="font-mono text-zinc-400 tabular-nums shrink-0">
                          {item.startTime.toFixed(1)}–{(item.startTime + item.duration).toFixed(1)}s
                        </span>
                      </div>
                      {track.trackId === "track_v1" && (
                        <div className="flex flex-wrap items-center gap-1.5 text-[10px] font-mono text-zinc-400">
                          <span className="text-violet-300">
                            FX: {item.effectPreset || "none"}
                          </span>
                          {item.transitionInType && item.transitionInType !== "none" && (
                            <span className="text-amber-300">
                              In: {item.transitionInType} {(item.transitionInDurationSec ?? 0.5).toFixed(1)}s
                            </span>
                          )}
                          {item.transitionOutType && item.transitionOutType !== "none" && (
                            <span className="text-amber-300">
                              Out: {item.transitionOutType} {(item.transitionOutDurationSec ?? 0.5).toFixed(1)}s
                            </span>
                          )}
                          {item.kind === "image" ? (
                            <span className={item.cameraMotionApplied ? "text-cyan-300" : "text-zinc-400"}>
                              Motion: {item.cameraMotionApplied ? formatCameraMotionLabel(item.cameraMotionAction) : "Static"}
                            </span>
                          ) : (
                            <span className="text-zinc-400">Motion: Native Video</span>
                          )}
                        </div>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Per-Scene Effects & Transitions Breakdown */}
      {plan.appliedSceneEffectsTransitions.length > 0 && (
        <div className="rounded-md border border-zinc-800 bg-[#09090B] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-zinc-200 flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              Scene Effects &amp; Transitions Plan
            </span>
            <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
              FX: {plan.effectMode} · Transitions: {plan.transitionMode} ({plan.transitionDurationSec.toFixed(1)}s)
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
            {plan.appliedSceneEffectsTransitions.map((entry, idx) => (
              <div
                key={entry.sceneId}
                className="rounded border border-zinc-800/80 bg-[#111114] px-2.5 py-1.5 text-[11px] space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-200 font-medium truncate">
                    Scene {idx + 1}: {entry.sceneTitle}
                  </span>
                  <span className="font-mono text-[10px] text-violet-300 shrink-0">
                    {entry.appliedEffect}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400">
                  <span className="truncate">
                    In: {entry.appliedTransitionIn}
                    {entry.appliedTransitionIn !== "none"
                      ? ` (${entry.appliedTransitionInDurationSec.toFixed(1)}s)`
                      : ""}
                  </span>
                  {entry.appliedTransitionOut !== "none" && (
                    <span className="text-amber-300 shrink-0">
                      Out: {entry.appliedTransitionOut} ({entry.appliedTransitionOutDurationSec.toFixed(1)}s)
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Per-Scene Camera Motion / Ken Burns Breakdown */}
      {plan.appliedSceneCameraMotions.length > 0 && (
        <div className="rounded-md border border-zinc-800 bg-[#09090B] p-3 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-medium text-zinc-200 flex items-center gap-1.5">
              <Move className="h-3.5 w-3.5 text-cyan-400" />
              Scene Camera Motion &amp; Ken Burns Plan
            </span>
            <span className="font-mono text-[10px] text-zinc-400 tabular-nums">
              Mode: {plan.cameraMotionMode} · {plan.compositionSummary.cameraMotionAppliedCount} animated ·{" "}
              {plan.compositionSummary.cameraMotionSkippedVideoCount} video skipped ·{" "}
              {plan.compositionSummary.cameraMotionStaticImageCount} static
            </span>
          </div>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 max-h-40 overflow-y-auto pr-1">
            {plan.appliedSceneCameraMotions.map((entry, idx) => (
              <div
                key={entry.sceneId}
                className="rounded border border-zinc-800/80 bg-[#111114] px-2.5 py-1.5 text-[11px] space-y-0.5"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-zinc-200 font-medium truncate">
                    Scene {idx + 1}: {entry.sceneTitle} ({entry.mediaKind})
                  </span>
                  <span
                    className={`font-mono text-[10px] shrink-0 ${
                      entry.applied
                        ? "text-cyan-300"
                        : entry.mediaKind === "video"
                          ? "text-zinc-400"
                          : "text-zinc-400"
                    }`}
                  >
                    {entry.applied
                      ? formatCameraMotionLabel(entry.appliedCameraMotion)
                      : entry.mediaKind === "video"
                        ? "Skipped (Video)"
                        : "Static"}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2 text-[10px] font-mono text-zinc-400">
                  <span className="truncate">
                    AI: {entry.recommendedCameraMotion || "static"}
                  </span>
                  {entry.applied ? (
                    <span className="text-zinc-300 shrink-0">
                      {entry.properties.join(", ")} ({entry.keyframesCount} kf)
                    </span>
                  ) : (
                    <span className="text-zinc-400 truncate">
                      {entry.skipReason || "Static framing"}
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Subtitles & Transparency Notes */}
      <div className="space-y-2 pt-1 border-t border-zinc-800/80 text-[11px] text-zinc-400">
        <div className="flex items-start gap-2 min-w-0">
          <Captions className="h-3.5 w-3.5 text-violet-400 shrink-0 mt-0.5" />
          <span className="break-words">
            {plan.subtitleCount > 0
              ? `${plan.subtitleCount} global subtitle cue(s) mapped (${plan.subtitleLanguage || "auto"} language) with NFC Unicode preservation.`
              : "No timed subtitle cues included in this project."}
          </span>
        </div>

        <div className="flex items-start gap-2">
          <Sparkles className="h-3.5 w-3.5 text-violet-400 shrink-0 mt-0.5" />
          <span>
            Effects, transitions, and still-image Ken Burns camera keyframes are written directly
            onto V1 clips as editable timeline properties. Video clips keep native footage uncropped.
          </span>
        </div>

        {plan.droppedCaptionStyleFields.length > 0 && (
          <p className="text-amber-300/90 leading-relaxed">
            Caption style conversion note: {plan.droppedCaptionStyleFields.join("; ")}.
          </p>
        )}
      </div>
    </div>
  );
}
