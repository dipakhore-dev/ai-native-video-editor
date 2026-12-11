import React, { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState } from "react";
import {
  createServerMediaMetadata,
  createServerProject,
  deleteServerMediaMetadata,
  deleteServerProject,
  deleteServerVideoJob,
  duplicateServerProject,
  fetchCurrentAuthUser,
  fetchIntegrationStatus,
  fetchServerMediaAssets,
  fetchServerProjects,
  fetchServerVideoJobs,
  mapServerProjectToStudioProject,
  registerSessionExpiredHandler,
  saveServerProjectSubtitles,
  saveServerProjectTimeline,
  submitAuthLogout,
  updateServerMediaMetadata,
  updateServerProject,
  type AuthUserDto,
} from "../services/api";
import type {
  AppRoute,
  AspectRatioOption,
  ExportAttempt,
  ExportRetryConfig,
  GeneratedSlideConfig,
  IntegrationStatusMap,
  MediaAsset,
  MediaKind,
  MediaSourceOrigin,
  Project,
  ProjectTemplateId,
  ResolutionOption,
  SessionUser,
  SubtitleMetadata,
  SubtitleSegment,
  SubtitleStyle,
  TextOverlayStyle,
  TimelineClip,
} from "../types/studio";
import { DEFAULT_DUCKING_AMOUNT, DEFAULT_WAVEFORM_BUCKETS, extractAudioWaveformPeaks } from "../utils/audio";
import {
  LOCAL_EXPORT_SCOPE,
  canRetryExportAttempt,
  clearForeignInMemoryExportBlobs,
  clearInMemoryExportBlobs,
  deleteExportFileBlob,
  getExportStorageScope,
  loadPersistedExportAttempts,
  mapServerVideoJobToExportAttempt,
  persistExportAttempts,
  purgeLegacyUnscopedExportStorage,
  saveExportFileBlob,
  upsertExportAttemptSafely,
} from "../utils/exportHistoryStorage";
import { detectMediaKind, extractMediaAsset } from "../utils/media";
import {
  clearAllMediaCaches,
  clearAssetMediaCaches,
  projectThumbnailCache,
  thumbnailCache,
  waveformCache,
} from "../utils/mediaCache";
import { createProjectFromTemplate } from "../utils/templates";
import {
  checkStorageQuotaForBytes,
  deleteMediaFromIndexedDB,
  estimateBrowserStorage,
  findOrphanedAssetIds,
  findProjectsUsingAsset,
  getAllMediaFromIndexedDB,
  getMediaFromIndexedDB,
  hydrateAssetFromStoredRecord,
  MediaStorageQuotaError,
  reconcileProjectsWithMediaAssets,
  reconcileProjectWithMediaAssets,
  saveMediaToIndexedDB,
  type BrowserStorageEstimate,
  type StoredMediaRecord,
} from "../utils/mediaStorage";
import { findDuplicateMediaAsset, findStoryboardsUsingAsset } from "../utils/storyboardMedia";
import { loadAllLocalStoryboardDrafts } from "../utils/storyboard";
import {
  applyClipSpeedOnTimeline,
  createDefaultTracks,
  duplicateClipWithoutOverlap,
  ensureProjectTracks,
  insertClipOnTrack,
  moveClipWithTrackOrdering,
  packTrackClips,
  reorderClipOnTrack,
  reorderClipToIndex,
  splitClipAtTimestamp,
} from "../utils/timeline";
import { cloneKeyframes } from "../utils/keyframes";
import {
  applyAiOperationsToProject,
  type AiEditOperation,
  type ApplyOperationsResult,
} from "../utils/aiOperations";
import { reconcileTrackTransitionsAfterMutation } from "../utils/compositionEffectsTransitions";
import {
  DEFAULT_SUBTITLE_STYLE,
  sortSubtitles,
  syncSubtitlesForClipDelete,
  syncSubtitlesForClipSplit,
  syncSubtitlesForClipUpdate,
  syncSubtitlesForProjectClips,
} from "../utils/subtitles";

const STORAGE_KEY = "ai_studio_saved_projects_v1";
const MAX_HISTORY_ENTRIES = 50;
const MONGO_OBJECT_ID_RE = /^[a-f\d]{24}$/i;

interface CreateProjectInput {
  name: string;
  description?: string;
  aspectRatio: AspectRatioOption;
  resolution: ResolutionOption;
  fps: 24 | 30 | 60;
}

interface StudioContextValue {
  route: AppRoute;
  navigate: (next: AppRoute) => void;
  sidebarCollapsed: boolean;
  setSidebarCollapsed: (collapsed: boolean) => void;
  projects: Project[];
  activeProject: Project | null;
  activeProjectId: string | null;
  setActiveProjectId: (id: string | null) => void;
  createProject: (input: CreateProjectInput, openInEditor?: boolean) => Project;
  createProjectFromTemplateId: (
    templateId: ProjectTemplateId,
    customName?: string,
    openInEditor?: boolean
  ) => Project;
  renameProject: (id: string, name: string) => void;
  duplicateProject: (id: string) => Promise<Project | null>;
  deleteProject: (id: string) => void;
  addComposedProject: (
    project: Project,
    options?: { openInEditor?: boolean; markServerSaved?: boolean }
  ) => Project;
  mediaAssets: MediaAsset[];
  uploadingMedia: boolean;
  idbHydrating: boolean;
  storageEstimate: BrowserStorageEstimate | null;
  refreshStorageEstimate: () => Promise<void>;
  mediaError: string | null;
  clearMediaError: () => void;
  uploadLocalFiles: (files: FileList | File[]) => Promise<MediaAsset[]>;
  importMediaFileWithMetadata: (
    file: File,
    metadata?: {
      tags?: string[];
      description?: string;
      sourceOrigin?: MediaSourceOrigin;
      providerName?: string;
      providerAssetId?: string;
      sourceUrl?: string;
      creatorName?: string;
      attributionUrl?: string;
      licenseInfo?: string;
      generatedSlideConfig?: GeneratedSlideConfig;
      durationOverride?: number;
    },
    options?: { reuseDuplicate?: boolean }
  ) => Promise<MediaAsset | null>;
  updateMediaAssetDetails: (
    assetId: string,
    updates: { name?: string; tags?: string[]; description?: string }
  ) => Promise<boolean>;
  relinkMissingClipAsset: (
    assetId: string,
    file: File
  ) => Promise<{ ok: boolean; error?: string }>;
  getProjectsUsingAsset: (assetId: string) => Project[];
  removeMediaAsset: (
    assetId: string,
    force?: boolean
  ) => Promise<{ deleted: boolean; blockedByProjects?: Project[]; error?: string }>;
  cleanupUnusedMediaAssets: () => Promise<number>;
  totalMediaBytes: number;
  addClipToTimeline: (asset: MediaAsset, trackId?: string, startTime?: number) => TimelineClip | null;
  addTextOverlay: (text?: string, startTime?: number) => TimelineClip | null;
  updateClip: (
    clipId: string,
    patch: Partial<TimelineClip>,
    recordHistory?: boolean,
    syncBase?: { clip: TimelineClip; subtitles?: SubtitleSegment[] }
  ) => void;
  setClipSpeed: (clipId: string, speed: number) => boolean;
  updateTextStyle: (
    clipId: string,
    patch: Partial<TextOverlayStyle>,
    recordHistory?: boolean
  ) => void;
  commitProjectSnapshot: (beforeSnapshot: Project) => void;
  splitClipAtTime: (clipId: string, playheadTime: number) => boolean;
  reorderClip: (clipId: string, direction: "earlier" | "later") => boolean;
  reorderClipToSlot: (clipId: string, targetIndex: number) => boolean;
  moveClipOnTimeline: (
    clipId: string,
    desiredStartTime: number,
    targetTrackId?: string,
    recordHistory?: boolean,
    syncBase?: { clips: TimelineClip[]; subtitles?: SubtitleSegment[] }
  ) => void;
  packTrackGaps: (trackId: string) => boolean;
  duplicateClip: (clipId: string) => TimelineClip | null;
  deleteClip: (clipId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  applyAiEditPlan: (operations: AiEditOperation[], selectedClipId?: string | null) => ApplyOperationsResult;
  replaceClipSubtitles: (
    clipId: string,
    segments: SubtitleSegment[],
    meta?: SubtitleMetadata
  ) => { subtitles: SubtitleSegment[]; style: SubtitleStyle };
  updateSubtitleSegment: (
    segmentId: string,
    patch: Partial<SubtitleSegment>,
    recordHistory?: boolean
  ) => void;
  addSubtitleSegment: (
    startTime: number,
    endTime?: number,
    text?: string,
    clipId?: string
  ) => SubtitleSegment | null;
  deleteSubtitleSegment: (segmentId: string) => void;
  updateSubtitleStyle: (patch: Partial<SubtitleStyle>, recordHistory?: boolean) => void;
  saveSubtitlesToMongo: (override?: {
    projectId?: string;
    subtitles?: SubtitleSegment[];
    subtitleStyle?: SubtitleStyle;
    subtitleMeta?: SubtitleMetadata;
  }) => Promise<{ ok: boolean; error?: string; projectId?: string }>;
  canUndo: boolean;
  canRedo: boolean;
  undo: () => void;
  redo: () => void;
  lastLocalSaveAt: string | null;
  saveTimelineLocally: () => void;
  hasUnsavedChanges: boolean;
  lastSaveError: string | null;
  sessionNotice: string | null;
  dismissSessionNotice: () => void;
  exportInProgress: boolean;
  setExportInProgress: (active: boolean) => void;
  mongoSaveStatus: "idle" | "saving" | "saved" | "error";
  lastMongoSaveAt: string | null;
  mongoSaveError: string | null;
  saveTimelineToMongo: (
    overrideProjectId?: string
  ) => Promise<{ ok: boolean; error?: string; projectId?: string }>;
  exportAttempts: ExportAttempt[];
  exportStorageScope: string | null;
  recordExportAttempt: (attempt: ExportAttempt, outputBlob?: Blob) => void;
  deleteExportAttempt: (attemptId: string) => void;
  retryFailedExport: (attempt: ExportAttempt) => boolean;
  pendingRetryExportConfig: ExportRetryConfig | null;
  clearPendingRetryExportConfig: () => void;
  integrations: IntegrationStatusMap | null;
  integrationsLoading: boolean;
  integrationsError: string | null;
  refreshIntegrations: () => Promise<void>;
  sessionUser: SessionUser;
  isAuthenticated: boolean;
  authLoading: boolean;
  updateSessionUser: (patch: Partial<SessionUser>) => void;
  hydrateAuthenticatedWorkspace: (user?: AuthUserDto) => Promise<void>;
  logoutSession: () => Promise<void>;
  createProjectModalOpen: boolean;
  setCreateProjectModalOpen: (open: boolean) => void;
}

const StudioContext = createContext<StudioContextValue | null>(null);

function cloneProject(project: Project): Project {
  return {
    ...project,
    tracks: project.tracks.map((t) => ({ ...t })),
    clips: project.clips.map((c) => ({
      ...c,
      // waveformPeaks are immutable normalized samples; keep reference to avoid O(N*160) allocation per drag/undo snapshot
      waveformPeaks: c.waveformPeaks,
      keyframes: cloneKeyframes(c.keyframes),
      transitionIn: c.transitionIn ? { ...c.transitionIn } : undefined,
      transitionOut: c.transitionOut ? { ...c.transitionOut } : undefined,
      effects: c.effects ? { ...c.effects } : undefined,
      overlayTransform: c.overlayTransform ? { ...c.overlayTransform } : undefined,
      textStyle: c.textStyle ? { ...c.textStyle } : undefined,
    })),
    subtitles: project.subtitles ? project.subtitles.map((s) => ({ ...s })) : [],
    subtitleStyle: project.subtitleStyle ? { ...project.subtitleStyle } : undefined,
    subtitleMeta: project.subtitleMeta ? { ...project.subtitleMeta } : undefined,
    ...(project.compositionProvenance
      ? {
          compositionProvenance: {
            ...project.compositionProvenance,
            optionsSnapshot: { ...project.compositionProvenance.optionsSnapshot },
            preservedRecommendations:
              project.compositionProvenance.preservedRecommendations.map((r) => ({ ...r })),
          },
        }
      : {}),
  };
}

export function normalizeLegacySavedProject(raw: unknown): Project | null {
  if (!raw || typeof raw !== "object") return null;
  const p = raw as Partial<Project>;
  if (typeof p.id !== "string" || !p.id.trim() || typeof p.name !== "string") {
    return null;
  }

  const nowIso = new Date().toISOString();
  const validAspectRatio =
    p.aspectRatio === "9:16" || p.aspectRatio === "1:1" ? p.aspectRatio : "16:9";
  const validResolution =
    p.resolution === "720p" || p.resolution === "4K" ? p.resolution : "1080p";
  const validFps = p.fps === 30 || p.fps === 60 ? p.fps : 24;

  const normalizedClips: TimelineClip[] = Array.isArray(p.clips)
    ? p.clips
        .filter((item): item is TimelineClip => Boolean(item && typeof item === "object" && typeof (item as TimelineClip).id === "string"))
        .map((c) => {
          const rawVol = Number(c.volume);
          const rawSpeed = Number(c.speed);
          const rawOpacity = Number(c.opacity);
          const rawFadeIn = Number(c.fadeInSec);
          const rawFadeOut = Number(c.fadeOutSec);
          const rawInPoint = Number(c.inPoint);
          const rawStart = Number(c.startTime);
          const rawDuration = Number(c.duration);
          const rawSourceDur = Number(c.sourceDuration);
          const rawDuckAmt = Number(c.duckingAmount);

          return {
            ...c,
            startTime: Number.isFinite(rawStart) && rawStart >= 0 ? rawStart : 0,
            duration: Number.isFinite(rawDuration) && rawDuration > 0 ? rawDuration : 0.1,
            inPoint: Number.isFinite(rawInPoint) && rawInPoint >= 0 ? rawInPoint : 0,
            sourceDuration: Number.isFinite(rawSourceDur) && rawSourceDur >= 0 ? rawSourceDur : 0,
            volume: Number.isFinite(rawVol) ? Math.min(2, Math.max(0, rawVol)) : 1,
            muted: Boolean(c.muted),
            fadeInSec: Number.isFinite(rawFadeIn) && rawFadeIn >= 0 ? rawFadeIn : 0,
            fadeOutSec: Number.isFinite(rawFadeOut) && rawFadeOut >= 0 ? rawFadeOut : 0,
            ...(c.kind === "audio"
              ? {
                  duckingEnabled: Boolean(c.duckingEnabled),
                  duckingAmount: Number.isFinite(rawDuckAmt)
                    ? Math.min(0.95, Math.max(0, rawDuckAmt))
                    : 0.6,
                }
              : {}),
            speed: Number.isFinite(rawSpeed) ? Math.min(2, Math.max(0.5, rawSpeed)) : 1,
            opacity: Number.isFinite(rawOpacity) ? Math.min(1, Math.max(0, rawOpacity)) : 1,
            // Never treat persisted blob URLs as permanent references; IndexedDB hydration regenerates fresh URLs
            objectUrl: "",
            needsRelink: false,
          };
        })
    : [];

  return {
    ...p,
    id: p.id.trim(),
    name: p.name,
    description: typeof p.description === "string" ? p.description : "",
    aspectRatio: validAspectRatio,
    resolution: validResolution,
    fps: validFps,
    tracks: ensureProjectTracks(
      Array.isArray(p.tracks) && p.tracks.length > 0 ? p.tracks : createDefaultTracks()
    ),
    clips: normalizedClips,
    subtitles: Array.isArray(p.subtitles) ? p.subtitles : [],
    createdAt: typeof p.createdAt === "string" && p.createdAt ? p.createdAt : nowIso,
    updatedAt: typeof p.updatedAt === "string" && p.updatedAt ? p.updatedAt : nowIso,
  };
}

function loadSavedProjects(): { projects: Project[]; savedAt: string | null } {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { projects: [], savedAt: null };
    const parsed = JSON.parse(raw) as { projects?: unknown[]; savedAt?: string };
    if (!Array.isArray(parsed.projects)) return { projects: [], savedAt: null };

    const restored = parsed.projects
      .map(normalizeLegacySavedProject)
      .filter((p): p is Project => p !== null);

    return {
      projects: restored,
      savedAt: parsed.savedAt ?? null,
    };
  } catch {
    return { projects: [], savedAt: null };
  }
}

