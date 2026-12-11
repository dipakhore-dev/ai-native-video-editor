import { useEffect, useRef, useState } from "react";
import {
  Download,
  FileJson,
  Film,
  AlertTriangle,
  CheckCircle2,
  XCircle,
  RotateCcw,
  Trash2,
  Ban,
  Play,
  X,
  HardDrive,
} from "lucide-react";
import { StudioShell } from "../components/layout/StudioShell";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { useStudio } from "../context/StudioContext";
import type { ExportAttempt, ExportProfileId } from "../types/studio";
import { formatBytes, formatTimecode } from "../utils/media";
import {
  canRetryExportAttempt,
  getExportFileBlob,
  listAvailableExportFileIds,
} from "../utils/exportHistoryStorage";
import { useDialogAccessibility } from "../utils/useDialogAccessibility";

const PROFILE_LABELS: Record<ExportProfileId, string> = {
  fast_preview: "Fast Preview",
  balanced: "Balanced",
  high_quality: "High Quality",
};

function formatRenderDuration(ms?: number): string {
  if (ms === undefined || !Number.isFinite(ms) || ms <= 0) return "—";
  if (ms < 1000) return "<1s";
  const totalSec = Math.round(ms / 1000);
  if (totalSec < 60) return `${totalSec}s`;
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${mins}m ${String(secs).padStart(2, "0")}s`;
}

export function ExportsPage() {
  const {
    exportAttempts,
    exportStorageScope,
    deleteExportAttempt,
    retryFailedExport,
    navigate,
  } = useStudio();

  const [availableIds, setAvailableIds] = useState<Set<string>>(() => new Set());
  const [downloadingId, setDownloadingId] = useState<string | null>(null);
  const [loadingPreviewId, setLoadingPreviewId] = useState<string | null>(null);
  const [previewModal, setPreviewModal] = useState<{
    attempt: ExportAttempt;
    objectUrl: string;
    error: string | null;
  } | null>(null);
  const [downloadError, setDownloadError] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<ExportAttempt | null>(null);
  const previewDialogRef = useRef<HTMLDivElement | null>(null);

  useDialogAccessibility({
    open: Boolean(previewModal),
    containerRef: previewDialogRef,
    onClose: () => setPreviewModal(null),
  });

  useEffect(() => {
    setPreviewModal(null);
    setPendingDelete(null);
    setDownloadError(null);
  }, [exportStorageScope]);

  useEffect(() => {
    let active = true;
    const ids = exportAttempts.map((a) => a.id);
    if (ids.length === 0 || !exportStorageScope) {
      setAvailableIds(new Set());
      return;
    }
    void listAvailableExportFileIds(ids, { scopeKey: exportStorageScope }).then((found) => {
      if (active) {
        setAvailableIds(found);
      }
    });
    return () => {
      active = false;
    };
  }, [exportAttempts, exportStorageScope]);

  useEffect(() => {
    const url = previewModal?.objectUrl;
    return () => {
      if (url) {
        URL.revokeObjectURL(url);
      }
    };
  }, [previewModal?.objectUrl]);

  const openMp4Preview = async (attempt: ExportAttempt) => {
    if (loadingPreviewId || !exportStorageScope) return;
    setDownloadError(null);
    setLoadingPreviewId(attempt.id);
    try {
      const blob = await getExportFileBlob(attempt.id, { scopeKey: exportStorageScope });
      if (!blob || blob.size === 0) {
        setAvailableIds((prev) => {
          const next = new Set(prev);
          next.delete(attempt.id);
          return next;
        });
        setDownloadError(
          `The exported MP4 for "${attempt.projectName}" is no longer available in local browser storage.`
        );
        return;
      }
      const objectUrl = URL.createObjectURL(blob);
      setPreviewModal({ attempt, objectUrl, error: null });
    } finally {
      setLoadingPreviewId(null);
    }
  };

  const downloadMp4 = async (attempt: ExportAttempt) => {
    if (downloadingId || !exportStorageScope) return;
    setDownloadError(null);
    setDownloadingId(attempt.id);
    try {
      const blob = await getExportFileBlob(attempt.id, { scopeKey: exportStorageScope });
      if (!blob || blob.size === 0) {
        setAvailableIds((prev) => {
          const next = new Set(prev);
          next.delete(attempt.id);
          return next;
        });
        setDownloadError(
          `The exported MP4 for "${attempt.projectName}" is no longer available in local browser storage.`
        );
        return;
      }

      const url = URL.createObjectURL(blob);
      const filename =
        attempt.outputFilename ||
        `${attempt.projectName.toLowerCase().replace(/\s+/g, "-") || "export"}.mp4`;
      const a = document.createElement("a");
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.setTimeout(() => URL.revokeObjectURL(url), 1000);
    } finally {
      setDownloadingId(null);
    }
  };

  const downloadSnapshot = (filename: string, json: string) => {
    const blob = new Blob([json], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const renderStatusBadge = (item: ExportAttempt) => {
    if (item.status === "completed") {
      return (
        <div className="inline-flex items-center gap-1.5 text-emerald-400 font-medium">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{item.validated ? "Completed · Verified MP4" : "Completed"}</span>
        </div>
      );
    }
    if (item.status === "failed") {
      return (
        <div className="inline-flex items-center gap-1.5 text-rose-400 font-medium">
          <XCircle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Failed</span>
        </div>
      );
    }
    if (item.status === "cancelled") {
      return (
        <div className="inline-flex items-center gap-1.5 text-zinc-300 font-medium">
          <Ban className="h-3.5 w-3.5 shrink-0 text-zinc-400" aria-hidden="true" />
          <span>Cancelled</span>
        </div>
      );
    }
    return (
      <div className="inline-flex items-center gap-1.5 text-amber-400 font-medium">
        <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
        <span>Worker Unavailable</span>
      </div>
    );
  };

  return (
    <StudioShell
      headerAction={
        <button
          type="button"
          onClick={() => navigate("editor")}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 sm:px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Film className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
          <span>Back to Editor</span>
        </button>
      }
    >
      <div className="max-w-7xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Export History
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Track MP4 renders, inspect export profiles and durations, retry failed jobs, and download available local MP4 files.
            </p>
            <p aria-live="polite" className="mt-1.5 text-xs text-zinc-400 tabular-nums">
              {exportAttempts.length === 0
                ? "0 export records in history"
                : `${exportAttempts.length} ${
                    exportAttempts.length === 1 ? "export record" : "export records"
                  } in history`}
            </p>
          </div>
        </div>

        {downloadError && (
          <div
            role="alert"
            className="rounded-xl border border-amber-500/30 bg-amber-500/10 px-4 py-2.5 text-xs text-amber-200 flex flex-wrap items-center justify-between gap-2.5"
          >
            <span className="min-w-0 flex-1 break-words leading-relaxed">{downloadError}</span>
            <button
              type="button"
              onClick={() => setDownloadError(null)}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] px-3 rounded-md text-amber-200 hover:text-white hover:bg-amber-500/15 text-xs font-medium transition-colors cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {exportAttempts.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#111114]/70 p-6 sm:p-12 text-center">
            <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 text-violet-400 mb-4">
              <Download className="h-5 w-5" aria-hidden="true" />
            </div>
            <h2 className="text-base font-medium text-white">No export jobs submitted yet</h2>
            <p className="mt-1.5 text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              Open a sequence in the Video Editor and click Export Video to render an MP4 or download a timeline specification.
            </p>
            <div className="mt-5">
              <button
                type="button"
                onClick={() => navigate("editor")}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Film className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Open Video Editor</span>
              </button>
            </div>
          </div>
        ) : (
          <>
            {/* Mobile Stacked Export Cards (< md) */}
            <div className="md:hidden space-y-3">
              {exportAttempts.map((item) => {
                const hasActualBlob = item.status === "completed" && availableIds.has(item.id);
                const canRetry = canRetryExportAttempt(item);
                const hasSnapshot =
                  typeof item.timelineSnapshotJson === "string" &&
                  item.timelineSnapshotJson.trim().length > 2;
                const profileLabel = item.exportProfile
                  ? PROFILE_LABELS[item.exportProfile]
                  : "Standard";

                return (
                  <article
                    key={item.id}
                    className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-3"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-2 min-w-0">
                      <div className="min-w-0 flex-1">
                        <h2 className="text-sm font-medium text-white break-words">
                          {item.projectName}
                        </h2>
                        <p className="text-xs text-zinc-400 mt-0.5 tabular-nums">
                          {new Date(item.requestedAt).toLocaleString()}
                        </p>
                      </div>
                      <div className="text-xs shrink-0">{renderStatusBadge(item)}</div>
                    </div>

                    {(item.message || (item.status === "completed" && !hasActualBlob)) && (
                      <div className="space-y-1 text-xs">
                        {item.message && (
                          <p className="text-zinc-400 break-words leading-relaxed">
                            {item.message}
                          </p>
                        )}
                        {item.status === "completed" && !hasActualBlob && (
                          <p className="text-zinc-400">MP4 unavailable locally</p>
                        )}
                      </div>
                    )}

                    <div className="pt-2.5 border-t border-zinc-800/80 grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                      <div className="col-span-2 min-w-0">
                        <p className="text-zinc-400">Profile &amp; Output</p>
                        <p className="mt-0.5 font-mono text-zinc-200 tabular-nums break-words">
                          {profileLabel} · {item.resolution} · {item.fps}fps
                        </p>
                        <p className="mt-0.5 font-mono text-[11px] text-zinc-400 tabular-nums break-words">
                          {item.format.toUpperCase()}
                          {item.encoderUsed ? ` · ${item.encoderUsed}` : ""}
                          {item.aspectRatio ? ` · ${item.aspectRatio}` : ""}
                          {item.outputDimensions ? ` · ${item.outputDimensions}` : ""}
                        </p>
                      </div>

                      <div>
                        <p className="text-zinc-400">Size</p>
                        <p className="mt-0.5 font-mono text-zinc-200 tabular-nums">
                          {item.outputSizeBytes && item.outputSizeBytes > 0
                            ? formatBytes(item.outputSizeBytes)
                            : "—"}
                        </p>
                      </div>

                      <div>
                        <p className="text-zinc-400">Durations</p>
                        <p className="mt-0.5 font-mono text-zinc-200 tabular-nums">
                          {formatRenderDuration(item.exportDurationMs)} · Seq{" "}
                          {formatTimecode(item.outputDurationSeconds ?? item.totalDuration)}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-zinc-800/80 flex flex-wrap items-center gap-2">
                      {hasActualBlob && (
                        <>
                          <button
                            type="button"
                            disabled={loadingPreviewId === item.id}
                            onClick={() => void openMp4Preview(item)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-3 min-h-[44px] text-xs font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap flex-1 cursor-pointer"
                            title="Play exported MP4 in browser"
                          >
                            <Play className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                            <span>{loadingPreviewId === item.id ? "Loading..." : "Play"}</span>
                          </button>
                          <button
                            type="button"
                            disabled={downloadingId === item.id}
                            onClick={() => void downloadMp4(item)}
                            className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 min-h-[44px] text-xs font-medium text-white disabled:opacity-50 transition-colors whitespace-nowrap flex-1 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{downloadingId === item.id ? "Saving..." : "Download MP4"}</span>
                          </button>
                        </>
                      )}

                      {canRetry && (
                        <button
                          type="button"
                          onClick={() => {
                            setDownloadError(null);
                            const ok = retryFailedExport(item);
                            if (!ok) {
                              setDownloadError(
                                `Cannot retry "${item.projectName}" because its project sequence is no longer in the workspace.`
                              );
                            }
                          }}
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 min-h-[44px] text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition-colors whitespace-nowrap flex-1 cursor-pointer"
                        >
                          <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>Retry</span>
                        </button>
                      )}

                      {hasSnapshot && (
                        <button
                          type="button"
                          onClick={() =>
                            downloadSnapshot(
                              `${item.projectName.toLowerCase().replace(/\s+/g, "-")}-timeline.json`,
                              item.timelineSnapshotJson
                            )
                          }
                          className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 min-h-[44px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
                          title="Download timeline render specification JSON"
                        >
                          <FileJson className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                          <span>JSON</span>
                        </button>
                      )}

                      <button
                        type="button"
                        onClick={() => setPendingDelete(item)}
                        className="inline-flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 min-h-[44px] min-w-[44px] text-zinc-300 hover:bg-zinc-800 hover:text-rose-400 transition-colors cursor-pointer shrink-0 ml-auto"
                        aria-label={`Delete export record for ${item.projectName}`}
                        title="Delete export history entry"
                      >
                        <Trash2 className="h-4 w-4" aria-hidden="true" />
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop Table (md and above) */}
            <div className="hidden md:block rounded-xl border border-zinc-800/80 bg-[#111114] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800/80 text-zinc-400">
                  <tr>
                    <th scope="col" className="py-3.5 px-5 font-medium">
                      Project &amp; Date
                    </th>
                    <th scope="col" className="py-3.5 px-4 font-medium">
                      Profile &amp; Output
                    </th>
                    <th scope="col" className="py-3.5 px-4 font-medium text-right">
                      Size
                    </th>
                    <th scope="col" className="py-3.5 px-4 font-medium text-right">
                      Durations
                    </th>
                    <th scope="col" className="py-3.5 px-4 font-medium">
                      Status
                    </th>
                    <th scope="col" className="py-3.5 px-5 font-medium text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {exportAttempts.map((item) => {
                    const hasActualBlob = item.status === "completed" && availableIds.has(item.id);
                    const canRetry = canRetryExportAttempt(item);
                    const hasSnapshot =
                      typeof item.timelineSnapshotJson === "string" &&
                      item.timelineSnapshotJson.trim().length > 2;
                    const profileLabel = item.exportProfile
                      ? PROFILE_LABELS[item.exportProfile]
                      : "Standard";

                    return (
                      <tr key={item.id} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="py-3.5 px-5 max-w-[220px]">
                          <p className="font-medium text-white truncate" title={item.projectName}>
                            {item.projectName}
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5 tabular-nums">
                            {new Date(item.requestedAt).toLocaleString()}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 font-mono text-zinc-300 tabular-nums">
                          <p className="text-zinc-200">
                            {profileLabel} · {item.resolution} · {item.fps}fps
                          </p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            {item.format.toUpperCase()}
                            {item.encoderUsed ? ` · ${item.encoderUsed}` : ""}
                            {item.aspectRatio ? ` · ${item.aspectRatio}` : ""}
                            {item.outputDimensions ? ` · ${item.outputDimensions}` : ""}
                          </p>
                        </td>

                        <td className="py-3.5 px-4 font-mono text-zinc-300 text-right tabular-nums whitespace-nowrap">
                          {item.outputSizeBytes && item.outputSizeBytes > 0
                            ? formatBytes(item.outputSizeBytes)
                            : "—"}
                        </td>

                        <td className="py-3.5 px-4 font-mono text-zinc-300 text-right tabular-nums whitespace-nowrap">
                          <p>{formatRenderDuration(item.exportDurationMs)}</p>
                          <p className="text-[11px] text-zinc-400 mt-0.5">
                            Seq {formatTimecode(item.outputDurationSeconds ?? item.totalDuration)}
                          </p>
                        </td>

                        <td className="py-3.5 px-4">
                          {renderStatusBadge(item)}
                          <p className="text-[11px] text-zinc-400 mt-0.5 max-w-xs break-words">
                            {item.message}
                          </p>
                          {item.status === "completed" && !hasActualBlob && (
                            <p className="text-[11px] text-zinc-400 mt-0.5">
                              MP4 unavailable locally
                            </p>
                          )}
                        </td>

                        <td className="py-3.5 px-5 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-2">
                            {hasActualBlob && (
                              <>
                                <button
                                  type="button"
                                  disabled={loadingPreviewId === item.id}
                                  onClick={() => void openMp4Preview(item)}
                                  className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-700 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-100 hover:bg-zinc-800 disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                                  title="Play exported MP4 in browser"
                                >
                                  <Play className="h-3.5 w-3.5 text-emerald-400 shrink-0" aria-hidden="true" />
                                  <span>{loadingPreviewId === item.id ? "Loading..." : "Play"}</span>
                                </button>
                                <button
                                  type="button"
                                  disabled={downloadingId === item.id}
                                  onClick={() => void downloadMp4(item)}
                                  className="inline-flex items-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 py-1.5 text-xs font-medium text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
                                >
                                  <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                  <span>{downloadingId === item.id ? "Saving..." : "Download MP4"}</span>
                                </button>
                              </>
                            )}

                            {canRetry && (
                              <button
                                type="button"
                                onClick={() => {
                                  setDownloadError(null);
                                  const ok = retryFailedExport(item);
                                  if (!ok) {
                                    setDownloadError(
                                      `Cannot retry "${item.projectName}" because its project sequence is no longer in the workspace.`
                                    );
                                  }
                                }}
                                className="inline-flex items-center gap-1.5 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-1.5 text-xs font-medium text-amber-200 hover:bg-amber-500/20 transition-colors whitespace-nowrap cursor-pointer"
                              >
                                <RotateCcw className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                                <span>Retry</span>
                              </button>
                            )}

                            {hasSnapshot && (
                              <button
                                type="button"
                                onClick={() =>
                                  downloadSnapshot(
                                    `${item.projectName.toLowerCase().replace(/\s+/g, "-")}-timeline.json`,
                                    item.timelineSnapshotJson
                                  )
                                }
                                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-2.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors whitespace-nowrap cursor-pointer"
                                title="Download timeline render specification JSON"
                              >
                                <FileJson className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                                <span>JSON</span>
                              </button>
                            )}

                            <button
                              type="button"
                              onClick={() => setPendingDelete(item)}
                              className="inline-flex items-center justify-center rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors cursor-pointer"
                              aria-label={`Delete export record for ${item.projectName}`}
                              title="Delete export history entry"
                            >
                              <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </>
        )}

        <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 flex items-start gap-3">
          <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-violet-500/10 text-violet-400 border border-violet-500/20">
            <HardDrive className="h-4 w-4" aria-hidden="true" />
          </div>
          <div className="space-y-1 min-w-0">
            <h2 className="text-sm font-medium text-zinc-100">
              Local MP4 Cache &amp; Export History
            </h2>
            <p className="text-xs leading-relaxed text-zinc-400">
              Recently exported MP4 files are cached locally in browser IndexedDB (up to 5 files / 150 MB) for direct playback and re-download. When signed in, export history metadata syncs across sessions.
            </p>
          </div>
        </div>
      </div>

      {previewModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
          <div
            ref={previewDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="export-preview-title"
            tabIndex={-1}
            className="w-full max-w-2xl max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#111114] p-4 sm:p-5 shadow-2xl space-y-4"
          >
            <div className="flex items-center justify-between gap-3 border-b border-zinc-800 pb-3">
              <div className="min-w-0 flex-1">
                <h2 id="export-preview-title" className="text-sm font-semibold text-white truncate">
                  {previewModal.attempt.outputFilename || `${previewModal.attempt.projectName}.mp4`}
                </h2>
                <p className="text-[11px] text-zinc-400 font-mono tabular-nums mt-0.5">
                  {previewModal.attempt.resolution} · {previewModal.attempt.fps}fps
                  {previewModal.attempt.outputSizeBytes
                    ? ` · ${formatBytes(previewModal.attempt.outputSizeBytes)}`
                    : ""}
                  {previewModal.attempt.encoderUsed ? ` · ${previewModal.attempt.encoderUsed}` : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="inline-flex items-center justify-center rounded-lg min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 cursor-pointer"
                aria-label="Close MP4 preview"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <video
              key={previewModal.objectUrl}
              src={previewModal.objectUrl}
              controls
              autoPlay
              playsInline
              preload="metadata"
              onError={() =>
                setPreviewModal((prev) =>
                  prev
                    ? {
                        ...prev,
                        error:
                          "Browser preview could not decode this MP4 inline. Download the MP4 file to play it locally in VLC or Windows Media Player.",
                      }
                    : null
                )
              }
              className="w-full max-h-[55vh] sm:max-h-[65vh] rounded-xl border border-zinc-800 bg-black object-contain"
            />

            {previewModal.error && (
              <p role="alert" className="text-xs text-amber-300 break-words">
                {previewModal.error}
              </p>
            )}

            <div className="flex flex-wrap items-center justify-end gap-2.5 pt-1">
              <button
                type="button"
                onClick={() => void downloadMp4(previewModal.attempt)}
                disabled={downloadingId === previewModal.attempt.id}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white disabled:opacity-50 transition-colors cursor-pointer"
              >
                <Download className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>
                  {downloadingId === previewModal.attempt.id ? "Saving..." : "Download MP4"}
                </span>
              </button>
              <button
                type="button"
                onClick={() => setPreviewModal(null)}
                className="inline-flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 transition-colors cursor-pointer"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Export Entry"
        description={
          pendingDelete
            ? `Remove the export record for "${pendingDelete.projectName}"? This removes the history entry and any locally cached MP4 file for this export.`
            : ""
        }
        confirmLabel="Delete Entry"
        cancelLabel="Keep Entry"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            if (previewModal?.attempt.id === pendingDelete.id) {
              setPreviewModal(null);
            }
            deleteExportAttempt(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </StudioShell>
  );
}
