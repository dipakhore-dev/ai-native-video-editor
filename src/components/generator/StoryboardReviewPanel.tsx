import React, { useMemo, useRef, useState } from "react";
import {
  AlertCircle,
  AlertTriangle,
  ArrowDown,
  ArrowUp,
  Check,
  Clock,
  ExternalLink,
  Eye,
  Film,
  FolderOpen,
  Image as ImageIcon,
  Plus,
  RefreshCw,
  Save,
  Search,
  Trash2,
  Type,
  Upload,
  X,
} from "lucide-react";
import type { StockSearchItemDto } from "../../services/api";
import type {
  AspectRatioHandlingMode,
  CaptionGenerationMode,
  CaptionsStatusInfo,
  EffectPreset,
  ExportAttempt,
  GeneratedSlideConfig,
  MediaAsset,
  Project,
  StoryboardCameraMotion,
  StoryboardCaptionSegment,
  StoryboardCompositionOptions,
  StoryboardMediaType,
  StoryboardScene,
  StoryboardVoiceoverSettings,
  TransitionType,
  TtsStatusInfo,
  TtsVoiceOption,
  VideoStoryboard,
} from "../../types/studio";
import {
  buildDefaultCompositionOptions,
  evaluateStoryboardCompositionReadiness,
} from "../../utils/compositionValidation";
import { EFFECT_PRESETS, TRANSITION_OPTIONS } from "../../utils/effects";
import { formatTimecode } from "../../utils/media";
import {
  buildCaptionsFromScenes,
  buildNarrationFromScenes,
  CAMERA_MOTION_OPTIONS,
  CAPTION_PREFERENCE_OPTIONS,
  createBlankStoryboardScene,
  fitSceneDurationsToTarget,
  MAX_STORYBOARD_SCENES,
  recalculateStoryboardTiming,
  reorderStoryboardScenes,
  STORYBOARD_MEDIA_TYPE_OPTIONS,
  validateStoryboardInvariants,
  VOICEOVER_PREFERENCE_OPTIONS,
} from "../../utils/storyboard";
import {
  computeStoryboardCaptionsSummary,
  evaluateSceneCaptionsReadiness,
  getDefaultCaptionSettings,
} from "../../utils/storyboardCaptions";
import {
  clampVideoSourceStartTime,
  computeStoryboardMediaSummary,
  evaluateSceneMediaReadiness,
} from "../../utils/storyboardMedia";
import {
  computeStoryboardVoiceoverSummary,
  evaluateSceneVoiceoverReadiness,
  normalizeTtsLanguage,
} from "../../utils/storyboardVoiceover";
import { deriveWorkflowStageSummary } from "../../utils/workflowStatus";
import { useDialogAccessibility } from "../../utils/useDialogAccessibility";
import { ConfirmDialog } from "../common/ConfirmDialog";
import { MediaPickerModal } from "./MediaPickerModal";
import { SceneCaptionCard } from "./SceneCaptionCard";
import { SceneVoiceoverCard } from "./SceneVoiceoverCard";
import { SlideGeneratorModal } from "./SlideGeneratorModal";
import { StoryboardCaptionPrepSection } from "./StoryboardCaptionPrepSection";
import { StoryboardCompositionSection } from "./StoryboardCompositionSection";
import { StoryboardMediaPrepSection } from "./StoryboardMediaPrepSection";
import { StoryboardVoiceoverPrepSection } from "./StoryboardVoiceoverPrepSection";

interface StoryboardReviewPanelProps {
  storyboard: VideoStoryboard;
  onChange: (next: VideoStoryboard) => void;
  onSaveDraft: () => Promise<void> | void;
  onRegenerate: () => void;
  savingDraft: boolean;
  saveStatusMessage: string | null;
  saveError: string | null;
  regenerating: boolean;
  isAuthenticated: boolean;
  mediaAssets?: MediaAsset[];
  idbHydrating?: boolean;
  mediaPrepActive?: boolean;
  mediaPrepStatusMessage?: string | null;
  onAutoMatchMedia?: (options: { overwriteManual: boolean }) => void;
  onUploadBatchMedia?: (files: FileList) => Promise<void> | void;
  onUploadSceneFile?: (files: FileList, sceneId: string) => Promise<void> | void;
  onSelectLibraryAsset?: (asset: MediaAsset, sceneId: string) => void;
  onImportStockResult?: (
    item: StockSearchItemDto,
    sceneId: string,
    signal: AbortSignal
  ) => Promise<{ ok: boolean; error?: string }>;
  onGenerateAndAssignSlide?: (result: {
    file: File;
    config: GeneratedSlideConfig;
    sceneId: string;
  }) => Promise<void> | void;
  onRelinkMissingSceneMedia?: (
    assetId: string,
    file: File,
    sceneId: string
  ) => Promise<void> | void;
  onCancelMediaPrep?: () => void;
  ttsStatus?: TtsStatusInfo | null;
  ttsLoading?: boolean;
  ttsError?: string | null;
  ttsVoices?: TtsVoiceOption[];
  generatingVoiceoverSceneIds?: Set<string>;
  voiceoverBatchState?: {
    active: boolean;
    currentSceneId: string | null;
    completedCount: number;
    totalCount: number;
    statusMessage: string | null;
  };
  activeAudioSceneId?: string | null;
  onActivateSceneAudio?: (sceneId: string | null) => void;
  onRefreshTts?: () => void;
  onGenerateSceneVoiceover?: (
    sceneId: string,
    overrideParams?: Partial<StoryboardVoiceoverSettings>
  ) => void;
  onCancelSceneVoiceover?: (sceneId: string) => void;
  onRemoveSceneVoiceover?: (sceneId: string) => void;
  onUpdateSceneVoiceoverVolume?: (sceneId: string, volume: number) => void;
  onGenerateMissingOrStaleVoiceovers?: () => void;
  onRegenerateAllVoiceovers?: () => void;
  onCancelVoiceoverBatch?: () => void;
  onClearAllVoiceovers?: () => void;
  captionsStatus?: CaptionsStatusInfo | null;
  captionsLoading?: boolean;
  captionsError?: string | null;
  generatingCaptionSceneIds?: Set<string>;
  captionBatchState?: {
    active: boolean;
    mode: CaptionGenerationMode;
    currentSceneId: string | null;
    completedCount: number;
    totalCount: number;
    statusMessage: string | null;
  };
  onRefreshCaptionsStatus?: () => void;
  onGenerateSceneScriptCaptions?: (sceneId: string) => void;
  onTranscribeSceneAudioCaptions?: (sceneId: string) => void;
  onCancelSceneCaptions?: (sceneId: string) => void;
  onUpdateSceneCaptionSegments?: (sceneId: string, nextSegments: StoryboardCaptionSegment[]) => void;
  onRemoveSceneCaptions?: (sceneId: string) => void;
  onTrimSceneCaptionsToDuration?: (sceneId: string) => void;
  onGenerateMissingOrStaleCaptions?: (mode: CaptionGenerationMode) => void;
  onRegenerateAllCaptions?: (mode: CaptionGenerationMode) => void;
  onCancelCaptionBatch?: () => void;
  onClearAllCaptions?: () => void;
  composing?: boolean;
  compositionStatusMessage?: string | null;
  compositionError?: string | null;
  lastComposedProject?: Project | null;
  exportAttempts?: ExportAttempt[];
  onComposeStoryboard?: (
    options: StoryboardCompositionOptions,
    openInEditorImmediately: boolean
  ) => Promise<void> | void;
  onCancelCompose?: () => void;
  onOpenLastComposedProject?: (projectId: string) => void;
  onOpenExports?: () => void;
}

function formatClockRange(start: number, duration: number): string {
  const end = Number((start + duration).toFixed(2));
  return `${start.toFixed(1)}s – ${end.toFixed(1)}s`;
}

function isSafeHttpsUrl(raw?: string): raw is string {
  if (!raw) return false;
  try {
    return new URL(raw).protocol === "https:";
  } catch {
    return false;
  }
}

function formatSourceOriginLabel(
  mediaSource: NonNullable<StoryboardScene["mediaAssignment"]>["mediaSource"],
  providerName?: string
): string {
  if (mediaSource === "generated_slide") return "Generated Slide";
  if (mediaSource === "stock") return `Stock (${providerName || "Pexels"})`;
  if (mediaSource === "uploaded") return "Uploaded";
  return "Library";
}

