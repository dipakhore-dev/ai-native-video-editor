import React from "react";
import { Captions, Film, Layers, Music, Sparkles, Type } from "lucide-react";
import type { StoryboardCompositionPlan } from "../../types/studio";

interface CompositionPlanPreviewProps {
  plan: StoryboardCompositionPlan;
}

export function CompositionPlanPreview({ plan }: CompositionPlanPreviewProps) {
  return (
    <div
      role="region"
      aria-label="Timeline composition plan preview"
      className="rounded-lg border border-zinc-800/90 bg-[#111114] p-4 space-y-3.5 text-xs"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800/80 pb-2.5">
        <div className="flex items-center gap-2 min-w-0">
          <Layers className="h-4 w-4 text-violet-400 shrink-0" />
          <div className="min-w-0">
            <p className="font-semibold text-white truncate">{plan.projectTitle}</p>
            <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
              {plan.aspectRatio} · {plan.resolution} · {plan.fps}fps · {plan.totalDurationSec.toFixed(1)}s total
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono text-zinc-400 tabular-nums">
          <span>{plan.reusedAssetIds.length} IndexedDB assets reused (0 copies)</span>
          <span>·</span>
          <span>{plan.subtitleCount} subtitle cues</span>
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
                <p className="text-[11px] text-zinc-500">No clips scheduled on this track.</p>
              ) : (
                <ul className="space-y-1 max-h-36 overflow-y-auto pr-1">
                  {track.items.map((item) => (
                    <li
                      key={item.clipId}
                      className="flex items-center justify-between gap-2 text-[11px] text-zinc-400"
                    >
                      <span className="truncate">{item.name}</span>
                      <span className="font-mono text-zinc-500 tabular-nums shrink-0">
                        {item.startTime.toFixed(1)}–{(item.startTime + item.duration).toFixed(1)}s
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          );
        })}
      </div>

      {/* Subtitles & Transparency Notes */}
      <div className="space-y-2 pt-1 border-t border-zinc-800/80 text-[11px] text-zinc-400">
        <div className="flex items-center gap-2">
          <Captions className="h-3.5 w-3.5 text-blue-400 shrink-0" />
          <span>
            {plan.subtitleCount > 0
              ? `${plan.subtitleCount} global subtitle cue(s) mapped (${plan.subtitleLanguage || "auto"} language) with NFC Unicode preservation.`
              : "No timed subtitle cues included in this project."}
          </span>
        </div>

        <div className="flex items-start gap-2">
          <Sparkles className="h-3.5 w-3.5 text-violet-400 shrink-0 mt-0.5" />
          <span>
            Storyboard effect, transition, and camera motion plans for all{" "}
            {plan.preservedSceneRecommendations.length} scenes are stored cleanly in project
            composition provenance for future phases without auto-modifying timeline clips.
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
