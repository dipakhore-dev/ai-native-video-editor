import { ArrowRight, Film, Layers, Cpu, Terminal, Play } from "lucide-react";
import { useStudio } from "../context/StudioContext";

const heroEditingSuiteImg = new URL(
  "../assets/images/hero_editing_suite_1794647536161.jpg",
  import.meta.url
).href;
const featureCinemaFrameImg = new URL(
  "../assets/images/feature_cinema_frame_1794647536308.jpg",
  import.meta.url
).href;
const featureCinemaLensImg = new URL(
  "../assets/images/feature_cinema_lens_1794647537129.jpg",
  import.meta.url
).href;

export function LandingPage() {
  const { navigate, isAuthenticated, authLoading, sessionUser } = useStudio();

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      {/* 3-Zone Top Bar Contract */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/90 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0, behavior: "smooth" });
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0"
          >
            AI Studio
          </a>

          <nav className="hidden md:flex items-center gap-7 text-sm font-medium text-zinc-400">
            <a
              href="#capabilities"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Capabilities
            </a>
            <a
              href="#architecture"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Architecture
            </a>
            <button
              type="button"
              onClick={() => navigate("editor")}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0"
            >
              Editor
            </button>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => navigate("settings")}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 text-emerald-400"
              >
                {sessionUser.displayName}
              </button>
            ) : !authLoading ? (
              <button
                type="button"
                onClick={() => navigate("auth")}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0"
              >
                Sign In
              </button>
            ) : null}
          </nav>

          <div className="shrink-0">
            <button
              type="button"
              onClick={() => navigate("dashboard")}
              className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-medium text-white hover:from-violet-500 hover:to-blue-500 transition-colors whitespace-nowrap shrink-0"
            >
              <span>{isAuthenticated ? "Open Dashboard" : "Get Started"}</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </header>

      <main id="top" className="flex-1">
        {/* Hero Split Section */}
        <section className="mx-auto max-w-7xl px-6 pt-14 pb-20 lg:pt-20 lg:pb-24">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 lg:gap-12 items-stretch">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wide text-violet-400 mb-4">
                Browser-Native Post-Production Workspace
              </p>
              <h1
                className="font-display font-bold tracking-tight text-white leading-[1.08]"
                style={{ fontSize: "clamp(2.25rem, 4vw, 3.75rem)", textWrap: "balance" }}
              >
                Precision video editing built for AI-native workflows.
              </h1>
              <p className="mt-5 text-base leading-relaxed text-zinc-400 max-w-xl">
                Assemble 4-track sequences with local video, audio, and image files directly in the browser, backed by an Express + MongoDB server for project sync, Gemini AI storyboard &amp; editorial assistance, and local Python FFmpeg MP4 export.
              </p>

              <div className="mt-8 flex flex-wrap items-center gap-4">
                <button
                  type="button"
                  onClick={() => navigate("dashboard")}
                  className="inline-flex items-center gap-2 rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-5 py-3 text-sm font-medium text-white hover:from-violet-500 hover:to-blue-500 transition-colors whitespace-nowrap shrink-0"
                >
                  <span>Get Started</span>
                  <ArrowRight className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  onClick={() => navigate("editor")}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-5 py-3 text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors whitespace-nowrap shrink-0"
                >
                  <Play className="h-3.5 w-3.5 text-blue-400" />
                  <span>Open Video Editor</span>
                </button>
              </div>

              <div className="mt-10 pt-6 border-t border-zinc-800/80 flex flex-wrap items-center gap-x-4 gap-y-2 text-xs text-zinc-400">
                <span>Browser IndexedDB Media</span>
                <span aria-hidden="true">·</span>
                <span>4-Track Timeline &amp; Keyframes</span>
                <span aria-hidden="true">·</span>
                <span>Local FFmpeg MP4 Export</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative h-full min-h-[300px] lg:min-h-[420px] rounded-2xl overflow-hidden border border-zinc-800/90 bg-[#111114]">
                <img
                  src={heroEditingSuiteImg}
                  alt="AI Studio dark color grading and multitrack video editing workstation"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090B]/90 via-[#09090B]/20 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-6">
                  <p className="text-xs font-mono text-zinc-300 tabular-nums">
                    16:9 Master Sequence · 24 fps · Local Timeline Engine
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Bento Feature Highlights */}
        <section id="capabilities" className="mx-auto max-w-7xl px-6 py-16 border-t border-zinc-800/80">
          <div className="max-w-2xl mb-12">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Core studio capabilities
            </h2>
            <p className="mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">
              Every timeline control runs locally on your media files in the browser, while optional Gemini AI, MongoDB persistence, offline TTS, and Python FFmpeg rendering expose transparent backend endpoints.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Wide Marquee Feature */}
            <div className="lg:col-span-2 rounded-2xl border border-zinc-800/80 bg-[#111114] overflow-hidden flex flex-col">
              <div className="relative h-64 sm:h-72 overflow-hidden bg-zinc-950">
                <img
                  src={featureCinemaFrameImg}
                  alt="Cinematic anamorphic frame in sequence preview"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/30 to-transparent" />
              </div>
              <div className="p-6 sm:p-8 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-violet-400 mb-3">
                    <Film className="h-4 w-4" />
                    <span className="text-xs font-medium">01. Multitrack Video Editor</span>
                  </div>
                  <h3 className="font-display text-xl font-semibold text-white">
                    Frame-accurate playback, razor splits, keyframes, and 4-track layering
                  </h3>
                  <p className="mt-2.5 text-sm text-zinc-400 leading-relaxed max-w-2xl">
                    Import local MP4, WebM, image stills, and audio tracks. Arrange clips across Video (V1), Overlay (V2), Text (T1), and Audio (A1) tracks with effects, transitions, keyframe animation, subtitles, and Undo/Redo.
                  </p>
                </div>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => navigate("editor")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    <span>Open Video Editor</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Secondary Optical Feature */}
            <div className="rounded-2xl border border-zinc-800/80 bg-[#111114] overflow-hidden flex flex-col">
              <div className="relative h-56 overflow-hidden bg-zinc-950">
                <img
                  src={featureCinemaLensImg}
                  alt="Precision cinema prime lens for media inspection"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/25 to-transparent" />
              </div>
              <div className="p-6 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2.5 text-blue-400 mb-3">
                    <Layers className="h-4 w-4" />
                    <span className="text-xs font-medium">02. Local Media Library</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    Browser IndexedDB persistence &amp; instant canvas thumbnails
                  </h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                    Inspect resolution, duration, and byte footprint directly in your browser and persist source media in IndexedDB without cloud bucket uploads.
                  </p>
                </div>
                <div className="mt-6">
                  <button
                    type="button"
                    onClick={() => navigate("media")}
                    className="inline-flex items-center gap-1.5 text-xs font-medium text-blue-400 hover:text-blue-300 transition-colors"
                  >
                    <span>Open Media Library</span>
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            </div>

            {/* Capability 03 */}
            <div className="rounded-2xl border border-zinc-800/80 bg-[#111114] p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 text-violet-400 mb-3">
                  <Cpu className="h-4 w-4" />
                  <span className="text-xs font-medium">03. AI Storyboard &amp; Editorial Tools</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  AI Script &amp; Storyboard planning
                </h3>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                  Plan structured multi-scene scripts, offline TTS voiceovers, timed captions, and visual effects with Gemini before composing multi-track projects for local FFmpeg MP4 export.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => navigate("generator")}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-zinc-200 hover:text-white transition-colors"
                >
                  <span>Open AI Video Generator</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            {/* Capability 04 */}
            <div className="lg:col-span-2 rounded-2xl border border-zinc-800/80 bg-[#111114] p-6 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2.5 text-blue-400 mb-3">
                  <Terminal className="h-4 w-4" />
                  <span className="text-xs font-medium">04. Transparent Integration Architecture</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Honest local-first runtime with live service status reporting
                </h3>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-2xl">
                  Every external or optional capability—MongoDB persistence, Gemini AI planning, Pexels stock search, local Python FFmpeg rendering, faster-whisper subtitles, Piper/eSpeak TTS, and cookie auth—is wired to explicit Express routes with live readiness checks.
                </p>
              </div>
              <div className="mt-6 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs font-mono text-zinc-400">
                <span>POST /api/ai/storyboard</span>
                <span>POST /api/ai/assistant</span>
                <span>POST /api/video/export-mp4</span>
                <span>GET /api/integrations/status</span>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture Breakdown Section */}
        <section id="architecture" className="mx-auto max-w-7xl px-6 py-16 border-t border-zinc-800/80">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-start">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl font-semibold tracking-tight text-white">
                Local-first React workspace backed by MongoDB and local Python FFmpeg
              </h2>
              <p className="mt-3 text-sm text-zinc-400 leading-relaxed">
                Start cutting local footage immediately inside the browser with IndexedDB media storage, then sign in or connect local backend services for MongoDB project sync, Gemini assistance, offline TTS, and MP4 exports.
              </p>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => navigate("settings")}
                  className="inline-flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-4 py-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900 transition-colors"
                >
                  <span>Inspect Integration Status</span>
                  <ArrowRight className="h-3.5 w-3.5" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <p className="text-xs font-medium text-emerald-400 mb-1.5">Active Locally Now</p>
                <h3 className="text-sm font-semibold text-white">Client Editing Engine</h3>
                <ul className="mt-3 space-y-2 text-xs text-zinc-400">
                  <li>Browser IndexedDB media library &amp; thumbnails</li>
                  <li>Synchronized 4-track HTML5 video &amp; Web Audio playback</li>
                  <li>Split, trim, keyframes, transitions, effects &amp; captions</li>
                  <li>Timeline JSON specification &amp; local MP4 export prep</li>
                </ul>
              </div>
              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <p className="text-xs font-medium text-violet-400 mb-1.5">Server Integration Points</p>
                <h3 className="text-sm font-semibold text-white">Node.js &amp; Python Backend Services</h3>
                <ul className="mt-3 space-y-2 text-xs text-zinc-400">
                  <li>MongoDB &amp; Mongoose project and export persistence</li>
                  <li>Gemini editorial assistant &amp; storyboard planner (@google/genai)</li>
                  <li>Local Python FastAPI + FFmpeg MP4 &amp; faster-whisper subtitles</li>
                  <li>Offline Piper/eSpeak TTS, optional Pexels stock &amp; JWT cookie auth</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800/80 bg-[#09090B]">
        <div className="mx-auto max-w-7xl px-6 py-8 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-zinc-400">
          <div className="flex items-center gap-3">
            <span className="font-display font-semibold text-zinc-200">AI Studio</span>
            <span aria-hidden="true">·</span>
            <span>Video Creation &amp; Editing Platform</span>
          </div>
          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => navigate("dashboard")}
              className="hover:text-zinc-200 transition-colors"
            >
              Dashboard
            </button>
            <button
              type="button"
              onClick={() => navigate("editor")}
              className="hover:text-zinc-200 transition-colors"
            >
              Video Editor
            </button>
            <button
              type="button"
              onClick={() => navigate("auth")}
              className="hover:text-zinc-200 transition-colors"
            >
              {isAuthenticated ? "Account" : "Sign In"}
            </button>
          </div>
        </div>
      </footer>
    </div>
  );
}
