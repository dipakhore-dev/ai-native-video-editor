import React, { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  Copy,
  Download,
  Film,
  FolderOpen,
  HardDrive,
  LayoutTemplate,
  Plus,
  RefreshCw,
  Settings,
  Trash2,
  Upload,
  Wand2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { ProjectThumbnail } from "../components/common/ProjectThumbnail";
import { StudioShell } from "../components/layout/StudioShell";
import { useStudio } from "../context/StudioContext";
import type { Project } from "../types/studio";
import { classifyIntegrationStatus } from "../utils/integrationStatus";
import { formatBytes, formatTimecode } from "../utils/media";
import { getProjectMediaHealth } from "../utils/projectThumbnails";
import { PROJECT_TEMPLATES } from "../utils/templates";

function formatShortDate(iso?: string): string {
  if (!iso) return "—";
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
  });
}

export function DashboardPage() {
  const {
    navigate,
    projects,
    setActiveProjectId,
    createProjectFromTemplateId,
    duplicateProject,
    deleteProject,
    mediaAssets,
    idbHydrating,
    isAuthenticated,
    authLoading,
    sessionUser,
    totalMediaBytes,
    uploadLocalFiles,
    uploadingMedia,
    mediaError,
    clearMediaError,
    exportAttempts,
    integrations,
    integrationsLoading,
    integrationsError,
    refreshIntegrations,
    setCreateProjectModalOpen,
  } = useStudio();

  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const videoCount = mediaAssets.filter((a) => a.kind === "video").length;
  const imageCount = mediaAssets.filter((a) => a.kind === "image").length;
  const audioCount = mediaAssets.filter((a) => a.kind === "audio").length;

  const recentProjects = useMemo(() => {
    return [...projects]
      .sort((a, b) =>
        (b.updatedAt || b.createdAt || "").localeCompare(a.updatedAt || a.createdAt || "")
      )
      .slice(0, 6);
  }, [projects]);

  const showProjectSkeletons = (authLoading || idbHydrating) && projects.length === 0;

  const handleQuickUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      await uploadLocalFiles(e.target.files);
      e.target.value = "";
    }
  };

  const openProject = (projectId: string) => {
    setActiveProjectId(projectId);
    navigate("editor");
  };

  const handleDuplicate = async (projectId: string) => {
    if (duplicatingId) return;
    setDuplicatingId(projectId);
    try {
      await duplicateProject(projectId);
    } finally {
      setDuplicatingId(null);
    }
  };

  return (
    <StudioShell
      headerAction={
        <button
          type="button"
          onClick={() => setCreateProjectModalOpen(true)}
          className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 sm:px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          <span>Create Project</span>
        </button>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        multiple
        accept="video/*,image/*,audio/*"
        onChange={handleQuickUpload}
        className="hidden"
      />

      <div className="max-w-7xl mx-auto space-y-8 sm:space-y-10">
        {/* 1. Welcome Header */}
        <section aria-labelledby="dashboard-welcome-heading" className="space-y-4">
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4 lg:gap-6">
            <div className="min-w-0">
              <p className="text-xs font-medium text-violet-400 truncate">
                {sessionUser.workspaceName}
              </p>
              <h1
                id="dashboard-welcome-heading"
                className="mt-1 font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white [text-wrap:balance] break-words"
              >
                {!authLoading && isAuthenticated
                  ? `Welcome back, ${sessionUser.displayName}`
                  : "Studio Workspace"}
              </h1>
              <p className="mt-1.5 text-sm text-zinc-400 leading-relaxed max-w-2xl">
                {authLoading ? (
                  "Loading your workspace session, local media assets, and saved timelines."
                ) : isAuthenticated ? (
                  "Open a recent timeline, upload local media, or generate a new AI storyboard synced with your account."
                ) : (
                  <>
                    Create and edit multi-track videos locally in your browser.{" "}
                    <button
                      type="button"
                      onClick={() => navigate("auth")}
                      className="font-medium text-violet-300 hover:text-white underline underline-offset-4 transition-colors cursor-pointer"
                    >
                      Sign in
                    </button>{" "}
                    to sync projects across sessions.
                  </>
                )}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={() => fileInputRef.current?.click()}
                disabled={uploadingMedia}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:border-zinc-700 hover:text-white disabled:opacity-50 transition-colors whitespace-nowrap cursor-pointer"
              >
                <Upload className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                <span>{uploadingMedia ? "Uploading..." : "Upload Media"}</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("generator")}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:border-zinc-700 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <Wand2 className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                <span>AI Video Generator</span>
              </button>
              <button
                type="button"
                onClick={() => navigate("editor")}
                className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:border-zinc-700 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <Film className="h-3.5 w-3.5 text-zinc-300 shrink-0" aria-hidden="true" />
                <span>Open Video Editor</span>
              </button>
            </div>
          </div>

          {mediaError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-200 flex items-start sm:items-center justify-between gap-3"
            >
              <div className="flex items-start sm:items-center gap-2.5 min-w-0">
                <AlertTriangle className="h-4 w-4 text-rose-400 shrink-0 mt-0.5 sm:mt-0" aria-hidden="true" />
                <span className="break-words">{mediaError}</span>
              </div>
              <button
                type="button"
                onClick={clearMediaError}
                aria-label="Dismiss media error"
                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-lg text-rose-200 hover:bg-rose-500/20 hover:text-white transition-colors shrink-0 cursor-pointer"
              >
                <X className="h-4 w-4" aria-hidden="true" />
              </button>
            </div>
          )}
        </section>

        {/* 2. Workspace Metrics */}
        <section
          aria-label="Workspace Statistics"
          className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-4"
        >
          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
              <span>Local Media Footprint</span>
              <HardDrive className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold text-white tabular-nums">
              {formatBytes(totalMediaBytes)}
            </p>
            <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">
              {uploadingMedia
                ? "Inspecting local files..."
                : idbHydrating
                  ? "Loading browser media..."
                  : `${mediaAssets.length} active IndexedDB ${mediaAssets.length === 1 ? "file" : "files"}`}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
              <span>Workspace Projects</span>
              <FolderOpen className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold text-white tabular-nums">
              {projects.length}
            </p>
            <p className="mt-1.5 text-xs text-zinc-400">
              {isAuthenticated ? "Synced with MongoDB" : "Saved in local browser storage"}
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
              <span>Asset Breakdown</span>
              <Film className="h-4 w-4 text-zinc-400 shrink-0" aria-hidden="true" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold text-white tabular-nums">
              {videoCount} <span className="text-sm font-normal text-zinc-400">video</span>
            </p>
            <p className="mt-1.5 text-xs text-zinc-400 tabular-nums">
              {imageCount} images · {audioCount} audio
            </p>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between gap-2 text-xs text-zinc-400">
              <span>Export History</span>
              <Download className="h-4 w-4 text-zinc-400 shrink-0" aria-hidden="true" />
            </div>
            <p className="mt-3 font-mono text-2xl font-semibold text-white tabular-nums">
              {exportAttempts.length}
            </p>
            <div className="mt-1.5">
              <button
                type="button"
                onClick={() => navigate("exports")}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-violet-300 hover:text-white transition-colors cursor-pointer"
              >
                <span>View Export Jobs</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        </section>

        {/* 3. Recent Projects (Primary Focus) */}
        <section aria-labelledby="recent-projects-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="recent-projects-heading"
                className="font-display text-lg sm:text-xl font-semibold text-white"
              >
                Recent Projects
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Most recently updated video timelines in your workspace.
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("projects")}
              className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
            >
              <span>Manage All Projects</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {showProjectSkeletons ? (
            <div
              aria-busy="true"
              aria-label="Loading recent projects"
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {[0, 1, 2].map((idx) => (
                <div
                  key={idx}
                  className="rounded-xl border border-zinc-800/80 bg-[#111114] overflow-hidden animate-pulse"
                >
                  <div className="aspect-video w-full bg-zinc-900" />
                  <div className="p-4 space-y-3">
                    <div className="h-4 w-2/3 rounded bg-zinc-800" />
                    <div className="h-3 w-1/2 rounded bg-zinc-800/80" />
                    <div className="pt-3 border-t border-zinc-800/70 flex items-center justify-between">
                      <div className="h-4 w-24 rounded bg-zinc-800" />
                      <div className="h-4 w-16 rounded bg-zinc-800" />
                    </div>
                  </div>
                </div>
              ))}
            </div>
          ) : recentProjects.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#111114]/60 p-6 sm:p-10 text-center">
              <div className="mx-auto flex h-11 w-11 items-center justify-center rounded-xl bg-zinc-900 border border-zinc-800 text-violet-400 mb-4">
                <Film className="h-5 w-5" aria-hidden="true" />
              </div>
              <h3 className="text-base font-medium text-white">No projects in this workspace yet</h3>
              <p className="mt-1.5 text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
                Create a blank sequence, start from a template below, or upload local video files to inspect thumbnails and waveforms.
              </p>
              <div className="mt-6 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-3">
                <button
                  type="button"
                  onClick={() => setCreateProjectModalOpen(true)}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Create Project</span>
                </button>
                <button
                  type="button"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-zinc-900 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                >
                  <Upload className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Upload Local Video</span>
                </button>
              </div>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {recentProjects.map((project) => {
                const totalDuration = project.clips.reduce(
                  (max, clip) => Math.max(max, clip.startTime + clip.duration),
                  0
                );
                const health = getProjectMediaHealth(project, mediaAssets, !idbHydrating);

                return (
                  <article
                    key={project.id}
                    className="rounded-xl border border-zinc-800/80 bg-[#111114] overflow-hidden flex flex-col hover:border-zinc-700 transition-colors"
                  >
                    <button
                      type="button"
                      onClick={() => openProject(project.id)}
                      aria-label={`Open ${project.name} in Video Editor`}
                      className="relative aspect-video w-full bg-zinc-950 text-left group overflow-hidden shrink-0 cursor-pointer block"
                    >
                      <ProjectThumbnail
                        project={project}
                        mediaAssets={mediaAssets}
                        className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                      />
                      <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                      <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-200 tabular-nums">
                        <span className="truncate">
                          {project.aspectRatio} · {project.resolution}
                        </span>
                        <span className="shrink-0">{formatTimecode(totalDuration)}</span>
                      </div>
                    </button>

                    <div className="p-4 flex-1 flex flex-col justify-between gap-3">
                      <div className="min-w-0">
                        <button
                          type="button"
                          onClick={() => openProject(project.id)}
                          title={project.name}
                          className="text-sm font-medium text-white hover:text-violet-300 transition-colors truncate block w-full text-left cursor-pointer"
                        >
                          {project.name}
                        </button>

                        <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 tabular-nums">
                          <span>
                            {project.clips.length} {project.clips.length === 1 ? "clip" : "clips"}
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{project.fps} fps</span>
                          <span aria-hidden="true">·</span>
                          <span>Updated {formatShortDate(project.updatedAt || project.createdAt)}</span>
                          {project.compositionProvenance?.origin === "ai_storyboard" && (
                            <>
                              <span aria-hidden="true">·</span>
                              <span
                                title={`Composed from "${project.compositionProvenance.sourceStoryboardTitle}" (${project.compositionProvenance.sceneCount} scenes)`}
                                className="text-violet-300 font-medium"
                              >
                                AI Composed
                              </span>
                            </>
                          )}
                        </div>

                        {health.hasMissingMedia && (
                          <button
                            type="button"
                            onClick={() => openProject(project.id)}
                            className="mt-2 inline-flex items-center gap-1.5 min-h-[36px] sm:min-h-0 text-xs font-medium text-amber-400 hover:text-amber-300 text-left cursor-pointer"
                          >
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>{health.missingCount} missing media file(s) · Relink</span>
                          </button>
                        )}
                      </div>

                      <div className="pt-3 border-t border-zinc-800/70 flex items-center justify-between gap-2">
                        <button
                          type="button"
                          onClick={() => openProject(project.id)}
                          className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-violet-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                        >
                          <span>Open Editor</span>
                          <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        </button>

                        <div className="inline-flex items-center gap-1 shrink-0">
                          <button
                            type="button"
                            disabled={duplicatingId === project.id}
                            onClick={() => void handleDuplicate(project.id)}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                            aria-label={`Duplicate ${project.name}`}
                            title="Duplicate project"
                          >
                            <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => setPendingDelete(project)}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors cursor-pointer"
                            aria-label={`Delete ${project.name}`}
                            title="Delete project"
                          >
                            <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                          </button>
                        </div>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </section>

        {/* 4. Starter Templates */}
        <section aria-labelledby="starter-templates-heading" className="space-y-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="starter-templates-heading"
                className="font-display text-lg font-semibold text-white inline-flex items-center gap-2"
              >
                <LayoutTemplate className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
                <span>Starter Templates</span>
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Launch a pre-configured sequence with editable titles and motion keyframes.
              </p>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {PROJECT_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 flex flex-col justify-between gap-4 hover:border-zinc-700 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-white truncate">{tpl.title}</h3>
                    <span className="font-mono text-xs text-violet-300 tabular-nums shrink-0">
                      {tpl.aspectRatio}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400 font-mono tabular-nums">
                    {tpl.resolution} · {tpl.fps}fps · {tpl.estimatedDurationSec}s
                  </p>
                  <p className="mt-2.5 text-xs text-zinc-400 leading-relaxed line-clamp-2">
                    {tpl.description}
                  </p>
                </div>

                <button
                  type="button"
                  onClick={() => createProjectFromTemplateId(tpl.id)}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-100 hover:bg-violet-600 hover:border-violet-500 hover:text-white transition-colors whitespace-nowrap w-full sm:w-auto sm:self-start cursor-pointer"
                >
                  <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  <span>Use Template</span>
                </button>
              </div>
            ))}
          </div>
        </section>

        {/* 5. Workspace and Integration Status */}
        <section aria-labelledby="workspace-status-heading" className="space-y-4 pb-2">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2
                id="workspace-status-heading"
                className="font-display text-lg font-semibold text-white"
              >
                Workspace &amp; Integration Status
              </h2>
              <p className="mt-0.5 text-xs text-zinc-400">
                Storage persistence and connected studio tool availability.
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => navigate("settings")}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-[#111114] px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
              >
                <Settings className="h-3.5 w-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
                <span>Settings</span>
              </button>
              <button
                type="button"
                onClick={() => void refreshIntegrations()}
                disabled={integrationsLoading}
                className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-3 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${integrationsLoading ? "animate-spin" : ""}`}
                  aria-hidden="true"
                />
                <span>Refresh</span>
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="min-w-0 space-y-1">
              <h3 className="text-sm font-medium text-white">
                {isAuthenticated
                  ? "MongoDB Account Sync & Local IndexedDB Active"
                  : "Local Browser Storage & IndexedDB Active"}
              </h3>
              <p className="text-xs leading-relaxed text-zinc-400 max-w-3xl">
                {isAuthenticated
                  ? "Your timelines, subtitles, keyframes, and export records sync to MongoDB while large video, image, and audio files stay in browser IndexedDB."
                  : "Media files stay in browser IndexedDB and timeline drafts save locally in your browser. Sign in from Settings when you want MongoDB project sync."}
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigate("settings")}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-700/80 bg-zinc-900 px-3.5 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>Manage Integrations</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>
          </div>

          {integrationsError && (
            <div
              role="alert"
              className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-4 text-xs text-rose-200"
            >
              {integrationsError}
            </div>
          )}

          {integrationsLoading && !integrations ? (
            <div
              aria-busy="true"
              aria-label="Checking studio integrations"
              className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4"
            >
              {[0, 1, 2].map((i) => (
                <div
                  key={i}
                  className="h-28 rounded-xl border border-zinc-800/80 bg-[#111114] animate-pulse"
                />
              ))}
            </div>
          ) : integrations ? (
            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
              {Object.values(integrations).map((item) => {
                const badge = classifyIntegrationStatus(item);
                return (
                  <div
                    key={item.id}
                    className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 flex flex-col justify-between gap-2.5"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <h3 className="text-sm font-medium text-white min-w-0 break-words">
                        {item.label}
                      </h3>
                      <span
                        className={`text-xs font-medium whitespace-nowrap shrink-0 ${badge.toneClass}`}
                      >
                        {badge.label}
                      </span>
                    </div>
                    <p className="text-xs text-zinc-400 leading-relaxed">{item.summary}</p>
                  </div>
                );
              })}
            </div>
          ) : null}
        </section>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Project"
        description={
          pendingDelete
            ? `Delete "${pendingDelete.name}"? This removes the sequence, clips, subtitles, and keyframes from your workspace.`
            : ""
        }
        confirmLabel="Delete Project"
        cancelLabel="Keep Project"
        onCancel={() => setPendingDelete(null)}
        onConfirm={() => {
          if (pendingDelete) {
            deleteProject(pendingDelete.id);
          }
          setPendingDelete(null);
        }}
      />
    </StudioShell>
  );
}
