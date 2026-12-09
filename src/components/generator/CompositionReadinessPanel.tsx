import React from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  HardDrive,
  Info,
} from "lucide-react";
import type { StoryboardCompositionReadiness } from "../../types/studio";

interface CompositionReadinessPanelProps {
  readiness: StoryboardCompositionReadiness;
  onJumpToScene?: (sceneId: string) => void;
}

export function CompositionReadinessPanel({
  readiness,
  onJumpToScene,
}: CompositionReadinessPanelProps) {
  return (
    <div className="rounded-lg border border-zinc-800/90 bg-[#111114] p-3.5 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          {!readiness.storageReady ? (
            <HardDrive className="h-4 w-4 text-amber-400 shrink-0" />
          ) : readiness.ready ? (
            <CheckCircle2 className="h-4 w-4 text-emerald-400 shrink-0" />
          ) : (
            <AlertCircle className="h-4 w-4 text-rose-400 shrink-0" />
          )}
          <span className="text-xs font-semibold text-white">
            {!readiness.storageReady
              ? "Waiting for Browser IndexedDB Hydration..."
              : readiness.ready
                ? "Ready for Timeline Composition"
                : `${readiness.blockingErrors.length} Blocking Issue(s) Must Be Resolved`}
          </span>
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] font-mono text-zinc-400 tabular-nums">
          <span>V1: {readiness.estimatedV1ClipCount}/{readiness.totalScenes}</span>
          <span>A1: {readiness.estimatedA1ClipCount}</span>
          <span>T1: {readiness.estimatedT1ClipCount}</span>
          <span>Subtitles: {readiness.estimatedSubtitleCount}</span>
          <span>Est. Duration: {readiness.estimatedDurationSec.toFixed(1)}s</span>
        </div>
      </div>

      {readiness.blockingErrors.length > 0 && (
        <div
          role="region"
          aria-label="Composition blocking errors"
          className="space-y-2 border-t border-zinc-800/80 pt-2.5"
        >
          {readiness.blockingErrors.map((issue, idx) => (
            <div
              key={`${issue.code}_${issue.sceneId || idx}`}
              className="rounded-md border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="space-y-0.5 min-w-0 break-words">
                <p className="font-medium leading-snug">{issue.message}</p>
                {issue.remediation && (
                  <p className="text-[11px] text-rose-200/80 leading-snug">
                    {issue.remediation}
                  </p>
                )}
              </div>
              {issue.sceneId && onJumpToScene && (
                <button
                  type="button"
                  onClick={() => onJumpToScene(issue.sceneId!)}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[32px] rounded border border-rose-400/40 bg-rose-500/20 px-2.5 py-1 text-[11px] font-medium text-white hover:bg-rose-500/30 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <span>
                    Jump to Scene {typeof issue.sceneIndex === "number" ? issue.sceneIndex + 1 : ""}
                  </span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {readiness.warnings.length > 0 && (
        <div
          role="region"
          aria-label="Composition warnings"
          className="space-y-1.5 border-t border-zinc-800/80 pt-2.5"
        >
          {readiness.warnings.map((warn, idx) => (
            <div
              key={`${warn.code}_${warn.sceneId || idx}`}
              className="rounded-md border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-[11px] text-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2"
            >
              <div className="flex items-start gap-2 min-w-0">
                <AlertTriangle className="h-3.5 w-3.5 text-amber-400 shrink-0 mt-0.5" />
                <div className="space-y-0.5 min-w-0 break-words">
                  <p className="leading-snug">{warn.message}</p>
                  {warn.remediation && (
                    <p className="text-amber-200/80 leading-snug">{warn.remediation}</p>
                  )}
                </div>
              </div>
              {warn.sceneId && onJumpToScene && (
                <button
                  type="button"
                  onClick={() => onJumpToScene(warn.sceneId!)}
                  className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[32px] rounded border border-amber-400/30 bg-black/25 px-2.5 py-1 text-[11px] text-amber-100 hover:bg-black/40 whitespace-nowrap shrink-0 self-start sm:self-center"
                >
                  <span>Scene {typeof warn.sceneIndex === "number" ? warn.sceneIndex + 1 : ""}</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              )}
            </div>
          ))}
        </div>
      )}

      {readiness.infoNotes.length > 0 && (
        <div className="space-y-1 border-t border-zinc-800/80 pt-2">
          {readiness.infoNotes.map((note, idx) => (
            <div
              key={`${note.code}_${note.sceneId || idx}`}
              className="flex items-start gap-2 text-[11px] text-zinc-400 min-w-0"
            >
              <Info className="h-3.5 w-3.5 text-violet-400 shrink-0 mt-0.5" />
              <span className="leading-snug break-words">{note.message}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
