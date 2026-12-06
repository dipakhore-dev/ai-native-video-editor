import type {
  ExportAttempt,
  Project,
  StoryboardCaptionSummary,
  StoryboardCompositionReadiness,
  StoryboardMediaSummary,
  StoryboardVoiceoverSummary,
  VideoStoryboard,
} from "../types/studio";

export type WorkflowStageState =
  | "complete"
  | "processing"
  | "action_needed"
  | "failed"
  | "optional_skipped";

export type WorkflowStageId =
  | "storyboard"
  | "media"
  | "voiceover"
  | "captions"
  | "composition"
  | "export";

export interface WorkflowStageItem {
  id: WorkflowStageId;
  label: string;
  state: WorkflowStageState;
  detail: string;
}

export interface WorkflowStageSummary {
  stages: WorkflowStageItem[];
  overallLabel: string;
  overallState: WorkflowStageState;
  latestProjectExport: ExportAttempt | null;
  hasVerifiedMp4: boolean;
  needsRecompose: boolean;
}

export interface DeriveWorkflowStageSummaryInput {
  storyboard: VideoStoryboard;
  durationValid: boolean;
  mediaSummary: StoryboardMediaSummary;
  voiceoverSummary: StoryboardVoiceoverSummary;
  captionSummary: StoryboardCaptionSummary;
  compositionReadiness: StoryboardCompositionReadiness;
  lastComposedProject: Project | null;
  exportAttempts?: ExportAttempt[];
  composing?: boolean;
  voiceoverGenerating?: boolean;
  captionGenerating?: boolean;
}

/**
 * Pure derived workflow readiness & stage summary computed from single-source
 * storyboard, composed project, and export history records. Avoids duplicate
 * persisted state flags that could go stale when media, scripts, or projects change.
 */
