import { useEffect, useRef, useState } from "react";
import { ArrowRight, Cpu, Film, Layers, Menu, Play, Terminal, X } from "lucide-react";
import { useStudio } from "../context/StudioContext";
import { useDialogAccessibility } from "../utils/useDialogAccessibility";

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

const WORKFLOW_STEPS = [
  {
    step: "01",
    title: "AI Storyboard and Script",
    description:
      "Turn a prompt or pasted script into scene-by-scene narration, timing, and visual direction with server-side Gemini planning or manual draft editing.",
  },
  {
    step: "02",
    title: "Media, Voiceover and Captions",
    description:
      "Match browser IndexedDB uploads, PNG text slides, or optional Pexels stock media with offline TTS voiceovers and script or faster-whisper captions.",
  },
  {
    step: "03",
    title: "Four-Track Timeline Editing",
    description:
      "Refine sequences across Video (V1), Overlay (V2), Text (T1), and Audio (A1) tracks with razor splits, effects, xfade transitions, and Ken Burns keyframes.",
  },
  {
    step: "04",
    title: "FFmpeg-Powered MP4 Export",
    description:
      "Render verified 720p or 1080p H.264 MP4 files locally via Python FFmpeg and FFprobe with live progress tracking and local export history.",
  },
] as const;

export function LandingPage() {
  const { navigate, isAuthenticated, authLoading, sessionUser } = useStudio();
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const mobileDrawerRef = useRef<HTMLElement | null>(null);

  useDialogAccessibility({
    open: mobileNavOpen,
    containerRef: mobileDrawerRef,
    onClose: () => setMobileNavOpen(false),
  });

  useEffect(() => {
    if (!mobileNavOpen) return;
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";

    const mediaQuery = window.matchMedia("(min-width: 768px)");
    const handleViewportChange = (e: MediaQueryListEvent) => {
      if (e.matches) {
        setMobileNavOpen(false);
      }
    };
    mediaQuery.addEventListener("change", handleViewportChange);

    return () => {
      document.body.style.overflow = prevOverflow;
      mediaQuery.removeEventListener("change", handleViewportChange);
    };
  }, [mobileNavOpen]);

  const handleNavigate = (target: Parameters<typeof navigate>[0]) => {
    setMobileNavOpen(false);
    navigate(target);
  };

  const handleSectionScroll = (sectionId: string) => {
    setMobileNavOpen(false);
    window.requestAnimationFrame(() => {
      const target = document.getElementById(sectionId);
      target?.scrollIntoView({ block: "start" });
    });
  };

  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-100 flex flex-col">
      {/* 3-Zone Top Bar */}
      <header className="sticky top-0 z-30 border-b border-zinc-800/80 bg-[#09090B]/95 backdrop-blur-md">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-2 sm:gap-4 md:gap-8">
          <a
            href="#top"
            onClick={(e) => {
              e.preventDefault();
              window.scrollTo({ top: 0 });
            }}
            className="font-display text-lg font-bold tracking-tight text-white whitespace-nowrap shrink-0 min-h-[44px] inline-flex items-center rounded-sm"
          >
            AI Studio
          </a>

          <nav
            aria-label="Primary Navigation"
            className="hidden md:flex items-center gap-5 lg:gap-7 text-sm font-medium text-zinc-400"
          >
            <a
              href="#workflow"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Workflow
            </a>
            <a
              href="#capabilities"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Capabilities
            </a>
            <a
              href="#architecture"
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1"
            >
              Architecture
            </a>
            <button
              type="button"
              onClick={() => handleNavigate("editor")}
              className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer"
            >
              Editor
            </button>
            {isAuthenticated ? (
              <button
                type="button"
                onClick={() => handleNavigate("settings")}
                title={sessionUser.displayName}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 text-zinc-200 max-w-[132px] truncate cursor-pointer"
              >
                {sessionUser.displayName}
              </button>
            ) : !authLoading ? (
              <button
                type="button"
                onClick={() => handleNavigate("auth")}
                className="hover:text-white transition-colors whitespace-nowrap shrink-0 py-1 cursor-pointer"
              >
                Sign In
              </button>
            ) : null}
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => handleNavigate("dashboard")}
              className="inline-flex items-center justify-center gap-1.5 rounded-lg bg-violet-600 hover:bg-violet-500 px-3 sm:px-4 min-h-[44px] md:min-h-[38px] text-xs font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            >
              <span>{isAuthenticated ? "Open Dashboard" : "Get Started"}</span>
              <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
            </button>

            <button
              type="button"
              onClick={() => setMobileNavOpen((prev) => !prev)}
              aria-expanded={mobileNavOpen}
              aria-controls="landing-mobile-nav"
              aria-label={mobileNavOpen ? "Close navigation menu" : "Open navigation menu"}
              className="md:hidden inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-zinc-800 bg-[#111114] text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors shrink-0 cursor-pointer"
            >
              {mobileNavOpen ? (
                <X className="h-5 w-5" aria-hidden="true" />
              ) : (
                <Menu className="h-5 w-5" aria-hidden="true" />
              )}
            </button>
          </div>
        </div>
      </header>

      {/* Accessible Mobile Navigation Drawer (< 768px) */}
      {mobileNavOpen && (
        <div className="fixed inset-0 z-50 md:hidden flex justify-end">
          <div
            className="fixed inset-0 bg-black/75 backdrop-blur-xs"
            onClick={() => setMobileNavOpen(false)}
            aria-hidden="true"
          />
          <aside
            ref={mobileDrawerRef}
            id="landing-mobile-nav"
            role="dialog"
            aria-modal="true"
            aria-labelledby="landing-mobile-nav-title"
            className="relative z-10 w-[min(20rem,88vw)] max-w-full bg-[#0D0D10] border-l border-zinc-800 h-full flex flex-col shadow-2xl"
          >
            <div className="h-16 px-4 flex items-center justify-between border-b border-zinc-800/80 shrink-0">
              <span
                id="landing-mobile-nav-title"
                className="font-display text-base font-bold tracking-tight text-white"
              >
                AI Studio
              </span>
              <button
                type="button"
                onClick={() => setMobileNavOpen(false)}
                aria-label="Close navigation menu"
                className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] rounded-lg border border-zinc-800 bg-[#111114] text-zinc-300 hover:text-white hover:bg-zinc-900 transition-colors cursor-pointer"
              >
                <X className="h-5 w-5" aria-hidden="true" />
              </button>
            </div>

            <nav
              aria-label="Mobile Navigation"
              className="flex-1 overflow-y-auto px-4 py-5 space-y-6"
            >
              <div className="space-y-1">
                <p className="px-3 pb-1 text-xs font-medium text-zinc-400">Overview</p>
                <a
                  href="#workflow"
                  onClick={(e) => {
                    e.preventDefault();
                    handleSectionScroll("workflow");
                  }}
                  className="flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors"
                >
                  Workflow
                </a>
                <a
                  href="#capabilities"
                  onClick={(e) => {
                    e.preventDefault();
                    handleSectionScroll("capabilities");
                  }}
                  className="flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors"
                >
                  Capabilities
                </a>
                <a
                  href="#architecture"
                  onClick={(e) => {
                    e.preventDefault();
                    handleSectionScroll("architecture");
                  }}
                  className="flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors"
                >
                  Architecture
                </a>
              </div>

              <div className="space-y-1 pt-4 border-t border-zinc-800/80">
                <p className="px-3 pb-1 text-xs font-medium text-zinc-400">Workspace</p>
                <button
                  type="button"
                  onClick={() => handleNavigate("dashboard")}
                  className="w-full text-left flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("editor")}
                  className="w-full text-left flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                >
                  Editor
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("generator")}
                  className="w-full text-left flex items-center min-h-[44px] px-3 rounded-lg text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                >
                  AI Video Generator
                </button>
              </div>

              <div className="space-y-2 pt-4 border-t border-zinc-800/80">
                {isAuthenticated ? (
                  <button
                    type="button"
                    onClick={() => handleNavigate("settings")}
                    className="w-full text-left flex items-center justify-between gap-2 min-h-[44px] px-3 rounded-lg border border-zinc-800 bg-[#111114] text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                  >
                    <span className="truncate">{sessionUser.displayName}</span>
                    <span className="text-xs text-zinc-400 shrink-0">Settings</span>
                  </button>
                ) : !authLoading ? (
                  <button
                    type="button"
                    onClick={() => handleNavigate("auth")}
                    className="w-full text-left flex items-center min-h-[44px] px-3 rounded-lg border border-zinc-800 bg-[#111114] text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:text-white transition-colors cursor-pointer"
                  >
                    Sign In
                  </button>
                ) : null}

                <button
                  type="button"
                  onClick={() => handleNavigate("dashboard")}
                  className="w-full inline-flex items-center justify-center gap-2 min-h-[44px] px-4 rounded-lg bg-violet-600 hover:bg-violet-500 text-sm font-medium text-white transition-colors cursor-pointer"
                >
                  <span>{isAuthenticated ? "Open Dashboard" : "Get Started"}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </nav>
          </aside>
        </div>
      )}

      <main id="top" className="flex-1">
        {/* Hero Split Section */}
        <section className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 pt-8 pb-12 sm:pt-12 sm:pb-16 lg:pt-16 lg:pb-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center">
            <div className="lg:col-span-6 flex flex-col justify-center">
              <p className="text-xs font-medium tracking-wide text-violet-400 mb-3">
                Local-First AI Video Creation &amp; Editing Workspace
              </p>
              <h1 className="font-display font-bold tracking-tight text-white leading-[1.08] text-[clamp(1.875rem,3.6vw,3.35rem)] [text-wrap:balance]">
                Create storyboards, edit four tracks, and export MP4 locally.
              </h1>
              <p className="mt-4 sm:mt-5 text-sm sm:text-base leading-relaxed text-zinc-400 max-w-xl">
                Turn prompts or scripts into structured scenes, add offline voiceovers and captions, arrange clips across Video, Overlay, Text, and Audio tracks, and render MP4 videos directly on your machine without cloud storage fees.
              </p>

              <div className="mt-7 flex flex-col sm:flex-row items-stretch sm:items-center gap-3">
                <button
                  type="button"
                  onClick={() => handleNavigate("dashboard")}
                  className="inline-flex items-center justify-center gap-2 rounded-lg bg-violet-600 hover:bg-violet-500 px-5 min-h-[44px] py-2.5 text-sm font-medium text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <span>{isAuthenticated ? "Open Dashboard" : "Get Started"}</span>
                  <ArrowRight className="h-4 w-4 shrink-0" aria-hidden="true" />
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("editor")}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-5 min-h-[44px] py-2.5 text-sm font-medium text-zinc-200 hover:bg-zinc-900 hover:border-zinc-700 hover:text-white transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5 text-violet-400 shrink-0" aria-hidden="true" />
                  <span>Open Video Editor</span>
                </button>
              </div>

              <div className="mt-8 pt-5 border-t border-zinc-800/80 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-400">
                <span>Browser IndexedDB Storage</span>
                <span aria-hidden="true">·</span>
                <span>4-Track Timeline &amp; Keyframes</span>
                <span aria-hidden="true">·</span>
                <span>Python FFmpeg MP4 Export</span>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative aspect-video w-full rounded-2xl overflow-hidden border border-zinc-800/90 bg-[#111114]">
                <img
                  src={heroEditingSuiteImg}
                  alt="AI Studio dark color grading and multitrack video editing workstation"
                  width={1376}
                  height={768}
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#09090B]/95 via-[#09090B]/30 to-transparent" />
                <div className="absolute bottom-0 inset-x-0 p-3 sm:p-5 space-y-2.5">
                  <div className="hidden sm:grid grid-cols-4 gap-2 text-[11px] font-mono text-zinc-300">
                    <div className="rounded border border-zinc-700/70 bg-[#09090B]/85 px-2.5 py-1.5 truncate">
                      T1 Text Track
                    </div>
                    <div className="rounded border border-zinc-700/70 bg-[#09090B]/85 px-2.5 py-1.5 truncate">
                      V2 Overlay Track
                    </div>
                    <div className="rounded border border-violet-500/40 bg-violet-950/60 px-2.5 py-1.5 truncate text-violet-200">
                      V1 Primary Video
                    </div>
                    <div className="rounded border border-zinc-700/70 bg-[#09090B]/85 px-2.5 py-1.5 truncate">
                      A1 Voice &amp; Audio
                    </div>
                  </div>
                  <p className="text-xs font-mono text-zinc-300 tabular-nums truncate">
                    16:9 Master Sequence · 24 fps · 4-Track Timeline Engine
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Four-Stage Workflow Section */}
        <section
          id="workflow"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-t border-zinc-800/80"
        >
          <div className="max-w-2xl mb-8 sm:mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Four-stage video creation workflow
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-zinc-400 leading-relaxed">
              Move cleanly from a text prompt or script to an editable multi-track timeline and a locally validated MP4 export.
            </p>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4 sm:gap-5">
            {WORKFLOW_STEPS.map((item) => (
              <div
                key={item.step}
                className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5 flex flex-col justify-between"
              >
                <div>
                  <span className="inline-block font-mono text-xs font-semibold text-violet-400 tabular-nums mb-2">
                    {item.step}
                  </span>
                  <h3 className="font-display text-base font-semibold text-white">
                    {item.title}
                  </h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                    {item.description}
                  </p>
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* Capabilities Bento Section */}
        <section
          id="capabilities"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-t border-zinc-800/80"
        >
          <div className="max-w-2xl mb-8 sm:mb-10">
            <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
              Core studio capabilities
            </h2>
            <p className="mt-2.5 text-sm sm:text-base text-zinc-400 leading-relaxed">
              Interactive timeline controls run locally on your media files in the browser, paired with transparent MongoDB sync, Gemini planning, local speech tools, and Python FFmpeg rendering.
            </p>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-5 sm:gap-6">
            {/* 01. Multitrack Editor */}
            <div className="lg:col-span-2 rounded-2xl border border-zinc-800/80 bg-[#111114] overflow-hidden flex flex-col">
              <div className="relative aspect-video sm:aspect-[21/9] w-full overflow-hidden bg-zinc-950">
                <img
                  src={featureCinemaFrameImg}
                  alt="Cinematic anamorphic frame in sequence preview"
                  width={1376}
                  height={768}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/25 to-transparent" />
              </div>
              <div className="p-5 sm:p-7 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-violet-400 mb-2.5">
                    <Film className="h-4 w-4 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-medium">01. Multitrack Video Editor</span>
                  </div>
                  <h3 className="font-display text-lg sm:text-xl font-semibold text-white">
                    Frame-accurate playback, razor splits, keyframes, and 4-track layering
                  </h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-2xl">
                    Import local MP4, WebM, image stills, and audio tracks. Layer clips across Text (T1), Overlay (V2), Primary Video (V1), and Audio (A1) tracks with visual effects, xfade transitions, Ken Burns motion keyframes, subtitle editing, and Undo/Redo.
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => handleNavigate("editor")}
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-violet-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <span>Open Video Editor</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* 02. Local Media Library */}
            <div className="rounded-2xl border border-zinc-800/80 bg-[#111114] overflow-hidden flex flex-col">
              <div className="relative aspect-video lg:aspect-[4/3] w-full overflow-hidden bg-zinc-950">
                <img
                  src={featureCinemaLensImg}
                  alt="Precision cinema prime lens for media inspection"
                  width={1200}
                  height={896}
                  loading="lazy"
                  referrerPolicy="no-referrer"
                  className="h-full w-full object-cover"
                />
                <div className="absolute inset-0 bg-gradient-to-t from-[#111114] via-[#111114]/25 to-transparent" />
              </div>
              <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between">
                <div>
                  <div className="flex items-center gap-2 text-zinc-300 mb-2.5">
                    <Layers className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
                    <span className="text-xs font-medium">02. Local Media Library</span>
                  </div>
                  <h3 className="font-display text-lg font-semibold text-white">
                    IndexedDB persistence, instant thumbnails, and Pexels integration
                  </h3>
                  <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                    Inspect dimensions, duration, and audio waveforms directly in the browser, store media blobs in IndexedDB without cloud buckets, or import photos and videos via optional Pexels search.
                  </p>
                </div>
                <div className="mt-5">
                  <button
                    type="button"
                    onClick={() => handleNavigate("media")}
                    className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-violet-300 hover:text-white transition-colors cursor-pointer"
                  >
                    <span>Open Media Library</span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                  </button>
                </div>
              </div>
            </div>

            {/* 03. AI Storyboard and Captions */}
            <div className="rounded-2xl border border-zinc-800/80 bg-[#111114] p-5 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-violet-400 mb-2.5">
                  <Cpu className="h-4 w-4 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-medium">03. AI Storyboard and Captions</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  AI Script &amp; Storyboard planning with local voiceover and captions
                </h3>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed">
                  Plan structured scenes with Gemini, generate offline narration with Local TTS (eSpeak NG, Piper, or Windows SAPI), and produce timed captions via script alignment or faster-whisper.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-zinc-800/80">
                <button
                  type="button"
                  onClick={() => handleNavigate("generator")}
                  className="inline-flex items-center gap-1.5 min-h-[40px] text-xs font-medium text-zinc-200 hover:text-white transition-colors cursor-pointer"
                >
                  <span>Open AI Video Generator</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>

            {/* 04. Local-First Architecture */}
            <div className="lg:col-span-2 rounded-2xl border border-zinc-800/80 bg-[#111114] p-5 sm:p-7 flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 text-zinc-300 mb-2.5">
                  <Terminal className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
                  <span className="text-xs font-medium">04. Local-First Architecture</span>
                </div>
                <h3 className="font-display text-lg font-semibold text-white">
                  Transparent integration readiness with zero mandatory cloud rendering
                </h3>
                <p className="mt-2 text-sm text-zinc-400 leading-relaxed max-w-2xl">
                  Projects, timelines, and drafts persist in MongoDB when signed in, source media remains local in browser IndexedDB, and heavy processing runs on your machine via Python FFmpeg, faster-whisper subtitles, Local TTS, and optional Pexels stock search.
                </p>
              </div>
              <div className="mt-5 pt-4 border-t border-zinc-800/80 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-xs text-zinc-400">
                <span>IndexedDB Media Store</span>
                <span aria-hidden="true">·</span>
                <span>MongoDB Persistence</span>
                <span aria-hidden="true">·</span>
                <span>Python FFmpeg &amp; FFprobe</span>
                <span aria-hidden="true">·</span>
                <span>faster-whisper &amp; Local TTS</span>
              </div>
            </div>
          </div>
        </section>

        {/* Architecture Breakdown Section */}
        <section
          id="architecture"
          className="scroll-mt-20 mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-12 sm:py-16 border-t border-zinc-800/80"
        >
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-10 items-start">
            <div className="lg:col-span-5">
              <h2 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-white">
                Local-first React workspace backed by MongoDB and Python FFmpeg
              </h2>
              <p className="mt-3 text-sm sm:text-base text-zinc-400 leading-relaxed">
                Start editing footage immediately inside your browser using IndexedDB storage, or connect your local Express, MongoDB, and Python FastAPI services for account sync, Gemini AI workflows, Local TTS, faster-whisper captions, and MP4 exports.
              </p>
              <div className="mt-6">
                <button
                  type="button"
                  onClick={() => handleNavigate("settings")}
                  className="inline-flex items-center justify-center gap-2 rounded-lg border border-zinc-800 bg-[#111114] px-4 min-h-[44px] py-2.5 text-xs font-medium text-zinc-200 hover:bg-zinc-900 hover:border-zinc-700 hover:text-white transition-colors w-full sm:w-auto cursor-pointer"
                >
                  <span>Inspect Integration Status</span>
                  <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
              </div>
            </div>

            <div className="lg:col-span-7 grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <p className="text-xs font-medium text-violet-400 mb-1.5">Browser Runtime</p>
                <h3 className="text-base font-semibold text-white">Client Editing Engine</h3>
                <ul className="mt-3 space-y-2 text-sm text-zinc-400 leading-relaxed">
                  <li>Browser IndexedDB media library, waveforms &amp; thumbnails</li>
                  <li>Decoupled 4-track HTML5 video &amp; Web Audio playback</li>
                  <li>Split, trim, keyframes, xfade transitions, effects &amp; captions</li>
                  <li>Local MP4 export caching &amp; timeline draft recovery</li>
                </ul>
              </div>
              <div className="rounded-xl border border-zinc-800/80 bg-[#111114] p-5">
                <p className="text-xs font-medium text-zinc-300 mb-1.5">Local Services</p>
                <h3 className="text-base font-semibold text-white">Node.js &amp; Python Backend</h3>
                <ul className="mt-3 space-y-2 text-sm text-zinc-400 leading-relaxed">
                  <li>MongoDB &amp; Mongoose project, draft, and job persistence</li>
                  <li>Gemini AI storyboard planner &amp; timeline editorial assistant</li>
                  <li>Python FFmpeg MP4 rendering &amp; faster-whisper speech captions</li>
                  <li>Local TTS (eSpeak NG / Piper / SAPI), Pexels integration &amp; JWT auth</li>
                </ul>
              </div>
            </div>
          </div>
        </section>
      </main>

      <footer className="border-t border-zinc-800/80 bg-[#09090B]">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8 py-10 sm:py-12">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-8">
            <div className="md:col-span-5 space-y-2.5">
              <p className="font-display text-base font-bold tracking-tight text-white">
                AI Studio
              </p>
              <p className="text-sm text-zinc-400 leading-relaxed max-w-sm">
                Independently developed student project for local-first AI-assisted video creation, four-track timeline editing, and Python FFmpeg MP4 export.
              </p>
            </div>

            <div className="md:col-span-4 space-y-3">
              <p className="text-xs font-semibold tracking-wide text-zinc-300">Studio Workspace</p>
              <div className="grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-zinc-400">
                <button
                  type="button"
                  onClick={() => handleNavigate("dashboard")}
                  className="text-left inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  Dashboard
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("editor")}
                  className="text-left inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  Video Editor
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("generator")}
                  className="text-left inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  AI Video Generator
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("media")}
                  className="text-left inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  Media Library
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("projects")}
                  className="text-left inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  Projects
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("exports")}
                  className="text-left inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  Export History
                </button>
              </div>
            </div>

            <div className="md:col-span-3 space-y-3">
              <p className="text-xs font-semibold tracking-wide text-zinc-300">Account &amp; System</p>
              <div className="flex flex-col items-start gap-1 text-xs text-zinc-400">
                <button
                  type="button"
                  onClick={() => handleNavigate(isAuthenticated ? "settings" : "auth")}
                  className="inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  {isAuthenticated ? "Account Settings" : "Sign In / Register"}
                </button>
                <button
                  type="button"
                  onClick={() => handleNavigate("settings")}
                  className="inline-flex items-center min-h-[40px] sm:min-h-0 sm:py-1.5 hover:text-white transition-colors cursor-pointer"
                >
                  Integration Status
                </button>
              </div>
            </div>
          </div>

          <div className="mt-8 pt-6 border-t border-zinc-800/80 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2 text-xs text-zinc-400">
            <span>Independently developed student project · Local-first runtime architecture</span>
            <span>All rights reserved. Public repository &amp; interface provided for evaluation.</span>
          </div>
        </div>
      </footer>
    </div>
  );
}
