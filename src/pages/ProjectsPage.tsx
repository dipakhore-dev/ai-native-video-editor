import { useMemo, useRef, useState } from "react";
import {
  AlertTriangle,
  ArrowRight,
  ArrowUpDown,
  Check,
  Copy,
  Film,
  LayoutGrid,
  LayoutTemplate,
  List,
  Pencil,
  Plus,
  Search,
  Trash2,
  X,
} from "lucide-react";
import { ConfirmDialog } from "../components/common/ConfirmDialog";
import { ProjectThumbnail } from "../components/common/ProjectThumbnail";
import { StudioShell } from "../components/layout/StudioShell";
import { useStudio } from "../context/StudioContext";
import type { Project } from "../types/studio";
import { formatTimecode } from "../utils/media";
import { getProjectMediaHealth } from "../utils/projectThumbnails";
import { PROJECT_TEMPLATES } from "../utils/templates";

type ProjectSortKey = "updatedAt" | "createdAt" | "name";
type ViewMode = "grid" | "list";

function formatShortDate(iso: string): string {
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return "—";
  return date.toLocaleDateString(undefined, {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

export function ProjectsPage() {
  const {
    projects,
    mediaAssets,
    idbHydrating,
    authLoading,
    isAuthenticated,
    setActiveProjectId,
    navigate,
    createProjectFromTemplateId,
    renameProject,
    duplicateProject,
    deleteProject,
    setCreateProjectModalOpen,
  } = useStudio();

  const [search, setSearch] = useState("");
  const [sortBy, setSortBy] = useState<ProjectSortKey>("updatedAt");
  const [viewMode, setViewMode] = useState<ViewMode>("grid");
  const [editingKey, setEditingKey] = useState<string | null>(null);
  const [draftName, setDraftName] = useState("");
  const [duplicatingId, setDuplicatingId] = useState<string | null>(null);
  const [pendingDelete, setPendingDelete] = useState<Project | null>(null);

  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const renameTriggerRefs = useRef<Map<string, HTMLButtonElement>>(new Map());

  const filteredAndSorted = useMemo(() => {
    const q = search.trim().toLowerCase();
    const matches = projects.filter(
      (p) =>
        p.name.toLowerCase().includes(q) ||
        (p.description || "").toLowerCase().includes(q)
    );

    return [...matches].sort((a, b) => {
      if (sortBy === "name") {
        return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
      }
      if (sortBy === "createdAt") {
        return b.createdAt.localeCompare(a.createdAt);
      }
      return b.updatedAt.localeCompare(a.updatedAt);
    });
  }, [projects, search, sortBy]);

  const showProjectSkeletons = (authLoading || idbHydrating) && projects.length === 0;

  const setRenameTriggerRef = (key: string) => (el: HTMLButtonElement | null) => {
    if (el) {
      renameTriggerRefs.current.set(key, el);
    } else {
      renameTriggerRefs.current.delete(key);
    }
  };

  const restoreRenameTriggerFocus = (key: string) => {
    window.requestAnimationFrame(() => {
      renameTriggerRefs.current.get(key)?.focus();
    });
  };

  const startRename = (key: string, currentName: string) => {
    setEditingKey(key);
    setDraftName(currentName);
  };

  const commitRename = (projectId: string, key: string) => {
    if (draftName.trim()) {
      renameProject(projectId, draftName);
    }
    setEditingKey(null);
    restoreRenameTriggerFocus(key);
  };

  const cancelRename = (key: string) => {
    setEditingKey(null);
    restoreRenameTriggerFocus(key);
  };

  const openInEditor = (projectId: string) => {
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
      <div className="max-w-7xl mx-auto space-y-6 sm:space-y-8">
        {/* Header & Responsive Toolbar */}
        <div className="flex flex-col xl:flex-row xl:items-end justify-between gap-4">
          <div className="min-w-0">
            <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Projects
            </h1>
            <p className="mt-1 text-sm text-zinc-400">
              Manage active video sequences, templates, media health, and project copies.
            </p>
            <p aria-live="polite" className="mt-1.5 text-xs text-zinc-400 tabular-nums">
              {showProjectSkeletons
                ? "Loading workspace projects..."
                : projects.length === 0
                  ? "0 projects in workspace"
                  : search.trim()
                    ? `Showing ${filteredAndSorted.length} of ${projects.length} ${
                        projects.length === 1 ? "project" : "projects"
                      }`
                    : `${projects.length} ${projects.length === 1 ? "project" : "projects"} in workspace`}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2.5 w-full xl:w-auto shrink-0">
            <div className="relative flex-1 min-w-[200px] sm:flex-none sm:w-64">
              <Search
                className="h-3.5 w-3.5 text-zinc-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={searchInputRef}
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search projects..."
                aria-label="Search projects"
                className="w-full rounded-lg border border-zinc-800 bg-[#111114] pl-9 pr-10 min-h-[44px] sm:min-h-[38px] text-xs text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors"
              />
              {search && (
                <button
                  type="button"
                  onClick={() => {
                    setSearch("");
                    searchInputRef.current?.focus();
                  }}
                  aria-label="Clear search"
                  className="absolute right-0.5 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] rounded-md text-zinc-400 hover:text-white transition-colors cursor-pointer"
                >
                  <X className="h-3.5 w-3.5" aria-hidden="true" />
                </button>
              )}
            </div>

            <div className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#111114] px-2.5 min-h-[44px] sm:min-h-[38px]">
              <ArrowUpDown className="h-3.5 w-3.5 text-zinc-400 shrink-0" aria-hidden="true" />
              <select
                value={sortBy}
                onChange={(e) => setSortBy(e.target.value as ProjectSortKey)}
                aria-label="Sort projects"
                className="bg-transparent text-xs text-zinc-200 cursor-pointer py-1.5 rounded-sm"
              >
                <option value="updatedAt" className="bg-[#111114]">
                  Last Modified
                </option>
                <option value="createdAt" className="bg-[#111114]">
                  Newest Created
                </option>
                <option value="name" className="bg-[#111114]">
                  Name (A–Z)
                </option>
              </select>
            </div>

            <div
              className="inline-flex rounded-lg border border-zinc-800 bg-[#111114] p-0.5 shrink-0"
              role="group"
              aria-label="Project view mode"
            >
              <button
                type="button"
                aria-pressed={viewMode === "grid"}
                onClick={() => setViewMode("grid")}
                className={`inline-flex items-center justify-center min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] rounded-md transition-colors cursor-pointer ${
                  viewMode === "grid"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
                aria-label="Grid view"
                title="Thumbnail card view"
              >
                <LayoutGrid className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
              <button
                type="button"
                aria-pressed={viewMode === "list"}
                onClick={() => setViewMode("list")}
                className={`inline-flex items-center justify-center min-h-[40px] min-w-[40px] sm:min-h-[34px] sm:min-w-[34px] rounded-md transition-colors cursor-pointer ${
                  viewMode === "list"
                    ? "bg-zinc-800 text-white"
                    : "text-zinc-400 hover:text-white"
                }`}
                aria-label="List view"
                title="Compact list view"
              >
                <List className="h-3.5 w-3.5" aria-hidden="true" />
              </button>
            </div>
          </div>
        </div>

        {/* Starter Templates Strip */}
        <section aria-labelledby="projects-templates-heading" className="space-y-3">
          <div className="flex flex-wrap items-end justify-between gap-2">
            <h2
              id="projects-templates-heading"
              className="font-display text-base sm:text-lg font-semibold text-white inline-flex items-center gap-2"
            >
              <LayoutTemplate className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
              <span>Starter Templates</span>
            </h2>
            <span className="text-xs text-zinc-400">
              Includes editable title overlays &amp; keyframe animations
            </span>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {PROJECT_TEMPLATES.map((tpl) => (
              <div
                key={tpl.id}
                className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 sm:p-5 flex flex-col justify-between gap-3.5 hover:border-zinc-700 transition-colors"
              >
                <div className="min-w-0">
                  <div className="flex items-center justify-between gap-2">
                    <h3 className="text-sm font-medium text-white truncate">{tpl.title}</h3>
                    <span className="font-mono text-xs text-violet-300 tabular-nums shrink-0">
                      {tpl.aspectRatio}
                    </span>
                  </div>
                  <p className="mt-1 text-xs font-mono text-zinc-400 tabular-nums">
                    {tpl.resolution} · {tpl.fps}fps · {tpl.estimatedDurationSec}s starter
                  </p>
                  <p className="mt-2 text-xs text-zinc-400 leading-relaxed line-clamp-2">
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

        {/* Project Collection */}
        {showProjectSkeletons ? (
          <div
            aria-busy="true"
            aria-label="Loading projects"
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
                    <div className="h-4 w-20 rounded bg-zinc-800" />
                  </div>
                </div>
              </div>
            ))}
          </div>
        ) : filteredAndSorted.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-zinc-800 bg-[#111114]/70 p-6 sm:p-12 text-center">
            <Film className="h-8 w-8 text-violet-400 mx-auto mb-3" aria-hidden="true" />
            <h2 className="text-base font-medium text-white">
              {projects.length === 0 ? "No video projects created yet" : "No matching projects"}
            </h2>
            <p className="mt-1.5 text-xs text-zinc-400 max-w-md mx-auto leading-relaxed">
              {projects.length === 0
                ? "Create your first sequence or start from one of the templates above to edit tracks, effects, and exports."
                : `No projects matched "${search}". Clear the search box or create a new project.`}
            </p>
            <div className="mt-5 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
              {projects.length > 0 && search && (
                <button
                  type="button"
                  onClick={() => setSearch("")}
                  className="inline-flex items-center justify-center gap-1.5 rounded-lg border border-zinc-800 bg-zinc-900 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-200 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                >
                  <span>Clear Search</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setCreateProjectModalOpen(true)}
                className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 px-4 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Create Project</span>
              </button>
            </div>
          </div>
        ) : viewMode === "grid" ? (
          <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
            {filteredAndSorted.map((project) => {
              const duration = project.clips.reduce(
                (max, c) => Math.max(max, c.startTime + c.duration),
                0
              );
              const health = getProjectMediaHealth(project, mediaAssets, !idbHydrating);
              const editKey = `grid:${project.id}`;
              const isEditing = editingKey === editKey;
              const isDuplicating = duplicatingId === project.id;

              return (
                <article
                  key={project.id}
                  className="rounded-xl border border-zinc-800/80 bg-[#111114] overflow-hidden flex flex-col hover:border-zinc-700 transition-colors"
                >
                  <button
                    type="button"
                    onClick={() => openInEditor(project.id)}
                    aria-label={`Open ${project.name} in Video Editor`}
                    className="relative aspect-video bg-zinc-950 w-full text-left group overflow-hidden shrink-0 cursor-pointer block"
                  >
                    <ProjectThumbnail
                      project={project}
                      mediaAssets={mediaAssets}
                      className="h-full w-full object-cover group-hover:scale-[1.02] transition-transform duration-200"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/85 via-black/25 to-transparent" />
                    <div className="absolute bottom-3 left-3 right-3 flex items-center justify-between gap-2 text-[11px] font-mono text-zinc-200 tabular-nums">
                      <span className="truncate">
                        {project.aspectRatio} · {project.resolution} · {project.fps}fps
                      </span>
                      <span className="shrink-0">{formatTimecode(duration)}</span>
                    </div>
                  </button>

                  <div className="p-4 flex-1 flex flex-col justify-between gap-3 min-w-0">
                    <div className="min-w-0">
                      {isEditing ? (
                        <div className="flex items-center gap-1.5 min-w-0">
                          <input
                            type="text"
                            value={draftName}
                            onChange={(e) => setDraftName(e.target.value)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter") commitRename(project.id, editKey);
                              if (e.key === "Escape") cancelRename(editKey);
                            }}
                            aria-label="Rename project"
                            className="w-full flex-1 min-w-0 rounded-lg border border-violet-500 bg-[#09090B] px-2.5 min-h-[44px] sm:min-h-[36px] text-xs text-white"
                            autoFocus
                          />
                          <button
                            type="button"
                            onClick={() => commitRename(project.id, editKey)}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-emerald-400 hover:bg-zinc-800 hover:text-emerald-300 transition-colors shrink-0 cursor-pointer"
                            aria-label="Save name"
                            title="Save name"
                          >
                            <Check className="h-4 w-4" aria-hidden="true" />
                          </button>
                          <button
                            type="button"
                            onClick={() => cancelRename(editKey)}
                            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors shrink-0 cursor-pointer"
                            aria-label="Cancel rename"
                            title="Cancel rename"
                          >
                            <X className="h-4 w-4" aria-hidden="true" />
                          </button>
                        </div>
                      ) : (
                        <button
                          type="button"
                          onClick={() => openInEditor(project.id)}
                          className="text-sm font-medium text-white hover:text-violet-300 transition-colors truncate block w-full text-left cursor-pointer"
                          title={project.name}
                        >
                          {project.name}
                        </button>
                      )}

                      <div className="mt-1.5 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400 tabular-nums">
                        <span>
                          {project.clips.length} {project.clips.length === 1 ? "clip" : "clips"} ·{" "}
                          Modified {formatShortDate(project.updatedAt)}
                        </span>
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
                          onClick={() => openInEditor(project.id)}
                          className="mt-2 inline-flex items-center gap-1.5 min-h-[40px] sm:min-h-[32px] text-xs font-medium text-amber-400 hover:text-amber-300 text-left cursor-pointer"
                        >
                          <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                          <span>
                            {health.missingCount} missing media{" "}
                            {health.missingCount === 1 ? "file" : "files"} · Relink in Editor
                          </span>
                        </button>
                      )}
                    </div>

                    <div className="pt-3 border-t border-zinc-800/70 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openInEditor(project.id)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-violet-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Open Editor</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </button>
                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          ref={setRenameTriggerRef(editKey)}
                          type="button"
                          onClick={() => startRename(editKey, project.name)}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[36px] sm:min-w-[36px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                          aria-label={`Rename ${project.name}`}
                          title="Rename project"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isDuplicating}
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
        ) : (
          <>
            {/* Mobile & Tablet (< lg) Stacked List View — Zero horizontal table overflow */}
            <div className="lg:hidden space-y-3">
              {filteredAndSorted.map((project) => {
                const duration = project.clips.reduce(
                  (max, c) => Math.max(max, c.startTime + c.duration),
                  0
                );
                const health = getProjectMediaHealth(project, mediaAssets, !idbHydrating);
                const editKey = `mobile-list:${project.id}`;
                const isEditing = editingKey === editKey;
                const isDuplicating = duplicatingId === project.id;

                return (
                  <article
                    key={project.id}
                    className="rounded-xl border border-zinc-800/80 bg-[#111114] p-4 space-y-3"
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <button
                        type="button"
                        onClick={() => openInEditor(project.id)}
                        aria-label={`Open ${project.name} in Video Editor`}
                        className="w-24 aspect-video rounded-lg overflow-hidden bg-zinc-950 shrink-0 cursor-pointer block"
                      >
                        <ProjectThumbnail project={project} mediaAssets={mediaAssets} />
                      </button>

                      <div className="min-w-0 flex-1 space-y-1">
                        {isEditing ? (
                          <div className="flex items-center gap-1.5 min-w-0">
                            <input
                              type="text"
                              value={draftName}
                              onChange={(e) => setDraftName(e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") commitRename(project.id, editKey);
                                if (e.key === "Escape") cancelRename(editKey);
                              }}
                              aria-label="Rename project"
                              className="w-full flex-1 min-w-0 rounded-lg border border-violet-500 bg-[#09090B] px-2.5 min-h-[44px] text-xs text-white"
                              autoFocus
                            />
                            <button
                              type="button"
                              onClick={() => commitRename(project.id, editKey)}
                              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-emerald-400 hover:bg-zinc-800 hover:text-emerald-300 shrink-0 cursor-pointer"
                              aria-label="Save name"
                              title="Save name"
                            >
                              <Check className="h-4 w-4" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => cancelRename(editKey)}
                              className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white shrink-0 cursor-pointer"
                              aria-label="Cancel rename"
                              title="Cancel rename"
                            >
                              <X className="h-4 w-4" aria-hidden="true" />
                            </button>
                          </div>
                        ) : (
                          <button
                            type="button"
                            onClick={() => openInEditor(project.id)}
                            title={project.name}
                            className="text-sm font-medium text-white hover:text-violet-300 transition-colors text-left truncate block w-full cursor-pointer"
                          >
                            {project.name}
                          </button>
                        )}

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 tabular-nums">
                          <span>
                            {project.aspectRatio} · {project.resolution} · {project.fps}fps
                          </span>
                          <span aria-hidden="true">·</span>
                          <span>{formatTimecode(duration)}</span>
                        </div>

                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-xs text-zinc-400 tabular-nums">
                          <span>
                            {project.clips.length}{" "}
                            {project.clips.length === 1 ? "clip" : "clips"} · Modified{" "}
                            {formatShortDate(project.updatedAt)}
                          </span>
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

                        {health.hasMissingMedia ? (
                          <button
                            type="button"
                            onClick={() => openInEditor(project.id)}
                            className="mt-1 inline-flex items-center gap-1.5 min-h-[36px] text-xs font-medium text-amber-400 hover:text-amber-300 text-left cursor-pointer"
                          >
                            <AlertTriangle className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                            <span>
                              {health.missingCount} missing media{" "}
                              {health.missingCount === 1 ? "file" : "files"} · Relink in Editor
                            </span>
                          </button>
                        ) : project.description ? (
                          <p className="text-xs text-zinc-400 line-clamp-1">
                            {project.description}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-zinc-800/70 flex items-center justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => openInEditor(project.id)}
                        className="inline-flex items-center gap-1.5 min-h-[44px] text-xs font-medium text-violet-300 hover:text-white transition-colors whitespace-nowrap cursor-pointer"
                      >
                        <span>Open Editor</span>
                        <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                      </button>

                      <div className="inline-flex items-center gap-1 shrink-0">
                        <button
                          ref={setRenameTriggerRef(editKey)}
                          type="button"
                          onClick={() => startRename(editKey, project.name)}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                          aria-label={`Rename ${project.name}`}
                          title="Rename project"
                        >
                          <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          disabled={isDuplicating}
                          onClick={() => void handleDuplicate(project.id)}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                          aria-label={`Duplicate ${project.name}`}
                          title="Duplicate project"
                        >
                          <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setPendingDelete(project)}
                          className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors cursor-pointer"
                          aria-label={`Delete ${project.name}`}
                          title="Delete project"
                        >
                          <Trash2 className="h-3.5 w-3.5" aria-hidden="true" />
                        </button>
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Desktop (>= lg) Fixed Table View */}
            <div className="hidden lg:block rounded-xl border border-zinc-800/80 bg-[#111114] overflow-hidden">
              <table className="w-full table-fixed text-left text-xs">
                <thead className="border-b border-zinc-800/80 text-zinc-400">
                  <tr>
                    <th scope="col" className="py-3.5 px-5 font-medium">
                      Project
                    </th>
                    <th scope="col" className="py-3.5 px-4 font-medium w-[160px] xl:w-[190px]">
                      Format
                    </th>
                    <th scope="col" className="py-3.5 px-3 font-medium text-right w-[64px]">
                      Clips
                    </th>
                    <th scope="col" className="py-3.5 px-3 font-medium text-right w-[84px]">
                      Duration
                    </th>
                    <th scope="col" className="py-3.5 px-4 font-medium text-right w-[116px]">
                      Modified
                    </th>
                    <th scope="col" className="py-3.5 px-5 font-medium text-right w-[176px]">
                      Actions
                    </th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800/70">
                  {filteredAndSorted.map((project) => {
                    const duration = project.clips.reduce(
                      (max, c) => Math.max(max, c.startTime + c.duration),
                      0
                    );
                    const health = getProjectMediaHealth(project, mediaAssets, !idbHydrating);
                    const editKey = `table:${project.id}`;
                    const isEditing = editingKey === editKey;
                    const isDuplicating = duplicatingId === project.id;

                    return (
                      <tr key={project.id} className="hover:bg-zinc-900/50">
                        <td className="py-3.5 px-5 min-w-0">
                          {isEditing ? (
                            <div className="flex items-center gap-1.5 min-w-0">
                              <input
                                type="text"
                                value={draftName}
                                onChange={(e) => setDraftName(e.target.value)}
                                onKeyDown={(e) => {
                                  if (e.key === "Enter") commitRename(project.id, editKey);
                                  if (e.key === "Escape") cancelRename(editKey);
                                }}
                                aria-label="Rename project"
                                className="w-full flex-1 min-w-0 rounded-lg border border-violet-500 bg-[#09090B] px-2.5 min-h-[36px] text-xs text-white"
                                autoFocus
                              />
                              <button
                                type="button"
                                onClick={() => commitRename(project.id, editKey)}
                                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-md text-emerald-400 hover:bg-zinc-800 hover:text-emerald-300 shrink-0 cursor-pointer"
                                aria-label="Save name"
                                title="Save name"
                              >
                                <Check className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                              <button
                                type="button"
                                onClick={() => cancelRename(editKey)}
                                className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white shrink-0 cursor-pointer"
                                aria-label="Cancel rename"
                                title="Cancel rename"
                              >
                                <X className="h-3.5 w-3.5" aria-hidden="true" />
                              </button>
                            </div>
                          ) : (
                            <div className="flex items-center gap-3 min-w-0">
                              <button
                                type="button"
                                onClick={() => openInEditor(project.id)}
                                aria-label={`Open ${project.name} in Video Editor`}
                                className="hidden xl:block w-16 aspect-video rounded overflow-hidden bg-zinc-950 shrink-0 cursor-pointer"
                              >
                                <ProjectThumbnail project={project} mediaAssets={mediaAssets} />
                              </button>
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-2 min-w-0">
                                  <button
                                    type="button"
                                    onClick={() => openInEditor(project.id)}
                                    title={project.name}
                                    className="font-medium text-white hover:text-violet-300 transition-colors text-left truncate block min-w-0 cursor-pointer"
                                  >
                                    {project.name}
                                  </button>
                                  {project.compositionProvenance?.origin === "ai_storyboard" && (
                                    <span
                                      title={`Composed from "${project.compositionProvenance.sourceStoryboardTitle}" (${project.compositionProvenance.sceneCount} scenes)`}
                                      className="text-[11px] font-medium text-violet-300 whitespace-nowrap shrink-0"
                                    >
                                      · AI Composed
                                    </span>
                                  )}
                                </div>
                                {health.hasMissingMedia ? (
                                  <button
                                    type="button"
                                    onClick={() => openInEditor(project.id)}
                                    className="mt-0.5 inline-flex items-center gap-1 text-[11px] text-amber-400 hover:text-amber-300 cursor-pointer"
                                  >
                                    <AlertTriangle className="h-3 w-3 shrink-0" aria-hidden="true" />
                                    <span className="truncate">
                                      {health.missingCount} missing media{" "}
                                      {health.missingCount === 1 ? "file" : "files"} · Relink
                                    </span>
                                  </button>
                                ) : project.description ? (
                                  <p className="text-[11px] text-zinc-400 truncate mt-0.5">
                                    {project.description}
                                  </p>
                                ) : null}
                              </div>
                            </div>
                          )}
                        </td>
                        <td className="py-3.5 px-4 font-mono text-zinc-300 tabular-nums truncate">
                          {project.aspectRatio} · {project.resolution} · {project.fps}fps
                        </td>
                        <td className="py-3.5 px-3 font-mono text-zinc-300 text-right tabular-nums">
                          {project.clips.length}
                        </td>
                        <td className="py-3.5 px-3 font-mono text-zinc-300 text-right tabular-nums">
                          {formatTimecode(duration)}
                        </td>
                        <td className="py-3.5 px-4 text-zinc-400 text-right tabular-nums whitespace-nowrap">
                          {formatShortDate(project.updatedAt)}
                        </td>
                        <td className="py-3.5 px-5 text-right">
                          <div className="inline-flex items-center justify-end gap-1">
                            <button
                              type="button"
                              onClick={() => openInEditor(project.id)}
                              className="inline-flex items-center min-h-[36px] px-1.5 text-violet-300 hover:text-white font-medium whitespace-nowrap cursor-pointer"
                            >
                              Open
                            </button>
                            <button
                              ref={setRenameTriggerRef(editKey)}
                              type="button"
                              onClick={() => startRename(editKey, project.name)}
                              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white transition-colors cursor-pointer"
                              aria-label={`Rename ${project.name}`}
                              title="Rename project"
                            >
                              <Pencil className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              disabled={isDuplicating}
                              onClick={() => void handleDuplicate(project.id)}
                              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-white disabled:opacity-40 transition-colors cursor-pointer"
                              aria-label={`Duplicate ${project.name}`}
                              title="Duplicate project"
                            >
                              <Copy className="h-3.5 w-3.5" aria-hidden="true" />
                            </button>
                            <button
                              type="button"
                              onClick={() => setPendingDelete(project)}
                              className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] rounded-md text-zinc-400 hover:bg-zinc-800 hover:text-rose-400 transition-colors cursor-pointer"
                              aria-label={`Delete ${project.name}`}
                              title="Delete project"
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

        {/* Concise Workspace Storage Notice */}
        <div className="rounded-xl border border-zinc-800/70 bg-[#111114]/60 px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="text-xs text-zinc-400 leading-relaxed min-w-0">
            {isAuthenticated
              ? "Projects and edits sync with your account while uploaded media stays stored locally in your browser."
              : "Projects save automatically in local browser storage. Sign in from Settings to sync sequences across sessions."}
          </p>
          <button
            type="button"
            onClick={() => navigate("settings")}
            className="inline-flex items-center gap-1.5 min-h-[44px] sm:min-h-[36px] text-xs font-medium text-zinc-300 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span>Account Settings</span>
            <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
          </button>
        </div>
      </div>

      <ConfirmDialog
        open={Boolean(pendingDelete)}
        title="Delete Project"
        description={
          pendingDelete
            ? `Delete "${pendingDelete.name}"? This removes the timeline sequence, tracks, subtitles, and keyframes from your workspace. Linked media files shared with other projects stay intact.`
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
