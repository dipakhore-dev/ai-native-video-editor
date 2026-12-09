import React, { useMemo, useRef, useState } from "react";
import {
  Upload,
  Search,
  Film,
  Image as ImageIcon,
  Music,
  Trash2,
  Play,
  Plus,
  LayoutGrid,
  List,
  X,
  HardDrive,
  AlertTriangle,
  Tag,
} from "lucide-react";
import { StudioShell } from "../components/layout/StudioShell";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { useStudio } from "../context/StudioContext";
import type { MediaAsset, MediaKind } from "../types/studio";
import { formatBytes, formatTimecode } from "../utils/media";
import { loadAllLocalStoryboardDrafts } from "../utils/storyboard";
import { useDialogAccessibility } from "../utils/useDialogAccessibility";

const QUOTA_WIDTH_STEPS = [
  "w-[2%]",
  "w-[5%]",
  "w-[10%]",
  "w-[15%]",
  "w-[20%]",
  "w-[25%]",
  "w-[30%]",
  "w-[35%]",
  "w-[40%]",
  "w-[45%]",
  "w-[50%]",
  "w-[55%]",
  "w-[60%]",
  "w-[65%]",
  "w-[70%]",
  "w-[75%]",
  "w-[80%]",
  "w-[85%]",
  "w-[90%]",
  "w-[95%]",
  "w-full",
] as const;

function getQuotaWidthClass(percentUsed: number): string {
  const clamped = Math.max(0, Math.min(100, Number.isFinite(percentUsed) ? percentUsed : 0));
  if (clamped <= 2) return QUOTA_WIDTH_STEPS[0];
  const stepIndex = Math.min(QUOTA_WIDTH_STEPS.length - 1, Math.round(clamped / 5));
  return QUOTA_WIDTH_STEPS[stepIndex];
}

function getSourceOriginLabel(asset: MediaAsset): string {
  if (asset.sourceOrigin === "generated_slide") return "Generated Slide";
  if (asset.sourceOrigin === "generated_voiceover") return "Generated Voiceover";
  if (asset.sourceOrigin === "stock") return `Stock (${asset.providerName || "Pexels"})`;
  return "";
}