const ROUTE_TO_PATH: Record<AppRoute, string> = {
  landing: "/",
  dashboard: "/dashboard",
  editor: "/editor",
  generator: "/generator",
  media: "/media",
  projects: "/projects",
  exports: "/exports",
  auth: "/auth",
  settings: "/settings",
};

const PATH_TO_ROUTE = new Map<string, AppRoute>(
  Object.entries(ROUTE_TO_PATH).map(([r, p]) => [p, r as AppRoute])
);

export function parseRouteFromLocation(pathname?: string): AppRoute {
  const raw =
    pathname ??
    (typeof window !== "undefined" && window.location ? window.location.pathname : "/");
  const clean = (raw || "/").replace(/\/+$/, "") || "/";
  return PATH_TO_ROUTE.get(clean) ?? "landing";
}

export function getPathForRoute(route: AppRoute): string {
  return ROUTE_TO_PATH[route] ?? "/";
}

export function StudioProvider({ children }: { children: React.ReactNode }) {
  const initialSaved = useMemo(() => loadSavedProjects(), []);

  const [route, setRoute] = useState<AppRoute>(() => parseRouteFromLocation());
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [projects, setProjects] = useState<Project[]>(initialSaved.projects);
  const [activeProjectId, setActiveProjectIdState] = useState<string | null>(
    initialSaved.projects[0]?.id ?? null
  );
  const [mediaAssets, setMediaAssets] = useState<MediaAsset[]>([]);
  const [uploadingMedia, setUploadingMedia] = useState(false);
  const [idbHydrating, setIdbHydrating] = useState(true);
  const [storageEstimate, setStorageEstimate] = useState<BrowserStorageEstimate | null>(null);
  const [mediaError, setMediaError] = useState<string | null>(null);
  const [exportAttempts, setExportAttempts] = useState<ExportAttempt[]>(() =>
    loadPersistedExportAttempts(LOCAL_EXPORT_SCOPE)
  );
  const [pendingRetryExportConfig, setPendingRetryExportConfig] =
    useState<ExportRetryConfig | null>(null);
  const [integrations, setIntegrations] = useState<IntegrationStatusMap | null>(null);
  const [integrationsLoading, setIntegrationsLoading] = useState(true);
  const [integrationsError, setIntegrationsError] = useState<string | null>(null);
  const [createProjectModalOpen, setCreateProjectModalOpen] = useState(false);

  const [undoStack, setUndoStack] = useState<Project[]>([]);
  const [redoStack, setRedoStack] = useState<Project[]>([]);
  const [lastLocalSaveAt, setLastLocalSaveAt] = useState<string | null>(initialSaved.savedAt);
  const [hasUnsavedChanges, setHasUnsavedChanges] = useState(false);
  const [lastSaveError, setLastSaveError] = useState<string | null>(null);
  const [sessionNotice, setSessionNotice] = useState<string | null>(null);
  const [exportInProgress, setExportInProgress] = useState(false);
  const [mongoSaveStatus, setMongoSaveStatus] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const [lastMongoSaveAt, setLastMongoSaveAt] = useState<string | null>(null);
  const [mongoSaveError, setMongoSaveError] = useState<string | null>(null);

  // Refs for leak-free Object URL tracking and async startup reconciliation (IndexedDB vs MongoDB fetch order)
  const activeObjectUrlsRef = useRef<Map<string, string>>(new Map());
  const mediaAssetsRef = useRef<MediaAsset[]>([]);
  const projectsRef = useRef<Project[]>(initialSaved.projects);
  const idbHydratedRef = useRef(false);
  const serverMediaIdByClientIdRef = useRef<Map<string, string>>(new Map());
  const deletedProjectIdsRef = useRef<Set<string>>(new Set());
  const deletedExportJobIdsRef = useRef<Set<string>>(new Set());

  useEffect(() => {
    mediaAssetsRef.current = mediaAssets;
  }, [mediaAssets]);

  useEffect(() => {
    projectsRef.current = projects;
  }, [projects]);

  const registerTrackedObjectUrl = useCallback((assetId: string, nextUrl: string) => {
    const prevUrl = activeObjectUrlsRef.current.get(assetId);
    if (prevUrl && prevUrl !== nextUrl && prevUrl.startsWith("blob:")) {
      URL.revokeObjectURL(prevUrl);
    }
    if (nextUrl.startsWith("blob:")) {
      activeObjectUrlsRef.current.set(assetId, nextUrl);
    } else {
      activeObjectUrlsRef.current.delete(assetId);
    }
  }, []);

  const revokeTrackedObjectUrl = useCallback((assetId: string) => {
    const prevUrl = activeObjectUrlsRef.current.get(assetId);
    if (prevUrl && prevUrl.startsWith("blob:")) {
      URL.revokeObjectURL(prevUrl);
    }
    activeObjectUrlsRef.current.delete(assetId);
    clearAssetMediaCaches(assetId);
  }, []);

  const refreshStorageEstimate = useCallback(async () => {
    const estimate = await estimateBrowserStorage();
    setStorageEstimate(estimate);
  }, []);

  const [sessionUser, setSessionUser] = useState<SessionUser>({
    displayName: "Elena Vance",
    email: "editor@local.session",
    workspaceName: "Local Studio Session",
    mode: "local_session",
    defaultFps: 24,
    defaultResolution: "1080p",
  });
  const [authLoading, setAuthLoading] = useState<boolean>(() => typeof window !== "undefined");

  const isAuthenticated = sessionUser.mode === "authenticated";
  const exportStorageScope = useMemo(
    () => getExportStorageScope(sessionUser),
    [sessionUser]
  );
  const sessionUserModeRef = useRef<SessionUser["mode"]>(sessionUser.mode);
  const activeExportScopeRef = useRef<string | null>(exportStorageScope);
  const authEpochRef = useRef(0);

  useEffect(() => {
    sessionUserModeRef.current = sessionUser.mode;
  }, [sessionUser.mode]);

  useEffect(() => {
    activeExportScopeRef.current = exportStorageScope;
  }, [exportStorageScope]);

  useEffect(() => {
    if (typeof window === "undefined") return;
    const handlePopState = () => {
      setRoute(parseRouteFromLocation());
    };
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, []);

  useEffect(() => {
    registerSessionExpiredHandler(() => {
      if (sessionUserModeRef.current === "authenticated") {
        authEpochRef.current += 1;
        serverMediaIdByClientIdRef.current.clear();
        deletedExportJobIdsRef.current.clear();
        clearInMemoryExportBlobs();
        activeExportScopeRef.current = LOCAL_EXPORT_SCOPE;
        setSessionUser((prev) => ({
          ...prev,
          id: undefined,
          mode: "local_session",
        }));
        setExportAttempts(loadPersistedExportAttempts(LOCAL_EXPORT_SCOPE));
        setSessionNotice(
          "Your sign-in session expired. Local timeline edits are kept in browser storage; sign in again to resume MongoDB sync."
        );
      }
    });
    return () => registerSessionExpiredHandler(null);
  }, []);

  useEffect(() => {
    if (!hasUnsavedChanges && !exportInProgress) return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [exportInProgress, hasUnsavedChanges]);

  const setActiveProjectId = useCallback((id: string | null) => {
    setActiveProjectIdState(id);
    setUndoStack([]);
    setRedoStack([]);
  }, []);

  const navigate = useCallback((next: AppRoute) => {
    setRoute(next);
    if (typeof window !== "undefined") {
      const targetPath = getPathForRoute(next);
      if (window.location?.pathname !== targetPath && window.history?.pushState) {
        window.history.pushState({ route: next }, "", targetPath);
      }
      window.scrollTo?.({ top: 0, behavior: "instant" as ScrollBehavior });
    }
  }, []);

  const refreshIntegrations = useCallback(async () => {
    setIntegrationsLoading(true);
    setIntegrationsError(null);
    const res = await fetchIntegrationStatus();
    if (res.ok && res.data) {
      setIntegrations(res.data.integrations);
    } else {
      setIntegrationsError(res.error || "Unable to verify backend integration status.");
    }
    setIntegrationsLoading(false);
  }, []);

  const hydrateAuthenticatedWorkspace = useCallback(
    async (explicitUser?: AuthUserDto) => {
      const epoch = explicitUser ? ++authEpochRef.current : authEpochRef.current;
      let user = explicitUser;
      if (!user) {
        if (typeof window !== "undefined") {
          setAuthLoading(true);
        }
        try {
          const meRes = await fetchCurrentAuthUser();
          if (authEpochRef.current !== epoch) {
            return;
          }
          if (!meRes.ok || !meRes.data?.user) {
            if (meRes.status === 401 && sessionUserModeRef.current === "authenticated") {
              deletedExportJobIdsRef.current.clear();
              clearInMemoryExportBlobs();
              activeExportScopeRef.current = LOCAL_EXPORT_SCOPE;
              setSessionUser({
                displayName: "Elena Vance",
                email: "editor@local.session",
                workspaceName: "Local Studio Session",
                mode: "local_session",
                defaultFps: 24,
                defaultResolution: "1080p",
              });
              setExportAttempts(loadPersistedExportAttempts(LOCAL_EXPORT_SCOPE));
            }
            return;
          }
          user = meRes.data.user;
        } finally {
          if (authEpochRef.current === epoch) {
            setAuthLoading(false);
          }
        }
      } else {
        setAuthLoading(false);
      }

      if (authEpochRef.current !== epoch || !user) {
        return;
      }

      const targetScope = getExportStorageScope({ mode: "authenticated", id: user.id });
      const previousScope = activeExportScopeRef.current;
      if (!targetScope) {
        deletedExportJobIdsRef.current.clear();
        clearInMemoryExportBlobs();
        activeExportScopeRef.current = null;
        setExportAttempts([]);
      } else {
        if (previousScope !== targetScope) {
          deletedExportJobIdsRef.current.clear();
          clearForeignInMemoryExportBlobs(targetScope);
          activeExportScopeRef.current = targetScope;
        }
        setExportAttempts(loadPersistedExportAttempts(targetScope));
      }

      setSessionNotice(null);
      setSessionUser({
        id: user.id,
        displayName: user.fullName,
        email: user.email,
        workspaceName: user.workspaceName,
        mode: "authenticated",
        defaultFps: user.defaultFps,
        defaultResolution: user.defaultResolution,
      });
      void refreshIntegrations();

      const [projRes, serverMediaRes, serverJobsRes] = await Promise.all([
        fetchServerProjects(),
        fetchServerMediaAssets(),
        fetchServerVideoJobs("export_mp4"),
      ]);

      if (authEpochRef.current !== epoch || activeExportScopeRef.current !== targetScope) {
        return;
      }

      if (serverMediaRes.ok && serverMediaRes.data?.assets) {
        const nextMap = new Map<string, string>();
        for (const item of serverMediaRes.data.assets) {
          const serverId = String(item._id || item.id || "");
          if (serverId && item.storageKey) {
            nextMap.set(item.storageKey, serverId);
          }
        }
        serverMediaIdByClientIdRef.current = nextMap;
      }

      if (projRes.ok && projRes.data?.projects) {
        const serverProjects = projRes.data.projects
          .map(mapServerProjectToStudioProject)
          .filter((sp) => !deletedProjectIdsRef.current.has(sp.id));
        setProjects((prev) => {
          const prevById = new Map(prev.map((p) => [p.id, p]));
          const mergedServer = serverProjects.map((sp) => {
            const existing = prevById.get(sp.id);
            if (!existing) return sp;
            return {
              ...sp,
              clips: sp.clips.map((sc) => {
                const matchClip = existing.clips.find((ec) => ec.id === sc.id);
                if (matchClip && !matchClip.needsRelink && matchClip.objectUrl) {
                  return {
                    ...sc,
                    objectUrl: matchClip.objectUrl,
                    thumbnailUrl: matchClip.thumbnailUrl,
                    waveformPeaks: matchClip.waveformPeaks,
                    needsRelink: false,
                  };
                }
                return sc;
              }),
            };
          });
          const serverIds = new Set(mergedServer.map((p) => p.id));
          const localOnly = prev.filter(
            (p) =>
              !serverIds.has(p.id) &&
              !MONGO_OBJECT_ID_RE.test(p.id) &&
              !deletedProjectIdsRef.current.has(p.id)
          );
          const combined = [...localOnly, ...mergedServer];
          return reconcileProjectsWithMediaAssets(
            combined,
            mediaAssetsRef.current,
            idbHydratedRef.current
          );
        });

        setActiveProjectIdState((curr) => {
          if (curr) return curr;
          return serverProjects[0]?.id ?? null;
        });
      }

      if (targetScope && serverJobsRes.ok && Array.isArray(serverJobsRes.data?.jobs)) {
        const mappedServerAttempts = serverJobsRes.data.jobs
          .map(mapServerVideoJobToExportAttempt)
          .filter((a): a is ExportAttempt => Boolean(a))
          .filter(
            (a) =>
              !deletedExportJobIdsRef.current.has(a.id) &&
              (!a.serverJobId || !deletedExportJobIdsRef.current.has(a.serverJobId)) &&
              (!a.clientJobId || !deletedExportJobIdsRef.current.has(a.clientJobId))
          );

        setExportAttempts(() => {
          let next = loadPersistedExportAttempts(targetScope);
          for (const srv of mappedServerAttempts) {
            next = upsertExportAttemptSafely(next, srv);
          }
          next.sort((a, b) => b.requestedAt.localeCompare(a.requestedAt));
          persistExportAttempts(next, targetScope);
          return next;
        });
      }
    },
    [refreshIntegrations]
  );

  const logoutSession = useCallback(async () => {
    const epoch = ++authEpochRef.current;
    await submitAuthLogout();
    if (authEpochRef.current !== epoch) {
      return;
    }
    serverMediaIdByClientIdRef.current.clear();
    deletedExportJobIdsRef.current.clear();
    clearInMemoryExportBlobs();
    activeExportScopeRef.current = LOCAL_EXPORT_SCOPE;
    setAuthLoading(false);
    setSessionNotice(null);
    setSessionUser({
      displayName: "Elena Vance",
      email: "editor@local.session",
      workspaceName: "Local Studio Session",
      mode: "local_session",
      defaultFps: 24,
      defaultResolution: "1080p",
    });
    setExportAttempts(loadPersistedExportAttempts(LOCAL_EXPORT_SCOPE));
    void refreshIntegrations();
  }, [refreshIntegrations]);

  // Hydrate persistent local media from IndexedDB and revoke object URLs cleanly on unmount
  useEffect(() => {
    let cancelled = false;

    const hydrateLocalIndexedDb = async () => {
      setIdbHydrating(true);
      try {
        const records = await getAllMediaFromIndexedDB();
        const hydrated = records.map(hydrateAssetFromStoredRecord);

        if (cancelled) {
          for (const asset of hydrated) {
            if (asset.objectUrl.startsWith("blob:")) {
              URL.revokeObjectURL(asset.objectUrl);
            }
          }
          return;
        }

        for (const asset of hydrated) {
          registerTrackedObjectUrl(asset.id, asset.objectUrl);
          if (asset.thumbnailUrl) {
            thumbnailCache.setCached(asset.id, asset.thumbnailUrl);
          }
          if (asset.waveformPeaks?.length) {
            waveformCache.setAssetPeaks(asset.id, asset.waveformPeaks);
          }
        }

        mediaAssetsRef.current = hydrated;
        idbHydratedRef.current = true;
        setMediaAssets(hydrated);
        setProjects((prev) => reconcileProjectsWithMediaAssets(prev, hydrated, true));

        // Lazily backfill real PCM waveform peaks for legacy audio files saved before Phase 2
        const audioNeedingPeaks = records.filter(
          (rec) => rec.kind === "audio" && (!rec.waveformPeaks || rec.waveformPeaks.length === 0)
        );
        if (audioNeedingPeaks.length > 0) {
          void (async () => {
            const backfilledById = new Map<string, number[]>();
            for (const rec of audioNeedingPeaks) {
              if (cancelled) return;
              const peaks = await extractAudioWaveformPeaks(rec.blob);
              if (peaks && peaks.length > 0) {
                backfilledById.set(rec.id, peaks);
                try {
                  await saveMediaToIndexedDB({
                    ...rec,
                    waveformPeaks: peaks,
                    updatedAt: new Date().toISOString(),
                  });
                } catch {
                  // Best-effort backfill only
                }
              }
            }
            if (cancelled || backfilledById.size === 0) return;
            const nextAssets = mediaAssetsRef.current.map((asset) => {
              const peaks = backfilledById.get(asset.id);
              return peaks ? { ...asset, waveformPeaks: peaks } : asset;
            });
            mediaAssetsRef.current = nextAssets;
            setMediaAssets(nextAssets);
            setProjects((prev) => reconcileProjectsWithMediaAssets(prev, nextAssets, true));
          })();
        }
      } catch (err) {
        idbHydratedRef.current = true;
        if (!cancelled) {
          setProjects((prev) => reconcileProjectsWithMediaAssets(prev, mediaAssetsRef.current, true));
          setMediaError(
            err instanceof Error
              ? `Local IndexedDB media could not be restored: ${err.message}`
              : "Local IndexedDB media storage is unavailable in this browser."
          );
        }
      } finally {
        if (!cancelled) {
          setIdbHydrating(false);
          void refreshStorageEstimate();
        }
      }
    };

    void purgeLegacyUnscopedExportStorage();
    void hydrateLocalIndexedDb();
    void refreshIntegrations();
    void hydrateAuthenticatedWorkspace();

    return () => {
      cancelled = true;
      for (const url of activeObjectUrlsRef.current.values()) {
        if (url.startsWith("blob:")) {
          URL.revokeObjectURL(url);
        }
      }
      activeObjectUrlsRef.current.clear();
      clearAllMediaCaches();
    };
  }, [
    hydrateAuthenticatedWorkspace,
    refreshIntegrations,
    refreshStorageEstimate,
    registerTrackedObjectUrl,
  ]);

  const activeProject = useMemo(
    () => projects.find((p) => p.id === activeProjectId) ?? null,
    [projects, activeProjectId]
  );

  const totalMediaBytes = useMemo(
    () => mediaAssets.reduce((sum, item) => sum + item.sizeBytes, 0),
    [mediaAssets]
  );

  const persistProjectsToLocalStorage = useCallback((list: Project[]): boolean => {
    try {
      const savedAt = new Date().toISOString();
      const serializableProjects = list.map((p) => ({
        ...p,
        clips: p.clips.map((c) => ({
          ...c,
          // Never store temporary blob URLs or large waveform arrays in localStorage; IndexedDB restores both
          objectUrl: "",
          waveformPeaks: undefined,
          thumbnailUrl: c.thumbnailUrl?.startsWith("data:") ? c.thumbnailUrl : undefined,
        })),
      }));
      localStorage.setItem(
        STORAGE_KEY,
        JSON.stringify({
          schemaVersion: "1.0",
          savedAt,
          projects: serializableProjects,
        })
      );
      setLastLocalSaveAt(savedAt);
      setLastSaveError(null);
      return true;
    } catch {
      const quotaErr =
        "Could not save timeline to browser localStorage (storage quota may be full).";
      setMediaError(quotaErr);
      setLastSaveError(quotaErr);
      return false;
    }
  }, []);

  const saveTimelineLocally = useCallback(() => {
    const ok = persistProjectsToLocalStorage(projects);
    if (ok && !isAuthenticated) {
      setHasUnsavedChanges(false);
    }
  }, [isAuthenticated, persistProjectsToLocalStorage, projects]);

  const createProject = useCallback(
    (input: CreateProjectInput, openInEditor = true): Project => {
      const now = new Date().toISOString();
      const project: Project = {
        id: `proj_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        name: input.name.trim() || "Untitled Sequence",
        description: input.description?.trim() || "",
        aspectRatio: input.aspectRatio,
        resolution: input.resolution,
        fps: input.fps,
        createdAt: now,
        updatedAt: now,
        tracks: createDefaultTracks(),
        clips: [],
        subtitles: [],
        subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
      };
      setProjects((prev) => {
        const next = [project, ...prev];
        persistProjectsToLocalStorage(next);
        return next;
      });
      setActiveProjectId(project.id);
      if (openInEditor) {
        navigate("editor");
      }
      return project;
    },
    [navigate, persistProjectsToLocalStorage, setActiveProjectId]
  );

  const createProjectFromTemplateId = useCallback(
    (templateId: ProjectTemplateId, customName?: string, openInEditor = true): Project => {
      const project = createProjectFromTemplate(templateId, customName ? { name: customName } : undefined);
      setProjects((prev) => {
        const next = [project, ...prev];
        persistProjectsToLocalStorage(next);
        return next;
      });
      setActiveProjectId(project.id);
      if (openInEditor) {
        navigate("editor");
      }
      return project;
    },
    [navigate, persistProjectsToLocalStorage, setActiveProjectId]
  );

  const renameProject = useCallback(
    (id: string, name: string) => {
      const trimmed = name.trim();
      if (!trimmed || deletedProjectIdsRef.current.has(id)) return;
      setProjects((prev) => {
        const next = prev.map((p) =>
          p.id === id ? { ...p, name: trimmed, updatedAt: new Date().toISOString() } : p
        );
        persistProjectsToLocalStorage(next);
        return next;
      });
      projectThumbnailCache.invalidateProject(id);
      if (isAuthenticated && MONGO_OBJECT_ID_RE.test(id)) {
        void updateServerProject(id, { name: trimmed });
      }
    },
    [isAuthenticated, persistProjectsToLocalStorage]
  );

  const duplicateProject = useCallback(
    async (id: string): Promise<Project | null> => {
      const source = projectsRef.current.find((p) => p.id === id);
      if (!source || deletedProjectIdsRef.current.has(id)) return null;

      const now = new Date().toISOString();
      const stamp = Date.now();
      const tempCopyId = `proj_${stamp}_${Math.random().toString(36).slice(2, 6)}`;
      const clipIdMap = new Map<string, string>();
      const clonedClips = source.clips.map((c, idx) => {
        const nextClipId = `clip_${stamp}_${idx}_${Math.random().toString(36).slice(2, 7)}`;
        clipIdMap.set(c.id, nextClipId);
        return {
          ...c,
          id: nextClipId,
          keyframes: cloneKeyframes(c.keyframes),
          transitionIn: c.transitionIn ? { ...c.transitionIn } : undefined,
          transitionOut: c.transitionOut ? { ...c.transitionOut } : undefined,
          effects: c.effects ? { ...c.effects } : undefined,
          overlayTransform: c.overlayTransform ? { ...c.overlayTransform } : undefined,
          textStyle: c.textStyle ? { ...c.textStyle } : undefined,
        };
      });

      const copy: Project = {
        ...cloneProject(source),
        id: tempCopyId,
        name: `${source.name} (Copy)`.slice(0, 140),
        createdAt: now,
        updatedAt: now,
        clips: clonedClips,
        subtitles: (source.subtitles ?? []).map((s, idx) => ({
          ...s,
          id: `sub_${stamp}_${idx}_${Math.random().toString(36).slice(2, 5)}`,
          clipId: s.clipId ? clipIdMap.get(s.clipId) ?? s.clipId : undefined,
        })),
        ...(source.compositionProvenance
          ? {
              compositionProvenance: {
                ...source.compositionProvenance,
                optionsSnapshot: { ...source.compositionProvenance.optionsSnapshot },
                preservedRecommendations:
                  source.compositionProvenance.preservedRecommendations.map((r) => ({ ...r })),
                requestKey: undefined,
              },
            }
          : {}),
      };

      setProjects((prev) => {
        const next = [copy, ...prev];
        persistProjectsToLocalStorage(next);
        return next;
      });

      if (isAuthenticated && MONGO_OBJECT_ID_RE.test(id)) {
        const res = await duplicateServerProject(id, copy.name);
        if (res.ok && res.data?.project) {
          const mongoId = String(res.data.project._id || res.data.project.id || "");
          if (mongoId && !deletedProjectIdsRef.current.has(tempCopyId)) {
            setProjects((prev) => {
              const next = prev.map((p) => (p.id === tempCopyId ? { ...p, id: mongoId } : p));
              persistProjectsToLocalStorage(next);
              return next;
            });
            setActiveProjectIdState((curr) => (curr === tempCopyId ? mongoId : curr));
            return { ...copy, id: mongoId };
          }
        }
      }

      return copy;
    },
    [isAuthenticated, persistProjectsToLocalStorage]
  );

  const addComposedProject = useCallback(
    (
      project: Project,
      options?: { openInEditor?: boolean; markServerSaved?: boolean }
    ): Project => {
      const assetsById = new Map(mediaAssetsRef.current.map((a) => [a.id, a]));
      const reconciled = reconcileProjectWithMediaAssets(
        project,
        assetsById,
        idbHydratedRef.current
      );
      const reqKey = reconciled.compositionProvenance?.requestKey;
      setProjects((prev) => {
        const filtered = prev.filter((p) => {
          if (p.id === reconciled.id) return false;
          if (reqKey && p.compositionProvenance?.requestKey === reqKey) return false;
          return true;
        });
        const next = [reconciled, ...filtered];
        persistProjectsToLocalStorage(next);
        return next;
      });
      projectThumbnailCache.invalidateProject(reconciled.id);
      setActiveProjectId(reconciled.id);
      if (options?.markServerSaved) {
        const savedAt = new Date().toISOString();
        setMongoSaveStatus("saved");
        setLastMongoSaveAt(savedAt);
        setMongoSaveError(null);
        setHasUnsavedChanges(false);
        setLastSaveError(null);
      } else if (!isAuthenticated) {
        setHasUnsavedChanges(false);
        setLastSaveError(null);
      }
      if (options?.openInEditor) {
        navigate("editor");
      }
      return reconciled;
    },
    [isAuthenticated, navigate, persistProjectsToLocalStorage, setActiveProjectId]
  );

  const cleanupOrphanedAssets = useCallback(
    async (candidateAssetIds: string[], remainingProjects: Project[]): Promise<number> => {
      const savedDrafts = loadAllLocalStoryboardDrafts();
      const storyboardAssetIds = new Set<string>();
      for (const rec of savedDrafts) {
        for (const scene of rec.storyboard.scenes) {
          if (scene.mediaAssignment?.mediaAssetId) {
            storyboardAssetIds.add(scene.mediaAssignment.mediaAssetId);
          }
          if (scene.voiceover?.mediaAssetId) {
            storyboardAssetIds.add(scene.voiceover.mediaAssetId);
          }
        }
      }
      const filteredCandidates = candidateAssetIds.filter((id) => !storyboardAssetIds.has(id));
      const orphanedIds = findOrphanedAssetIds(filteredCandidates, remainingProjects);
      if (orphanedIds.length === 0) return 0;

      const orphanedSet = new Set(orphanedIds);
      for (const assetId of orphanedIds) {
        try {
          await deleteMediaFromIndexedDB(assetId);
        } catch {
          // Continue revoking/cleaning remaining entries even if one IDB record is already missing
        }
        revokeTrackedObjectUrl(assetId);

        const serverMediaId = serverMediaIdByClientIdRef.current.get(assetId);
        if (serverMediaId && isAuthenticated) {
          serverMediaIdByClientIdRef.current.delete(assetId);
          void deleteServerMediaMetadata(serverMediaId);
        }
      }

      setMediaAssets((prev) => prev.filter((a) => !orphanedSet.has(a.id)));
      void refreshStorageEstimate();
      return orphanedIds.length;
    },
    [isAuthenticated, refreshStorageEstimate, revokeTrackedObjectUrl]
  );

  const deleteProject = useCallback(
    (id: string) => {
      deletedProjectIdsRef.current.add(id);
      projectThumbnailCache.invalidateProject(id);

      const currentProjects = projectsRef.current;
      const targetProject = currentProjects.find((p) => p.id === id);
      const remainingProjects = currentProjects.filter((p) => p.id !== id);
      const candidateAssetIds = targetProject
        ? targetProject.clips
            .filter((c) => c.kind !== "text" && Boolean(c.assetId))
            .map((c) => c.assetId)
        : [];

      setProjects(remainingProjects);
      persistProjectsToLocalStorage(remainingProjects);
      if (activeProjectId === id) {
        setActiveProjectId(null);
      }
      if (isAuthenticated && MONGO_OBJECT_ID_RE.test(id)) {
        void deleteServerProject(id);
      }
      if (candidateAssetIds.length > 0) {
        void cleanupOrphanedAssets(candidateAssetIds, remainingProjects);
      }
    },
    [
      activeProjectId,
      cleanupOrphanedAssets,
      isAuthenticated,
      persistProjectsToLocalStorage,
      setActiveProjectId,
    ]
  );

  const syncAssetMetadataToMongo = useCallback(
    async (asset: MediaAsset) => {
      if (!isAuthenticated || asset.kind === "text") return;
      if (serverMediaIdByClientIdRef.current.has(asset.id)) return;

      const projectId =
        activeProjectId && MONGO_OBJECT_ID_RE.test(activeProjectId) ? activeProjectId : null;

      const res = await createServerMediaMetadata({
        projectId,
        name: asset.name,
        kind: asset.kind,
        mimeType: asset.mimeType,
        sizeBytes: asset.sizeBytes,
        duration: Math.max(0, Number(asset.duration.toFixed(2))),
        ...(asset.width ? { width: Math.round(asset.width) } : {}),
        ...(asset.height ? { height: Math.round(asset.height) } : {}),
        storageProvider: "local_browser",
        storageKey: asset.id,
        ...(asset.tags ? { tags: asset.tags } : {}),
        ...(asset.description ? { description: asset.description } : {}),
        ...(asset.sourceOrigin ? { sourceOrigin: asset.sourceOrigin } : {}),
        ...(asset.providerName ? { providerName: asset.providerName } : {}),
        ...(asset.providerAssetId ? { providerAssetId: asset.providerAssetId } : {}),
        ...(asset.sourceUrl && !/^blob:/i.test(asset.sourceUrl)
          ? { sourceUrl: asset.sourceUrl }
          : {}),
        ...(asset.creatorName ? { creatorName: asset.creatorName } : {}),
        ...(asset.attributionUrl && !/^blob:/i.test(asset.attributionUrl)
          ? { attributionUrl: asset.attributionUrl }
          : {}),
        ...(asset.licenseInfo ? { licenseInfo: asset.licenseInfo } : {}),
      });

      if (res.ok && res.data?.asset) {
        const serverId = String(res.data.asset._id || res.data.asset.id || "");
        if (serverId) {
          serverMediaIdByClientIdRef.current.set(asset.id, serverId);
        }
      }
    },
    [activeProjectId, isAuthenticated]
  );

  const importMediaFileWithMetadata = useCallback(
    async (
      file: File,
      metadata?: {
        tags?: string[];
        description?: string;
        sourceOrigin?: MediaSourceOrigin;
        providerName?: string;
        providerAssetId?: string;
        sourceUrl?: string;
        creatorName?: string;
        attributionUrl?: string;
        licenseInfo?: string;
        generatedSlideConfig?: GeneratedSlideConfig;
        durationOverride?: number;
      },
      options?: { reuseDuplicate?: boolean }
    ): Promise<MediaAsset | null> => {
      if (options?.reuseDuplicate !== false) {
        const existing = findDuplicateMediaAsset(file, mediaAssetsRef.current);
        if (existing) {
          return existing;
        }
        if (metadata?.providerName && metadata?.providerAssetId) {
          const existingStock = mediaAssetsRef.current.find(
            (a) =>
              a.providerName === metadata.providerName &&
              a.providerAssetId === metadata.providerAssetId
          );
          if (existingStock) {
            return existingStock;
          }
        }
      }

      setUploadingMedia(true);
      setMediaError(null);
      let extractedAsset: MediaAsset | null = null;

      try {
        const quotaCheck = await checkStorageQuotaForBytes(file.size, file.name);
        if (!quotaCheck.canFit) {
          throw new MediaStorageQuotaError(
            quotaCheck.reason || `Browser storage quota exceeded for '${file.name}'.`,
            file.size,
            quotaCheck.estimate.availableBytes
          );
        }

        const extracted = await extractMediaAsset(file);
        const finalDuration =
          metadata?.durationOverride &&
          Number.isFinite(metadata.durationOverride) &&
          metadata.durationOverride > 0
            ? Number(metadata.durationOverride.toFixed(3))
            : extracted.duration;

        extractedAsset = {
          ...extracted,
          duration: finalDuration,
          ...(metadata?.tags ? { tags: metadata.tags } : {}),
          ...(metadata?.description ? { description: metadata.description } : {}),
          ...(metadata?.sourceOrigin ? { sourceOrigin: metadata.sourceOrigin } : { sourceOrigin: "uploaded" }),
          ...(metadata?.providerName ? { providerName: metadata.providerName } : {}),
          ...(metadata?.providerAssetId ? { providerAssetId: metadata.providerAssetId } : {}),
          ...(metadata?.sourceUrl && !/^blob:/i.test(metadata.sourceUrl)
            ? { sourceUrl: metadata.sourceUrl }
            : {}),
          ...(metadata?.creatorName ? { creatorName: metadata.creatorName } : {}),
          ...(metadata?.attributionUrl && !/^blob:/i.test(metadata.attributionUrl)
            ? { attributionUrl: metadata.attributionUrl }
            : {}),
          ...(metadata?.licenseInfo ? { licenseInfo: metadata.licenseInfo } : {}),
          ...(metadata?.generatedSlideConfig
            ? { generatedSlideConfig: metadata.generatedSlideConfig }
            : {}),
        };

        const now = new Date().toISOString();
        const record: StoredMediaRecord = {
          id: extractedAsset.id,
          name: extractedAsset.name,
          kind: extractedAsset.kind as Exclude<MediaKind, "text">,
          mimeType: extractedAsset.mimeType,
          sizeBytes: extractedAsset.sizeBytes,
          duration: extractedAsset.duration,
          width: extractedAsset.width,
          height: extractedAsset.height,
          thumbnailDataUrl: extractedAsset.thumbnailUrl?.startsWith("data:")
            ? extractedAsset.thumbnailUrl
            : undefined,
          waveformPeaks: extractedAsset.waveformPeaks,
          ...(extractedAsset.tags ? { tags: extractedAsset.tags } : {}),
          ...(extractedAsset.description ? { description: extractedAsset.description } : {}),
          ...(extractedAsset.sourceOrigin ? { sourceOrigin: extractedAsset.sourceOrigin } : {}),
          ...(extractedAsset.providerName ? { providerName: extractedAsset.providerName } : {}),
          ...(extractedAsset.providerAssetId
            ? { providerAssetId: extractedAsset.providerAssetId }
            : {}),
          ...(extractedAsset.sourceUrl ? { sourceUrl: extractedAsset.sourceUrl } : {}),
          ...(extractedAsset.creatorName ? { creatorName: extractedAsset.creatorName } : {}),
          ...(extractedAsset.attributionUrl
            ? { attributionUrl: extractedAsset.attributionUrl }
            : {}),
          ...(extractedAsset.licenseInfo ? { licenseInfo: extractedAsset.licenseInfo } : {}),
          ...(extractedAsset.generatedSlideConfig
            ? { generatedSlideConfig: extractedAsset.generatedSlideConfig }
            : {}),
          blob: file,
          addedAt: extractedAsset.addedAt,
          updatedAt: now,
        };

        await saveMediaToIndexedDB(record);
        registerTrackedObjectUrl(extractedAsset.id, extractedAsset.objectUrl);
        mediaAssetsRef.current = [extractedAsset, ...mediaAssetsRef.current];
        setMediaAssets((prev) => [extractedAsset!, ...prev]);
        void syncAssetMetadataToMongo(extractedAsset);
        await refreshStorageEstimate();
        return extractedAsset;
      } catch (err) {
        if (extractedAsset?.objectUrl.startsWith("blob:")) {
          URL.revokeObjectURL(extractedAsset.objectUrl);
        }
        setMediaError(err instanceof Error ? err.message : `Could not import '${file.name}'.`);
        return null;
      } finally {
        setUploadingMedia(false);
      }
    },
    [refreshStorageEstimate, registerTrackedObjectUrl, syncAssetMetadataToMongo]
  );

  const updateMediaAssetDetails = useCallback(
    async (
      assetId: string,
      updates: { name?: string; tags?: string[]; description?: string }
    ): Promise<boolean> => {
      const cleanName = updates.name?.trim();
      const cleanTags = updates.tags
        ?.map((t) => t.trim())
        .filter(Boolean)
        .slice(0, 20);
      const cleanDescription = updates.description?.trim().slice(0, 400);

      try {
        const stored = await getMediaFromIndexedDB(assetId);
        if (stored) {
          await saveMediaToIndexedDB({
            ...stored,
            ...(cleanName ? { name: cleanName } : {}),
            ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
            ...(cleanDescription !== undefined ? { description: cleanDescription } : {}),
            updatedAt: new Date().toISOString(),
          });
        }
      } catch (err) {
        setMediaError(
          err instanceof Error ? err.message : "Failed to update media metadata in IndexedDB."
        );
        return false;
      }

      setMediaAssets((prev) =>
        prev.map((asset) =>
          asset.id === assetId
            ? {
                ...asset,
                ...(cleanName ? { name: cleanName } : {}),
                ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
                ...(cleanDescription !== undefined ? { description: cleanDescription } : {}),
              }
            : asset
        )
      );

      const serverMediaId = serverMediaIdByClientIdRef.current.get(assetId);
      if (serverMediaId && isAuthenticated) {
        void updateServerMediaMetadata(serverMediaId, {
          ...(cleanName ? { name: cleanName } : {}),
          ...(cleanTags !== undefined ? { tags: cleanTags } : {}),
          ...(cleanDescription !== undefined ? { description: cleanDescription } : {}),
        });
      }

      return true;
    },
    [isAuthenticated]
  );

  const uploadLocalFiles = useCallback(
    async (files: FileList | File[]): Promise<MediaAsset[]> => {
      const fileArray = Array.from(files);
      if (fileArray.length === 0) return [];
      setUploadingMedia(true);
      setMediaError(null);

      const added: MediaAsset[] = [];
      const failures: string[] = [];

      for (const file of fileArray) {
        let extractedAsset: MediaAsset | null = null;
        try {
          const quotaCheck = await checkStorageQuotaForBytes(file.size, file.name);
          if (!quotaCheck.canFit) {
            throw new MediaStorageQuotaError(
              quotaCheck.reason || `Browser storage quota exceeded for '${file.name}'.`,
              file.size,
              quotaCheck.estimate.availableBytes
            );
          }

          extractedAsset = await extractMediaAsset(file);
          const now = new Date().toISOString();
          const record: StoredMediaRecord = {
            id: extractedAsset.id,
            name: extractedAsset.name,
            kind: extractedAsset.kind as Exclude<MediaKind, "text">,
            mimeType: extractedAsset.mimeType,
            sizeBytes: extractedAsset.sizeBytes,
            duration: extractedAsset.duration,
            width: extractedAsset.width,
            height: extractedAsset.height,
            thumbnailDataUrl: extractedAsset.thumbnailUrl?.startsWith("data:")
              ? extractedAsset.thumbnailUrl
              : undefined,
            waveformPeaks: extractedAsset.waveformPeaks,
            blob: file,
            addedAt: extractedAsset.addedAt,
            updatedAt: now,
          };

          await saveMediaToIndexedDB(record);
          registerTrackedObjectUrl(extractedAsset.id, extractedAsset.objectUrl);
          added.push(extractedAsset);
          void syncAssetMetadataToMongo(extractedAsset);

          if (extractedAsset.kind === "video" && !extractedAsset.waveformPeaks) {
            const targetAsset = extractedAsset;
            const targetRecord = record;
            void (async () => {
              const peaks = await extractAudioWaveformPeaks(file, DEFAULT_WAVEFORM_BUCKETS, targetAsset.id);
              if (!peaks || peaks.length === 0) return;
              waveformCache.setAssetPeaks(targetAsset.id, peaks);
              try {
                await saveMediaToIndexedDB({
                  ...targetRecord,
                  waveformPeaks: peaks,
                  updatedAt: new Date().toISOString(),
                });
              } catch {
                // Best-effort waveform persistence
              }
              setMediaAssets((prev) => {
                const nextAssets = prev.map((a) =>
                  a.id === targetAsset.id ? { ...a, waveformPeaks: peaks } : a
                );
                mediaAssetsRef.current = nextAssets;
                setProjects((p) => reconcileProjectsWithMediaAssets(p, nextAssets, true));
                return nextAssets;
              });
            })();
          }
        } catch (err) {
          if (extractedAsset?.objectUrl.startsWith("blob:")) {
            URL.revokeObjectURL(extractedAsset.objectUrl);
          }
          failures.push(err instanceof Error ? err.message : `Could not save ${file.name}`);
        }
      }

      if (added.length > 0) {
        mediaAssetsRef.current = [...added, ...mediaAssetsRef.current];
        setMediaAssets((prev) => [...added, ...prev]);

        // Reconnect any restored clips missing media whose stable ID or original filename/size matches
        setProjects((prevProjects) =>
          prevProjects.map((proj) => {
            let changed = false;
            const nextClips = proj.clips.map((clip) => {
              if (!clip.needsRelink) return clip;
              const match =
                added.find((a) => a.id === clip.assetId) ??
                added.find(
                  (a) =>
                    a.name === (clip.sourceName || clip.name) &&
                    (!clip.sourceSizeBytes || a.sizeBytes === clip.sourceSizeBytes)
                );
              if (!match) return clip;
              changed = true;
              return {
                ...clip,
                assetId: match.id,
                objectUrl: match.objectUrl,
                thumbnailUrl: match.thumbnailUrl ?? clip.thumbnailUrl,
                waveformPeaks: match.waveformPeaks ?? clip.waveformPeaks,
                sourceName: match.name,
                sourceSizeBytes: match.sizeBytes,
                sourceMimeType: match.mimeType,
                needsRelink: false,
              };
            });
            return changed
              ? { ...proj, updatedAt: new Date().toISOString(), clips: nextClips }
              : proj;
          })
        );
      }

      if (failures.length > 0) {
        setMediaError(failures.join(" "));
      }

      await refreshStorageEstimate();
      setUploadingMedia(false);
      return added;
    },
    [refreshStorageEstimate, registerTrackedObjectUrl, syncAssetMetadataToMongo]
  );

  const relinkMissingClipAsset = useCallback(
    async (assetId: string, file: File): Promise<{ ok: boolean; error?: string }> => {
      const detectedKind = detectMediaKind(file);
      if (!detectedKind || detectedKind === "text") {
        const msg = `Unsupported file type '${file.name}'. Choose a valid video, image, or audio file.`;
        setMediaError(msg);
        return { ok: false, error: msg };
      }

      const referencingClips = projectsRef.current.flatMap((p) =>
        p.clips.filter((c) => c.assetId === assetId)
      );
      const expectedKinds = new Set(referencingClips.map((c) => c.kind));
      if (expectedKinds.size > 0 && !expectedKinds.has(detectedKind)) {
        const expectedList = Array.from(expectedKinds).join("/");
        const msg = `Selected file '${file.name}' is ${detectedKind}, but timeline clip expects ${expectedList}.`;
        setMediaError(msg);
        return { ok: false, error: msg };
      }

      setUploadingMedia(true);
      setMediaError(null);
      let extracted: MediaAsset | null = null;
      try {
        const quotaCheck = await checkStorageQuotaForBytes(file.size, file.name);
        if (!quotaCheck.canFit) {
          throw new MediaStorageQuotaError(
            quotaCheck.reason || `Browser storage quota exceeded for '${file.name}'.`,
            file.size,
            quotaCheck.estimate.availableBytes
          );
        }

        clearAssetMediaCaches(assetId);
        extracted = await extractMediaAsset(file, assetId);
        const now = new Date().toISOString();
        const storedRecord: StoredMediaRecord = {
          id: assetId,
          name: extracted.name,
          kind: extracted.kind as Exclude<MediaKind, "text">,
          mimeType: extracted.mimeType,
          sizeBytes: extracted.sizeBytes,
          duration: extracted.duration,
          width: extracted.width,
          height: extracted.height,
          thumbnailDataUrl: extracted.thumbnailUrl?.startsWith("data:")
            ? extracted.thumbnailUrl
            : undefined,
          waveformPeaks: extracted.waveformPeaks,
          blob: file,
          addedAt: extracted.addedAt,
          updatedAt: now,
        };
        await saveMediaToIndexedDB(storedRecord);

        registerTrackedObjectUrl(assetId, extracted.objectUrl);
        if (extracted.thumbnailUrl) {
          thumbnailCache.setCached(assetId, extracted.thumbnailUrl);
        }
        if (extracted.waveformPeaks?.length) {
          waveformCache.setAssetPeaks(assetId, extracted.waveformPeaks);
        }

        setMediaAssets((prev) => {
          const without = prev.filter((a) => a.id !== assetId);
          return [extracted!, ...without];
        });

        setProjects((prev) => {
          const next = prev.map((proj) => {
            let changed = false;
            const nextClips = proj.clips.map((clip) => {
              if (clip.assetId !== assetId) return clip;
              changed = true;
              return {
                ...clip,
                objectUrl: extracted!.objectUrl,
                thumbnailUrl: extracted!.thumbnailUrl,
                waveformPeaks: extracted!.waveformPeaks,
                sourceName: extracted!.name,
                sourceSizeBytes: extracted!.sizeBytes,
                sourceMimeType: extracted!.mimeType,
                ...(extracted!.width ? { sourceWidth: extracted!.width } : {}),
                ...(extracted!.height ? { sourceHeight: extracted!.height } : {}),
                needsRelink: false,
              };
            });
            if (changed) {
              projectThumbnailCache.invalidateProject(proj.id);
              return { ...proj, updatedAt: new Date().toISOString(), clips: nextClips };
            }
            return proj;
          });
          persistProjectsToLocalStorage(next);
          return next;
        });

        if (extracted.kind === "video" && !extracted.waveformPeaks) {
          const targetExtracted = extracted;
          void (async () => {
            const peaks = await extractAudioWaveformPeaks(file, DEFAULT_WAVEFORM_BUCKETS, assetId);
            if (!peaks || peaks.length === 0) return;
            waveformCache.setAssetPeaks(assetId, peaks);
            try {
              await saveMediaToIndexedDB({
                ...storedRecord,
                waveformPeaks: peaks,
                updatedAt: new Date().toISOString(),
              });
            } catch {
              // Best-effort waveform persistence
            }
            setMediaAssets((prev) => {
              const nextAssets = prev.map((a) =>
                a.id === targetExtracted.id ? { ...a, waveformPeaks: peaks } : a
              );
              mediaAssetsRef.current = nextAssets;
              setProjects((p) => reconcileProjectsWithMediaAssets(p, nextAssets, true));
              return nextAssets;
            });
          })();
        }

        void syncAssetMetadataToMongo(extracted);
        await refreshStorageEstimate();
        setUploadingMedia(false);
        return { ok: true };
      } catch (err) {
        if (extracted?.objectUrl.startsWith("blob:")) {
          URL.revokeObjectURL(extracted.objectUrl);
        }
        const msg = err instanceof Error ? err.message : `Could not relink '${file.name}'.`;
        setMediaError(msg);
        setUploadingMedia(false);
        return { ok: false, error: msg };
      }
    },
    [
      persistProjectsToLocalStorage,
      refreshStorageEstimate,
      registerTrackedObjectUrl,
      syncAssetMetadataToMongo,
    ]
  );

  const getProjectsUsingAsset = useCallback(
    (assetId: string): Project[] => findProjectsUsingAsset(assetId, projectsRef.current),
    []
  );

  const removeMediaAsset = useCallback(
    async (
      assetId: string,
      force = false
    ): Promise<{ deleted: boolean; blockedByProjects?: Project[]; error?: string }> => {
      const referencingProjects = findProjectsUsingAsset(assetId, projectsRef.current);
      const referencingDrafts = findStoryboardsUsingAsset(
        assetId,
        loadAllLocalStoryboardDrafts().map((d) => d.storyboard)
      );
      if ((referencingProjects.length > 0 || referencingDrafts.length > 0) && !force) {
        const parts: string[] = [];
        if (referencingProjects.length > 0) {
          parts.push(
            `${referencingProjects.length} project(s): ${referencingProjects
              .map((p) => `'${p.name}'`)
              .join(", ")}`
          );
        }
        if (referencingDrafts.length > 0) {
          parts.push(
            `${referencingDrafts.length} storyboard draft(s): ${referencingDrafts
              .map((sb) => `'${sb.title}'`)
              .join(", ")}`
          );
        }
        const msg = `Cannot delete media while still used by ${parts.join(" and ")}.`;
        setMediaError(msg);
        return { deleted: false, blockedByProjects: referencingProjects, error: msg };
      }

      try {
        await deleteMediaFromIndexedDB(assetId);
      } catch (err) {
        const msg = err instanceof Error ? err.message : "Failed to remove media from IndexedDB.";
        setMediaError(msg);
        return { deleted: false, error: msg };
      }

      revokeTrackedObjectUrl(assetId);
      setMediaAssets((prev) => prev.filter((a) => a.id !== assetId));

      const serverMediaId = serverMediaIdByClientIdRef.current.get(assetId);
      if (serverMediaId && isAuthenticated) {
        serverMediaIdByClientIdRef.current.delete(assetId);
        void deleteServerMediaMetadata(serverMediaId);
      }

      if (referencingProjects.length > 0) {
        setProjects((prev) =>
          prev.map((proj) => {
            const removedClipIds = new Set(
              proj.clips.filter((c) => c.assetId === assetId).map((c) => c.id)
            );
            if (removedClipIds.size === 0) return proj;
            return {
              ...proj,
              updatedAt: new Date().toISOString(),
              clips: proj.clips.filter((c) => c.assetId !== assetId),
              subtitles: (proj.subtitles ?? []).filter(
                (s) => !s.clipId || !removedClipIds.has(s.clipId)
              ),
            };
          })
        );
      }

      await refreshStorageEstimate();
      return { deleted: true };
    },
    [isAuthenticated, refreshStorageEstimate, revokeTrackedObjectUrl]
  );

  const cleanupUnusedMediaAssets = useCallback(async (): Promise<number> => {
    const allIds = mediaAssetsRef.current.map((a) => a.id);
    return cleanupOrphanedAssets(allIds, projectsRef.current);
  }, [cleanupOrphanedAssets]);

  const mutateActiveProject = useCallback(
    (updater: (project: Project) => Project, recordHistory = true) => {
      setHasUnsavedChanges(true);
      setProjects((prev) => {
        if (!activeProjectId) return prev;
        const current = prev.find((p) => p.id === activeProjectId);
        if (!current) return prev;

        const nextProject = {
          ...updater(current),
          updatedAt: new Date().toISOString(),
        };

        if (recordHistory) {
          const snapshot = cloneProject(current);
          setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY_ENTRIES - 1)), snapshot]);
          setRedoStack([]);
        }

        return prev.map((proj) => (proj.id === activeProjectId ? nextProject : proj));
      });
    },
    [activeProjectId]
  );

  const commitProjectSnapshot = useCallback((beforeSnapshot: Project) => {
    setHasUnsavedChanges(true);
    setUndoStack((stack) => [
      ...stack.slice(-(MAX_HISTORY_ENTRIES - 1)),
      cloneProject(beforeSnapshot),
    ]);
    setRedoStack([]);
  }, []);

  const undo = useCallback(() => {
    if (!activeProjectId || undoStack.length === 0) return;
    setHasUnsavedChanges(true);
    const previous = undoStack[undoStack.length - 1];
    setUndoStack((stack) => stack.slice(0, -1));
    const assetsById = new Map(mediaAssetsRef.current.map((a) => [a.id, a]));
    setProjects((prev) => {
      const current = prev.find((p) => p.id === activeProjectId);
      if (current) {
        setRedoStack((r) => [...r.slice(-(MAX_HISTORY_ENTRIES - 1)), cloneProject(current)]);
      }
      const restored = reconcileProjectWithMediaAssets(
        cloneProject(previous),
        assetsById,
        idbHydratedRef.current
      );
      return prev.map((p) => (p.id === activeProjectId ? restored : p));
    });
  }, [activeProjectId, undoStack]);

  const redo = useCallback(() => {
    if (!activeProjectId || redoStack.length === 0) return;
    setHasUnsavedChanges(true);
    const next = redoStack[redoStack.length - 1];
    setRedoStack((stack) => stack.slice(0, -1));
    const assetsById = new Map(mediaAssetsRef.current.map((a) => [a.id, a]));
    setProjects((prev) => {
      const current = prev.find((p) => p.id === activeProjectId);
      if (current) {
        setUndoStack((u) => [...u.slice(-(MAX_HISTORY_ENTRIES - 1)), cloneProject(current)]);
      }
      const restored = reconcileProjectWithMediaAssets(
        cloneProject(next),
        assetsById,
        idbHydratedRef.current
      );
      return prev.map((p) => (p.id === activeProjectId ? restored : p));
    });
  }, [activeProjectId, redoStack]);

  const addClipToTimeline = useCallback(
    (asset: MediaAsset, preferredTrackId?: string, explicitStartTime?: number): TimelineClip | null => {
      let createdClip: TimelineClip | null = null;
      setHasUnsavedChanges(true);

      setProjects((prev) => {
        let targetId = activeProjectId;
        let nextProjects = prev;

        if (!targetId) {
          const now = new Date().toISOString();
          const autoProject: Project = {
            id: `proj_${Date.now()}`,
            name: "Sequence 01",
            description: "Created from media placement",
            aspectRatio: "16:9",
            resolution: sessionUser.defaultResolution,
            fps: sessionUser.defaultFps,
            createdAt: now,
            updatedAt: now,
            tracks: createDefaultTracks(),
            clips: [],
            subtitles: [],
            subtitleStyle: { ...DEFAULT_SUBTITLE_STYLE },
          };
          targetId = autoProject.id;
          nextProjects = [autoProject, ...prev];
          setActiveProjectIdState(targetId);
        }

        return nextProjects.map((proj) => {
          if (proj.id !== targetId) return proj;

          const tracks = ensureProjectTracks(proj.tracks);
          const defaultTrackId = asset.kind === "audio" ? "track_a1" : "track_v1";
          const trackId = preferredTrackId || defaultTrackId;
          const track = tracks.find((t) => t.id === trackId);
          if (track?.locked) return proj;

          const existingOnTrack = proj.clips.filter((c) => c.trackId === trackId);
          const trackEnd = existingOnTrack.reduce(
            (max, c) => Math.max(max, c.startTime + c.duration),
            0
          );

          const clip: TimelineClip = {
            id: `clip_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
            assetId: asset.id,
            trackId,
            name: asset.name,
            kind: asset.kind,
            startTime:
              explicitStartTime !== undefined
                ? Math.max(0, Number(explicitStartTime.toFixed(2)))
                : Number(trackEnd.toFixed(2)),
            duration: Math.max(0.5, Number(asset.duration.toFixed(2))),
            inPoint: 0,
            sourceDuration: asset.duration,
            volume: 1,
            muted: false,
            fadeInSec: 0,
            fadeOutSec: 0,
            ...(asset.kind === "audio"
              ? {
                  duckingEnabled: false,
                  duckingAmount: DEFAULT_DUCKING_AMOUNT,
                }
              : {}),
            speed: 1,
            opacity: 1,
            ...(asset.width ? { sourceWidth: asset.width } : {}),
            ...(asset.height ? { sourceHeight: asset.height } : {}),
            thumbnailUrl: asset.thumbnailUrl,
            waveformPeaks: asset.waveformPeaks,
            objectUrl: asset.objectUrl,
            sourceName: asset.name,
            sourceSizeBytes: asset.sizeBytes,
            sourceMimeType: asset.mimeType,
            needsRelink: false,
          };

          const nextClips =
            explicitStartTime !== undefined
              ? insertClipOnTrack(proj.clips, clip, clip.startTime)
              : [...proj.clips, clip];
          createdClip = nextClips.find((c) => c.id === clip.id) ?? clip;

          setUndoStack((stack) => [...stack.slice(-(MAX_HISTORY_ENTRIES - 1)), cloneProject(proj)]);
          setRedoStack([]);

          return {
            ...proj,
            tracks,
            updatedAt: new Date().toISOString(),
            clips: nextClips,
          };
        });
      });

      return createdClip;
    },
    [activeProjectId, sessionUser.defaultFps, sessionUser.defaultResolution]
  );

  const addTextOverlay = useCallback(
    (text = "Title Overlay", explicitStartTime?: number): TimelineClip | null => {
      if (!activeProjectId) return null;
      let createdClip: TimelineClip | null = null;

      mutateActiveProject((proj) => {
        const tracks = ensureProjectTracks(proj.tracks);
        const textTrack = tracks.find((t) => t.id === "track_t1");
        if (textTrack?.locked) return proj;

        const existingText = proj.clips.filter((c) => c.trackId === "track_t1");
        const trackEnd = existingText.reduce(
          (max, c) => Math.max(max, c.startTime + c.duration),
          0
        );

        const startTime =
          explicitStartTime !== undefined
            ? Math.max(0, Number(explicitStartTime.toFixed(2)))
            : Number(trackEnd.toFixed(2));

        const clip: TimelineClip = {
          id: `text_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
          assetId: "text_overlay",
          trackId: "track_t1",
          name: text,
          kind: "text",
          startTime,
          duration: 4,
          inPoint: 0,
          sourceDuration: 60,
          volume: 0,
          speed: 1,
          opacity: 1,
          objectUrl: "",
          sourceName: text,
          sourceMimeType: "application/x-text-overlay",
          textStyle: {
            text,
            fontSize: 32,
            color: "#FFFFFF",
            backgroundColor: "#09090B",
            backgroundOpacity: 0.6,
            x: 50,
            y: 82,
            align: "center",
          },
        };
        createdClip = clip;

        return {
          ...proj,
          tracks,
          clips: [...proj.clips, clip],
        };
      }, true);

      return createdClip;
    },
    [activeProjectId, mutateActiveProject]
  );

  const updateClip = useCallback(
    (
      clipId: string,
      patch: Partial<TimelineClip>,
      recordHistory = true,
      syncBase?: { clip: TimelineClip; subtitles?: SubtitleSegment[] }
    ) => {
      mutateActiveProject((proj) => {
        const beforeClip = proj.clips.find((c) => c.id === clipId);
        if (!beforeClip) return proj;
        const track = proj.tracks.find((t) => t.id === beforeClip.trackId);
        if (patch.speed !== undefined && !syncBase && track?.locked) {
          return proj;
        }
        const originPatch: Partial<TimelineClip> = {
          ...(patch.effects !== undefined && patch.effectOrigin === undefined
            ? { effectOrigin: "manual" }
            : {}),
          ...(patch.transitionIn !== undefined && patch.transitionInOrigin === undefined
            ? { transitionInOrigin: "manual" }
            : {}),
          ...(patch.transitionOut !== undefined && patch.transitionOutOrigin === undefined
            ? { transitionOutOrigin: "manual" }
            : {}),
          ...("keyframes" in patch && patch.cameraMotionOrigin === undefined
            ? { cameraMotionOrigin: "manual" }
            : {}),
        };
        if (patch.speed !== undefined && !syncBase && patch.duration === undefined) {
          const { speed, ...restPatch } = patch;
          const patchedClip: TimelineClip = { ...beforeClip, ...restPatch, ...originPatch };
          const patchedClips = proj.clips.map((c) => (c.id === clipId ? patchedClip : c));
          const speedResult = applyClipSpeedOnTimeline(patchedClips, clipId, speed);
          const reconciledClips =
            beforeClip.trackId === "track_v1"
              ? reconcileTrackTransitionsAfterMutation(speedResult.clips, "track_v1")
              : speedResult.clips;
          const nextProj = {
            ...proj,
            clips: reconciledClips,
          };
          return {
            ...nextProj,
            subtitles: syncSubtitlesForProjectClips(proj, nextProj),
          };
        }
        const afterClip = { ...beforeClip, ...patch, ...originPatch };
        const rawNextClips = proj.clips.map((c) => (c.id === clipId ? afterClip : c));
        const nextClips =
          beforeClip.trackId === "track_v1" && patch.duration !== undefined
            ? reconcileTrackTransitionsAfterMutation(rawNextClips, "track_v1")
            : rawNextClips;
        const nextSubtitles = syncSubtitlesForClipUpdate(
          syncBase ? syncBase.subtitles : proj.subtitles,
          syncBase ? syncBase.clip : beforeClip,
          afterClip
        );
        return {
          ...proj,
          clips: nextClips,
          subtitles: nextSubtitles,
        };
      }, recordHistory);
    },
    [mutateActiveProject]
  );

  const setClipSpeed = useCallback(
    (clipId: string, speed: number): boolean => {
      let didUpdate = false;
      mutateActiveProject((proj) => {
        const beforeClip = proj.clips.find((c) => c.id === clipId);
        if (!beforeClip) return proj;
        const track = proj.tracks.find((t) => t.id === beforeClip.trackId);
        if (track?.locked) return proj;
        if (beforeClip.kind !== "video" && beforeClip.kind !== "audio") return proj;

        const speedResult = applyClipSpeedOnTimeline(proj.clips, clipId, speed);
        if (!speedResult.updatedClip) return proj;
        didUpdate = true;

        const reconciledClips =
          beforeClip.trackId === "track_v1"
            ? reconcileTrackTransitionsAfterMutation(speedResult.clips, "track_v1")
            : speedResult.clips;

        const nextProj = {
          ...proj,
          clips: reconciledClips,
        };
        return {
          ...nextProj,
          subtitles: syncSubtitlesForProjectClips(proj, nextProj),
        };
      }, true);
      return didUpdate;
    },
    [mutateActiveProject]
  );

  const updateTextStyle = useCallback(
    (clipId: string, patch: Partial<TextOverlayStyle>, recordHistory = true) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          clips: proj.clips.map((c) => {
            if (c.id !== clipId || !c.textStyle) return c;
            const nextStyle = { ...c.textStyle, ...patch };
            return {
              ...c,
              name: patch.text !== undefined ? patch.text || "Text Overlay" : c.name,
              textStyle: nextStyle,
            };
          }),
        }),
        recordHistory
      );
    },
    [mutateActiveProject]
  );

  const splitClipAtTime = useCallback(
    (clipId: string, playheadTime: number): boolean => {
      let didSplit = false;
      mutateActiveProject((proj) => {
        const target = proj.clips.find((c) => c.id === clipId);
        if (!target) return proj;
        const track = proj.tracks.find((t) => t.id === target.trackId);
        if (track?.locked) return proj;

        const result = splitClipAtTimestamp(proj.clips, clipId, playheadTime);
        didSplit = result.didSplit;
        if (!result.didSplit) return proj;

        const targetIdx = result.clips.findIndex((c) => c.id === clipId);
        const leftClip = targetIdx >= 0 ? result.clips[targetIdx] : null;
        const rightClip = targetIdx >= 0 ? result.clips[targetIdx + 1] : null;

        const nextSubtitles =
          leftClip && rightClip
            ? syncSubtitlesForClipSplit(proj.subtitles, target, leftClip, rightClip)
            : proj.subtitles ?? [];

        return {
          ...proj,
          clips: result.clips,
          subtitles: nextSubtitles,
        };
      }, true);
      return didSplit;
    },
    [mutateActiveProject]
  );

  const reorderClip = useCallback(
    (clipId: string, direction: "earlier" | "later"): boolean => {
      let didMove = false;
      mutateActiveProject((proj) => {
        const target = proj.clips.find((c) => c.id === clipId);
        if (!target) return proj;
        const track = proj.tracks.find((t) => t.id === target.trackId);
        if (track?.locked) return proj;

        const result = reorderClipOnTrack(proj.clips, clipId, direction);
        didMove = result.moved;
        if (!result.moved) return proj;

        const reconciledClips =
          target.trackId === "track_v1"
            ? reconcileTrackTransitionsAfterMutation(result.clips, "track_v1")
            : result.clips;

        const nextProj = {
          ...proj,
          clips: reconciledClips,
        };
        return {
          ...nextProj,
          subtitles: syncSubtitlesForProjectClips(proj, nextProj),
        };
      }, true);
      return didMove;
    },
    [mutateActiveProject]
  );

  const reorderClipToSlot = useCallback(
    (clipId: string, targetIndex: number): boolean => {
      let didMove = false;
      mutateActiveProject((proj) => {
        const target = proj.clips.find((c) => c.id === clipId);
        if (!target) return proj;
        const track = proj.tracks.find((t) => t.id === target.trackId);
        if (track?.locked) return proj;

        const result = reorderClipToIndex(proj.clips, clipId, targetIndex);
        didMove = result.moved;
        if (!result.moved) return proj;

        const reconciledClips =
          target.trackId === "track_v1"
            ? reconcileTrackTransitionsAfterMutation(result.clips, "track_v1")
            : result.clips;

        const nextProj = {
          ...proj,
          clips: reconciledClips,
        };
        return {
          ...nextProj,
          subtitles: syncSubtitlesForProjectClips(proj, nextProj),
        };
      }, true);
      return didMove;
    },
    [mutateActiveProject]
  );

  const moveClipOnTimeline = useCallback(
    (
      clipId: string,
      desiredStartTime: number,
      targetTrackId?: string,
      recordHistory = true,
      syncBase?: { clips: TimelineClip[]; subtitles?: SubtitleSegment[] }
    ) => {
      mutateActiveProject((proj) => {
        const baseClips = syncBase ? syncBase.clips : proj.clips;
        const target = baseClips.find((c) => c.id === clipId);
        if (!target) return proj;

        const destTrackId = targetTrackId || target.trackId;
        const destTrack = proj.tracks.find((t) => t.id === destTrackId);
        if (destTrack?.locked) return proj;

        const movedResult = moveClipWithTrackOrdering(
          baseClips,
          clipId,
          desiredStartTime,
          destTrackId
        );
        const baseProj = syncBase
          ? { ...proj, clips: syncBase.clips, subtitles: syncBase.subtitles }
          : proj;
        const reconciledClips =
          destTrackId === "track_v1" || target.trackId === "track_v1"
            ? reconcileTrackTransitionsAfterMutation(movedResult.clips, "track_v1")
            : movedResult.clips;
        const nextProj = {
          ...proj,
          clips: reconciledClips,
        };
        return {
          ...nextProj,
          subtitles: syncSubtitlesForProjectClips(baseProj, nextProj),
        };
      }, recordHistory);
    },
    [mutateActiveProject]
  );

  const packTrackGaps = useCallback(
    (trackId: string): boolean => {
      let didChange = false;
      mutateActiveProject((proj) => {
        const track = proj.tracks.find((t) => t.id === trackId);
        if (track?.locked) return proj;

        const result = packTrackClips(proj.clips, trackId);
        didChange = result.changed;
        if (!result.changed) return proj;

        const reconciledClips =
          trackId === "track_v1"
            ? reconcileTrackTransitionsAfterMutation(result.clips, "track_v1")
            : result.clips;

        const nextProj = {
          ...proj,
          clips: reconciledClips,
        };
        return {
          ...nextProj,
          subtitles: syncSubtitlesForProjectClips(proj, nextProj),
        };
      }, true);
      return didChange;
    },
    [mutateActiveProject]
  );

  const duplicateClip = useCallback(
    (clipId: string): TimelineClip | null => {
      let created: TimelineClip | null = null;
      mutateActiveProject((proj) => {
        const target = proj.clips.find((c) => c.id === clipId);
        if (!target) return proj;
        const track = proj.tracks.find((t) => t.id === target.trackId);
        if (track?.locked) return proj;

        const { clips: nextClips, duplicated } = duplicateClipWithoutOverlap(proj.clips, clipId);
        if (!duplicated) return proj;
        const reconciledClips =
          target.trackId === "track_v1"
            ? reconcileTrackTransitionsAfterMutation(nextClips, "track_v1")
            : nextClips;
        created = reconciledClips.find((c) => c.id === duplicated.id) ?? duplicated;
        const nextProj = {
          ...proj,
          clips: reconciledClips,
        };
        return {
          ...nextProj,
          subtitles: syncSubtitlesForProjectClips(proj, nextProj),
        };
      }, true);
      return created;
    },
    [mutateActiveProject]
  );

  const deleteClip = useCallback(
    (clipId: string) => {
      mutateActiveProject(
        (proj) => {
          const remaining = proj.clips.filter((c) => c.id !== clipId);
          return {
            ...proj,
            clips: reconcileTrackTransitionsAfterMutation(remaining, "track_v1"),
            subtitles: syncSubtitlesForClipDelete(proj.subtitles, clipId),
          };
        },
        true
      );
    },
    [mutateActiveProject]
  );

  const toggleTrackMute = useCallback(
    (trackId: string) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          tracks: proj.tracks.map((t) => (t.id === trackId ? { ...t, muted: !t.muted } : t)),
        }),
        true
      );
    },
    [mutateActiveProject]
  );

  const toggleTrackLock = useCallback(
    (trackId: string) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          tracks: proj.tracks.map((t) => (t.id === trackId ? { ...t, locked: !t.locked } : t)),
        }),
        true
      );
    },
    [mutateActiveProject]
  );

  const applyAiEditPlan = useCallback(
    (operations: AiEditOperation[], selectedClipId?: string | null): ApplyOperationsResult => {
      let result: ApplyOperationsResult = {
        project: activeProject as Project,
        appliedCount: 0,
        skippedMessages: ["No active project selected."],
      };

      mutateActiveProject((proj) => {
        result = applyAiOperationsToProject(proj, operations, selectedClipId);
        const reconciledProject: Project = {
          ...result.project,
          clips: reconcileTrackTransitionsAfterMutation(result.project.clips, "track_v1"),
        };
        const syncedSubs = syncSubtitlesForProjectClips(proj, reconciledProject);
        result = {
          ...result,
          project: {
            ...reconciledProject,
            subtitles: syncedSubs,
          },
        };
        return result.project;
      }, true);

      return result;
    },
    [activeProject, mutateActiveProject]
  );

  const replaceClipSubtitles = useCallback(
    (
      clipId: string,
      segments: SubtitleSegment[],
      meta?: SubtitleMetadata
    ): { subtitles: SubtitleSegment[]; style: SubtitleStyle } => {
      let mergedSubtitles: SubtitleSegment[] = sortSubtitles(segments);
      let nextStyle: SubtitleStyle = {
        ...DEFAULT_SUBTITLE_STYLE,
        ...(activeProject?.subtitleStyle ?? {}),
        enabled: true,
      };

      mutateActiveProject((proj) => {
        const otherClipSubs = (proj.subtitles ?? []).filter((s) => s.clipId !== clipId);
        mergedSubtitles = sortSubtitles([...otherClipSubs, ...segments]);
        nextStyle = {
          ...DEFAULT_SUBTITLE_STYLE,
          ...(proj.subtitleStyle ?? {}),
          enabled: true,
        };
        return {
          ...proj,
          subtitles: mergedSubtitles,
          subtitleStyle: nextStyle,
          subtitleMeta: meta ?? proj.subtitleMeta,
        };
      }, true);

      return { subtitles: mergedSubtitles, style: nextStyle };
    },
    [activeProject?.subtitleStyle, mutateActiveProject]
  );

  const updateSubtitleSegment = useCallback(
    (segmentId: string, patch: Partial<SubtitleSegment>, recordHistory = true) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          subtitles: sortSubtitles(
            (proj.subtitles ?? []).map((s) => (s.id === segmentId ? { ...s, ...patch } : s))
          ),
        }),
        recordHistory
      );
    },
    [mutateActiveProject]
  );

  const addSubtitleSegment = useCallback(
    (
      startTime: number,
      endTime?: number,
      text = "New subtitle line",
      clipId?: string
    ): SubtitleSegment | null => {
      if (!activeProjectId) return null;
      const start = Math.max(0, Number(startTime.toFixed(2)));
      const end = Math.max(
        Number((start + 0.5).toFixed(2)),
        Number((endTime ?? start + 2.5).toFixed(2))
      );
      const created: SubtitleSegment = {
        id: `sub_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
        start,
        end,
        text,
        ...(clipId ? { clipId } : {}),
      };
      mutateActiveProject(
        (proj) => ({
          ...proj,
          subtitles: sortSubtitles([...(proj.subtitles ?? []), created]),
          subtitleStyle: {
            ...DEFAULT_SUBTITLE_STYLE,
            ...(proj.subtitleStyle ?? {}),
            enabled: true,
          },
        }),
        true
      );
      return created;
    },
    [activeProjectId, mutateActiveProject]
  );

  const deleteSubtitleSegment = useCallback(
    (segmentId: string) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          subtitles: (proj.subtitles ?? []).filter((s) => s.id !== segmentId),
        }),
        true
      );
    },
    [mutateActiveProject]
  );

  const updateSubtitleStyle = useCallback(
    (patch: Partial<SubtitleStyle>, recordHistory = true) => {
      mutateActiveProject(
        (proj) => ({
          ...proj,
          subtitleStyle: {
            ...DEFAULT_SUBTITLE_STYLE,
            ...(proj.subtitleStyle ?? {}),
            ...patch,
          },
        }),
        recordHistory
      );
    },
    [mutateActiveProject]
  );

  const saveSubtitlesToMongo = useCallback(
    async (override?: {
      projectId?: string;
      subtitles?: SubtitleSegment[];
      subtitleStyle?: SubtitleStyle;
      subtitleMeta?: SubtitleMetadata;
    }): Promise<{ ok: boolean; error?: string; projectId?: string }> => {
      const targetId = override?.projectId ?? activeProjectId;
      const targetProject = projectsRef.current.find((p) => p.id === targetId) ?? activeProject;
      if (!targetProject || deletedProjectIdsRef.current.has(targetProject.id)) {
        return { ok: false, error: "Project is no longer available." };
      }

      if (!isAuthenticated) {
        return {
          ok: false,
          error: "Sign in to save subtitles to your MongoDB project.",
        };
      }

      const payloadSubtitles = override?.subtitles ?? targetProject.subtitles ?? [];
      const payloadStyle = override?.subtitleStyle ?? {
        ...DEFAULT_SUBTITLE_STYLE,
        ...(targetProject.subtitleStyle ?? {}),
      };
      const payloadMeta = override?.subtitleMeta ?? targetProject.subtitleMeta;

      const projectWithLatest: Project = {
        ...targetProject,
        subtitles: payloadSubtitles,
        subtitleStyle: payloadStyle,
        subtitleMeta: payloadMeta,
      };

      if (MONGO_OBJECT_ID_RE.test(targetProject.id)) {
        const res = await saveServerProjectSubtitles(targetProject.id, {
          subtitles: payloadSubtitles,
          subtitleStyle: payloadStyle,
          subtitleMeta: payloadMeta,
        });
        if (res.ok) {
          return { ok: true, projectId: targetProject.id };
        }
        if (res.status !== 404) {
          return { ok: false, error: res.error || "Failed to save subtitles to MongoDB." };
        }
        // Do not recreate if project was deleted locally or removed on server after Mongo creation
        if (
          deletedProjectIdsRef.current.has(targetProject.id) ||
          !projectsRef.current.some((p) => p.id === targetProject.id)
        ) {
          return { ok: false, error: "Project was deleted." };
        }
        return { ok: false, error: "Project was not found on server." };
      }

      if (
        deletedProjectIdsRef.current.has(targetProject.id) ||
        !projectsRef.current.some((p) => p.id === targetProject.id)
      ) {
        return { ok: false, error: "Project was deleted." };
      }

      // Project is local-only: create it in MongoDB and upgrade its ID
      const createdRes = await createServerProject(projectWithLatest);
      if (!createdRes.ok || !createdRes.data?.project) {
        return {
          ok: false,
          error: createdRes.error || "Failed to create project in MongoDB.",
        };
      }

      const mongoId = String(createdRes.data.project._id || createdRes.data.project.id || "");
      if (!mongoId) {
        return { ok: false, error: "Server returned a project without an ID." };
      }

      if (deletedProjectIdsRef.current.has(targetProject.id)) {
        void deleteServerProject(mongoId);
        return { ok: false, error: "Project was deleted." };
      }

      setProjects((prev) => {
        const nextList = prev.map((p) =>
          p.id === targetProject.id ? { ...p, id: mongoId, updatedAt: new Date().toISOString() } : p
        );
        persistProjectsToLocalStorage(nextList);
        return nextList;
      });
      setActiveProjectIdState((curr) => (curr === targetProject.id ? mongoId : curr));

      return { ok: true, projectId: mongoId };
    },
    [activeProject, activeProjectId, isAuthenticated, persistProjectsToLocalStorage]
  );

  const saveTimelineToMongo = useCallback(
    async (
      overrideProjectId?: string
    ): Promise<{ ok: boolean; error?: string; projectId?: string }> => {
      const targetId = overrideProjectId ?? activeProjectId;
      const targetProject = projectsRef.current.find((p) => p.id === targetId) ?? activeProject;
      if (!targetProject || deletedProjectIdsRef.current.has(targetProject.id)) {
        return { ok: false, error: "Project is no longer available." };
      }

      if (!isAuthenticated) {
        return {
          ok: false,
          error: "Sign in to persist timeline changes in MongoDB.",
        };
      }

      setMongoSaveStatus("saving");
      setMongoSaveError(null);

      if (MONGO_OBJECT_ID_RE.test(targetProject.id)) {
        const res = await saveServerProjectTimeline(targetProject.id, targetProject);
        if (res.ok) {
          const savedAt = new Date().toISOString();
          persistProjectsToLocalStorage(projectsRef.current);
          setMongoSaveStatus("saved");
          setLastMongoSaveAt(savedAt);
          setHasUnsavedChanges(false);
          setLastSaveError(null);
          return { ok: true, projectId: targetProject.id };
        }
        if (res.status !== 404) {
          const errMsg = res.error || "Failed to save timeline to MongoDB.";
          setMongoSaveStatus("error");
          setMongoSaveError(errMsg);
          setLastSaveError(errMsg);
          return { ok: false, error: errMsg };
        }
        // Prevent autosave from resurrecting a deleted Mongo-backed project on 404
        const errMsg = "Project no longer exists on server.";
        setMongoSaveStatus("idle");
        setLastSaveError(errMsg);
        return { ok: false, error: errMsg };
      }

      if (
        deletedProjectIdsRef.current.has(targetProject.id) ||
        !projectsRef.current.some((p) => p.id === targetProject.id)
      ) {
        setMongoSaveStatus("idle");
        return { ok: false, error: "Project was deleted." };
      }

      const createdRes = await createServerProject(targetProject);
      if (!createdRes.ok || !createdRes.data?.project) {
        const errMsg = createdRes.error || "Failed to create project in MongoDB.";
        setMongoSaveStatus("error");
        setMongoSaveError(errMsg);
        setLastSaveError(errMsg);
        return { ok: false, error: errMsg };
      }

      const mongoId = String(createdRes.data.project._id || createdRes.data.project.id || "");
      if (!mongoId) {
        const errMsg = "Server returned a project without an ID.";
        setMongoSaveStatus("error");
        setMongoSaveError(errMsg);
        setLastSaveError(errMsg);
        return { ok: false, error: errMsg };
      }

      if (deletedProjectIdsRef.current.has(targetProject.id)) {
        void deleteServerProject(mongoId);
        setMongoSaveStatus("idle");
        return { ok: false, error: "Project was deleted." };
      }

      setProjects((prev) => {
        const nextList = prev.map((p) =>
          p.id === targetProject.id ? { ...p, id: mongoId } : p
        );
        persistProjectsToLocalStorage(nextList);
        return nextList;
      });
      setActiveProjectIdState((curr) => (curr === targetProject.id ? mongoId : curr));

      const savedAt = new Date().toISOString();
      setMongoSaveStatus("saved");
      setLastMongoSaveAt(savedAt);
      setHasUnsavedChanges(false);
      setLastSaveError(null);
      return { ok: true, projectId: mongoId };
    },
    [activeProject, activeProjectId, isAuthenticated, persistProjectsToLocalStorage]
  );

  // Automatic debounced MongoDB persistence when authenticated user edits a Mongo-backed project
  useEffect(() => {
    if (!isAuthenticated || !activeProject) return;
    if (deletedProjectIdsRef.current.has(activeProject.id)) return;
    if (!MONGO_OBJECT_ID_RE.test(activeProject.id) && activeProject.clips.length === 0) {
      return;
    }

    const scheduledProjectId = activeProject.id;
    const timer = window.setTimeout(() => {
      if (deletedProjectIdsRef.current.has(scheduledProjectId)) return;
      void saveTimelineToMongo(scheduledProjectId);
    }, 1500);

    return () => window.clearTimeout(timer);
    // Re-run whenever active project's timeline revision changes
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isAuthenticated, activeProject?.id, activeProject?.updatedAt]);

  const recordExportAttempt = useCallback(
    (attempt: ExportAttempt, outputBlob?: Blob) => {
      const scope = getExportStorageScope(sessionUser);
      if (!scope || activeExportScopeRef.current !== scope) {
        return;
      }
      if (outputBlob && outputBlob.size > 0 && attempt.status === "completed") {
        void saveExportFileBlob(
          attempt.id,
          outputBlob,
          attempt.outputFilename || "export.mp4",
          { scopeKey: scope }
        );
      }
      setExportAttempts((prev) => {
        const next = upsertExportAttemptSafely(prev, attempt);
        persistExportAttempts(next, scope);
        return next;
      });
    },
    [sessionUser]
  );

  const deleteExportAttempt = useCallback(
    (attemptId: string) => {
      const scope = getExportStorageScope(sessionUser);
      if (!scope || activeExportScopeRef.current !== scope) {
        return;
      }
      const target = exportAttempts.find((a) => a.id === attemptId);
      if (target?.serverJobId) {
        deletedExportJobIdsRef.current.add(target.serverJobId);
        if (isAuthenticated && MONGO_OBJECT_ID_RE.test(target.serverJobId)) {
          void deleteServerVideoJob(target.serverJobId);
        }
      }
      if (target?.clientJobId) {
        deletedExportJobIdsRef.current.add(target.clientJobId);
      }
      deletedExportJobIdsRef.current.add(attemptId);
      void deleteExportFileBlob(attemptId, { scopeKey: scope });
      setExportAttempts((prev) => {
        const next = prev.filter((a) => a.id !== attemptId);
        persistExportAttempts(next, scope);
        return next;
      });
    },
    [exportAttempts, isAuthenticated, sessionUser]
  );

  const retryFailedExport = useCallback(
    (attempt: ExportAttempt): boolean => {
      if (!canRetryExportAttempt(attempt)) {
        return false;
      }
      const targetProject =
        projectsRef.current.find((p) => p.id === attempt.projectId) ??
        projectsRef.current.find((p) => p.name === attempt.projectName);
      if (!targetProject) {
        return false;
      }

      const fps = attempt.fps === 24 || attempt.fps === 30 || attempt.fps === 60 ? attempt.fps : targetProject.fps;
      setPendingRetryExportConfig({
        projectId: targetProject.id,
        format: attempt.format,
        exportProfile: attempt.exportProfile,
        encodingMode: attempt.encodingMode,
        fps,
        burnSubtitles: attempt.burnSubtitles,
      });
      setActiveProjectId(targetProject.id);
      navigate("editor");
      return true;
    },
    [navigate, setActiveProjectId]
  );

  const clearPendingRetryExportConfig = useCallback(() => {
    setPendingRetryExportConfig(null);
  }, []);

  const updateSessionUser = useCallback((patch: Partial<SessionUser>) => {
    setSessionUser((prev) => ({ ...prev, ...patch }));
  }, []);

  const dismissSessionNotice = useCallback(() => setSessionNotice(null), []);
  const clearMediaError = useCallback(() => setMediaError(null), []);
  const canUndo = undoStack.length > 0;
  const canRedo = redoStack.length > 0;

  const value = useMemo<StudioContextValue>(
    () => ({
      route,
      navigate,
      sidebarCollapsed,
      setSidebarCollapsed,
      projects,
      activeProject,
      activeProjectId,
      setActiveProjectId,
      createProject,
      createProjectFromTemplateId,
      renameProject,
      duplicateProject,
      deleteProject,
      addComposedProject,
      mediaAssets,
      uploadingMedia,
      idbHydrating,
      storageEstimate,
      refreshStorageEstimate,
      mediaError,
      clearMediaError,
      uploadLocalFiles,
      importMediaFileWithMetadata,
      updateMediaAssetDetails,
      relinkMissingClipAsset,
      getProjectsUsingAsset,
      removeMediaAsset,
      cleanupUnusedMediaAssets,
      totalMediaBytes,
      addClipToTimeline,
      addTextOverlay,
      updateClip,
      setClipSpeed,
      updateTextStyle,
      commitProjectSnapshot,
      splitClipAtTime,
      reorderClip,
      reorderClipToSlot,
      moveClipOnTimeline,
      packTrackGaps,
      duplicateClip,
      deleteClip,
      toggleTrackMute,
      toggleTrackLock,
      applyAiEditPlan,
      replaceClipSubtitles,
      updateSubtitleSegment,
      addSubtitleSegment,
      deleteSubtitleSegment,
      updateSubtitleStyle,
      saveSubtitlesToMongo,
      canUndo,
      canRedo,
      undo,
      redo,
      lastLocalSaveAt,
      saveTimelineLocally,
      hasUnsavedChanges,
      lastSaveError,
      sessionNotice,
      dismissSessionNotice,
      exportInProgress,
      setExportInProgress,
      mongoSaveStatus,
      lastMongoSaveAt,
      mongoSaveError,
      saveTimelineToMongo,
      exportAttempts,
      exportStorageScope,
      recordExportAttempt,
      deleteExportAttempt,
      retryFailedExport,
      pendingRetryExportConfig,
      clearPendingRetryExportConfig,
      integrations,
      integrationsLoading,
      integrationsError,
      refreshIntegrations,
      sessionUser,
      isAuthenticated,
      authLoading,
      updateSessionUser,
      hydrateAuthenticatedWorkspace,
      logoutSession,
      createProjectModalOpen,
      setCreateProjectModalOpen,
    }),
    [
      route,
      navigate,
      sidebarCollapsed,
      projects,
      activeProject,
      activeProjectId,
      setActiveProjectId,
      createProject,
      createProjectFromTemplateId,
      renameProject,
      duplicateProject,
      deleteProject,
      addComposedProject,
      mediaAssets,
      uploadingMedia,
      idbHydrating,
      storageEstimate,
      refreshStorageEstimate,
      mediaError,
      clearMediaError,
      uploadLocalFiles,
      importMediaFileWithMetadata,
      updateMediaAssetDetails,
      relinkMissingClipAsset,
      getProjectsUsingAsset,
      removeMediaAsset,
      cleanupUnusedMediaAssets,
      totalMediaBytes,
      addClipToTimeline,
      addTextOverlay,
      updateClip,
      setClipSpeed,
      updateTextStyle,
      commitProjectSnapshot,
      splitClipAtTime,
      reorderClip,
      reorderClipToSlot,
      moveClipOnTimeline,
      packTrackGaps,
      duplicateClip,
      deleteClip,
      toggleTrackMute,
      toggleTrackLock,
      applyAiEditPlan,
      replaceClipSubtitles,
      updateSubtitleSegment,
      addSubtitleSegment,
      deleteSubtitleSegment,
      updateSubtitleStyle,
      saveSubtitlesToMongo,
      canUndo,
      canRedo,
      undo,
      redo,
      lastLocalSaveAt,
      saveTimelineLocally,
      hasUnsavedChanges,
      lastSaveError,
      sessionNotice,
      dismissSessionNotice,
      exportInProgress,
      mongoSaveStatus,
      lastMongoSaveAt,
      mongoSaveError,
      saveTimelineToMongo,
      exportAttempts,
      exportStorageScope,
      recordExportAttempt,
      deleteExportAttempt,
      retryFailedExport,
      pendingRetryExportConfig,
      clearPendingRetryExportConfig,
      integrations,
      integrationsLoading,
      integrationsError,
      refreshIntegrations,
      sessionUser,
      isAuthenticated,
      authLoading,
      updateSessionUser,
      hydrateAuthenticatedWorkspace,
      logoutSession,
      createProjectModalOpen,
    ]
  );

  return <StudioContext.Provider value={value}>{children}</StudioContext.Provider>;
}

export function useStudio(): StudioContextValue {
  const ctx = useContext(StudioContext);
  if (!ctx) {
    throw new Error("useStudio must be used inside StudioProvider");
  }
  return ctx;
}