export function StoryboardReviewPanel({
  storyboard,
  onChange,
  onSaveDraft,
  onRegenerate,
  savingDraft,
  saveStatusMessage,
  saveError,
  regenerating,
  isAuthenticated,
  mediaAssets = [],
  idbHydrating = false,
  mediaPrepActive = false,
  mediaPrepStatusMessage = null,
  onAutoMatchMedia,
  onUploadBatchMedia,
  onUploadSceneFile,
  onSelectLibraryAsset,
  onImportStockResult,
  onGenerateAndAssignSlide,
  onRelinkMissingSceneMedia,
  onCancelMediaPrep,
  ttsStatus = null,
  ttsLoading = false,
  ttsError = null,
  ttsVoices = [],
  generatingVoiceoverSceneIds,
  voiceoverBatchState = {
    active: false,
    currentSceneId: null,
    completedCount: 0,
    totalCount: 0,
    statusMessage: null,
  },
  activeAudioSceneId = null,
  onActivateSceneAudio,
  onRefreshTts,
  onGenerateSceneVoiceover,
  onCancelSceneVoiceover,
  onRemoveSceneVoiceover,
  onUpdateSceneVoiceoverVolume,
  onGenerateMissingOrStaleVoiceovers,
  onRegenerateAllVoiceovers,
  onCancelVoiceoverBatch,
  onClearAllVoiceovers,
  captionsStatus = null,
  captionsLoading = false,
  captionsError = null,
  generatingCaptionSceneIds,
  captionBatchState = {
    active: false,
    mode: "script",
    currentSceneId: null,
    completedCount: 0,
    totalCount: 0,
    statusMessage: null,
  },
  onRefreshCaptionsStatus,
  onGenerateSceneScriptCaptions,
  onTranscribeSceneAudioCaptions,
  onCancelSceneCaptions,
  onUpdateSceneCaptionSegments,
  onRemoveSceneCaptions,
  onTrimSceneCaptionsToDuration,
  onGenerateMissingOrStaleCaptions,
  onRegenerateAllCaptions,
  onCancelCaptionBatch,
  onClearAllCaptions,
  composing = false,
  compositionStatusMessage = null,
  compositionError = null,
  lastComposedProject = null,
  exportAttempts = [],
  onComposeStoryboard,
  onCancelCompose,
  onOpenLastComposedProject,
  onOpenExports,
}: StoryboardReviewPanelProps) {
  const [keywordsDraftById, setKeywordsDraftById] = useState<Record<string, string>>({});
  const [overwriteManual, setOverwriteManual] = useState(false);

  const [pickerState, setPickerState] = useState<{
    open: boolean;
    sceneId: string | null;
    initialTab: "library" | "stock";
  }>({ open: false, sceneId: null, initialTab: "library" });

  const [slideModalSceneId, setSlideModalSceneId] = useState<string | null>(null);
  const [previewTarget, setPreviewTarget] = useState<{
    scene: StoryboardScene;
    asset: MediaAsset;
  } | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<
    | { kind: "remove_scene"; sceneId: string; sceneIndex: number; sceneTitle: string }
    | { kind: "clear_media_assignments"; assignedCount: number }
    | { kind: "clear_all_voiceovers"; affectedCount: number }
    | { kind: "remove_scene_voiceover"; sceneId: string; sceneIndex: number; sceneTitle: string }
    | {
        kind: "remove_scene_captions";
        sceneId: string;
        sceneIndex: number;
        sceneTitle: string;
        hasManualEdits: boolean;
      }
    | null
  >(null);

  const anyBatchOrComposeActive =
    composing ||
    mediaPrepActive ||
    voiceoverBatchState.active ||
    captionBatchState.active ||
    Boolean(generatingVoiceoverSceneIds?.size) ||
    Boolean(generatingCaptionSceneIds?.size);

  const sceneFileInputRef = useRef<HTMLInputElement | null>(null);
  const previewDialogRef = useRef<HTMLDivElement | null>(null);
  const narrationTextareaRefs = useRef<Record<string, HTMLTextAreaElement | null>>({});
  const sceneArticleRefs = useRef<Record<string, HTMLElement | null>>({});
  const pendingSceneUploadRef = useRef<{
    sceneId: string;
    mode: "upload" | "relink";
    assetId?: string;
  } | null>(null);

  useDialogAccessibility({
    open: Boolean(previewTarget),
    containerRef: previewDialogRef,
    onClose: () => setPreviewTarget(null),
  });

  const scrollToScene = (sceneId: string) => {
    const el = sceneArticleRefs.current[sceneId];
    if (el && typeof el.scrollIntoView === "function") {
      el.scrollIntoView({ behavior: "smooth", block: "center" });
    }
  };

  const validation = useMemo(
    () =>
      validateStoryboardInvariants({
        totalDuration: storyboard.totalDuration,
        scenes: storyboard.scenes,
      }),
    [storyboard.scenes, storyboard.totalDuration]
  );

  const assetsById = useMemo(
    () => new Map(mediaAssets.map((asset) => [asset.id, asset])),
    [mediaAssets]
  );

  const mediaSummary = useMemo(
    () => computeStoryboardMediaSummary(storyboard, mediaAssets, !idbHydrating),
    [storyboard, mediaAssets, idbHydrating]
  );

  const voiceoverSummary = useMemo(
    () =>
      computeStoryboardVoiceoverSummary(
        storyboard,
        mediaAssets,
        !idbHydrating,
        generatingVoiceoverSceneIds
      ),
    [storyboard, mediaAssets, idbHydrating, generatingVoiceoverSceneIds]
  );

  const captionSummary = useMemo(
    () =>
      computeStoryboardCaptionsSummary(
        storyboard,
        mediaAssets,
        generatingCaptionSceneIds
      ),
    [storyboard, mediaAssets, generatingCaptionSceneIds]
  );

  const effectiveCaptionSettings = useMemo(
    () => storyboard.captionSettings ?? getDefaultCaptionSettings(storyboard),
    [storyboard]
  );

  const workflowSummary = useMemo(() => {
    const defaultOptions = buildDefaultCompositionOptions(storyboard);
    const compositionReadiness = evaluateStoryboardCompositionReadiness(
      storyboard,
      mediaAssets,
      defaultOptions,
      !idbHydrating
    );
    return deriveWorkflowStageSummary({
      storyboard,
      durationValid: validation.valid,
      mediaSummary,
      voiceoverSummary,
      captionSummary,
      compositionReadiness,
      lastComposedProject,
      exportAttempts,
      composing,
      voiceoverGenerating:
        voiceoverBatchState.active || Boolean(generatingVoiceoverSceneIds?.size),
      captionGenerating:
        captionBatchState.active || Boolean(generatingCaptionSceneIds?.size),
    });
  }, [
    captionBatchState.active,
    captionSummary,
    composing,
    exportAttempts,
    generatingCaptionSceneIds?.size,
    generatingVoiceoverSceneIds?.size,
    idbHydrating,
    lastComposedProject,
    mediaAssets,
    mediaSummary,
    storyboard,
    validation.valid,
    voiceoverBatchState.active,
    voiceoverSummary,
  ]);

  const languageCode = normalizeTtsLanguage(storyboard.language);
  const ttsReadyForLang = Boolean(
    ttsStatus?.available && ttsVoices.some((v) => v.language === languageCode)
  );

  const pickerScene = useMemo(
    () => storyboard.scenes.find((s) => s.id === pickerState.sceneId) ?? null,
    [storyboard.scenes, pickerState.sceneId]
  );

  const slideModalScene = useMemo(
    () => storyboard.scenes.find((s) => s.id === slideModalSceneId) ?? null,
    [storyboard.scenes, slideModalSceneId]
  );

  const voiceoverLabel =
    VOICEOVER_PREFERENCE_OPTIONS.find((v) => v.value === storyboard.settings.voiceoverPreference)
      ?.label || "No Voiceover";
  const captionLabel =
    CAPTION_PREFERENCE_OPTIONS.find((c) => c.value === storyboard.settings.captionStyle)?.label ||
    "No Captions";

  const commitScenes = (nextScenes: StoryboardScene[]) => {
    const timed = recalculateStoryboardTiming(nextScenes);
    const nextStoryboard = { ...storyboard, scenes: timed };
    onChange({
      ...nextStoryboard,
      mediaReadinessSummary: computeStoryboardMediaSummary(
        nextStoryboard,
        mediaAssets,
        !idbHydrating
      ),
      voiceoverSummary: computeStoryboardVoiceoverSummary(
        nextStoryboard,
        mediaAssets,
        !idbHydrating,
        generatingVoiceoverSceneIds
      ),
      captionSummary: computeStoryboardCaptionsSummary(
        nextStoryboard,
        mediaAssets,
        generatingCaptionSceneIds
      ),
      updatedAt: new Date().toISOString(),
    });
  };

  const handleScenePatch = (sceneId: string, patch: Partial<StoryboardScene>) => {
    const updated = storyboard.scenes.map((scene) =>
      scene.id === sceneId ? { ...scene, ...patch } : scene
    );
    commitScenes(updated);
  };

  const handleClearSceneAssignment = (sceneId: string) => {
    handleScenePatch(sceneId, { mediaAssignment: undefined });
  };

  const handleClearAllAssignments = () => {
    const updated = storyboard.scenes.map((scene) => ({
      ...scene,
      mediaAssignment: undefined,
    }));
    commitScenes(updated);
  };

  const handleMoveScene = (index: number, direction: -1 | 1) => {
    const targetIndex = index + direction;
    if (targetIndex < 0 || targetIndex >= storyboard.scenes.length) return;
    commitScenes(reorderStoryboardScenes(storyboard.scenes, index, targetIndex));
  };

  const handleAddScene = (afterIndex?: number) => {
    if (storyboard.scenes.length >= MAX_STORYBOARD_SCENES) return;
    const remainingBudget = Math.max(1, storyboard.totalDuration - validation.actualDuration);
    const suggestedDuration = Math.min(8, Math.max(2, Number(remainingBudget.toFixed(1))));
    const newScene = createBlankStoryboardScene(storyboard.scenes, suggestedDuration);
    const next = [...storyboard.scenes];
    if (afterIndex !== undefined) {
      next.splice(afterIndex + 1, 0, newScene);
    } else {
      next.push(newScene);
    }
    commitScenes(next);
  };

  const handleRemoveScene = (sceneId: string) => {
    if (storyboard.scenes.length <= 1) return;
    const next = storyboard.scenes.filter((s) => s.id !== sceneId);
    setKeywordsDraftById((prev) => {
      const copy = { ...prev };
      delete copy[sceneId];
      return copy;
    });
    commitScenes(next);
  };

  const handleFitDurations = () => {
    commitScenes(fitSceneDurationsToTarget(storyboard.scenes, storyboard.totalDuration));
  };

  const handleSyncScriptFromScenes = () => {
    onChange({
      ...storyboard,
      fullNarrationScript: buildNarrationFromScenes(storyboard.scenes),
      captionText: buildCaptionsFromScenes(storyboard.scenes),
      updatedAt: new Date().toISOString(),
    });
  };

  const triggerSingleSceneFileUpload = (
    sceneId: string,
    mode: "upload" | "relink",
    assetId?: string
  ) => {
    pendingSceneUploadRef.current = { sceneId, mode, assetId };
    sceneFileInputRef.current?.click();
  };

  const openFirstUnassignedLibrary = () => {
    const firstNeedsMedia =
      storyboard.scenes.find((scene) => {
        const evalRes = evaluateSceneMediaReadiness(scene, storyboard, assetsById, !idbHydrating);
        return !evalRes.isReady;
      }) ?? storyboard.scenes[0];

    if (firstNeedsMedia) {
      setPickerState({
        open: true,
        sceneId: firstNeedsMedia.id,
        initialTab: "library",
      });
    }
  };

  return (
    <section
      aria-label="Editable Storyboard Review"
      className="rounded-2xl border border-zinc-800/80 bg-[#111114] divide-y divide-zinc-800/80"
    >
      <input
        ref={sceneFileInputRef}
        type="file"
        multiple={false}
        accept="video/*,image/*,.mp4,.mov,.webm,.mkv,.png,.jpg,.jpeg,.webp"
        className="hidden"
        onChange={(e) => {
          const files = e.target.files;
          const target = pendingSceneUploadRef.current;
          pendingSceneUploadRef.current = null;
          if (files && files.length > 0 && target) {
            if (target.mode === "relink" && target.assetId && onRelinkMissingSceneMedia) {
              void onRelinkMissingSceneMedia(target.assetId, files[0], target.sceneId);
            } else if (onUploadSceneFile) {
              void onUploadSceneFile(files, target.sceneId);
            }
          }
          e.target.value = "";
        }}
      />

      {/* Top Storyboard Summary & Controls */}
      <div className="p-4 sm:p-6 space-y-5">
        <div className="flex flex-col xl:flex-row xl:items-start justify-between gap-4">
          <div className="space-y-1.5 flex-1 min-w-0">
            <div className="flex flex-wrap items-center gap-2 text-xs text-zinc-400 tabular-nums">
              <span>{storyboard.sourceMode === "script-to-video" ? "Script Plan" : "Prompt Plan"}</span>
              <span aria-hidden="true">·</span>
              <span>{storyboard.totalDuration}s Target</span>
              <span aria-hidden="true">·</span>
              <span>{storyboard.aspectRatio}</span>
              <span aria-hidden="true">·</span>
              <span>{storyboard.style}</span>
              <span aria-hidden="true">·</span>
              <span>{storyboard.language}</span>
              <span aria-hidden="true">·</span>
              <span>
                {storyboard.scenes.length} / {MAX_STORYBOARD_SCENES} Scenes
              </span>
              {storyboard.model && (
                <>
                  <span aria-hidden="true">·</span>
                  <span className="font-mono text-zinc-400">{storyboard.model}</span>
                </>
              )}
            </div>

            <input
              type="text"
              aria-label="Storyboard Title"
              maxLength={120}
              value={storyboard.title}
              onChange={(e) =>
                onChange({
                  ...storyboard,
                  title: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] bg-transparent font-display text-xl font-semibold text-white border-b border-transparent hover:border-zinc-700 focus:border-violet-500 py-1"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2.5 shrink-0">
            <button
              type="button"
              onClick={onRegenerate}
              disabled={regenerating}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-700/80 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${regenerating ? "animate-spin" : ""}`} />
              <span>{regenerating ? "Regenerating..." : "Regenerate Storyboard"}</span>
            </button>

            <button
              type="button"
              onClick={() => void onSaveDraft()}
              disabled={savingDraft || !validation.valid || !storyboard.title.trim()}
              className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 transition-colors whitespace-nowrap shrink-0 disabled:opacity-50 disabled:cursor-not-allowed"
            >
              <Save className="h-3.5 w-3.5" />
              <span>
                {savingDraft
                  ? "Saving..."
                  : isAuthenticated
                    ? "Save Storyboard Draft"
                    : "Save Local Draft"}
              </span>
            </button>
          </div>
        </div>

        {/* Duration Consistency Bar */}
        <div
          className={`rounded-xl border px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs ${
            validation.valid
              ? "border-emerald-500/30 bg-emerald-500/5 text-emerald-300"
              : "border-rose-500/40 bg-rose-500/10 text-rose-200"
          }`}
        >
          <div className="flex items-start gap-2.5">
            {validation.valid ? (
              <Check className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
            ) : (
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5 text-rose-400" />
            )}
            <div className="space-y-0.5">
              <p className="font-medium tabular-nums">
                Scene Duration Total: {validation.actualDuration}s / Target:{" "}
                {storyboard.totalDuration}s
              </p>
              <p className="opacity-90 leading-relaxed">
                {validation.valid
                  ? "All scenes are sequential with no gaps or overlaps and match the selected target duration."
                  : validation.errors[0]}
              </p>
            </div>
          </div>

          {!validation.valid && (
            <button
              type="button"
              onClick={handleFitDurations}
              className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] rounded-lg border border-rose-400/40 bg-rose-500/20 px-3 py-1.5 text-xs font-medium text-white hover:bg-rose-500/30 transition-colors whitespace-nowrap shrink-0"
            >
              Match {storyboard.totalDuration}s Target
            </button>
          )}
        </div>

        {/* End-to-End Workflow Progress Strip */}
        <section
          aria-label="End-to-End Workflow Progress"
          className="rounded-xl border border-zinc-800/80 bg-[#09090B] p-3.5 space-y-2.5"
        >
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-white">Pipeline Progress</span>
              <span
                className={`rounded-md px-2 py-0.5 text-[11px] font-medium ${
                  workflowSummary.overallState === "complete"
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/30"
                    : workflowSummary.overallState === "failed"
                      ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                      : workflowSummary.overallState === "processing"
                        ? "bg-violet-500/15 text-violet-300 border border-violet-500/30"
                        : "bg-zinc-800 text-zinc-200 border border-zinc-700"
                }`}
              >
                {workflowSummary.overallLabel}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {lastComposedProject && onOpenLastComposedProject && (
                <button
                  type="button"
                  onClick={() => onOpenLastComposedProject(lastComposedProject.id)}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[30px] text-[11px] font-medium text-violet-300 hover:text-violet-200 transition-colors whitespace-nowrap"
                >
                  Open Composed Editor
                </button>
              )}
              {workflowSummary.latestProjectExport && onOpenExports && (
                <button
                  type="button"
                  onClick={onOpenExports}
                  className="inline-flex items-center min-h-[44px] sm:min-h-[30px] text-[11px] font-medium text-emerald-300 hover:text-emerald-200 transition-colors whitespace-nowrap"
                >
                  View Exports
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 xl:grid-cols-6 gap-2">
            {workflowSummary.stages.map((stage) => {
              const badgeClass =
                stage.state === "complete"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : stage.state === "processing"
                    ? "border-violet-500/30 bg-violet-500/10 text-violet-200"
                    : stage.state === "failed"
                      ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                      : stage.state === "optional_skipped"
                        ? "border-zinc-800 bg-zinc-900/60 text-zinc-400"
                        : "border-zinc-800 bg-[#111114] text-zinc-300";
              const dotClass =
                stage.state === "complete"
                  ? "bg-emerald-400"
                  : stage.state === "processing"
                    ? "bg-violet-400 animate-pulse"
                    : stage.state === "failed"
                      ? "bg-rose-400"
                      : stage.state === "optional_skipped"
                        ? "bg-zinc-600"
                        : "bg-amber-400";
              return (
                <div
                  key={stage.id}
                  className={`rounded-lg border px-2.5 py-2 space-y-0.5 min-w-0 ${badgeClass}`}
                >
                  <div className="flex items-center gap-1.5 text-[11px] font-medium truncate">
                    <span className={`h-1.5 w-1.5 rounded-full shrink-0 ${dotClass}`} />
                    <span className="truncate">{stage.label}</span>
                  </div>
                  <p className="text-[10px] opacity-80 truncate">{stage.detail}</p>
                </div>
              );
            })}
          </div>
        </section>

        {/* Phase 5.5.2 Media Preparation Bar */}
        <StoryboardMediaPrepSection
          summary={mediaSummary}
          mediaPrepActive={mediaPrepActive}
          actionLocked={composing}
          overwriteManual={overwriteManual}
          onToggleOverwriteManual={setOverwriteManual}
          onAutoMatch={() => onAutoMatchMedia?.({ overwriteManual })}
          onUploadBatch={(files) => onUploadBatchMedia?.(files)}
          onOpenLibraryForFirstUnassigned={openFirstUnassignedLibrary}
          onClearAllAssignments={() => {
            if (composing || mediaPrepActive) return;
            setPendingConfirm({
              kind: "clear_media_assignments",
              assignedCount: mediaSummary.assignedCount + mediaSummary.missingOrInvalidCount,
            });
          }}
          onCancelPrep={() => onCancelMediaPrep?.()}
          statusMessage={mediaPrepStatusMessage}
        />

        {/* Phase 5.5.3 Offline Voiceover Preparation Bar */}
        <StoryboardVoiceoverPrepSection
          storyboard={storyboard}
          summary={voiceoverSummary}
          ttsStatus={ttsStatus}
          ttsLoading={ttsLoading}
          ttsError={ttsError}
          voices={ttsVoices}
          isAuthenticated={isAuthenticated}
          actionLocked={composing || voiceoverBatchState.active}
          batchState={voiceoverBatchState}
          onRefreshTts={() => onRefreshTts?.()}
          onChangeGlobalSettings={(nextSettings) =>
            onChange({
              ...storyboard,
              voiceoverSettings: nextSettings,
              updatedAt: new Date().toISOString(),
            })
          }
          onGenerateMissingOrStale={() => onGenerateMissingOrStaleVoiceovers?.()}
          onRegenerateAll={() => onRegenerateAllVoiceovers?.()}
          onCancelBatch={() => onCancelVoiceoverBatch?.()}
          onClearAllVoiceovers={() => {
            if (composing || voiceoverBatchState.active) return;
            setPendingConfirm({
              kind: "clear_all_voiceovers",
              affectedCount:
                voiceoverSummary.readyCount +
                voiceoverSummary.staleCount +
                voiceoverSummary.missingCount +
                voiceoverSummary.failedCount,
            });
          }}
          compositionSupported={Boolean(onComposeStoryboard)}
        />

        {/* Phase 5.5.4 Storyboard Captions & Subtitle Preparation Bar */}
        <StoryboardCaptionPrepSection
          storyboard={storyboard}
          summary={captionSummary}
          captionsStatus={captionsStatus}
          captionsLoading={captionsLoading}
          captionsError={captionsError}
          isAuthenticated={isAuthenticated}
          readyVoiceoverCount={voiceoverSummary.readyCount}
          batchState={captionBatchState}
          onRefreshCaptionsStatus={() => onRefreshCaptionsStatus?.()}
          onChangeCaptionSettings={(nextCaptionSettings) =>
            onChange({
              ...storyboard,
              captionSettings: nextCaptionSettings,
              updatedAt: new Date().toISOString(),
            })
          }
          onGenerateMissingOrStale={(mode) => onGenerateMissingOrStaleCaptions?.(mode)}
          onRegenerateAll={(mode) => onRegenerateAllCaptions?.(mode)}
          onCancelBatch={() => onCancelCaptionBatch?.()}
          onClearAllCaptions={() => onClearAllCaptions?.()}
          compositionSupported={Boolean(onComposeStoryboard)}
        />

        {/* Phase 5.5.5 Automatic Timeline Composition */}
        {onComposeStoryboard && (
          <StoryboardCompositionSection
            storyboard={storyboard}
            mediaAssets={mediaAssets}
            isStorageReady={!idbHydrating}
            isAuthenticated={isAuthenticated}
            composing={composing}
            compositionStatusMessage={compositionStatusMessage}
            compositionError={compositionError}
            lastComposedProject={lastComposedProject}
            onJumpToScene={scrollToScene}
            onCompose={onComposeStoryboard}
            onCancelCompose={() => onCancelCompose?.()}
            onOpenLastComposedProject={onOpenLastComposedProject}
          />
        )}

        {saveStatusMessage && (
          <div
            role="status"
            aria-live="polite"
            className="rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-3.5 py-2 text-xs text-emerald-300 flex items-center gap-2"
          >
            <Check className="h-3.5 w-3.5 shrink-0" />
            <span>{saveStatusMessage}</span>
          </div>
        )}

        {saveError && (
          <div
            role="alert"
            aria-live="assertive"
            className="rounded-lg border border-rose-500/30 bg-rose-500/10 px-3.5 py-2 text-xs text-rose-300 flex items-center gap-2"
          >
            <AlertCircle className="h-3.5 w-3.5 shrink-0" />
            <span>{saveError}</span>
          </div>
        )}

        {/* Metadata & Full Script Fields */}
        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
          <div className="md:col-span-2 min-w-0">
            <label
              htmlFor="sb-description"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Video Description
            </label>
            <input
              id="sb-description"
              type="text"
              maxLength={500}
              value={storyboard.description}
              onChange={(e) =>
                onChange({
                  ...storyboard,
                  description: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
            />
          </div>

          <div className="min-w-0">
            <label
              htmlFor="sb-music-mood"
              className="block text-xs font-medium text-zinc-300 mb-1.5"
            >
              Background Music Mood
            </label>
            <input
              id="sb-music-mood"
              type="text"
              maxLength={120}
              value={storyboard.backgroundMusicMood}
              onChange={(e) =>
                onChange({
                  ...storyboard,
                  backgroundMusicMood: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
            />
          </div>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="sb-full-script" className="text-xs font-medium text-zinc-300">
                Full Narration Script
              </label>
              <button
                type="button"
                onClick={handleSyncScriptFromScenes}
                className="inline-flex items-center min-h-[44px] sm:min-h-[28px] text-[11px] text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap"
              >
                Sync from Scenes
              </button>
            </div>
            <textarea
              id="sb-full-script"
              rows={3}
              maxLength={5000}
              value={storyboard.fullNarrationScript}
              onChange={(e) =>
                onChange({
                  ...storyboard,
                  fullNarrationScript: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 resize-y"
            />
          </div>

          <div className="min-w-0">
            <div className="flex flex-wrap items-center justify-between gap-2 mb-1.5">
              <label htmlFor="sb-caption-preview" className="text-xs font-medium text-zinc-300">
                Caption Text Preview
              </label>
              <span className="text-[11px] text-zinc-400">
                Voiceover: {voiceoverLabel} · Captions: {captionLabel}
              </span>
            </div>
            <textarea
              id="sb-caption-preview"
              rows={3}
              maxLength={5000}
              value={storyboard.captionText}
              onChange={(e) =>
                onChange({
                  ...storyboard,
                  captionText: e.target.value,
                  updatedAt: new Date().toISOString(),
                })
              }
              className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 resize-y"
            />
          </div>
        </div>

        {/* Pipeline Capabilities Note */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 pt-1 text-xs text-zinc-400">
          <div className="flex items-start sm:items-center gap-2 min-w-0">
            <Film className="h-3.5 w-3.5 text-zinc-400 shrink-0 mt-0.5 sm:mt-0" />
            <span>
              Assign scene visuals, generate offline voiceovers and timed captions, then compose a
              multi-track Project with automatic effects, transitions, and still-image Ken Burns
              motion ready for local FFmpeg MP4 export.
            </span>
          </div>
          <span className="font-mono text-[11px] text-zinc-400 whitespace-nowrap">
            Composition status: {storyboard.compositionReady ? "ready" : "needs prep"}
          </span>
        </div>
      </div>

      {/* Scene Cards List */}
      <div className="p-4 sm:p-6 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="min-w-0">
            <h3 className="font-display text-sm font-semibold text-white">
              Scene Breakdown ({storyboard.scenes.length})
            </h3>
            <p className="text-xs text-zinc-400 mt-0.5">
              Edit timing, narration, captions, visual media assignments, and editor-compatible
              transitions or effects.
            </p>
          </div>

          <button
            type="button"
            onClick={() => handleAddScene()}
            disabled={storyboard.scenes.length >= MAX_STORYBOARD_SCENES}
            className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-700/80 bg-zinc-900 px-3 py-1.5 text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5 text-violet-400" />
            <span>Add Scene</span>
          </button>
        </div>

        <div className="space-y-4">
          {storyboard.scenes.map((scene, index) => {
            const keywordsValue =
              keywordsDraftById[scene.id] ?? scene.mediaKeywords.join(", ");
            const readiness = evaluateSceneMediaReadiness(
              scene,
              storyboard,
              assetsById,
              !idbHydrating
            );
            const voiceoverEval = evaluateSceneVoiceoverReadiness(
              scene,
              storyboard,
              assetsById,
              !idbHydrating,
              generatingVoiceoverSceneIds
            );
            const captionEval = evaluateSceneCaptionsReadiness(
              scene,
              storyboard,
              assetsById,
              generatingCaptionSceneIds
            );
            const assignment = scene.mediaAssignment;
            const assignedAsset = readiness.asset;
            const thumbSrc = assignedAsset?.thumbnailUrl || (assignedAsset?.kind === "image" ? assignedAsset.objectUrl : undefined);

            return (
              <article
                key={scene.id}
                id={`storyboard-scene-${scene.id}`}
                ref={(el) => {
                  sceneArticleRefs.current[scene.id] = el;
                }}
                className="rounded-xl border border-zinc-800 bg-[#09090B] p-3.5 sm:p-5 space-y-4"
              >
                {/* Scene Header */}
                <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-zinc-800/80">
                  <div className="flex flex-wrap items-center gap-3 min-w-0 flex-1">
                    <span className="font-mono text-xs font-semibold text-violet-400 tabular-nums whitespace-nowrap">
                      Scene {String(index + 1).padStart(2, "0")}
                    </span>
                    <span className="inline-flex items-center gap-1 text-xs font-mono text-zinc-400 tabular-nums whitespace-nowrap">
                      <Clock className="h-3 w-3 text-zinc-500" />
                      {formatClockRange(scene.startTime, scene.duration)}
                    </span>
                    <input
                      type="text"
                      aria-label={`Scene ${index + 1} title`}
                      maxLength={120}
                      value={scene.title}
                      onChange={(e) =>
                        handleScenePatch(scene.id, { title: e.target.value })
                      }
                      className="w-full sm:w-auto sm:min-w-[180px] flex-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-800 bg-[#111114] px-2.5 py-1 text-xs font-medium text-white focus:border-violet-500"
                    />
                  </div>

                  <div className="flex flex-wrap items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={() => handleMoveScene(index, -1)}
                      disabled={index === 0}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-md border border-zinc-800 bg-[#111114] p-1.5 text-zinc-400 hover:text-white disabled:opacity-35"
                      title="Move scene earlier"
                      aria-label={`Move Scene ${index + 1} up`}
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleMoveScene(index, 1)}
                      disabled={index === storyboard.scenes.length - 1}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-md border border-zinc-800 bg-[#111114] p-1.5 text-zinc-400 hover:text-white disabled:opacity-35"
                      title="Move scene later"
                      aria-label={`Move Scene ${index + 1} down`}
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => handleAddScene(index)}
                      disabled={storyboard.scenes.length >= MAX_STORYBOARD_SCENES}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-md border border-zinc-800 bg-[#111114] p-1.5 text-zinc-400 hover:text-violet-400 disabled:opacity-35"
                      title="Insert scene after"
                      aria-label={`Insert scene after Scene ${index + 1}`}
                    >
                      <Plus className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setPendingConfirm({
                          kind: "remove_scene",
                          sceneId: scene.id,
                          sceneIndex: index,
                          sceneTitle: scene.title.trim() || "Untitled Scene",
                        })
                      }
                      disabled={storyboard.scenes.length <= 1 || anyBatchOrComposeActive}
                      className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[32px] sm:min-w-[32px] rounded-md border border-zinc-800 bg-[#111114] p-1.5 text-zinc-400 hover:text-rose-400 disabled:opacity-35"
                      title={
                        anyBatchOrComposeActive
                          ? "Wait for active media, audio, caption, or composition tasks to finish"
                          : "Remove scene"
                      }
                      aria-label={`Remove Scene ${index + 1}`}
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>

                {/* Scene Visual Media Assignment Slot (Lightweight Thumbnails Only) */}
                <div className="rounded-lg border border-zinc-800/90 bg-[#111114] p-3.5 space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-start gap-3.5">
                    {/* Lightweight Preview Thumbnail (never mounts <video> in scene list) */}
                    <div className="w-full sm:w-36 aspect-video rounded-md border border-zinc-800 bg-black overflow-hidden shrink-0 flex items-center justify-center relative">
                      {thumbSrc ? (
                        <img
                          src={thumbSrc}
                          alt={assignment?.assetTitle || scene.title}
                          loading="lazy"
                          className="h-full w-full object-cover"
                        />
                      ) : readiness.isMissing || readiness.isInvalid ? (
                        <AlertTriangle className="h-5 w-5 text-rose-400" />
                      ) : scene.mediaType === "image" || scene.mediaType === "text_card" ? (
                        <ImageIcon className="h-5 w-5 text-zinc-600" />
                      ) : (
                        <Film className="h-5 w-5 text-zinc-600" />
                      )}
                      {assignment && (
                        <span className="absolute bottom-1 left-1 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-mono text-zinc-200 uppercase">
                          {assignment.mediaType === "generated_slide"
                            ? "SLIDE"
                            : assignment.mediaType}
                        </span>
                      )}
                    </div>

                    {/* Assignment Status & Metadata */}
                    <div className="flex-1 min-w-0 space-y-1.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2 min-w-0">
                          <span
                            className={`text-[11px] font-mono font-medium uppercase ${
                              readiness.status === "assigned"
                                ? "text-emerald-400"
                                : readiness.status === "missing" ||
                                    readiness.status === "invalid" ||
                                    readiness.status === "failed"
                                  ? "text-rose-400"
                                  : readiness.status === "matching"
                                    ? "text-violet-400"
                                    : "text-amber-400"
                            }`}
                          >
                            {readiness.status === "assigned"
                              ? "Assigned"
                              : readiness.status === "missing"
                                ? "Missing in IndexedDB"
                                : readiness.status === "invalid"
                                  ? "Invalid Media"
                                  : readiness.status === "matching"
                                    ? "Restoring..."
                                    : readiness.status === "failed"
                                      ? "Import Failed"
                                      : "Unassigned"}
                          </span>

                          {assignment && (
                            <>
                              <span className="text-zinc-600">·</span>
                              <span className="text-[11px] text-zinc-400">
                                {formatSourceOriginLabel(
                                  assignment.mediaSource,
                                  assignment.providerName
                                )}
                              </span>
                            </>
                          )}

                          {assignment?.matchScore !== undefined && (
                            <>
                              <span className="text-zinc-600">·</span>
                              <span className="font-mono text-[11px] text-violet-400 tabular-nums">
                                {assignment.matchScore}% match
                              </span>
                            </>
                          )}
                        </div>
                      </div>

                      {assignment ? (
                        <div className="space-y-1">
                          <p className="text-xs font-medium text-white truncate">
                            {assignment.assetTitle}
                          </p>
                          <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                            {assignedAsset?.width && assignedAsset?.height
                              ? `${assignedAsset.width}×${assignedAsset.height}`
                              : assignment.width && assignment.height
                                ? `${assignment.width}×${assignment.height}`
                                : "Dimensions pending"}
                            {assignedAsset?.kind === "video"
                              ? ` · Source ${formatTimecode(assignedAsset.duration)}`
                              : ""}
                          </p>
                          {assignment.matchExplanation && (
                            <p className="text-[11px] text-zinc-400 leading-snug">
                              {assignment.matchExplanation}
                            </p>
                          )}
                          {assignment.mediaSource === "stock" &&
                            isSafeHttpsUrl(assignment.attributionUrl) && (
                              <a
                                href={assignment.attributionUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="inline-flex items-center gap-1 text-[11px] text-violet-300 hover:text-violet-200 underline"
                              >
                                <span>
                                  {assignment.mediaType === "video" ? "Video" : "Photo"} by{" "}
                                  {assignment.creatorName || "Contributor"} on Pexels
                                </span>
                                <ExternalLink className="h-3 w-3" />
                              </a>
                            )}
                        </div>
                      ) : (
                        <p className="text-[11px] text-zinc-400 leading-relaxed">
                          No visual asset assigned yet. Pick from IndexedDB Library, import free
                          Pexels stock media, upload a local file, or render a PNG text slide.
                        </p>
                      )}
                    </div>
                  </div>

                  {/* Per-Scene Framing & Trim Controls (when assigned) */}
                  {assignment && readiness.isReady && (
                    <div className="pt-2.5 border-t border-zinc-800/80 flex flex-col sm:flex-row sm:flex-wrap sm:items-center gap-3 text-[11px]">
                      <label className="inline-flex items-center gap-1.5 text-zinc-300 w-full sm:w-auto">
                        <span className="text-zinc-400 shrink-0">Framing:</span>
                        <select
                          aria-label={`Scene ${index + 1} aspect ratio framing`}
                          value={assignment.aspectRatioHandling}
                          onChange={(e) =>
                            handleScenePatch(scene.id, {
                              mediaAssignment: {
                                ...assignment,
                                aspectRatioHandling: e.target.value as AspectRatioHandlingMode,
                              },
                            })
                          }
                          className="w-full sm:w-auto min-h-[44px] sm:min-h-[34px] rounded border border-zinc-800 bg-[#09090B] px-2 py-1 text-[11px] text-zinc-100 focus:border-violet-500"
                        >
                          <option value="fit">Fit (Preserve Frame)</option>
                          <option value="fill">Fill (Crop to {storyboard.aspectRatio})</option>
                          <option value="preserve">Preserve Source</option>
                        </select>
                      </label>

                      {assignedAsset?.kind === "video" && (
                        <label className="inline-flex items-center gap-1.5 text-zinc-300">
                          <span className="text-zinc-400">Clip Start (s):</span>
                          <input
                            type="number"
                            min={0}
                            max={Math.max(0, readiness.maxSourceStartTime)}
                            step={0.1}
                            aria-label={`Scene ${index + 1} source start time`}
                            value={assignment.sourceStartTime}
                            onChange={(e) => {
                              const parsed = Number(e.target.value);
                              if (!Number.isFinite(parsed)) return;
                              const clamped = clampVideoSourceStartTime(
                                parsed,
                                scene.duration,
                                assignedAsset.duration
                              );
                              handleScenePatch(scene.id, {
                                mediaAssignment: {
                                  ...assignment,
                                  sourceStartTime: clamped,
                                },
                              });
                            }}
                            className="w-24 sm:w-20 min-h-[44px] sm:min-h-[34px] rounded border border-zinc-800 bg-[#09090B] px-2 py-1 text-[11px] font-mono text-zinc-100 tabular-nums focus:border-violet-500"
                          />
                        </label>
                      )}

                      {readiness.shorterThanScene &&
                        assignedAsset?.kind === "video" &&
                        assignedAsset.duration >= 0.5 && (
                          <button
                            type="button"
                            onClick={() =>
                              handleScenePatch(scene.id, {
                                duration: Number(
                                  Math.max(0.5, Math.min(60, assignedAsset.duration)).toFixed(2)
                                ),
                                mediaAssignment: {
                                  ...assignment,
                                  sourceStartTime: 0,
                                },
                              })
                            }
                            className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[34px] rounded border border-amber-500/40 bg-amber-500/10 px-2.5 py-1 text-[11px] text-amber-200 hover:bg-amber-500/20"
                          >
                            Match Scene Duration ({assignedAsset.duration.toFixed(1)}s)
                          </button>
                        )}
                    </div>
                  )}

                  {/* Warnings */}
                  {readiness.warnings.length > 0 && (
                    <div
                      className={`rounded-md border px-3 py-2 text-[11px] space-y-0.5 ${
                        readiness.isMissing || readiness.isInvalid
                          ? "border-rose-500/30 bg-rose-500/10 text-rose-200"
                          : "border-amber-500/30 bg-amber-500/10 text-amber-200"
                      }`}
                    >
                      {readiness.warnings.map((w, wIdx) => (
                        <p key={wIdx}>{w}</p>
                      ))}
                    </div>
                  )}

                  {/* Scene Media Action Buttons */}
                  <div className="flex flex-wrap items-center gap-2 pt-0.5">
                    {readiness.isMissing && assignment && onRelinkMissingSceneMedia && (
                      <button
                        type="button"
                        onClick={() =>
                          triggerSingleSceneFileUpload(
                            scene.id,
                            "relink",
                            assignment.mediaAssetId
                          )
                        }
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md bg-rose-600 hover:bg-rose-500 px-2.5 py-1 text-[11px] font-medium text-white"
                      >
                        <Upload className="h-3 w-3" />
                        <span>Re-link File</span>
                      </button>
                    )}

                    <button
                      type="button"
                      onClick={() =>
                        setPickerState({ open: true, sceneId: scene.id, initialTab: "library" })
                      }
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    >
                      <FolderOpen className="h-3 w-3 text-emerald-400" />
                      <span>{assignment ? "Replace From Library" : "Choose Library"}</span>
                    </button>

                    <button
                      type="button"
                      onClick={() =>
                        setPickerState({ open: true, sceneId: scene.id, initialTab: "stock" })
                      }
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    >
                      <Search className="h-3 w-3 text-violet-400" />
                      <span>Free Stock</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => triggerSingleSceneFileUpload(scene.id, "upload")}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    >
                      <Upload className="h-3 w-3 text-violet-400" />
                      <span>Upload File</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSlideModalSceneId(scene.id)}
                      className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white"
                    >
                      <Type className="h-3 w-3 text-amber-400" />
                      <span>Generate Slide</span>
                    </button>

                    {readiness.isReady && assignedAsset && (
                      <button
                        type="button"
                        onClick={() => setPreviewTarget({ scene, asset: assignedAsset })}
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-700 bg-zinc-900 px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white"
                      >
                        <Eye className="h-3 w-3 text-zinc-300" />
                        <span>Preview</span>
                      </button>
                    )}

                    {assignment && (
                      <button
                        type="button"
                        onClick={() => handleClearSceneAssignment(scene.id)}
                        className="inline-flex items-center justify-center gap-1 min-h-[44px] sm:min-h-[34px] rounded-md border border-zinc-800 bg-[#09090B] px-2.5 py-1 text-[11px] text-zinc-400 hover:text-rose-300 hover:border-rose-500/40"
                        title="Remove scene assignment without deleting file from IndexedDB"
                      >
                        <X className="h-3 w-3" />
                        <span>Clear Slot</span>
                      </button>
                    )}
                  </div>
                </div>

                {/* Scene Offline Voiceover Card (Phase 5.5.3) */}
                <SceneVoiceoverCard
                  scene={scene}
                  sceneIndex={index}
                  storyboard={storyboard}
                  evaluation={voiceoverEval}
                  ttsStatus={ttsStatus}
                  voices={ttsVoices}
                  ttsReadyForLang={ttsReadyForLang}
                  isAuthenticated={isAuthenticated}
                  activeGenerating={Boolean(generatingVoiceoverSceneIds?.has(scene.id))}
                  batchActive={voiceoverBatchState.active}
                  actionLocked={composing}
                  activeAudioSceneId={activeAudioSceneId}
                  onActivateSceneAudio={(targetId) => onActivateSceneAudio?.(targetId)}
                  onGenerateScene={(targetId, overrideParams) =>
                    onGenerateSceneVoiceover?.(targetId, overrideParams)
                  }
                  onCancelScene={(targetId) => onCancelSceneVoiceover?.(targetId)}
                  onRemoveVoiceover={(targetId) => {
                    if (composing || voiceoverBatchState.active) return;
                    setPendingConfirm({
                      kind: "remove_scene_voiceover",
                      sceneId: targetId,
                      sceneIndex: index,
                      sceneTitle: scene.title.trim() || "Untitled Scene",
                    });
                  }}
                  onUpdateVoiceoverVolume={(targetId, vol) =>
                    onUpdateSceneVoiceoverVolume?.(targetId, vol)
                  }
                  onAdjustSceneDuration={(targetId, nextDuration) =>
                    handleScenePatch(targetId, { duration: nextDuration })
                  }
                  onFocusSceneNarration={(targetId) => {
                    const el = narrationTextareaRefs.current[targetId];
                    if (el) {
                      el.focus();
                      el.scrollIntoView({ behavior: "smooth", block: "center" });
                    }
                  }}
                />

                {/* Scene Caption Editor & Live Preview Card (Phase 5.5.4) */}
                <SceneCaptionCard
                  scene={scene}
                  sceneIndex={index}
                  storyboard={storyboard}
                  evaluation={captionEval}
                  captionStyle={effectiveCaptionSettings.style}
                  captionsStatus={captionsStatus}
                  voiceoverAsset={voiceoverEval.asset}
                  visualThumbSrc={thumbSrc}
                  isAuthenticated={isAuthenticated}
                  activeGenerating={Boolean(generatingCaptionSceneIds?.has(scene.id))}
                  batchActive={captionBatchState.active}
                  actionLocked={composing}
                  activeAudioSceneId={activeAudioSceneId}
                  onActivateSceneAudio={(token) => onActivateSceneAudio?.(token)}
                  onGenerateScriptCaptions={(targetId) => onGenerateSceneScriptCaptions?.(targetId)}
                  onTranscribeAudioCaptions={(targetId) => onTranscribeSceneAudioCaptions?.(targetId)}
                  onCancelSceneCaptions={(targetId) => onCancelSceneCaptions?.(targetId)}
                  onUpdateSceneSegments={(targetId, nextSegs) =>
                    onUpdateSceneCaptionSegments?.(targetId, nextSegs)
                  }
                  onRemoveSceneCaptions={(targetId) => {
                    if (composing || captionBatchState.active) return;
                    setPendingConfirm({
                      kind: "remove_scene_captions",
                      sceneId: targetId,
                      sceneIndex: index,
                      sceneTitle: scene.title.trim() || "Untitled Scene",
                      hasManualEdits: captionEval.hasManualEdits,
                    });
                  }}
                  onTrimCuesToSceneDuration={(targetId) =>
                    onTrimSceneCaptionsToDuration?.(targetId)
                  }
                  onAdjustSceneDuration={(targetId, nextDuration) =>
                    handleScenePatch(targetId, { duration: nextDuration })
                  }
                />

                {/* Numeric & Dropdown Parameters */}
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-5 gap-3">
                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-duration`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Duration (sec)
                    </label>
                    <input
                      id={`scene-${scene.id}-duration`}
                      type="number"
                      min={0.5}
                      max={60}
                      step={0.5}
                      aria-label={`Scene ${index + 1} duration`}
                      value={scene.duration}
                      onChange={(e) => {
                        const parsed = Number(e.target.value);
                        if (!Number.isFinite(parsed)) return;
                        handleScenePatch(scene.id, {
                          duration: Math.max(0.5, Math.min(60, parsed)),
                        });
                      }}
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs font-mono text-zinc-100 tabular-nums focus:border-violet-500"
                    />
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-media-type`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Asset Type
                    </label>
                    <select
                      id={`scene-${scene.id}-media-type`}
                      value={scene.mediaType}
                      onChange={(e) =>
                        handleScenePatch(scene.id, {
                          mediaType: e.target.value as StoryboardMediaType,
                        })
                      }
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                    >
                      {STORYBOARD_MEDIA_TYPE_OPTIONS.map((opt) => (
                        <option key={opt.value} value={opt.value}>
                          {opt.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-transition`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Transition
                    </label>
                    <select
                      id={`scene-${scene.id}-transition`}
                      value={scene.transition}
                      onChange={(e) =>
                        handleScenePatch(scene.id, {
                          transition: e.target.value as TransitionType,
                        })
                      }
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                    >
                      {TRANSITION_OPTIONS.map((tr) => (
                        <option key={tr.value} value={tr.value}>
                          {tr.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-effect`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Visual Effect
                    </label>
                    <select
                      id={`scene-${scene.id}-effect`}
                      value={scene.effect}
                      onChange={(e) =>
                        handleScenePatch(scene.id, {
                          effect: e.target.value as EffectPreset,
                        })
                      }
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                    >
                      {EFFECT_PRESETS.map((eff) => (
                        <option key={eff.value} value={eff.value}>
                          {eff.label}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-camera-motion`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Camera Motion (Plan)
                    </label>
                    <select
                      id={`scene-${scene.id}-camera-motion`}
                      value={scene.cameraMotion}
                      onChange={(e) =>
                        handleScenePatch(scene.id, {
                          cameraMotion: e.target.value as StoryboardCameraMotion,
                        })
                      }
                      className="w-full min-w-0 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                    >
                      {CAMERA_MOTION_OPTIONS.map((cam) => (
                        <option key={cam.value} value={cam.value}>
                          {cam.label}
                        </option>
                      ))}
                    </select>
                  </div>
                </div>

                {/* Text Fields */}
                <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-narration`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Scene Narration
                    </label>
                    <textarea
                      id={`scene-${scene.id}-narration`}
                      ref={(el) => {
                        narrationTextareaRefs.current[scene.id] = el;
                      }}
                      rows={2}
                      maxLength={1500}
                      aria-label={`Scene ${index + 1} narration`}
                      value={scene.narration}
                      onChange={(e) =>
                        handleScenePatch(scene.id, { narration: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 resize-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-visual-description`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Visual Description
                    </label>
                    <textarea
                      id={`scene-${scene.id}-visual-description`}
                      rows={2}
                      maxLength={600}
                      aria-label={`Scene ${index + 1} visual description`}
                      value={scene.visualDescription}
                      onChange={(e) =>
                        handleScenePatch(scene.id, { visualDescription: e.target.value })
                      }
                      className="w-full rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 resize-none"
                    />
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-on-screen-text`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      On-Screen Text / Caption
                    </label>
                    <input
                      id={`scene-${scene.id}-on-screen-text`}
                      type="text"
                      maxLength={220}
                      aria-label={`Scene ${index + 1} on-screen text`}
                      value={scene.onScreenText}
                      onChange={(e) =>
                        handleScenePatch(scene.id, { onScreenText: e.target.value })
                      }
                      className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
                    />
                  </div>

                  <div className="min-w-0">
                    <label
                      htmlFor={`scene-${scene.id}-keywords`}
                      className="block text-[11px] font-medium text-zinc-400 mb-1"
                    >
                      Stock Media Search Keywords (comma-separated)
                    </label>
                    <input
                      id={`scene-${scene.id}-keywords`}
                      type="text"
                      maxLength={320}
                      aria-label={`Scene ${index + 1} search keywords`}
                      value={keywordsValue}
                      onChange={(e) => {
                        const raw = e.target.value;
                        setKeywordsDraftById((prev) => ({ ...prev, [scene.id]: raw }));
                        const parsed = raw
                          .split(",")
                          .map((item) => item.trim().slice(0, 60))
                          .filter(Boolean)
                          .slice(0, 8);
                        if (parsed.length > 0) {
                          handleScenePatch(scene.id, { mediaKeywords: parsed });
                        }
                      }}
                      onBlur={() => {
                        setKeywordsDraftById((prev) => {
                          const copy = { ...prev };
                          delete copy[scene.id];
                          return copy;
                        });
                      }}
                      className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
                    />
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      </div>

      {/* Library & Stock Picker Modal */}
      <MediaPickerModal
        open={pickerState.open}
        initialTab={pickerState.initialTab}
        scene={pickerScene}
        aspectRatio={storyboard.aspectRatio}
        mediaAssets={mediaAssets}
        isAuthenticated={isAuthenticated}
        onClose={() => setPickerState({ open: false, sceneId: null, initialTab: "library" })}
        onSelectLibraryAsset={(asset, sceneId) => onSelectLibraryAsset?.(asset, sceneId)}
        onUploadFilesForScene={async (files, sceneId) => {
          await onUploadSceneFile?.(files, sceneId);
        }}
        onImportStockResult={async (item, sceneId, signal) => {
          if (!onImportStockResult) {
            return { ok: false, error: "Stock media import handler is unavailable." };
          }
          return onImportStockResult(item, sceneId, signal);
        }}
      />

      {/* Local HTML5 Canvas Text Slide Generator Modal */}
      <SlideGeneratorModal
        open={Boolean(slideModalScene)}
        scene={slideModalScene}
        aspectRatio={storyboard.aspectRatio}
        language={storyboard.language}
        onClose={() => setSlideModalSceneId(null)}
        onGenerateAndAssign={async (result) => {
          await onGenerateAndAssignSlide?.(result);
        }}
      />

      {/* On-Demand Single-Asset Media Preview Modal */}
      {previewTarget && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
          <div
            ref={previewDialogRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby="scene-media-preview-title"
            className="w-full max-w-3xl max-h-[92vh] flex flex-col rounded-2xl border border-zinc-800 bg-[#111114] overflow-hidden shadow-2xl"
          >
            <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-zinc-800 shrink-0">
              <div className="min-w-0 flex-1">
                <p
                  id="scene-media-preview-title"
                  className="text-sm font-semibold text-white truncate"
                >
                  {previewTarget.scene.title} — {previewTarget.asset.name}
                </p>
                <p className="text-[11px] font-mono text-zinc-400 tabular-nums">
                  {previewTarget.asset.kind.toUpperCase()}
                  {previewTarget.asset.width && previewTarget.asset.height
                    ? ` · ${previewTarget.asset.width}×${previewTarget.asset.height}`
                    : ""}
                  {previewTarget.asset.kind === "video"
                    ? ` · ${formatTimecode(previewTarget.asset.duration)}`
                    : ""}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white shrink-0"
                aria-label="Close media preview"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex-1 overflow-y-auto bg-black flex items-center justify-center min-h-[220px] p-4">
              {previewTarget.asset.kind === "video" ? (
                <video
                  src={previewTarget.asset.objectUrl}
                  controls
                  autoPlay
                  className="max-h-[58vh] w-full rounded-lg"
                />
              ) : (
                <img
                  src={previewTarget.asset.objectUrl}
                  alt={previewTarget.asset.name}
                  className="max-h-[58vh] max-w-full object-contain rounded-lg"
                />
              )}
            </div>

            <div className="px-4 sm:px-5 py-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-between gap-3 text-xs text-zinc-400 shrink-0">
              <div className="min-w-0">
                {previewTarget.asset.creatorName && (
                  <span className="break-words">
                    Creator: {previewTarget.asset.creatorName}
                    {previewTarget.asset.licenseInfo ? ` · ${previewTarget.asset.licenseInfo}` : ""}
                  </span>
                )}
              </div>
              <button
                type="button"
                onClick={() => setPreviewTarget(null)}
                className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:text-white"
              >
                Close Preview
              </button>
            </div>
          </div>
        </div>
      )}
      <ConfirmDialog
        open={Boolean(pendingConfirm)}
        title={
          pendingConfirm?.kind === "remove_scene"
            ? `Remove Scene ${pendingConfirm.sceneIndex + 1}?`
            : pendingConfirm?.kind === "clear_media_assignments"
              ? "Clear All Scene Media Assignments?"
              : pendingConfirm?.kind === "clear_all_voiceovers"
                ? "Clear All Storyboard Voiceovers?"
                : pendingConfirm?.kind === "remove_scene_voiceover"
                  ? `Remove Scene ${pendingConfirm.sceneIndex + 1} Voiceover?`
                  : pendingConfirm?.kind === "remove_scene_captions"
                    ? `Clear Scene ${pendingConfirm.sceneIndex + 1} Captions?`
                    : ""
        }
        description={
          pendingConfirm?.kind === "remove_scene"
            ? `Remove Scene ${pendingConfirm.sceneIndex + 1} ("${pendingConfirm.sceneTitle}") from this storyboard? Its scene narration, media link, voiceover link, and timed captions in this card will be removed, and scene durations will need to match the target duration before composing or saving.`
            : pendingConfirm?.kind === "clear_media_assignments"
              ? `Unassign visual media from ${pendingConfirm.assignedCount} scene slot${pendingConfirm.assignedCount === 1 ? "" : "s"}? Uploaded and imported media files in your IndexedDB Media Library will remain intact.`
              : pendingConfirm?.kind === "clear_all_voiceovers"
                ? `Remove generated voiceover audio assignments from ${pendingConfirm.affectedCount} scene${pendingConfirm.affectedCount === 1 ? "" : "s"}? Narration scripts remain unchanged, and audio blobs in IndexedDB Media Library remain available.`
                : pendingConfirm?.kind === "remove_scene_voiceover"
                  ? `Remove the generated voiceover assignment from Scene ${pendingConfirm.sceneIndex + 1} ("${pendingConfirm.sceneTitle}")? The scene narration text stays intact.`
                  : pendingConfirm?.kind === "remove_scene_captions"
                    ? pendingConfirm.hasManualEdits
                      ? `Clear timed captions for Scene ${pendingConfirm.sceneIndex + 1} ("${pendingConfirm.sceneTitle}")? Your manual caption timing/text edits on this scene will be lost.`
                      : `Clear timed captions for Scene ${pendingConfirm.sceneIndex + 1} ("${pendingConfirm.sceneTitle}")?`
                    : ""
        }
        confirmLabel={
          pendingConfirm?.kind === "remove_scene"
            ? "Remove Scene"
            : pendingConfirm?.kind === "clear_media_assignments"
              ? "Clear Assignments"
              : pendingConfirm?.kind === "clear_all_voiceovers"
                ? "Clear Voiceovers"
                : pendingConfirm?.kind === "remove_scene_voiceover"
                  ? "Remove Voiceover"
                  : "Clear Captions"
        }
        onCancel={() => setPendingConfirm(null)}
        onConfirm={() => {
          const current = pendingConfirm;
          setPendingConfirm(null);
          if (!current) return;
          if (current.kind === "remove_scene") {
            handleRemoveScene(current.sceneId);
          } else if (current.kind === "clear_media_assignments") {
            handleClearAllAssignments();
          } else if (current.kind === "clear_all_voiceovers") {
            onClearAllVoiceovers?.();
          } else if (current.kind === "remove_scene_voiceover") {
            onRemoveSceneVoiceover?.(current.sceneId);
          } else if (current.kind === "remove_scene_captions") {
            onRemoveSceneCaptions?.(current.sceneId);
          }
        }}
      />
    </section>
  );
}