export function deriveWorkflowStageSummary(
  input: DeriveWorkflowStageSummaryInput
): WorkflowStageSummary {
  const {
    storyboard,
    durationValid,
    mediaSummary,
    voiceoverSummary,
    captionSummary,
    compositionReadiness,
    lastComposedProject,
    exportAttempts = [],
    composing = false,
    voiceoverGenerating = false,
    captionGenerating = false,
  } = input;

  const storyboardStage: WorkflowStageItem = {
    id: "storyboard",
    label: "1. Storyboard",
    state: durationValid && storyboard.scenes.length > 0 ? "complete" : "action_needed",
    detail: durationValid
      ? `${storyboard.scenes.length} scene(s) · ${storyboard.totalDuration}s`
      : "Adjust scene durations to match target",
  };

  const mediaStage: WorkflowStageItem = {
    id: "media",
    label: "2. Visual Media",
    state:
      mediaSummary.missingOrInvalidCount > 0
        ? "failed"
        : mediaSummary.isMediaReady
          ? "complete"
          : "action_needed",
    detail:
      mediaSummary.missingOrInvalidCount > 0
        ? `${mediaSummary.missingOrInvalidCount} missing local asset(s)`
        : mediaSummary.isMediaReady
          ? `${mediaSummary.assignedCount}/${mediaSummary.totalScenes} ready`
          : `${mediaSummary.unassignedCount} scene(s) need visuals`,
  };

  const voiceoverStage: WorkflowStageItem = {
    id: "voiceover",
    label: "3. Voiceover",
    state: voiceoverGenerating
      ? "processing"
      : voiceoverSummary.failedCount > 0 || voiceoverSummary.missingCount > 0
        ? "failed"
        : voiceoverSummary.spokenScenes === 0
          ? "optional_skipped"
          : voiceoverSummary.isVoiceoverReady
            ? "complete"
            : "action_needed",
    detail: voiceoverGenerating
      ? "Synthesizing audio..."
      : voiceoverSummary.failedCount > 0 || voiceoverSummary.missingCount > 0
        ? `${voiceoverSummary.failedCount + voiceoverSummary.missingCount} scene(s) need retry/relink`
        : voiceoverSummary.spokenScenes === 0
          ? "Optional · no spoken narration"
          : `${voiceoverSummary.readyCount}/${voiceoverSummary.spokenScenes} ready`,
  };

  const captionsEnabled =
    storyboard.captionSettings?.enabled ?? storyboard.settings.captionsEnabled;
  const captionsStage: WorkflowStageItem = {
    id: "captions",
    label: "4. Captions",
    state: captionGenerating
      ? "processing"
      : captionSummary.failedCount > 0
        ? "failed"
        : !captionsEnabled || captionSummary.captionableScenes === 0
          ? "optional_skipped"
          : captionSummary.isCaptionsReady
            ? "complete"
            : "action_needed",
    detail: captionGenerating
      ? "Generating cues..."
      : captionSummary.failedCount > 0
        ? `${captionSummary.failedCount} scene(s) failed`
        : !captionsEnabled || captionSummary.captionableScenes === 0
          ? "Optional · disabled or silent"
          : captionSummary.isCaptionsReady
            ? `${captionSummary.totalCueCount} cues ready`
            : `${captionSummary.readyCount}/${captionSummary.captionableScenes} scenes`,
  };

  const composedUpdatedAtMs = lastComposedProject?.updatedAt
    ? Date.parse(lastComposedProject.updatedAt)
    : NaN;
  const storyboardUpdatedAtMs = Date.parse(storyboard.updatedAt);
  const needsRecompose = Boolean(
    lastComposedProject &&
      Number.isFinite(composedUpdatedAtMs) &&
      Number.isFinite(storyboardUpdatedAtMs) &&
      storyboardUpdatedAtMs > composedUpdatedAtMs + 1500
  );

  const compositionStage: WorkflowStageItem = {
    id: "composition",
    label: "5. Timeline & FX",
    state: composing
      ? "processing"
      : lastComposedProject && !needsRecompose
        ? "complete"
        : "action_needed",
    detail: composing
      ? "Composing 4-track project..."
      : lastComposedProject
        ? needsRecompose
          ? "Storyboard edited — re-compose"
          : `Composed (${lastComposedProject.clips.length} clips)`
        : compositionReadiness.ready
          ? "Ready to compose timeline"
          : "Resolve blockers before composing",
  };

  const matchingExports = lastComposedProject
    ? exportAttempts.filter((item) => item.projectId === lastComposedProject.id)
    : [];
  const latestProjectExport = matchingExports[0] ?? null;
  const latestCompletedExport =
    matchingExports.find((item) => item.status === "completed") ?? null;
  const hasVerifiedMp4 = Boolean(latestCompletedExport?.validated);

  const exportStage: WorkflowStageItem = {
    id: "export",
    label: "6. MP4 Delivery",
    state: !lastComposedProject
      ? "action_needed"
      : latestCompletedExport
        ? "complete"
        : latestProjectExport?.status === "failed" ||
            latestProjectExport?.status === "integration_required"
          ? "failed"
          : "action_needed",
    detail: !lastComposedProject
      ? "Compose timeline first"
      : latestCompletedExport
        ? latestCompletedExport.validated
          ? "Verified MP4 ready"
          : "MP4 exported"
        : latestProjectExport?.status === "failed" ||
            latestProjectExport?.status === "integration_required"
          ? "Export failed — retry in Editor/Exports"
          : latestProjectExport?.status === "cancelled"
            ? "Export cancelled"
            : "Ready to export in Editor",
  };

  const stages: WorkflowStageItem[] = [
    storyboardStage,
    mediaStage,
    voiceoverStage,
    captionsStage,
    compositionStage,
    exportStage,
  ];

  const anyFailed = stages.some((s) => s.state === "failed");
  const anyProcessing = stages.some((s) => s.state === "processing");
  const overallState: WorkflowStageState = anyFailed
    ? "failed"
    : anyProcessing
      ? "processing"
      : exportStage.state === "complete"
        ? "complete"
        : "action_needed";

  const overallLabel = anyFailed
    ? "Action needed on failed stage"
    : anyProcessing
      ? "Pipeline task in progress"
      : exportStage.state === "complete"
        ? hasVerifiedMp4
          ? "Verified MP4 Delivered"
          : "MP4 Delivered"
        : compositionStage.state === "complete"
          ? "Ready to Export MP4"
          : compositionReadiness.ready
            ? "Ready to Compose Timeline"
            : "Prepare Storyboard Assets";

  return {
    stages,
    overallLabel,
    overallState,
    latestProjectExport,
    hasVerifiedMp4,
    needsRecompose,
  };
}
