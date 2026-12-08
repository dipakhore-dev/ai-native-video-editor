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
          <h1 className="font-display text-2xl font-semibold text-white">Account Settings</h1>
          <p className="mt-1 text-sm text-zinc-400">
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
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === "profile" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <User className="h-3.5 w-3.5" />
            <span>Profile &amp; Defaults</span>
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-integrations"
            aria-selected={activeTab === "integrations"}
            aria-controls="settings-panel-integrations"
            onClick={() => setActiveTab("integrations")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === "integrations"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <PlugZap className="h-3.5 w-3.5" />
            <span>Service Integrations</span>
          </button>
          <button
            type="button"
            role="tab"
            id="settings-tab-shortcuts"
            aria-selected={activeTab === "shortcuts"}
            aria-controls="settings-panel-shortcuts"
            onClick={() => setActiveTab("shortcuts")}
            className={`inline-flex items-center gap-2 rounded-md px-3.5 py-2 text-xs font-medium transition-colors whitespace-nowrap ${
              activeTab === "shortcuts"
                ? "bg-zinc-800 text-white"
                : "text-zinc-400 hover:text-zinc-200"
            }`}
          >
            <Keyboard className="h-3.5 w-3.5" />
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
            <div className="flex flex-wrap items-center gap-4 pb-6 border-b border-zinc-800/80">
              <img
                src={avatarDirectorImg}
                alt={sessionUser.displayName}
                referrerPolicy="no-referrer"
                className="h-14 w-14 rounded-xl object-cover border border-zinc-800"
              />
              <div className="min-w-0">
                <p className="text-sm font-medium text-white truncate">{sessionUser.displayName}</p>
                <p className="text-xs text-zinc-400 mt-0.5 flex flex-wrap items-center gap-x-1.5 gap-y-1">
                  {authLoading ? (
                    <span>Checking session status...</span>
                  ) : isAuthenticated ? (
                    <>
                      <span className="text-emerald-400">Active Mode: Authenticated Account</span>
                      <span aria-hidden="true">·</span>
                      <span className="break-all">{sessionUser.email}</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => void logoutSession()}
                        className="inline-flex items-center gap-1 text-zinc-300 hover:text-white"
                      >
                        <LogOut className="h-3 w-3 inline" />
                        <span>Sign Out</span>
                      </button>
                    </>
                  ) : (
                    <>
                      <span>Active Mode: Local Studio Session</span>
                      <span aria-hidden="true">·</span>
                      <button
                        type="button"
                        onClick={() => navigate("auth")}
                        className="text-violet-400 hover:text-violet-300"
                      >
                        Sign In / Create Account
                      </button>
                    </>
                  )}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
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
                  className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div>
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
                  className={`w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm focus:border-violet-500 focus:outline-none ${
                    isAuthenticated ? "text-zinc-400 cursor-not-allowed opacity-85" : "text-zinc-100"
                  }`}
                />
                <p id="settings-email-help" className="mt-1 text-[11px] text-zinc-400">
                  {isAuthenticated
                    ? "Managed by your signed-in account and cannot be edited here."
                    : "Used locally for this browser session when not signed in."}
                </p>
              </div>
              <div>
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
                  className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
                />
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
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
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
                  >
                    <option value="1080p">1080p</option>
                    <option value="4K">4K</option>
                    <option value="720p">720p</option>
                  </select>
                </div>
                <div>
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
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 text-sm text-zinc-100 focus:border-violet-500 focus:outline-none"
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
                className="text-xs text-zinc-400"
              >
                {profileError ? (
                  <span className="text-rose-400">{profileError}</span>
                ) : isAuthenticated ? (
                  "Display name, workspace name, and project defaults save to your MongoDB account."
                ) : (
                  "Preferences apply to newly created projects in this local browser session."
                )}
              </p>
              <div className="flex items-center gap-3 shrink-0">
                {savedNotice && (
                  <span
                    role="status"
                    aria-live="polite"
                    className="inline-flex items-center gap-1 text-xs text-emerald-400"
                  >
                    <Check className="h-3.5 w-3.5" />
                    <span>{isAuthenticated ? "Saved to account" : "Saved to session"}</span>
                  </span>
                )}
                <button
                  type="submit"
                  disabled={savingProfile}
                  className="rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-medium text-white hover:from-violet-500 hover:to-blue-500 transition-colors disabled:opacity-50 whitespace-nowrap"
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
              <div>
                <h2 className="text-sm font-semibold text-white">Server Integration Registry</h2>
                <p className="text-xs text-zinc-400 mt-0.5">
                  Live inspection from <code className="font-mono text-zinc-300">GET /api/integrations/status</code>{" "}
                  showing available, local, optional, unconfigured, and unavailable services.
                </p>
              </div>
              <button
                type="button"
                onClick={() => void refreshIntegrations()}
                disabled={integrationsLoading}
                className="inline-flex items-center gap-1.5 rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white transition-colors shrink-0"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${integrationsLoading ? "animate-spin" : ""}`} />
                <span>Recheck</span>
              </button>
            </div>

            {integrationsError && (
              <div className="p-4 text-xs text-rose-300 bg-rose-500/10 border-b border-rose-500/20">
                {integrationsError}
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
                      <div className="space-y-1 max-w-2xl">
                        <div className="flex flex-wrap items-center gap-2.5">
                          <span className="text-sm font-medium text-white">{item.label}</span>
                          <span className="text-xs font-mono text-zinc-400">{item.endpoint}</span>
                        </div>
                        <p className="text-xs text-zinc-400 leading-relaxed">{item.summary}</p>
                      </div>
                      <div className="shrink-0 text-left sm:text-right">
                        <span className={`text-xs font-medium ${badge.toneClass}`}>
                          {badge.label}
                        </span>
                        <p className="text-[11px] text-zinc-400 mt-0.5">{item.provider}</p>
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
                <span className="text-zinc-300">{row.action}</span>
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
