import React, { useEffect, useState } from "react";
import { Check, RefreshCw, Keyboard, PlugZap, User, LogOut } from "lucide-react";
import { StudioShell } from "../components/layout/StudioShell";
import { useStudio } from "../context/StudioContext";
import { updateAuthProfile } from "../services/api";
import type { ResolutionOption } from "../types/studio";
import { classifyIntegrationStatus } from "../utils/integrationStatus";

const avatarDirectorImg = new URL(
  "../assets/images/avatar_director_1794647537537.jpg",
  import.meta.url
).href;

export function SettingsPage() {
  const {
    sessionUser,
    isAuthenticated,
    authLoading,
    updateSessionUser,
    logoutSession,
    integrations,
    integrationsLoading,
    integrationsError,
    refreshIntegrations,
    navigate,
  } = useStudio();

  const [activeTab, setActiveTab] = useState<"profile" | "integrations" | "shortcuts">("profile");
  const [displayName, setDisplayName] = useState(sessionUser.displayName);
  const [email, setEmail] = useState(sessionUser.email);
  const [workspaceName, setWorkspaceName] = useState(sessionUser.workspaceName);
  const [defaultFps, setDefaultFps] = useState<24 | 30 | 60>(sessionUser.defaultFps);
  const [defaultResolution, setDefaultResolution] = useState<ResolutionOption>(
    sessionUser.defaultResolution
  );
  const [savingProfile, setSavingProfile] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);
  const [savedNotice, setSavedNotice] = useState(false);

  useEffect(() => {
    setDisplayName(sessionUser.displayName);
    setEmail(sessionUser.email);
    setWorkspaceName(sessionUser.workspaceName);
    setDefaultFps(sessionUser.defaultFps);
    setDefaultResolution(sessionUser.defaultResolution);
  }, [
    sessionUser.id,
    sessionUser.mode,
    sessionUser.displayName,
    sessionUser.email,
    sessionUser.workspaceName,
    sessionUser.defaultFps,
    sessionUser.defaultResolution,
  ]);

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileError(null);
    const nextDisplayName = displayName.trim() || "Editor";
    const nextEmail = isAuthenticated
      ? sessionUser.email
      : email.trim() || "editor@local.session";
    const nextWorkspace = workspaceName.trim() || "Local Studio Session";

    if (isAuthenticated) {
      setSavingProfile(true);
      const res = await updateAuthProfile({
        fullName: nextDisplayName,
        workspaceName: nextWorkspace,
        defaultFps,
        defaultResolution,
      });
      setSavingProfile(false);
      if (!res.ok) {
        setProfileError(res.error || "Unable to save account preferences.");
        return;
      }
    }

    updateSessionUser({
      displayName: nextDisplayName,
      email: nextEmail,
      workspaceName: nextWorkspace,
      defaultFps,
      defaultResolution,
    });
    setSavedNotice(true);
    setTimeout(() => setSavedNotice(false), 2500);
  };

  return (
    <StudioShell>
      <div className="max-w-5xl mx-auto space-y-6">
        <div>
          <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
            Account Settings
          </h1>
          <p className="mt-1.5 text-sm text-zinc-400">
            Configure profile and project defaults, inspect live server integration status, and review editor shortcuts.
          </p>
        </div>

        {/* Segmented Tabs */}
        <div
          role="tablist"
          aria-label="Account Settings sections"
          className="flex flex-wrap sm:inline-flex items-center gap-1 p-1 rounded-lg bg-[#111114] border border-zinc-800/80 max-w-full"
        >
          <button
            type="button"
            role="tab"
            id="settings-tab-profile"
            aria-selected={activeTab === "profile"}
            aria-controls="settings-panel-profile"
            onClick={() => setActiveTab("profile")}
            className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "profile" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <User className="h-3.5 w-3.5 shrink-0" />
            <span>Profile &amp; Defaults</span>
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-integrations"
            aria-selected={activeTab === "integrations"}
            aria-controls="settings-panel-integrations"
            onClick={() => setActiveTab("integrations")}
            className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "integrations"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <PlugZap className="h-3.5 w-3.5 shrink-0" />
            <span>Service Integrations</span>
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-shortcuts"
            aria-selected={activeTab === "shortcuts"}
            aria-controls="settings-panel-shortcuts"
            onClick={() => setActiveTab("shortcuts")}
            className={`inline-flex items-center justify-center gap-2 rounded-md px-3.5 py-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium transition-colors whitespace-nowrap cursor-pointer ${
              activeTab === "shortcuts"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5 shrink-0" />
            <span>Shortcuts</span>
          </button>
        </div>

        {activeTab === "profile" && (
          <form
            role="tabpanel"
            id="settings-panel-profile"
            aria-labelledby="settings-tab-profile"
            onSubmit={handleSaveProfile}
            className="rounded-2xl border border-zinc-800/80 bg-[#111114] p-5 sm:p-6 space-y-6"
          >
            <div className="flex flex-wrap items-start sm:items-center justify-between gap-4 pb-6 border-b border-zinc-800/80">
              <div className="flex items-center gap-4 min-w-0 flex-1">
                <img
                  src={avatarDirectorImg}
                  alt={sessionUser.displayName}
                  referrerPolicy="no-referrer"
                  className="h-14 w-14 rounded-xl object-cover border border-zinc-800 shrink-0"
                />
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-medium text-white truncate">{sessionUser.displayName}</p>
                  {authLoading ? (
                    <p className="text-xs text-zinc-400 mt-1">Checking session status...</p>
                  ) : isAuthenticated ? (
                    <div className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-zinc-400">
                      <span className="text-emerald-400 font-medium">
                        Active Mode: Authenticated Account
                      </span>
                      <span aria-hidden="true">·</span>
                      <span className="break-all text-zinc-300">{sessionUser.email}</span>
                    </div>
                  ) : (
                    <p className="mt-1 text-xs text-zinc-400 break-words">
                      Active Mode: Local Studio Session
                    </p>
                  )}
                </div>
              </div>

              {!authLoading && (
                <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto shrink-0">
                  {isAuthenticated ? (
                    <button
                      type="button"
                      onClick={() => void logoutSession()}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto rounded-lg border border-zinc-700/80 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-200 hover:text-white hover:border-zinc-600 transition-colors cursor-pointer"
                    >
                      <LogOut className="h-3.5 w-3.5 shrink-0" />
                      <span>Sign Out</span>
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => navigate("auth")}
                      className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[36px] w-full sm:w-auto rounded-lg border border-violet-500/40 bg-violet-500/10 px-3.5 py-2 text-xs font-medium text-violet-300 hover:bg-violet-500/20 hover:text-violet-200 transition-colors cursor-pointer"
                    >
                      <span>Sign In / Create Account</span>
                    </button>
                  )}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="min-w-0">
                <label
                  htmlFor="settings-display-name"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Display Name
                </label>
                <input
                  id="settings-display-name"
                  type="text"
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus-visible:outline-2 focus-visible:outline-violet-500 focus-visible:outline-offset-1 transition-colors"
                />
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="settings-email"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  {isAuthenticated ? "Account Email" : "Local Session Email"}
                </label>
                <input
                  id="settings-email"
                  type="email"
                  value={isAuthenticated ? sessionUser.email : email}
                  readOnly={isAuthenticated}
                  aria-readonly={isAuthenticated || undefined}
                  aria-describedby="settings-email-help"
                  onChange={(e) => {
                    if (!isAuthenticated) setEmail(e.target.value);
                  }}
                  className={`w-full min-h-[44px] rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm focus:border-violet-500 focus-visible:outline-2 focus-visible:outline-violet-500 focus-visible:outline-offset-1 transition-colors ${
                    isAuthenticated ? "text-zinc-400 cursor-not-allowed opacity-85" : "text-zinc-100"
                  }`}
                />
                <p id="settings-email-help" className="mt-1.5 text-xs text-zinc-400 break-words">
                  {isAuthenticated
                    ? "Managed by your signed-in account and cannot be edited here."
                    : "Used locally for this browser session when not signed in."}
                </p>
              </div>
              <div className="min-w-0">
                <label
                  htmlFor="settings-workspace"
                  className="block text-xs font-medium text-zinc-300 mb-1.5"
                >
                  Workspace Name
                </label>
                <input
                  id="settings-workspace"
                  type="text"
                  value={workspaceName}
                  onChange={(e) => setWorkspaceName(e.target.value)}
                  className="w-full min-h-[44px] rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus-visible:outline-2 focus-visible:outline-violet-500 focus-visible:outline-offset-1 transition-colors"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 min-w-0">
                <div className="min-w-0">
                  <label
                    htmlFor="settings-resolution"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Default Resolution
                  </label>
                  <select
                    id="settings-resolution"
                    value={defaultResolution}
                    onChange={(e) => setDefaultResolution(e.target.value as ResolutionOption)}
                    className="w-full min-h-[44px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus-visible:outline-2 focus-visible:outline-violet-500 focus-visible:outline-offset-1 transition-colors"
                  >
                    <option value="1080p">1080p</option>
                    <option value="4K">4K</option>
                    <option value="720p">720p</option>
                  </select>
                </div>
                <div className="min-w-0">
                  <label
                    htmlFor="settings-fps"
                    className="block text-xs font-medium text-zinc-300 mb-1.5"
                  >
                    Default FPS
                  </label>
                  <select
                    id="settings-fps"
                    value={defaultFps}
                    onChange={(e) => setDefaultFps(Number(e.target.value) as 24 | 30 | 60)}
                    className="w-full min-h-[44px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus-visible:outline-2 focus-visible:outline-violet-500 focus-visible:outline-offset-1 transition-colors"
                  >
                    <option value={24}>24 fps</option>
                    <option value={30}>30 fps</option>
                    <option value={60}>60 fps</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2">
              <p
                role={profileError ? "alert" : "status"}
                aria-live="polite"
                className="text-xs text-zinc-400 min-w-0 break-words"
              >
                {profileError ? (
                  <span className="text-rose-400">{profileError}</span>
                ) : isAuthenticated ? (
                  "Display name, workspace name, and project defaults save to your MongoDB account."
                ) : (
                  "Preferences apply to newly created projects in this local browser session."
                )}
              </p>
              <div className="flex flex-wrap items-center gap-3 w-full sm:w-auto shrink-0">
                {savedNotice && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-xs text-emerald-400"
                  >
                    <Check className="h-3.5 w-3.5 shrink-0" />
                    <span>{isAuthenticated ? "Saved to account" : "Saved to session"}</span>
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  aria-busy={savingProfile || undefined}
                  className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] w-full sm:w-auto rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500 transition-colors disabled:opacity-50 whitespace-nowrap cursor-pointer"
                >
                  {savingProfile ? "Saving..." : "Save Preferences"}
                </button>
              </div>
            </div>
          </form>
        )}

        {activeTab === "integrations" && (
          <div
            role="tabpanel"
            id="settings-panel-integrations"
            aria-labelledby="settings-tab-integrations"
            className="rounded-2xl border border-zinc-800/80 bg-[#111114] overflow-hidden"
          >
            <div className="p-5 border-b border-zinc-800/80 flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-white">Server Integration Registry</h2>
                <p className="text-xs text-zinc-400 mt-0.5 break-words">
                  Live status of connected, local, optional, unconfigured, and unavailable studio services.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshIntegrations()}
                disabled={integrationsLoading}
                aria-busy={integrationsLoading || undefined}
                className="inline-flex items-center justify-center gap-1.5 min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white hover:border-zinc-700 transition-colors disabled:opacity-50 shrink-0 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 shrink-0 ${integrationsLoading ? "animate-spin" : ""}`}
                />
                <span>Recheck</span>
              </button>
            </div>

            {integrationsError && (
              <div
                role="alert"
                className="p-4 text-xs text-rose-300 bg-rose-500/10 border-b border-rose-500/20 min-w-0 break-words"
              >
                {integrationsError}
              </div>
            )}

            {integrationsLoading && !integrations && (
              <div
                role="status"
                aria-live="polite"
                className="p-5 text-xs text-zinc-400 flex items-center gap-2"
              >
                <RefreshCw className="h-3.5 w-3.5 animate-spin shrink-0 text-violet-400" />
                <span>Checking service integration status...</span>
              </div>
            )}

            <div className="divide-y divide-zinc-800/80">
              {integrations &&
                Object.values(integrations).map((item) => {
                  const badge = classifyIntegrationStatus(item);
                  return (
                    <div
                      key={item.id}
                      className="p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4"
                    >
                      <div className="space-y-1 max-w-2xl min-w-0 flex-1">
                        <div className="flex flex-wrap items-center gap-2.5 min-w-0">
                          <span className="text-sm font-medium text-white break-words">
                            {item.label}
                          </span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed break-words">
                          {item.summary}
                        </p>
                      </div>
                      <div className="shrink-0 text-left sm:text-right min-w-0">
                        <span className={`text-xs font-medium ${badge.toneClass}`}>
                          {badge.label}
                        </span>
                        <p className="text-xs text-zinc-400 mt-0.5 break-words">{item.provider}</p>
                      </div>
                    </div>
                  );
                })}
            </div>
          </div>
        )}

        {activeTab === "shortcuts" && (
          <div
            role="tabpanel"
            id="settings-panel-shortcuts"
            aria-labelledby="settings-tab-shortcuts"
            className="rounded-2xl border border-zinc-800/80 bg-[#111114] divide-y divide-zinc-800/80"
          >
            {[
              { keys: "Space", action: "Play / Pause sequence preview" },
              { keys: "V / C", action: "Switch between Select & Move (V) and Razor Split (C) tools" },
              { keys: "S", action: "Split selected or playhead-intersecting clip" },
              { keys: "Ctrl/Cmd + S", action: "Save timeline locally (and sync to MongoDB when signed in)" },
              { keys: "Ctrl/Cmd + Z / Y", action: "Undo / Redo timeline edits" },
              { keys: "Left / Right", action: "Step playhead 1 frame, or nudge focused clip / trim handle / canvas overlay" },
              { keys: "Shift + Left / Right", action: "Larger 1s timeline nudge or 5% preview canvas positioning step" },
              { keys: "Alt + Left / Right", action: "Reorder focused clip earlier or later on its track" },
              { keys: "Up / Down", action: "Move focused timeline clip between compatible unlocked tracks (or nudge overlay Y)" },
              { keys: "Delete / Backspace", action: "Remove selected clip from an unlocked timeline track" },
            ].map((row) => (
              <div
                key={row.keys}
                className="px-5 sm:px-6 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-2 text-xs"
              >
                <span className="text-zinc-300 min-w-0 break-words">{row.action}</span>
                <kbd className="self-start sm:self-auto rounded-md border border-zinc-700 bg-[#09090B] px-2.5 py-1 font-mono text-[11px] text-zinc-200 whitespace-nowrap shrink-0">
                  {row.keys}
                </kbd>
              </div>
            ))}
          </div>
        )}
      </div>
    </StudioShell>
  );
}
