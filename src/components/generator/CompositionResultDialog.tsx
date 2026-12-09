import React, { useRef } from "react";
import { CheckCircle2, Film, FolderOpen, Layers, X } from "lucide-react";
import type { StoryboardCompositionResult } from "../../types/studio";
import { useDialogAccessibility } from "../../utils/useDialogAccessibility";

interface CompositionResultDialogProps {
  result: StoryboardCompositionResult | null;
  onClose: () => void;
  onOpenEditor: (projectId: string) => void;
  onViewProjects: () => void;
}

export function CompositionResultDialog({
  result,
  onClose,
  onOpenEditor,
  onViewProjects,
}: CompositionResultDialogProps) {
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogAccessibility({
    open: Boolean(result),
    containerRef: dialogRef,
    onClose,
  });

  if (!result) return null;

  const warnings = result.readiness.warnings;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="comp-result-title"
        tabIndex={-1}
        className="w-full max-w-lg max-h-[92vh] flex flex-col rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" aria-hidden="true" />
            <h2 id="comp-result-title" className="font-display text-sm font-semibold text-white truncate">
              {result.reusedExistingProject
                ? "Opened Existing Composed Project"
                : "Editable Timeline Project Composed"}
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white shrink-0"
            aria-label="Close composition result"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-4 sm:p-5 space-y-4 text-xs">
          <div className="rounded-xl border border-zinc-800 bg-[#09090B] p-4 space-y-2">
            <p className="text-sm font-semibold text-white truncate">{result.project.name}</p>
            <p className="font-mono text-[11px] text-zinc-400 tabular-nums break-words">
              {result.project.aspectRatio} · {result.project.resolution} · {result.project.fps}fps ·{" "}
              {result.project.clips.length} clips · {(result.project.subtitles ?? []).length} subtitles
            </p>
            <p className="text-[11px] text-zinc-400 leading-relaxed">
              {result.persistenceMode === "mongodb"
                ? "Project timeline metadata is saved to MongoDB while referencing your existing IndexedDB media files without duplicating blobs."
                : "Project timeline metadata is saved in local browser storage and linked to your IndexedDB media files without duplicating blobs."}
            </p>
            {result.reusedExistingProject && (
              <p className="text-[11px] text-violet-300">
                Matched existing composed project for this exact storyboard configuration. Use Force
                Recompose in Composition Options if you want a separate duplicate sequence.
              </p>
            )}
          </div>

          {warnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 space-y-1 text-[11px] text-amber-200">
              <p className="font-semibold">Notes ({warnings.length})</p>
              {warnings.slice(0, 4).map((w, idx) => (
                <p key={`${w.code}_${idx}`} className="leading-snug break-words">
                  • {w.message}
                </p>
              ))}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white"
            >
              Stay in Storyboard
            </button>
            <button
              type="button"
              onClick={onViewProjects}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-zinc-100 hover:bg-zinc-700"
            >
              <FolderOpen className="h-3.5 w-3.5" />
              <span>View in Projects</span>
            </button>
            <button
              type="button"
              onClick={() => onOpenEditor(result.project.id)}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
            >
              {result.project.clips.length > 0 ? (
                <Film className="h-3.5 w-3.5" />
              ) : (
                <Layers className="h-3.5 w-3.5" />
              )}
              <span>Open in Timeline Editor</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
