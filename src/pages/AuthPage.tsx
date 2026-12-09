import React, { useState } from "react";
import { ArrowLeft, Eye, EyeOff, AlertCircle, ArrowRight, CheckCircle2, LogOut } from "lucide-react";
import { useStudio } from "../context/StudioContext";
import { submitAuthLogin, submitAuthRegister } from "../services/api";

export function AuthPage() {
  const {
    navigate,
    hydrateAuthenticatedWorkspace,
    isAuthenticated,
    authLoading,
    sessionUser,
    logoutSession,
  } = useStudio();
  const [mode, setMode] = useState<"login" | "register">("login");
  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [submitting, setSubmitting] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: "error" | "integration";
    message: string;
  } | null>(null);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFeedback(null);
    setSubmitting(true);

    const res =
      mode === "login"
        ? await submitAuthLogin({ email, password })
        : await submitAuthRegister({ fullName, email, password });

    if (res.ok && res.data?.user) {
      await hydrateAuthenticatedWorkspace(res.data.user);
      setSubmitting(false);
      navigate("dashboard");
      return;
    }

    setSubmitting(false);

    if (!res.ok) {
      setFeedback({
        type: res.status === 501 || res.status === 503 ? "integration" : "error",
        message: res.error || "Authentication request could not be completed.",
      });
    }
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      <header className="min-h-16 border-b border-zinc-800/80 px-4 sm:px-6 py-2 flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => navigate("landing")}
          className="inline-flex items-center gap-2 min-h-[44px] sm:min-h-[38px] text-xs font-medium text-zinc-400 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <ArrowLeft className="h-4 w-4 shrink-0" aria-hidden="true" />
          <span>Back to AI Studio</span>
        </button>
        <button
          type="button"
          onClick={() => navigate("dashboard")}
          className="inline-flex items-center min-h-[44px] sm:min-h-[38px] text-xs font-medium text-violet-400 hover:text-violet-300 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          Continue in Local Studio Session
        </button>
      </header>

      <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
        {authLoading ? (
          <div
            role="status"
            aria-live="polite"
            className="w-full max-w-md rounded-2xl border border-zinc-800/90 bg-[#111114] p-5 sm:p-7 text-center space-y-2"
          >
            <p className="text-sm font-medium text-white">Restoring studio session...</p>
            <p className="text-xs text-zinc-400">Verifying your authenticated session with the server.</p>
          </div>
        ) : isAuthenticated ? (
          <div className="w-full max-w-md rounded-2xl border border-zinc-800/90 bg-[#111114] p-5 sm:p-7 space-y-5">
            <div className="flex items-start gap-3 min-w-0">
              <CheckCircle2 className="h-5 w-5 text-emerald-400 shrink-0 mt-0.5" aria-hidden="true" />
              <div className="min-w-0 flex-1">
                <h1 className="font-display text-xl font-semibold text-white">Signed in to AI Studio</h1>
                <p className="mt-1 text-xs text-zinc-400 break-words">
                  Your session is active as{" "}
                  <span className="text-zinc-200 font-medium break-words">
                    {sessionUser.displayName}
                  </span>{" "}
                  (<span className="break-all">{sessionUser.email}</span>).
                </p>
                <p className="mt-1 text-xs text-zinc-400 break-words">
                  Workspace: {sessionUser.workspaceName}
                </p>
              </div>
            </div>
            <div className="space-y-2.5 pt-2">
              <button
                type="button"
                onClick={() => navigate("dashboard")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 min-h-[44px] py-2.5 px-4 text-xs font-medium text-white transition-colors cursor-pointer"
              >
                <span>Continue to Studio Dashboard</span>
                <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
              </button>
              <button
                type="button"
                onClick={() => void logoutSession()}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#09090B] min-h-[44px] py-2.5 px-4 text-xs font-medium text-zinc-300 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
              >
                <LogOut className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                <span>Sign Out</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="w-full max-w-md rounded-2xl border border-zinc-800/90 bg-[#111114] p-5 sm:p-7">
            <div className="mb-6 min-w-0">
              <h1 className="font-display text-xl font-semibold text-white">
                {mode === "login" ? "Sign in to AI Studio" : "Create your studio account"}
              </h1>
              <p className="mt-1.5 text-xs text-zinc-400 leading-relaxed">
                {mode === "login"
                  ? "Sign in with your account to sync MongoDB projects, or continue in a local browser session."
                  : "Create an account synced with MongoDB and HTTP-only session cookies."}
              </p>
            </div>

            {/* Mode Tabs */}
            <div
              role="tablist"
              aria-label="Authentication mode"
              className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-[#09090B] border border-zinc-800/80 mb-6"
            >
              <button
                type="button"
                role="tab"
                aria-selected={mode === "login"}
                onClick={() => {
                  setMode("login");
                  setFeedback(null);
                }}
                className={`rounded-md min-h-[44px] sm:min-h-[38px] px-3 text-xs font-medium transition-colors cursor-pointer ${
                  mode === "login" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Sign In
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={mode === "register"}
                onClick={() => {
                  setMode("register");
                  setFeedback(null);
                }}
                className={`rounded-md min-h-[44px] sm:min-h-[38px] px-3 text-xs font-medium transition-colors cursor-pointer ${
                  mode === "register" ? "bg-zinc-800 text-white" : "text-zinc-400 hover:text-zinc-200"
                }`}
              >
                Register
              </button>
            </div>

            <form onSubmit={handleSubmit} className="space-y-4">
              {mode === "register" && (
                <div>
                  <label htmlFor="auth-name" className="block text-xs font-medium text-zinc-300 mb-1.5">
                    Full Name
                  </label>
                  <input
                    id="auth-name"
                    type="text"
                    autoComplete="name"
                    value={fullName}
                    onChange={(e) => setFullName(e.target.value)}
                    placeholder="Elena Vance"
                    required
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 min-h-[44px] py-2.5 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors"
                  />
                </div>
              )}

              <div>
                <label htmlFor="auth-email" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Email Address
                </label>
                <input
                  id="auth-email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="editor@studio.example"
                  required
                  className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3.5 min-h-[44px] py-2.5 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors"
                />
              </div>

              <div>
                <label htmlFor="auth-password" className="block text-xs font-medium text-zinc-300 mb-1.5">
                  Password
                </label>
                <div className="relative">
                  <input
                    id="auth-password"
                    type={showPassword ? "text" : "password"}
                    autoComplete={mode === "login" ? "current-password" : "new-password"}
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder={mode === "register" ? "Minimum 8 characters" : "Enter password"}
                    required
                    className="w-full rounded-lg border border-zinc-800 bg-[#09090B] pl-3.5 pr-12 min-h-[44px] py-2.5 text-sm text-zinc-100 placeholder:text-zinc-400 focus:border-violet-500 transition-colors"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-0 top-1/2 -translate-y-1/2 inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-md text-zinc-400 hover:text-zinc-200 transition-colors cursor-pointer"
                    aria-label={showPassword ? "Hide password" : "Show password"}
                    aria-pressed={showPassword}
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" aria-hidden="true" />
                    ) : (
                      <Eye className="h-4 w-4" aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>

              {feedback && (
                <div
                  role="alert"
                  className={`rounded-lg border p-3 text-xs leading-relaxed flex items-start gap-2.5 min-w-0 ${
                    feedback.type === "integration"
                      ? "border-amber-500/30 bg-amber-500/10 text-amber-200"
                      : "border-rose-500/30 bg-rose-500/10 text-rose-200"
                  }`}
                >
                  <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" aria-hidden="true" />
                  <p className="min-w-0 flex-1 break-words">{feedback.message}</p>
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                aria-busy={submitting || undefined}
                className="w-full inline-flex items-center justify-center rounded-lg bg-violet-600 hover:bg-violet-500 min-h-[44px] py-2.5 px-4 text-xs font-medium text-white transition-colors disabled:opacity-50 cursor-pointer"
              >
                {submitting
                  ? "Verifying with server..."
                  : mode === "login"
                  ? "Sign In"
                  : "Create Account"}
              </button>
            </form>

            <div className="mt-6 pt-5 border-t border-zinc-800/80">
              <button
                type="button"
                onClick={() => navigate("dashboard")}
                className="w-full inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#09090B] min-h-[44px] py-2.5 px-4 text-xs font-medium text-zinc-200 hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <span>Continue in Local Studio Session</span>
                <ArrowRight className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
