import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  X,
  Download,
  AlertCircle,
  FileJson,
  ArrowRight,
  CheckCircle2,
  Loader2,
  LogIn,
  Captions,
  Ban,
  Cpu,
  Zap,
  ShieldCheck,
} from "lucide-react";
import { useStudio } from "../../context/StudioContext";
import {
  cancelExportMp4,
  exportTimelineMp4,
  fetchExportProgress,
  fetchVideoProcessorStatus,
  type VideoProcessorStatusResponse,
} from "../../services/api";
import type {
  ExportProfileId,
  ExportRetryConfig,
  HardwareEncodingMode,
  Project,
  RenderTimelinePayload,
} from "../../types/studio";
import { formatBytes, formatTimecode, resolveClipSourceFile } from "../../utils/media";
import { getSubtitleStyle } from "../../utils/subtitles";
import { buildStructuredTimelineSpec, resolveDimensions } from "../../utils/timeline";
import { useDialogAccessibility } from "../../utils/useDialogAccessibility";

interface ExportModalProps {
  project: Project;
  totalDuration: number;
  initialRetryConfig?: ExportRetryConfig | null;
  onClose: () => void;
}

interface ExportFeedbackState {
  kind: "success" | "error" | "cancelled" | "integration" | "auth";
  message: string;
  downloadUrl?: string;
  filename?: string;
  sizeBytes?: number;
}

interface LiveExportProgress {
  stage: string;
  stageLabel: string;
  progress: number;
  measurable: boolean;
  elapsedMs: number;
}

interface ExportProfileOptionMeta {
  id: ExportProfileId;
  label: string;
  resolutionPreset: "720p" | "1080p";
  tradeoff: string;
}

const EXPORT_PROFILE_OPTIONS: Record<ExportProfileId, ExportProfileOptionMeta> = {
  fast_preview: {
    id: "fast_preview",
    label: "Fast Preview (720p)",
    resolutionPreset: "720p",
    tradeoff: "720p · Ultrafast · Smaller file · Fastest render",
  },
  balanced: {
    id: "balanced",
    label: "Balanced (1080p)",
    resolutionPreset: "1080p",
    tradeoff: "1080p · Veryfast · Balanced size & crisp quality",
  },
  high_quality: {
    id: "high_quality",
    label: "High Quality (1080p)",
    resolutionPreset: "1080p",
    tradeoff: "1080p · Medium · Larger file · Best detail retention",
  },
};