export function MediaLibraryPage() {
  const {
    mediaAssets,
    projects,
    uploadLocalFiles,
    uploadingMedia,
    idbHydrating,
    storageEstimate,
    mediaError,
    clearMediaError,
    getProjectsUsingAsset,
    removeMediaAsset,
    cleanupUnusedMediaAssets,
    updateMediaAssetDetails,
    addClipToTimeline,
    navigate,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const previewDialogRef = useRef<HTMLDivElement | null>(null);
  const metaDialogRef = useRef<HTMLFormElement | null>(null);
  const [filter, setFilter] = useState<"all" | MediaKind>("all");
  const [search, setSearch] = useState("");
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [dragOver, setDragOver] = useState(false);
  const [previewAsset, setPreviewAsset] = useState<MediaAsset | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "delete_asset"; asset: MediaAsset; usedByNames: string[] }
    | { kind: "clean_unused"; count: number; totalBytes: number }
    | null
  >(null);
  const [deletingAssetId, setDeletingAssetId] = useState<string | null>(null);
  const [cleaningUnused, setCleaningUnused] = useState(false);
  const [cleanupNotice, setCleanupNotice] = useState<string | null>(null);
  const [editingMetaAsset, setEditingMetaAsset] = useState<MediaAsset | null>(null);
  const [metaTagsInput, setMetaTagsInput] = useState("");
  const [metaDescriptionInput, setMetaDescriptionInput] = useState("");
  const [savingMeta, setSavingMeta] = useState(false);

  useDialogAccessibility({
    open: Boolean(previewAsset),
    containerRef: previewDialogRef,
    onClose: () => setPreviewAsset(null),
  });

  useDialogAccessibility({
    open: Boolean(editingMetaAsset),
    containerRef: metaDialogRef,
    onClose: () => {
      if (!savingMeta) setEditingMetaAsset(null);
    },
    disableEscape: savingMeta,
  });

  const openMetaEditor = (asset: MediaAsset) => {
    setEditingMetaAsset(asset);
    setMetaTagsInput((asset.tags ?? []).join(", "));
    setMetaDescriptionInput(asset.description ?? "");
  };

  const handleSaveMeta = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingMetaAsset || savingMeta) return;
    setSavingMeta(true);
    const parsedTags = metaTagsInput
      .split(",")
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 20);
    await updateMediaAssetDetails(editingMetaAsset.id, {
      tags: parsedTags,
      description: metaDescriptionInput.trim(),
    });
    setSavingMeta(false);
    setEditingMetaAsset(null);
  };

  const filteredAssets = useMemo(() => {
    const q = search.trim().toLowerCase();
    return mediaAssets.filter((asset) => {
      const matchesKind = filter === "all" || asset.kind === filter;
      if (!q) return matchesKind;
      const hay = [
        asset.name,
        asset.description || "",
        ...(asset.tags ?? []),
        asset.creatorName || "",
      ]
        .join(" ")
        .toLowerCase();
      return matchesKind && hay.includes(q);
    });
  }, [mediaAssets, filter, search]);

  const { unusedCount, unusedTotalBytes } = useMemo(() => {
    const usedIds = new Set(projects.flatMap((p) => p.clips.map((c) => c.assetId)));
    for (const draft of loadAllLocalStoryboardDrafts()) {
      for (const scene of draft.storyboard.scenes) {
        if (scene.mediaAssignment?.mediaAssetId) {
          usedIds.add(scene.mediaAssignment.mediaAssetId);
        }
        if (scene.voiceover?.mediaAssetId) {
          usedIds.add(scene.voiceover.mediaAssetId);
        }
      }
    }
    const unused = mediaAssets.filter((a) => !usedIds.has(a.id));
    return {
      unusedCount: unused.length,
      unusedTotalBytes: unused.reduce((sum, a) => sum + a.sizeBytes, 0),
    };
  }, [mediaAssets, projects]);

  const totalLibraryBytes = useMemo(
    () => mediaAssets.reduce((sum, a) => sum + a.sizeBytes, 0),
    [mediaAssets]
  );

  const showSkeletons = idbHydrating && mediaAssets.length === 0;
  const hasActiveFilters = filter !== "all" || search.trim().length > 0;

  const handleFiles = async (files: FileList | null) => {
    if (!files || files.length === 0) return;
    setCleanupNotice(null);
    await uploadLocalFiles(files);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setDragOver(false);
    await handleFiles(e.dataTransfer.files);
  };

  const sendToEditor = (asset: MediaAsset) => {
    addClipToTimeline(asset);
    navigate("editor");
  };

  const handleRequestDeleteAsset = (asset: MediaAsset) => {
    if (deletingAssetId || cleaningUnused) return;
    setCleanupNotice(null);
    const usedBy = getProjectsUsingAsset(asset.id);
    setPendingConfirm({
      kind: "delete_asset",
      asset,
      usedByNames: usedBy.map((p) => p.name),
    });
  };

  const handleRequestCleanUnused = () => {
    if (cleaningUnused || deletingAssetId || unusedCount === 0) return;
    setCleanupNotice(null);
    setPendingConfirm({
      kind: "clean_unused",
      count: unusedCount,
      totalBytes: unusedTotalBytes,
    });
  };

  const handleConfirmMediaAction = async () => {
    const action = pendingConfirm;
    if (!action) return;
    setPendingConfirm(null);

    if (action.kind === "delete_asset") {
      if (deletingAssetId) return;
      setDeletingAssetId(action.asset.id);
      try {
        await removeMediaAsset(action.asset.id, action.usedByNames.length > 0);
        setCleanupNotice(`Removed "${action.asset.name}" from local browser storage.`);
      } finally {
        setDeletingAssetId(null);
      }
      return;
    }

    if (cleaningUnused) return;
    setCleaningUnused(true);
    try {
      const removed = await cleanupUnusedMediaAssets();
      setCleanupNotice(
        removed > 0
          ? `Removed ${removed} unused local media file${removed > 1 ? "s" : ""} from browser storage.`
          : "No unused media files found."
      );
    } finally {
      setCleaningUnused(false);
    }
  };

  return (
    <StudioShell
      headerAction={
        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={uploadingMedia}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3.5 sm:px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>{uploadingMedia ? "Inspecting..." : "Upload Local Files"}</span>
        </button>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,image/*,audio/*,.mp3,.wav,.m4a,.mp4,.mov,.webm,.mkv"
        onChange={(e) => {
          void handleFiles(e.target.files);
          e.target.value = "";
        }}
        className="hidden"
      />

      <div className="max-w-7xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Media Library
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Upload, preview, tag, and organize local video, image, and audio clips saved in browser IndexedDB storage.
            </p>
            <p aria-live="polite" className="mt-1.5 text-xs text-zinc-400 tabular-nums">
              {showSkeletons
                ? "Restoring local media library..."
                : mediaAssets.length === 0
                  ? "0 assets in library"
                  : hasActiveFilters
                    ? `Showing ${filteredAssets.length} of ${mediaAssets.length} ${
                        mediaAssets.length === 1 ? "asset" : "assets"
                      }`
                    : `${mediaAssets.length} ${
                        mediaAssets.length === 1 ? "asset" : "assets"
                      } · ${formatBytes(totalLibraryBytes)}`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {unusedCount > 0 && (
              <button
                type="button"
                disabled={cleaningUnused || Boolean(deletingAssetId)}
                onClick={handleRequestCleanUnused}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors disabled:opacity-45 disabled:cursor-not-allowed whitespace-nowrap cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                <span>{cleaningUnused ? "Cleaning..." : `Clean Unused (${unusedCount})`}</span>
              </button>
            )}
            <p className="text-xs font-mono text-zinc-400 tabular-nums">
              {idbHydrating
                ? "Restoring..."
                : `${mediaAssets.length} ${mediaAssets.length === 1 ? "asset" : "assets"} · ${formatBytes(totalLibraryBytes)}`}
            </p>
          </div>
        </div>

        {/* Browser-local IndexedDB Warning & Quota Meter */}
        <div className="rounded-xl border border-amber-500/25 bg-amber-500/5 p-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-start gap-2.5 text-xs text-amber-200/90 min-w-0">
            <AlertTriangle className="h-4 w-4 text-amber-400 shrink-0 mt-0.5" aria-hidden="true" />
            <div className="space-y-1 min-w-0">
              <p className="font-medium text-amber-100">
                Local Browser Media Storage (IndexedDB)
              </p>
              <p className="text-amber-200/80 leading-relaxed">
                Uploaded media files stay inside IndexedDB on this browser and device across refreshes and restarts. Clearing browser site data removes local files, and media files do not sync across separate devices.
              </p>
            </div>
          </div>

          {storageEstimate?.supported && (
            <div className="w-full md:w-auto md:min-w-[220px] shrink-0 space-y-1.5 rounded-lg border border-zinc-800 bg-[#09090B]/80 px-3.5 py-2.5">
              <div className="flex items-center justify-between text-[11px] font-mono text-zinc-300 tabular-nums">
                <span className="inline-flex items-center gap-1.5">
                  <HardDrive className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                  <span>Browser Quota</span>
                </span>
                <span>{storageEstimate.percentUsed}%</span>
              </div>
              <div
                role="progressbar"
                aria-label="Browser storage quota usage"
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={Math.max(0, Math.min(100, storageEstimate.percentUsed))}
                className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden"
              >
                <div
                  className={`h-full rounded-full transition-all ${
                    getQuotaWidthClass(storageEstimate.percentUsed)
                  } ${storageEstimate.percentUsed > 85 ? "bg-rose-500" : "bg-violet-500"}`}
                />
              </div>
              <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                {formatBytes(storageEstimate.usageBytes)} used
                {storageEstimate.quotaBytes > 0 ? ` of ${formatBytes(storageEstimate.quotaBytes)}` : ""}
              </p>
            </div>
          )}
        </div>

        {/* Upload Dropzone */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setDragOver(true);
          }}
          onDragLeave={() => setDragOver(false)}
          onDrop={(e) => void handleDrop(e)}
          className={`rounded-2xl border border-dashed p-6 sm:p-8 text-center transition-colors ${
            dragOver
              ? "border-violet-500 bg-violet-500/10"
              : "border-zinc-800 bg-[#111114]/70 hover:border-zinc-700"
          }`}
        >
          <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 text-violet-400 mb-3">
            <Upload className="h-4 w-4" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-zinc-100">
            Drop local video, image, or audio files here
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            Supports MP4, WebM, MOV, PNG, JPG, MP3, WAV. Files persist locally in IndexedDB with stable asset IDs.
          </p>
          <div className="mt-4">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              disabled={uploadingMedia}
              className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition-colors disabled:opacity-50 cursor-pointer"
            >
              <span>{uploadingMedia ? "Saving to IndexedDB..." : "Browse Computer"}</span>
            </button>
          </div>
        </div>

        {cleanupNotice && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-2.5 text-xs text-emerald-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="min-w-0">{cleanupNotice}</span>
            <button
              type="button"
              onClick={() => setCleanupNotice(null)}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-2.5 rounded-md text-emerald-200 hover:text-white hover:bg-emerald-500/15 transition-colors cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {mediaError && (
          <div
            role="alert"
            className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-2.5 text-xs text-rose-200 flex flex-wrap items-center justify-between gap-2"
          >
            <span className="min-w-0">{mediaError}</span>
            <button
              type="button"
              onClick={clearMediaError}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[32px] px-2.5 rounded-md text-rose-200 hover:text-white hover:bg-rose-500/15 transition-colors cursor-pointer shrink-0"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Filter & Search Bar */}
        <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
          <div
            className="flex flex-wrap items-center gap-1 p-1 rounded-lg bg-[#111114] border border-zinc-800/80 w-full sm:w-auto self-start"
            role="tablist"
            aria-label="Filter media assets by type"
          >
            {(["all", "video", "image", "audio"] as const).map((tab) => (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={filter === tab}
                onClick={() => setFilter(tab)}
                className={`inline-flex items-center justify-center rounded-md px-3 min-h-[44px] sm:min-h-[34px] text-xs font-medium capitalize transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  filter === tab ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                {tab === "all" ? "All Media" : `${tab}s`}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto">
            <div className="relative flex-1 min-w-[200px] sm:w-72 sm:flex-none">
              <Search
                className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search filenames, tags, or descriptions..."
                aria-label="Search media filenames, tags, or descriptions"
                className="w-full rounded-lg border border-zinc-800 bg-[#111114] pl-9 pr-11 min-h-[44px] sm:min-h-[38px] text-xs text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors"
              />
              {search.length > 0 && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-md text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div
              className="inline-flex items-center rounded-lg border border-zinc-800 bg-[#111114] p-0.5 shrink-0"
              role="group"
              aria-label="Media view mode"
            >
              <button
                type="button"
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center justify-center rounded-md min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] transition-colors cursor-pointer ${
                  viewMode === "grid" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-white"
                }`}
                aria-label="Grid view"
                aria-pressed={viewMode === "grid"}
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center justify-center rounded-md min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] transition-colors cursor-pointer ${
                  viewMode === "list" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-white"
                }`}
                aria-label="List view"
                aria-pressed={viewMode === "list"}
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Loading Skeleton, Empty State, or Asset View */}
        {showSkeletons ? (
          <div
            aria-busy="true"
            aria-label="Loading media assets"
            className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4"
          >
            {Array.from({ length: 4 }).map((_, index) => (
              <div
                key={index}
                className="rounded-xl border border-zinc-800/80 bg-[#111114] overflow-hidden"
              >
                <div className="aspect-video w-full bg-zinc-900 animate-pulse" />
                <div className="p-4 space-y-3">
                  <div className="space-y-2">
                    <div className="h-4 w-3/4 rounded bg-zinc-800 animate-pulse" />
                    <div className="h-3 w-1/2 rounded bg-zinc-800/80 animate-pulse" />
                  </div>
                  <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between">
                    <div className="h-4 w-24 rounded bg-zinc-800 animate-pulse" />
                    <div className="h-4 w-16 rounded bg-zinc-800/80 animate-pulse" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredAssets.length === 0 ? (
          <div className="rounded-2xl border border-zinc-800/80 bg-[#111114] p-8 sm:p-12 text-center space-y-4">
            <div className="space-y-1.5">
              <p className="text-sm font-medium text-zinc-100">
                {mediaAssets.length === 0
                  ? "Your media library is empty"
                  : "No assets match the current filter"}
              </p>
              <p className="text-xs text-zinc-400 max-w-md mx-auto">
                {mediaAssets.length === 0
                  ? "Upload local video clips, still frames, or audio tracks to preview, tag, and add them to your timeline."
                  : "Try clearing the search query or switching media categories to see all stored files."}
              </p>
            </div>
            <div className="flex flex-wrap items-center justify-center gap-3">
              {mediaAssets.length === 0 ? (
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  disabled={uploadingMedia}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>{uploadingMedia ? "Inspecting..." : "Upload Local Files"}</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setFilter("all");
                    setSearch("");
                  }}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-700 bg-zinc-900 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-100 hover:bg-zinc-800 transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Clear Filters</span>
                </button>
              )}
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4 gap-4">
            {filteredAssets.map((asset) => {
              const usedBy = getProjectsUsingAsset(asset.id);
              const isDeletingThis = deletingAssetId === asset.id;
              const originLabel = getSourceOriginLabel(asset);

              return (
                <div
                  key={asset.id}
                  className="min-w-0 rounded-xl border border-zinc-800/80 bg-[#111114] hover:border-zinc-700/80 transition-colors overflow-hidden flex flex-col"
                >
                  <button
                    type="button"
                    onClick={() => setPreviewAsset(asset)}
                    aria-label={`Preview ${asset.name}`}
                    className="relative aspect-video bg-zinc-950 w-full group overflow-hidden text-left cursor-pointer"
                  >
                    {asset.thumbnailUrl ? (
                      <img
                        src={asset.thumbnailUrl}
                        alt={asset.name}
                        className="h-full w-full object-cover group-hover:scale-[1.03] transition-transform duration-200"
                      />
                    ) : (
                      <div className="h-full w-full flex flex-col items-center justify-center text-zinc-400 gap-2">
                        {asset.kind === "audio" ? (
                          <Music className="h-7 w-7 text-violet-400" aria-hidden="true" />
                        ) : asset.kind === "image" ? (
                          <ImageIcon className="h-7 w-7 text-violet-400" aria-hidden="true" />
                        ) : (
                          <Film className="h-7 w-7 text-violet-400" aria-hidden="true" />
                        )}
                        <span className="text-[11px] font-mono uppercase">{asset.kind}</span>
                      </div>
                    )}
                    <div className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/20 to-transparent" />
                    <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                      <span className="flex h-10 w-10 items-center justify-center rounded-full bg-black/75 text-white border border-white/15">
                        <Play className="h-4 w-4 ml-0.5" aria-hidden="true" />
                      </span>
                    </div>
                    <div className="absolute bottom-2.5 left-3 right-3 flex items-center justify-between text-[11px] font-mono text-zinc-200 tabular-nums">
                      <span>{asset.kind.toUpperCase()}</span>
                      <span>{formatTimecode(asset.duration)}</span>
                    </div>
                  </button>

                  <div className="p-3.5 sm:p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
                    <div className="min-w-0">
                      <p
                        className="text-sm font-medium text-white truncate"
                        title={asset.name}
                      >
                        {asset.name}
                      </p>
                      <p className="mt-1 text-xs font-mono text-zinc-400 tabular-nums truncate">
                        {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ""}
                        {formatBytes(asset.sizeBytes)}
                        {originLabel ? ` · ${originLabel}` : ""}
                      </p>
                      {(asset.tags?.length || asset.description) && (
                        <p
                          className="mt-1 text-xs text-zinc-400 truncate"
                          title={asset.description || asset.tags?.join(", ")}
                        >
                          {asset.tags?.length ? `Tags: ${asset.tags.join(", ")}` : asset.description}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => sendToEditor(asset)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[34px] text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Add to Timeline</span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        {usedBy.length > 0 && (
                          <span className="text-[11px] font-mono text-zinc-400 tabular-nums pr-1">
                            {usedBy.length} proj
                          </span>
                        )}
                        <button
                          type="button"
                          onClick={() => openMetaEditor(asset)}
                          className="inline-flex items-center justify-center rounded-md min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                          aria-label={`Edit tags for ${asset.name}`}
                          title="Edit tags & description for storyboard matching"
                        >
                          <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis || cleaningUnused}
                          onClick={() => handleRequestDeleteAsset(asset)}
                          className="inline-flex items-center justify-center rounded-md min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          aria-label={`Remove ${asset.name}`}
                          title={
                            usedBy.length > 0
                              ? `Used by ${usedBy.map((p) => p.name).join(", ")}`
                              : "Delete media asset"
                          }
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <>
            {/* Mobile Stacked List View (< md) */}
            <div className="md:hidden space-y-3">
              {filteredAssets.map((asset) => {
                const usedBy = getProjectsUsingAsset(asset.id);
                const isDeletingThis = deletingAssetId === asset.id;
                const originLabel = getSourceOriginLabel(asset);

                return (
                  <div
                    key={asset.id}
                    className="rounded-xl border border-zinc-800/80 bg-[#111114] p-3.5 space-y-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => setPreviewAsset(asset)}
                        aria-label={`Preview ${asset.name}`}
                        className="relative w-28 aspect-video shrink-0 rounded-lg bg-zinc-950 overflow-hidden group cursor-pointer"
                      >
                        {asset.thumbnailUrl ? (
                          <img
                            src={asset.thumbnailUrl}
                            alt={asset.name}
                            className="h-full w-full object-cover"
                          />
                        ) : (
                          <div className="h-full w-full flex items-center justify-center text-zinc-400">
                            {asset.kind === "audio" ? (
                              <Music className="h-5 w-5 text-violet-400" aria-hidden="true" />
                            ) : asset.kind === "image" ? (
                              <ImageIcon className="h-5 w-5 text-violet-400" aria-hidden="true" />
                            ) : (
                              <Film className="h-5 w-5 text-violet-400" aria-hidden="true" />
                            )}
                          </div>
                        )}
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        <button
                          type="button"
                          onClick={() => setPreviewAsset(asset)}
                          aria-label={`Preview ${asset.name}`}
                          className="w-full text-left text-sm font-medium text-white hover:text-violet-300 transition-colors break-all line-clamp-2 cursor-pointer"
                        >
                          {asset.name}
                        </button>
                        <p className="text-xs text-zinc-400 capitalize truncate">
                          {asset.kind}
                          {originLabel ? ` · ${originLabel}` : ""}
                        </p>
                        <p className="text-xs font-mono text-zinc-400 tabular-nums">
                          {asset.width && asset.height ? `${asset.width}×${asset.height} · ` : ""}
                          {formatTimecode(asset.duration)} · {formatBytes(asset.sizeBytes)}
                          {usedBy.length > 0 ? ` · ${usedBy.length} proj` : ""}
                        </p>
                        {(asset.tags?.length || asset.description) && (
                          <p className="text-xs text-zinc-400 truncate">
                            {asset.tags?.length ? `Tags: ${asset.tags.join(", ")}` : asset.description}
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="pt-2 border-t border-zinc-800/80 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => sendToEditor(asset)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>Add to Timeline</span>
                      </button>

                      <div className="flex items-center gap-1 shrink-0">
                        <button
                          type="button"
                          onClick={() => openMetaEditor(asset)}
                          className="inline-flex items-center justify-center rounded-md min-h-[44px] min-w-[44px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                          aria-label={`Edit tags for ${asset.name}`}
                        >
                          <Tag className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isDeletingThis || cleaningUnused}
                          onClick={() => handleRequestDeleteAsset(asset)}
                          className="inline-flex items-center justify-center rounded-md min-h-[44px] min-w-[44px] text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                          aria-label={`Remove ${asset.name}`}
                        >
                          <Trash2 className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>

            {/* Desktop Table List View (md and above) */}
            <div className="hidden md:block rounded-xl border border-zinc-800/80 bg-[#111114] overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="border-b border-zinc-800/80 text-zinc-400">
                  <tr>
                    <th scope="col" className="py-3 px-4 font-medium">
                      Filename
                    </th>
                    <th scope="col" className="py-3 px-4 font-medium">
                      Type
                    </th>
                    <th scope="col" className="py-3 px-4 font-medium">
                      Resolution
                    </th>
                    <th scope="col" className="py-3 px-4 font-medium text-right">
                      Duration
                    </th>
                    <th scope="col" className="py-3 px-4 font-medium text-right">
                      Size
                    </th>
                    <th scope="col" className="py-3 px-4 font-medium text-right">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {filteredAssets.map((asset) => {
                    const usedBy = getProjectsUsingAsset(asset.id);
                    const isDeletingThis = deletingAssetId === asset.id;
                    const originLabel = getSourceOriginLabel(asset);

                    return (
                      <tr key={asset.id} className="hover:bg-zinc-900/50 transition-colors">
                        <td className="py-3 px-4 font-medium text-zinc-100 max-w-[260px] lg:max-w-[340px]">
                          <button
                            type="button"
                            onClick={() => setPreviewAsset(asset)}
                            aria-label={`Preview ${asset.name}`}
                            className="w-full text-left hover:text-violet-300 transition-colors flex items-center gap-2 min-w-0 cursor-pointer"
                          >
                            {asset.kind === "video" && (
                              <Film className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                            )}
                            {asset.kind === "image" && (
                              <ImageIcon className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                            )}
                            {asset.kind === "audio" && (
                              <Music className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                            )}
                            <span className="truncate" title={asset.name}>
                              {asset.name}
                            </span>
                          </button>
                        </td>
                        <td className="py-3 px-4 text-zinc-400 capitalize whitespace-nowrap">
                          {asset.kind}
                          {originLabel ? ` · ${originLabel}` : ""}
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                          {asset.width && asset.height ? `${asset.width}×${asset.height}` : "—"}
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-300 text-right tabular-nums whitespace-nowrap">
                          {formatTimecode(asset.duration)}
                        </td>
                        <td className="py-3 px-4 font-mono text-zinc-400 text-right tabular-nums whitespace-nowrap">
                          {formatBytes(asset.sizeBytes)}
                        </td>
                        <td className="py-3 px-4 text-right whitespace-nowrap">
                          <div className="inline-flex items-center justify-end gap-1.5">
                            {usedBy.length > 0 && (
                              <span className="text-[11px] font-mono text-zinc-400 tabular-nums pr-1">
                                {usedBy.length} proj
                              </span>
                            )}
                            <button
                              type="button"
                              onClick={() => sendToEditor(asset)}
                              className="inline-flex items-center gap-1 rounded-md px-2 py-1.5 text-violet-400 hover:bg-zinc-800 hover:text-violet-300 font-medium transition-colors cursor-pointer"
                            >
                              <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                              <span>Add to Timeline</span>
                            </button>
                            <button
                              type="button"
                              onClick={() => openMetaEditor(asset)}
                              className="inline-flex items-center justify-center rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                              aria-label={`Edit tags for ${asset.name}`}
                              title="Edit tags & description for storyboard matching"
                            >
                              <Tag className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isDeletingThis || cleaningUnused}
                              onClick={() => handleRequestDeleteAsset(asset)}
                              className="inline-flex items-center justify-center rounded-md p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors disabled:opacity-40 disabled:cursor-not-allowed cursor-pointer"
                              aria-label={`Remove ${asset.name}`}
                              title={
                                usedBy.length > 0
                                  ? `Used by ${usedBy.map((p) => p.name).join(", ")}`
                                  : "Delete media asset"
                              }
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
      </div>

      {/* Preview Modal */}
      {previewAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
          <div
            ref={previewDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="media-preview-title"
            tabIndex={-1}
            className="w-full max-w-3xl max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl flex flex-col"
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-zinc-800">
              <div className="min-w-0 flex-1">
                <h2 id="media-preview-title" className="text-sm font-medium text-white truncate">
                  {previewAsset.name}
                </h2>
                <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {previewAsset.width && previewAsset.height
                    ? `${previewAsset.width}×${previewAsset.height} · `
                    : ""}
                  {formatTimecode(previewAsset.duration)} · {formatBytes(previewAsset.sizeBytes)}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="inline-flex items-center justify-center rounded-lg min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 cursor-pointer"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="bg-black flex items-center justify-center min-h-[200px] sm:min-h-[300px] p-3 sm:p-4">
              {previewAsset.kind === "video" && (
                <video
                  src={previewAsset.objectUrl}
                  controls
                  autoPlay
                  className="max-h-[55vh] w-full rounded-lg"
                />
              )}
              {previewAsset.kind === "image" && (
                <img
                  src={previewAsset.objectUrl}
                  alt={previewAsset.name}
                  className="max-h-[55vh] max-w-full object-contain rounded-lg"
                />
              )}
              {previewAsset.kind === "audio" && (
                <div className="w-full max-w-md py-8 sm:py-10 space-y-4 text-center">
                  <Music className="h-10 w-10 text-violet-400 mx-auto" aria-hidden="true" />
                  <audio src={previewAsset.objectUrl} controls autoPlay className="w-full" />
                </div>
              )}
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setPreviewAsset(null)}
                className="inline-flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
              >
                Close
              </button>
              <button
                type="button"
                onClick={() => {
                  const target = previewAsset;
                  setPreviewAsset(null);
                  sendToEditor(target);
                }}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Add to Timeline</span>
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Tags & Description Metadata Modal */}
      {editingMetaAsset && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
          <form
            ref={metaDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="media-meta-title"
            tabIndex={-1}
            onSubmit={handleSaveMeta}
            className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl"
          >
            <div className="flex items-center justify-between gap-3 px-4 sm:px-5 py-3.5 border-b border-zinc-800">
              <div className="min-w-0 flex-1">
                <h2 id="media-meta-title" className="text-sm font-semibold text-white truncate">
                  Media Tags &amp; Description
                </h2>
                <p className="text-[11px] text-zinc-400 truncate">{editingMetaAsset.name}</p>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!savingMeta) setEditingMetaAsset(null);
                }}
                className="inline-flex items-center justify-center rounded-lg min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 cursor-pointer"
                aria-label="Close metadata editor"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>

            <div className="p-4 sm:p-5 space-y-4">
              <div>
                <label
                  htmlFor="media-meta-tags"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Keywords / Tags (comma-separated)
                </label>
                <input
                  id="media-meta-tags"
                  type="text"
                  maxLength={320}
                  value={metaTagsInput}
                  onChange={(e) => setMetaTagsInput(e.target.value)}
                  placeholder="e.g. sunrise, forest, studying, focus"
                  className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 min-h-[44px] sm:min-h-[38px] text-xs text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors"
                />
                <p className="mt-1.5 text-[11px] text-zinc-400">
                  Used by deterministic storyboard auto-matching alongside filenames.
                </p>
              </div>

              <div>
                <label
                  htmlFor="media-meta-description"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Description (optional)
                </label>
                <textarea
                  id="media-meta-description"
                  rows={3}
                  maxLength={400}
                  value={metaDescriptionInput}
                  onChange={(e) => setMetaDescriptionInput(e.target.value)}
                  placeholder="Describe what appears in this file for easier search and scene matching..."
                  className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-xs text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors resize-none"
                />
              </div>
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-end gap-2.5">
              <button
                type="button"
                disabled={savingMeta}
                onClick={() => setEditingMetaAsset(null)}
                className="inline-flex items-center justify-center rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                disabled={savingMeta}
                className="inline-flex items-center justify-center rounded-lg bg-violet-600 hover:bg-violet-500 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                {savingMeta ? "Saving..." : "Save Metadata"}
              </button>
            </div>
          </form>
        </div>
      )}

      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={
          pendingConfirm?.kind === "clean_unused"
            ? "Clean Unused Media Files"
            : pendingConfirm?.kind === "delete_asset" && pendingConfirm.usedByNames.length > 0
              ? "Delete Media Asset In Use"
              : "Delete Media Asset"
        }
        description={
          pendingConfirm?.kind === "clean_unused"
            ? `Permanently delete ${pendingConfirm.count} unused local media file${pendingConfirm.count > 1 ? "s" : ""} (${formatBytes(pendingConfirm.totalBytes)}) from browser IndexedDB storage? Assets referenced by saved projects or storyboard drafts will be kept.`
            : pendingConfirm?.kind === "delete_asset"
              ? pendingConfirm.usedByNames.length > 0
                ? `"${pendingConfirm.asset.name}" is currently used in: ${pendingConfirm.usedByNames.join(", ")}. Deleting it will permanently remove the local file from IndexedDB and require re-linking those timeline clips.`
                : `Permanently delete "${pendingConfirm.asset.name}" (${formatBytes(pendingConfirm.asset.sizeBytes)}) from browser IndexedDB storage and your media registry? This action cannot be undone.`
              : ""
        }
        confirmLabel={
          pendingConfirm?.kind === "clean_unused"
            ? "Clean Unused Files"
            : pendingConfirm?.kind === "delete_asset" && pendingConfirm.usedByNames.length > 0
              ? "Delete Anyway"
              : "Delete Asset"
        }
        onConfirm={() => void handleConfirmMediaAction()}
        onCancel={() => setPendingConfirm(null)}
      />
    </StudioShell>
  );
}