function formatElapsedDuration(ms: number): string {
  const totalSec = Math.max(0, Math.floor(ms / 1000));
  const mins = Math.floor(totalSec / 60);
  const secs = totalSec % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export const MAX_LOCAL_MP4_EXPORT_DURATION_SEC = 300;

export function validateTimelineForLocalMp4(
  project: Project,
  format: "mp4" | "webm" | "mov",
  resolution: string,
  fps: number
): string | null {
  if (format !== "mp4") {
    return `Format '${format.toUpperCase()}' is not supported. Synchronous local FFmpeg export supports MP4 (H.264) only.`;
  }

  if (resolution === "3840x2160") {
    return "4K export is not supported in synchronous local MP4 export. Choose 1080p or 720p.";
  }

  if (![24, 30, 60].includes(fps)) {
    return `Frame rate ${fps} fps is not supported. Choose 24, 30, or 60 fps.`;
  }

  if (project.clips.length === 0) {
    return "Timeline is empty. Add at least one video or image clip to track V1 before exporting.";
  }

  if (project.clips.length > 24) {
    return "Synchronous local MP4 export supports up to 24 clips (up to 8 per track).";
  }

  const v1Clips = [];
  const v2Clips = [];
  const t1Clips = [];
  const a1Clips = [];

  for (const clip of project.clips) {
    if ((clip.kind === "video" || clip.kind === "image") && clip.trackId === "track_v1") {
      v1Clips.push(clip);
    } else if ((clip.kind === "image" || clip.kind === "video") && clip.trackId === "track_v2") {
      v2Clips.push(clip);
    } else if (clip.kind === "text" && clip.trackId === "track_t1") {
      t1Clips.push(clip);
    } else if (clip.kind === "audio" && clip.trackId === "track_a1") {
      a1Clips.push(clip);
    } else {
      return `Clip '${clip.name}' (${clip.kind} on '${clip.trackId}') is not a supported track/type combination for MP4 export.`;
    }

    if (clip.kind !== "text" && clip.needsRelink) {
      return `Clip '${clip.name}' is missing from local IndexedDB storage. Use "Re-link File" in the Media Bin or Timeline before exporting.`;
    }
    if (!Number.isFinite(clip.startTime) || clip.startTime < 0) {
      return `Clip '${clip.name}' has an invalid timeline start time.`;
    }
    if (!Number.isFinite(clip.duration) || clip.duration <= 0) {
      return `Clip '${clip.name}' must have a positive duration greater than 0s.`;
    }
    if (!Number.isFinite(clip.speed) || clip.speed < 0.5 || clip.speed > 2.0) {
      return `Clip '${clip.name}' uses unsupported ${clip.speed}x speed. Supported export speed range is 0.5x to 2.0x.`;
    }
    if (!Number.isFinite(clip.volume) || clip.volume < 0 || clip.volume > 2) {
      return `Clip '${clip.name}' volume (${Math.round(clip.volume * 100)}%) must be between 0% and 200%.`;
    }
    const fadeIn = clip.fadeInSec ?? 0;
    const fadeOut = clip.fadeOutSec ?? 0;
    if (fadeIn < 0 || fadeIn > 30 || fadeOut < 0 || fadeOut > 30) {
      return `Clip '${clip.name}' fade-in/fade-out durations must be between 0s and 30s.`;
    }
    if (!Number.isFinite(clip.opacity) || clip.opacity < 0 || clip.opacity > 1) {
      return `Clip '${clip.name}' opacity (${Math.round(clip.opacity * 100)}%) must be between 0% and 100%.`;
    }
    if (
      clip.rotation !== undefined &&
      (!Number.isFinite(clip.rotation) || clip.rotation < -360 || clip.rotation > 360)
    ) {
      return `Clip '${clip.name}' rotation must be between -360 and 360 degrees.`;
    }
    if (clip.keyframes && clip.keyframes.length > 256) {
      return `Clip '${clip.name}' exceeds the 256-keyframe export limit.`;
    }
    if (clip.keyframes) {
      for (const kf of clip.keyframes) {
        if (!Number.isFinite(kf.timeSec) || kf.timeSec < 0 || !Number.isFinite(kf.value)) {
          return `Clip '${clip.name}' contains invalid keyframe timing or value.`;
        }
      }
    }
    for (const [label, tr] of [
      ["Transition In", clip.transitionIn],
      ["Transition Out", clip.transitionOut],
    ] as const) {
      if (
        tr &&
        tr.type !== "none" &&
        (!Number.isFinite(tr.durationSec) || tr.durationSec < 0.2 || tr.durationSec > 2.0)
      ) {
        return `Clip '${clip.name}' ${label} duration must be between 0.2s and 2.0s.`;
      }
    }
  }

  if (v1Clips.length === 0) {
    return "Timeline must include at least one video or image clip on track V1 before exporting MP4.";
  }
  if (
    v1Clips.length > 8 ||
    v2Clips.length > 8 ||
    t1Clips.length > 8 ||
    a1Clips.length > 8
  ) {
    return "Synchronous local MP4 export supports up to 8 clips per track.";
  }

  const sortedV1 = [...v1Clips].sort((a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id));
  if (sortedV1[0].startTime > 0.15) {
    return "Timeline starts with an empty gap before the first V1 clip. Move the first clip to 00:00 before exporting.";
  }

  let totalV1Duration = 0;
  for (let i = 0; i < sortedV1.length; i++) {
    totalV1Duration += sortedV1[i].duration;
    if (i < sortedV1.length - 1) {
      const curEnd = sortedV1[i].startTime + sortedV1[i].duration;
      const gap = sortedV1[i + 1].startTime - curEnd;
      if (gap < -0.05) {
        return "Overlapping clips on track V1 are not supported in FFmpeg MP4 export. Arrange clips sequentially without overlap.";
      }
      if (gap > 0.15) {
        return "Empty gaps between clips on track V1 are not supported in FFmpeg MP4 export. Close timeline gaps before exporting.";
      }
    }
  }

  if (totalV1Duration > MAX_LOCAL_MP4_EXPORT_DURATION_SEC) {
    return `Combined timeline duration (${totalV1Duration.toFixed(1)}s) exceeds the ${MAX_LOCAL_MP4_EXPORT_DURATION_SEC}s (5-minute) synchronous MP4 export limit.`;
  }

  return null;
}

function triggerBrowserDownload(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
}

export function ExportModal({
  project,
  totalDuration,
  initialRetryConfig,
  onClose,
}: ExportModalProps) {
  const { mediaAssets, idbHydrating, recordExportAttempt, navigate, setExportInProgress } = useStudio();
  const [format, setFormat] = useState<"mp4" | "webm" | "mov">(
    initialRetryConfig?.format ?? "mp4"
  );
  const [exportProfile, setExportProfile] = useState<ExportProfileId>(
    initialRetryConfig?.exportProfile ??
      (project.resolution === "720p" ? "fast_preview" : "balanced")
  );
  const [encodingMode, setEncodingMode] = useState<HardwareEncodingMode>(
    initialRetryConfig?.encodingMode ?? "auto"
  );
  const [processorCaps, setProcessorCaps] = useState<{
    loading: boolean;
    reachable: boolean;
    hardwareEncoders: string[];
    recommendedEncoder: string;
  }>({
    loading: true,
    reachable: false,
    hardwareEncoders: [],
    recommendedEncoder: "libx264",
  });

  const activeProfileMeta = EXPORT_PROFILE_OPTIONS[exportProfile];
  const resolvedDims = useMemo(
    () => resolveDimensions(project.aspectRatio, activeProfileMeta.resolutionPreset),
    [project.aspectRatio, activeProfileMeta.resolutionPreset]
  );
  const resolution = `${resolvedDims.width}x${resolvedDims.height}`;

  const validSubtitles = useMemo(
    () =>
      (project.subtitles ?? []).filter(
        (s) => s.text.trim().length > 0 && Number.isFinite(s.start) && Number.isFinite(s.end) && s.end > s.start && s.start >= 0
      ),
    [project.subtitles]
  );
  const subtitleStyle = useMemo(() => getSubtitleStyle(project), [project]);

  const [fps, setFps] = useState<number>(initialRetryConfig?.fps ?? project.fps);
  const [burnSubtitles, setBurnSubtitles] = useState<boolean>(
    initialRetryConfig?.burnSubtitles !== undefined
      ? initialRetryConfig.burnSubtitles && validSubtitles.length > 0
      : validSubtitles.length > 0
  );
  const [submitting, setSubmitting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [liveProgress, setLiveProgress] = useState<LiveExportProgress | null>(null);
  const [feedback, setFeedback] = useState<ExportFeedbackState | null>(null);
  const [previewPlaybackError, setPreviewPlaybackError] = useState<string | null>(null);

  const isRestoringLocalMedia = useMemo(
    () => Boolean(idbHydrating && project.clips.some((c) => c.kind !== "text" && !c.objectUrl)),
    [idbHydrating, project.clips]
  );
  const missingRelinkCount = useMemo(
    () =>
      idbHydrating
        ? 0
        : project.clips.filter((c) => c.kind !== "text" && c.needsRelink).length,
    [idbHydrating, project.clips]
  );
  const preflightSummary = useMemo(() => {
    let effectsCount = 0;
    let transitionsCount = 0;
    let kenBurnsCount = 0;
    let audioCount = 0;
    for (const c of project.clips) {
      if (
        c.effects &&
        ((c.effects.preset && c.effects.preset !== "none") ||
          Math.abs(c.effects.brightness) > 0.01 ||
          Math.abs(c.effects.contrast - 1) > 0.01 ||
          Math.abs(c.effects.saturation - 1) > 0.01 ||
          c.effects.blur > 0.05)
      ) {
        effectsCount += 1;
      }
      if (
        (c.transitionIn && c.transitionIn.type !== "none") ||
        (c.transitionOut && c.transitionOut.type !== "none")
      ) {
        transitionsCount += 1;
      }
      if (c.kind === "image" && c.keyframes && c.keyframes.length >= 2) {
        kenBurnsCount += 1;
      }
      if (c.kind === "audio" && !c.muted) {
        audioCount += 1;
      }
    }
    return { effectsCount, transitionsCount, kenBurnsCount, audioCount };
  }, [project.clips]);

  const dialogRef = useRef<HTMLDivElement | null>(null);
  const activeJobIdRef = useRef<string | null>(null);
  const abortControllerRef = useRef<AbortController | null>(null);
  const cancellingRef = useRef(false);
  const uploadCompletedRef = useRef(false);
  const cancelPromiseRef = useRef<Promise<unknown> | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const elapsedTimerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const stopProgressTimers = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
    if (elapsedTimerRef.current !== null) {
      window.clearInterval(elapsedTimerRef.current);
      elapsedTimerRef.current = null;
    }
  };

  useEffect(() => {
    let active = true;
    void fetchVideoProcessorStatus().then((res) => {
      if (!active) return;
      if (res.ok && res.data) {
        const data: VideoProcessorStatusResponse = res.data;
        const hw = data.capabilities?.hardwareEncoders ?? data.processor?.hardwareEncoders ?? [];
        const rec = data.capabilities?.recommendedEncoder ?? data.processor?.recommendedEncoder ?? "libx264";
        setProcessorCaps({
          loading: false,
          reachable: Boolean(data.processor?.reachable),
          hardwareEncoders: hw,
          recommendedEncoder: rec,
        });
      } else {
        setProcessorCaps({
          loading: false,
          reachable: false,
          hardwareEncoders: [],
          recommendedEncoder: "libx264",
        });
      }
    });
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    return () => {
      if (feedback?.downloadUrl) {
        URL.revokeObjectURL(feedback.downloadUrl);
      }
    };
  }, [feedback?.downloadUrl]);

  useEffect(() => {
    setExportInProgress(submitting);
    return () => setExportInProgress(false);
  }, [setExportInProgress, submitting]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape" && !submitting) {
        e.preventDefault();
        onClose();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose, submitting]);

  useEffect(() => {
    return () => {
      stopProgressTimers();
      if (abortControllerRef.current && !abortControllerRef.current.signal.aborted) {
        abortControllerRef.current.abort();
        if (activeJobIdRef.current && !cancellingRef.current) {
          cancellingRef.current = true;
          void cancelExportMp4(activeJobIdRef.current, {
            keepalive: true,
            allowPrecreate: true,
          });
        }
      }
    };
  }, []);

  const structuredSpec = useMemo(() => {
    const base = buildStructuredTimelineSpec(project, resolution, fps);
    return {
      ...base,
      exportProfile,
      encodingMode,
      project: {
        ...base.project,
        resolution: activeProfileMeta.resolutionPreset,
        width: resolvedDims.width,
        height: resolvedDims.height,
      },
    };
  }, [
    project,
    resolution,
    fps,
    exportProfile,
    encodingMode,
    activeProfileMeta.resolutionPreset,
    resolvedDims.width,
    resolvedDims.height,
  ]);

  const snapshotJson = useMemo(() => JSON.stringify(structuredSpec, null, 2), [structuredSpec]);

  const handleCancelExport = async () => {
    if (!submitting || cancellingRef.current) return;
    cancellingRef.current = true;
    setCancelling(true);
    stopProgressTimers();
    setLiveProgress((prev) =>
      prev
        ? {
            ...prev,
            stage: "cancelled",
            stageLabel: "Cancelling export & stopping FFmpeg...",
            measurable: false,
          }
        : {
            stage: "cancelled",
            stageLabel: "Cancelling export & stopping FFmpeg...",
            progress: 0,
            measurable: false,
            elapsedMs: Date.now() - startedAtRef.current,
          }
    );
    const jobId = activeJobIdRef.current;
    const cancelReq = jobId
      ? cancelExportMp4(jobId, { allowPrecreate: true }).catch(() => undefined)
      : Promise.resolve();
    cancelPromiseRef.current = cancelReq;

    if (!uploadCompletedRef.current) {
      abortControllerRef.current?.abort();
      await cancelReq;
    } else {
      await Promise.race([
        cancelReq,
        new Promise<void>((resolve) => window.setTimeout(resolve, 5000)),
      ]);
      abortControllerRef.current?.abort();
    }
  };

  const handleExportSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting || isRestoringLocalMedia) return;
    if (feedback?.downloadUrl) {
      URL.revokeObjectURL(feedback.downloadUrl);
    }
    setFeedback(null);
    setPreviewPlaybackError(null);

    const shouldBurnSubtitles = burnSubtitles && validSubtitles.length > 0;
    const validationError = validateTimelineForLocalMp4(project, format, resolution, fps);
    if (validationError) {
      setFeedback({ kind: "error", message: validationError });
      recordExportAttempt({
        id: `exp_${Date.now()}`,
        projectId: project.id,
        projectName: project.name,
        aspectRatio: project.aspectRatio,
        resolution,
        exportProfile,
        encodingMode,
        format,
        fps,
        clipCount: project.clips.length,
        totalDuration,
        exportDurationMs: 0,
        burnSubtitles: shouldBurnSubtitles,
        status: "failed",
        message: validationError,
        requestedAt: new Date().toISOString(),
        timelineSnapshotJson: snapshotJson,
      });
      return;
    }

    const clientJobId =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `exp_${Date.now().toString(36)}_${Math.random().toString(36).slice(2, 10)}`;
    const abortController = new AbortController();
    activeJobIdRef.current = clientJobId;
    abortControllerRef.current = abortController;
    cancellingRef.current = false;
    uploadCompletedRef.current = false;
    cancelPromiseRef.current = null;
    startedAtRef.current = Date.now();

    setCancelling(false);
    setSubmitting(true);
    setLiveProgress({
      stage: "preparing",
      stageLabel: "Reading local media assets",
      progress: 0,
      measurable: false,
      elapsedMs: 0,
    });

    elapsedTimerRef.current = window.setInterval(() => {
      if (cancellingRef.current) return;
      setLiveProgress((prev) =>
        prev ? { ...prev, elapsedMs: Date.now() - startedAtRef.current } : prev
      );
    }, 250);

    try {
      const sortedClips = [...project.clips].sort(
        (a, b) => a.startTime - b.startTime || a.id.localeCompare(b.id)
      );

      // Deduplicate source binary uploads when a single video is split into multiple clips
      const uniqueFiles: File[] = [];
      const sourceKeyToIndex = new Map<string, number>();
      const clipFileIndexById: Record<string, number> = {};

      for (const clip of sortedClips) {
        if (clip.kind === "text") {
          continue;
        }
        const key = clip.assetId || clip.objectUrl || clip.id;
        let idx = sourceKeyToIndex.get(key);
        if (idx === undefined) {
          const fileObj = await resolveClipSourceFile(clip, mediaAssets);
          idx = uniqueFiles.length;
          uniqueFiles.push(fileObj);
          sourceKeyToIndex.set(key, idx);
        }
        clipFileIndexById[clip.id] = idx;
      }

      if (cancellingRef.current || abortController.signal.aborted) {
        stopProgressTimers();
        const pendingCancel = cancelPromiseRef.current as Promise<unknown> | null;
        if (pendingCancel) {
          await pendingCancel.catch(() => undefined);
        }
        cancellingRef.current = false;
        uploadCompletedRef.current = false;
        cancelPromiseRef.current = null;
        activeJobIdRef.current = null;
        abortControllerRef.current = null;
        setSubmitting(false);
        setCancelling(false);
        setLiveProgress(null);
        const cancelMsg = "Export cancelled by user before upload started.";
        setFeedback({
          kind: "cancelled",
          message: cancelMsg,
        });
        recordExportAttempt({
          id: clientJobId,
          clientJobId,
          projectId: project.id,
          projectName: project.name,
          aspectRatio: project.aspectRatio,
          resolution,
          exportProfile,
          encodingMode,
          format,
          fps,
          clipCount: project.clips.length,
          totalDuration,
          exportDurationMs: Math.max(0, Date.now() - startedAtRef.current),
          burnSubtitles: shouldBurnSubtitles,
          status: "cancelled",
          message: cancelMsg,
          requestedAt: new Date().toISOString(),
          timelineSnapshotJson: snapshotJson,
        });
        return;
      }

      const resolutionPreset = activeProfileMeta.resolutionPreset;
      const exportSpec: RenderTimelinePayload & { format: "mp4" } = {
        ...structuredSpec,
        format: "mp4",
        exportProfile,
        encodingMode,
        project: {
          ...structuredSpec.project,
          resolution: resolutionPreset,
          width: resolvedDims.width,
          height: resolvedDims.height,
        },
        clips: structuredSpec.clips.map((c) => {
          if (c.kind === "text") {
            return c;
          }
          return {
            ...c,
            fileIndex: clipFileIndexById[c.id] ?? 0,
          };
        }),
        ...(shouldBurnSubtitles
          ? {
              burnSubtitles: true,
              subtitles: validSubtitles,
              subtitleStyle,
            }
          : {}),
      };

      const formData = new FormData();
      for (const fileObj of uniqueFiles) {
        formData.append("videos", fileObj, fileObj.name);
      }
      formData.append("format", "mp4");
      formData.append("resolution", resolutionPreset);
      formData.append("exportProfile", exportProfile);
      formData.append("encodingMode", encodingMode);
      formData.append("fps", String(fps));
      formData.append("aspectRatio", project.aspectRatio);
      formData.append("timelineSpec", JSON.stringify(exportSpec));
      formData.append("clientJobId", clientJobId);
      if (/^[a-f\d]{24}$/i.test(project.id)) {
        formData.append("projectId", project.id);
      }

      uploadCompletedRef.current = false;
      setLiveProgress({
        stage: "uploading",
        stageLabel: "Uploading media to local processor",
        progress: 0,
        measurable: false,
        elapsedMs: Date.now() - startedAtRef.current,
      });

      const pollServerProgress = async () => {
        if (
          cancellingRef.current ||
          abortController.signal.aborted ||
          !uploadCompletedRef.current
        ) {
          return;
        }
        const snapRes = await fetchExportProgress(clientJobId);
        if (
          !snapRes.ok ||
          !snapRes.data?.progress ||
          cancellingRef.current ||
          abortController.signal.aborted
        ) {
          return;
        }
        const snap = snapRes.data.progress;
        if (snap.cancelled || snap.status === "cancelled") {
          cancellingRef.current = true;
          setCancelling(true);
          stopProgressTimers();
          abortController.abort();
          return;
        }
        setLiveProgress({
          stage: snap.stage,
          stageLabel: snap.stageLabel,
          progress: snap.progress,
          measurable: snap.measurable,
          elapsedMs: Math.max(snap.elapsedMs, Date.now() - startedAtRef.current),
        });
      };

      pollTimerRef.current = window.setInterval(() => {
        void pollServerProgress();
      }, 450);

      const res = await exportTimelineMp4(formData, {
        clientJobId,
        signal: abortController.signal,
        onUploadProgress: (pct) => {
          if (
            cancellingRef.current ||
            abortController.signal.aborted ||
            uploadCompletedRef.current
          ) {
            return;
          }
          setLiveProgress({
            stage: "uploading",
            stageLabel:
              pct !== null
                ? `Uploading media (${pct}%)`
                : "Uploading media to local processor",
            progress: pct ?? 0,
            measurable: pct !== null,
            elapsedMs: Date.now() - startedAtRef.current,
          });
        },
        onUploadComplete: () => {
          uploadCompletedRef.current = true;
          if (cancellingRef.current || abortController.signal.aborted) return;
          setLiveProgress((prev) => ({
            stage: "processing",
            stageLabel: "Starting FFmpeg render pipeline",
            progress: 5,
            measurable: false,
            elapsedMs: prev ? Date.now() - startedAtRef.current : 0,
          }));
          void pollServerProgress();
        },
      });

      stopProgressTimers();
      const pendingCancel = cancelPromiseRef.current as Promise<unknown> | null;
      if (pendingCancel) {
        await pendingCancel.catch(() => undefined);
      }

      const wasCancelled = Boolean(
        res.cancelled ||
          res.status === 499 ||
          cancellingRef.current ||
          abortController.signal.aborted
      );
      cancellingRef.current = false;
      uploadCompletedRef.current = false;
      cancelPromiseRef.current = null;
      setSubmitting(false);
      setCancelling(false);
      setLiveProgress(null);
      activeJobIdRef.current = null;
      abortControllerRef.current = null;

      const elapsedMs = Math.max(0, Date.now() - startedAtRef.current);

      if (wasCancelled) {
        const cancelMsg = "Export cancelled and temporary processing files were cleaned up.";
        setFeedback({ kind: "cancelled", message: cancelMsg });
        recordExportAttempt({
          id: clientJobId,
          clientJobId,
          serverJobId: res.jobId || undefined,
          projectId: project.id,
          projectName: project.name,
          aspectRatio: project.aspectRatio,
          resolution,
          exportProfile,
          encodingMode,
          format,
          fps,
          clipCount: project.clips.length,
          totalDuration,
          exportDurationMs: elapsedMs,
          burnSubtitles: shouldBurnSubtitles,
          status: "cancelled",
          message: cancelMsg,
          requestedAt: new Date().toISOString(),
          timelineSnapshotJson: snapshotJson,
        });
        return;
      }

      if (res.ok && res.data) {
        if (!res.data.blob || res.data.blob.size === 0) {
          throw new Error("Export completed with an empty MP4 output file.");
        }
        const downloadUrl = URL.createObjectURL(res.data.blob);
        triggerBrowserDownload(downloadUrl, res.data.filename);

        const elapsedSec = Math.max(1, Math.round(elapsedMs / 1000));
        const encoderNote = res.data.encoderUsed
          ? `${activeProfileMeta.label} · ${res.data.encoderUsed}${res.data.hardwareFallbackUsed ? " (CPU fallback)" : ""}`
          : activeProfileMeta.label;
        const validatedNote = res.data.validated ? " · Verified MP4" : "";
        const successMsg = `Exported ${res.data.filename} (${formatBytes(res.data.sizeBytes)}, ${encoderNote}${validatedNote}) in ${elapsedSec}s.`;
        setFeedback({
          kind: "success",
          message: successMsg,
          downloadUrl,
          filename: res.data.filename,
          sizeBytes: res.data.sizeBytes,
        });

        recordExportAttempt(
          {
            id: clientJobId,
            clientJobId,
            serverJobId: res.data.jobId || undefined,
            projectId: project.id,
            projectName: project.name,
            aspectRatio: project.aspectRatio,
            resolution,
            exportProfile,
            encodingMode,
            encoderUsed: res.data.encoderUsed,
            format,
            fps,
            clipCount: project.clips.length,
            totalDuration,
            exportDurationMs: elapsedMs,
            burnSubtitles: shouldBurnSubtitles,
            status: "completed",
            message: successMsg,
            requestedAt: new Date().toISOString(),
            timelineSnapshotJson: snapshotJson,
            outputFilename: res.data.filename,
            outputSizeBytes: res.data.sizeBytes,
            validated: res.data.validated,
            outputDurationSeconds: res.data.outputDurationSeconds,
            outputDimensions: res.data.outputDimensions,
          },
          res.data.blob
        );
        return;
      }

      if (res.status === 401) {
        const authMsg =
          "Sign in to your account before exporting MP4 video through the backend FFmpeg worker.";
        setFeedback({ kind: "auth", message: authMsg });
        recordExportAttempt({
          id: clientJobId,
          clientJobId,
          serverJobId: res.jobId || undefined,
          projectId: project.id,
          projectName: project.name,
          aspectRatio: project.aspectRatio,
          resolution,
          exportProfile,
          encodingMode,
          format,
          fps,
          clipCount: project.clips.length,
          totalDuration,
          exportDurationMs: elapsedMs,
          burnSubtitles: shouldBurnSubtitles,
          status: "failed",
          message: authMsg,
          requestedAt: new Date().toISOString(),
          timelineSnapshotJson: snapshotJson,
        });
        return;
      }

      const errorMsg = res.error || "MP4 export failed.";
      const isWorkerUnavailable = res.status === 503;
      setFeedback({
        kind: isWorkerUnavailable ? "integration" : "error",
        message: errorMsg,
      });

      recordExportAttempt({
        id: clientJobId,
        clientJobId,
        serverJobId: res.jobId || undefined,
        projectId: project.id,
        projectName: project.name,
        aspectRatio: project.aspectRatio,
        resolution,
        exportProfile,
        encodingMode,
        format,
        fps,
        clipCount: project.clips.length,
        totalDuration,
        exportDurationMs: elapsedMs,
        burnSubtitles: shouldBurnSubtitles,
        status: isWorkerUnavailable ? "integration_required" : "failed",
        message: errorMsg,
        requestedAt: new Date().toISOString(),
        timelineSnapshotJson: snapshotJson,
      });
    } catch (err) {
      stopProgressTimers();
      const pendingCancel = cancelPromiseRef.current as Promise<unknown> | null;
      if (pendingCancel) {
        await pendingCancel.catch(() => undefined);
      }
      const wasCancelled = Boolean(cancellingRef.current || abortController.signal.aborted);
      cancellingRef.current = false;
      uploadCompletedRef.current = false;
      cancelPromiseRef.current = null;
      setSubmitting(false);
      setCancelling(false);
      setLiveProgress(null);
      activeJobIdRef.current = null;
      abortControllerRef.current = null;
      const elapsedMs = Math.max(0, Date.now() - startedAtRef.current);

      if (wasCancelled) {
        const cancelMsg = "Export cancelled and temporary processing files were cleaned up.";
        setFeedback({ kind: "cancelled", message: cancelMsg });
        recordExportAttempt({
          id: clientJobId,
          clientJobId,
          projectId: project.id,
          projectName: project.name,
          aspectRatio: project.aspectRatio,
          resolution,
          exportProfile,
          encodingMode,
          format,
          fps,
          clipCount: project.clips.length,
          totalDuration,
          exportDurationMs: elapsedMs,
          burnSubtitles: shouldBurnSubtitles,
          status: "cancelled",
          message: cancelMsg,
          requestedAt: new Date().toISOString(),
          timelineSnapshotJson: snapshotJson,
        });
        return;
      }

      const errMsg = err instanceof Error ? err.message : "Could not read local video file bytes.";
      setFeedback({ kind: "error", message: errMsg });
      recordExportAttempt({
        id: clientJobId,
        clientJobId,
        projectId: project.id,
        projectName: project.name,
        aspectRatio: project.aspectRatio,
        resolution,
        exportProfile,
        encodingMode,
        format,
        fps,
        clipCount: project.clips.length,
        totalDuration,
        exportDurationMs: elapsedMs,
        burnSubtitles: shouldBurnSubtitles,
        status: "failed",
        message: errMsg,
        requestedAt: new Date().toISOString(),
        timelineSnapshotJson: snapshotJson,
      });
    }
  };

  const downloadJson = () => {
    const blob = new Blob([snapshotJson], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    triggerBrowserDownload(
      url,
      `${project.name.toLowerCase().replace(/\s+/g, "-")}-render-spec.json`
    );
    URL.revokeObjectURL(url);
  };

  useDialogAccessibility({
    open: true,
    containerRef: dialogRef,
    onClose: () => {
      if (!submitting) onClose();
    },
    disableEscape: submitting,
  });

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 backdrop-blur-sm p-3 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="export-modal-title"
        tabIndex={-1}
        className="w-full max-w-md max-h-[92vh] overflow-y-auto rounded-2xl border border-zinc-800 bg-[#111114] p-4 sm:p-6 shadow-2xl"
      >
        <div className="flex items-center justify-between gap-2 pb-4 border-b border-zinc-800">
          <div className="flex items-center gap-2 min-w-0">
            <Download className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
            <h2 id="export-modal-title" className="text-base font-semibold text-white truncate">
              Export Video
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={submitting}
            className="inline-flex min-h-[44px] min-w-[44px] sm:min-h-0 sm:min-w-0 items-center justify-center rounded-lg p-2 sm:p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-50 shrink-0"
            aria-label="Close export modal"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleExportSubmit} className="mt-5 space-y-4">
          <div className="rounded-lg border border-zinc-800/80 bg-[#09090B] p-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <span className="text-zinc-300 font-medium truncate max-w-full">{project.name}</span>
            <span className="font-mono text-zinc-400 tabular-nums shrink-0">
              {project.aspectRatio} · {project.clips.length} clips · {formatTimecode(totalDuration)}
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="export-format"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Format
              </label>
              <select
                id="export-format"
                value={format}
                disabled={submitting}
                onChange={(e) => setFormat(e.target.value as "mp4" | "webm" | "mov")}
                className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-zinc-800 bg-[#09090B] px-2.5 py-2 text-xs text-zinc-100 focus:border-violet-500 disabled:opacity-50"
              >
                <option value="mp4">MP4 (H.264)</option>
                <option value="webm">WebM (Unsupported)</option>
                <option value="mov">MOV (Unsupported)</option>
              </select>
            </div>
            <div>
              <label htmlFor="export-fps" className="block text-xs font-medium text-zinc-300 mb-1.5">
                Frame Rate
              </label>
              <select
                id="export-fps"
                value={fps}
                disabled={submitting}
                onChange={(e) => setFps(Number(e.target.value))}
                className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-zinc-800 bg-[#09090B] px-2.5 py-2 text-xs text-zinc-100 focus:border-violet-500 disabled:opacity-50"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div>
              <label
                htmlFor="export-profile"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Export Profile
              </label>
              <select
                id="export-profile"
                value={exportProfile}
                disabled={submitting}
                onChange={(e) => setExportProfile(e.target.value as ExportProfileId)}
                className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-zinc-800 bg-[#09090B] px-2.5 py-2 text-xs text-zinc-100 focus:border-violet-500 disabled:opacity-50"
              >
                <option value="fast_preview">Fast Preview (720p)</option>
                <option value="balanced">Balanced (1080p)</option>
                <option value="high_quality">High Quality (1080p)</option>
              </select>
            </div>
            <div>
              <label
                htmlFor="export-engine"
                className="block text-xs font-medium text-zinc-300 mb-1.5"
              >
                Encoding Engine
              </label>
              <select
                id="export-engine"
                value={encodingMode}
                disabled={submitting}
                onChange={(e) => setEncodingMode(e.target.value as HardwareEncodingMode)}
                className="w-full min-h-[44px] sm:min-h-0 rounded-lg border border-zinc-800 bg-[#09090B] px-2.5 py-2 text-xs text-zinc-100 focus:border-violet-500 disabled:opacity-50"
              >
                <option value="auto">
                  Auto ({processorCaps.hardwareEncoders.length > 0 ? processorCaps.recommendedEncoder : "libx264"})
                </option>
                <option value="cpu">CPU (libx264)</option>
                <option value="gpu">
                  GPU ({processorCaps.hardwareEncoders.length > 0 ? processorCaps.recommendedEncoder : "Fallback to CPU"})
                </option>
              </select>
            </div>
          </div>

          <div className="rounded-lg border border-zinc-800/80 bg-[#09090B] px-3 py-2.5 text-[11px] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <Zap className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                <span>{activeProfileMeta.label}</span>
              </span>
              <span className="font-mono text-zinc-400 tabular-nums">
                {resolvedDims.width}×{resolvedDims.height} ({project.aspectRatio})
              </span>
            </div>
            <p className="text-zinc-400">{activeProfileMeta.tradeoff}</p>
            <div className="flex items-start gap-1.5 text-zinc-400 pt-0.5">
              <Cpu className="h-3 w-3 shrink-0 mt-0.5 text-zinc-400" />
              <span>
                {processorCaps.loading
                  ? "Checking local FFmpeg hardware H.264 encoders..."
                  : processorCaps.hardwareEncoders.length > 0
                    ? `Hardware H.264 detected: ${processorCaps.hardwareEncoders.join(", ")} (automatic CPU fallback if needed).`
                    : processorCaps.reachable
                      ? "No active GPU H.264 encoder detected — Auto/GPU will encode safely using CPU libx264."
                      : "Local encoder capability checked during export (libx264 fallback active)."}
              </span>
            </div>
          </div>

          {/* Burn-in Subtitles Option */}
          <label
            className={`flex min-h-[44px] items-start gap-2.5 rounded-lg border p-3 text-xs transition-colors ${
              validSubtitles.length > 0
                ? "border-zinc-800 bg-[#09090B] cursor-pointer hover:border-zinc-700"
                : "border-zinc-800/60 bg-[#09090B]/60 opacity-60 cursor-not-allowed"
            }`}
          >
            <input
              type="checkbox"
              checked={burnSubtitles && validSubtitles.length > 0}
              disabled={submitting || validSubtitles.length === 0}
              onChange={(e) => setBurnSubtitles(e.target.checked)}
              className="mt-0.5 accent-violet-500 rounded"
            />
            <div className="space-y-0.5 min-w-0">
              <div className="flex items-center gap-1.5 font-medium text-zinc-200">
                <Captions className="h-3.5 w-3.5 text-violet-400 shrink-0" />
                <span>Burn subtitles into exported MP4 (FFmpeg)</span>
              </div>
              <p className="text-[11px] text-zinc-400">
                {validSubtitles.length > 0
                  ? `${validSubtitles.length} cues · ${subtitleStyle.fontSize}px · ${subtitleStyle.position} position`
                  : "No subtitle cues in project yet. Generate or add subtitles in the Subtitles tab to burn them into MP4."}
              </p>
            </div>
          </label>

          <div className="rounded-lg border border-zinc-800/80 bg-[#09090B] px-3 py-2 text-[11px] space-y-1">
            <div className="flex flex-wrap items-center justify-between gap-2 text-zinc-300">
              <span className="inline-flex items-center gap-1.5 font-medium">
                <ShieldCheck className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                <span>Pipeline Check</span>
              </span>
              <span className="font-mono text-zinc-400 tabular-nums">
                {[
                  preflightSummary.effectsCount > 0 ? `${preflightSummary.effectsCount} FX` : null,
                  preflightSummary.transitionsCount > 0 ? `${preflightSummary.transitionsCount} trans` : null,
                  preflightSummary.kenBurnsCount > 0 ? `${preflightSummary.kenBurnsCount} Ken Burns` : null,
                  preflightSummary.audioCount > 0 ? `${preflightSummary.audioCount} audio` : null,
                  burnSubtitles && validSubtitles.length > 0 ? `${validSubtitles.length} captions` : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "V1 base cut"}
              </span>
            </div>
            {isRestoringLocalMedia && (
              <p className="text-amber-300">
                Restoring local IndexedDB media files... Export unlocks automatically in a moment.
              </p>
            )}
            {!isRestoringLocalMedia && missingRelinkCount > 0 && (
              <p className="text-rose-300">
                {missingRelinkCount} clip{missingRelinkCount === 1 ? "" : "s"} need re-linking before local MP4 export can start.
              </p>
            )}
          </div>

          <p className="text-[11px] text-zinc-400 leading-relaxed">
            Renders V1 video/images, V2 overlays, T1 text titles, playback speed (0.5x–2x with pitch preservation), transitions, color grading &amp; blur effects, Ken Burns motion, opacity, A1 audio mixing, and optional burned subtitles into {project.aspectRatio} MP4 via local FFmpeg.
          </p>

          {submitting && liveProgress && (
            <div
              role="status"
              aria-live="polite"
              className="rounded-lg border border-violet-500/30 bg-[#09090B] p-3 space-y-2"
              data-testid="export-progress-panel"
            >
              <div className="flex items-center justify-between gap-2 text-xs">
                <div className="flex items-center gap-2 min-w-0">
                  <Loader2 className="h-3.5 w-3.5 animate-spin text-violet-400 shrink-0" />
                  <span className="font-medium text-zinc-100 truncate">
                    {liveProgress.stageLabel}
                  </span>
                </div>
                <div className="flex items-center gap-2 shrink-0 font-mono text-[11px] text-zinc-400 tabular-nums">
                  {liveProgress.measurable && (
                    <span className="text-violet-300 font-semibold">
                      {liveProgress.progress}%
                    </span>
                  )}
                  <span>{formatElapsedDuration(liveProgress.elapsedMs)}</span>
                </div>
              </div>
              <div
                role="progressbar"
                aria-label={liveProgress.stageLabel || "Export progress"}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-valuenow={
                  liveProgress.measurable
                    ? Math.round(Math.max(0, Math.min(100, liveProgress.progress)))
                    : undefined
                }
                className="h-1.5 w-full rounded-full bg-zinc-800 overflow-hidden"
              >
                {liveProgress.measurable ? (
                  <div
                    className="h-full rounded-full bg-violet-500 transition-[width] duration-200"
                    style={{ width: `${Math.max(2, Math.min(100, liveProgress.progress))}%` }}
                  />
                ) : (
                  <div className="h-full w-1/3 rounded-full bg-violet-500 animate-pulse" />
                )}
              </div>
            </div>
          )}

          {feedback && (
            <div
              role={feedback.kind === "error" ? "alert" : "status"}
              aria-live={feedback.kind === "error" ? "assertive" : "polite"}
              className={`rounded-lg border p-3 text-xs space-y-2 ${
                feedback.kind === "success"
                  ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-200"
                  : feedback.kind === "cancelled"
                    ? "border-zinc-700 bg-zinc-900/80 text-zinc-200"
                    : feedback.kind === "integration"
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-200"
              }`}
            >
              <div className="flex items-start gap-2">
                {feedback.kind === "success" ? (
                  <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5 text-emerald-400" />
                ) : feedback.kind === "cancelled" ? (
                  <Ban className="h-4 w-4 shrink-0 mt-0.5 text-zinc-400" />
                ) : (
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                )}
                <p className="leading-relaxed">{feedback.message}</p>
              </div>

              {feedback.kind === "success" && feedback.downloadUrl && (
                <div className="space-y-1.5 pt-1">
                  <video
                    key={feedback.downloadUrl}
                    src={feedback.downloadUrl}
                    controls
                    playsInline
                    preload="metadata"
                    onError={() =>
                      setPreviewPlaybackError(
                        "Inline browser preview failed to decode, but your MP4 file is downloaded and ready for local playback."
                      )
                    }
                    className="w-full max-h-52 rounded-lg border border-zinc-800 bg-black object-contain"
                  />
                  {previewPlaybackError && (
                    <p className="text-[11px] text-amber-300">{previewPlaybackError}</p>
                  )}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-3">
                {feedback.downloadUrl && feedback.filename && (
                  <button
                    type="button"
                    onClick={() => triggerBrowserDownload(feedback.downloadUrl!, feedback.filename!)}
                    className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 py-1 text-xs font-medium text-white underline underline-offset-2"
                  >
                    <Download className="h-3 w-3" />
                    <span>Download Again</span>
                  </button>
                )}
                {feedback.kind === "auth" && (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      navigate("auth");
                    }}
                    className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 py-1 text-xs font-medium text-white underline underline-offset-2"
                  >
                    <LogIn className="h-3 w-3" />
                    <span>Go to Sign In</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    navigate("exports");
                  }}
                  className="inline-flex min-h-[44px] sm:min-h-0 items-center gap-1 py-1 text-xs font-medium text-white underline underline-offset-2"
                >
                  <span>View Export History</span>
                  <ArrowRight className="h-3 w-3" />
                </button>
              </div>
            </div>
          )}

          <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-2.5 pt-2">
            <button
              type="button"
              onClick={downloadJson}
              disabled={submitting}
              className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-zinc-800 disabled:opacity-50"
            >
              <FileJson className="h-3.5 w-3.5 text-violet-400" />
              <span>Download Render JSON</span>
            </button>
            <div className="w-full sm:w-auto flex items-center gap-2">
              {submitting ? (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  disabled={cancelling}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg border border-rose-500/40 bg-rose-500/10 px-4 py-2 text-xs font-medium text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
                >
                  <Ban className="h-3.5 w-3.5" />
                  <span>{cancelling ? "Cancelling..." : "Cancel Export"}</span>
                </button>
              ) : (
                <button
                  type="submit"
                  disabled={isRestoringLocalMedia}
                  className="w-full sm:w-auto min-h-[44px] sm:min-h-0 inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 disabled:opacity-50 transition-colors"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>Export MP4</span>
                </button>
              )}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
