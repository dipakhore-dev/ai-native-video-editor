import React, { useEffect, useRef, useState } from "react";
import { SlidersHorizontal, Sparkles, X } from "lucide-react";
import { useDialogAccessibility } from "../../utils/useDialogAccessibility";
import type {
  CompositionAspectFitMode,
  CompositionCameraMotionMode,
  CompositionEffectMode,
  CompositionShortVideoPolicy,
  CompositionT1PositionPreset,
  CompositionTargetFps,
  CompositionTargetResolution,
  CompositionTransitionMode,
  EffectPreset,
  StoryboardCompositionOptions,
  TransitionType,
} from "../../types/studio";
import { EFFECT_PRESETS, TRANSITION_OPTIONS } from "../../utils/effects";

interface CompositionOptionsModalProps {
  open: boolean;
  options: StoryboardCompositionOptions;
  hasMatchingLastFingerprint: boolean;
  onClose: () => void;
  onApply: (next: StoryboardCompositionOptions, triggerCompose?: boolean) => void;
}

export function CompositionOptionsModal({
  open,
  options,
  hasMatchingLastFingerprint,
  onClose,
  onApply,
}: CompositionOptionsModalProps) {
  const [draft, setDraft] = useState<StoryboardCompositionOptions>(options);
  const dialogRef = useRef<HTMLDivElement | null>(null);

  useDialogAccessibility({
    open,
    containerRef: dialogRef,
    onClose,
  });

  useEffect(() => {
    if (open) {
      setDraft(options);
    }
  }, [open, options]);

  if (!open) return null;

  const effectMode = draft.effectMode ?? "ai_recommended";
  const transitionMode = draft.transitionMode ?? "ai_recommended";
  const transitionDurationSec = draft.transitionDurationSec ?? 0.5;
  const fadeInFirstScene = draft.fadeInFirstScene ?? true;
  const fadeOutLastScene = draft.fadeOutLastScene ?? true;
  const cameraMotionMode = draft.cameraMotionMode ?? "ai_recommended";

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-3 sm:p-4">
      <div
        ref={dialogRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="comp-options-title"
        tabIndex={-1}
        className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[92vh]"
      >
        <div className="flex flex-wrap items-center justify-between gap-2 px-4 sm:px-5 py-3.5 border-b border-zinc-800 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <SlidersHorizontal className="h-4 w-4 text-violet-400 shrink-0" aria-hidden="true" />
            <h2 id="comp-options-title" className="font-display text-sm font-semibold text-white truncate">
              Timeline Composition Options
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-[44px] min-w-[44px] sm:min-h-[34px] sm:min-w-[34px] rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white shrink-0"
            aria-label="Close composition options"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-4 sm:p-5 space-y-4 overflow-y-auto text-xs">
          {/* Project Title */}
          <div>
            <label
              htmlFor="comp-project-title"
              className="block font-medium text-zinc-300 mb-1.5"
            >
              Project Title
            </label>
            <input
              id="comp-project-title"
              type="text"
              maxLength={140}
              value={draft.projectTitle}
              onChange={(e) => setDraft({ ...draft, projectTitle: e.target.value })}
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-white focus:border-violet-500"
            />
          </div>

          {/* Resolution, FPS, Framing */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div className="min-w-0">
              <label
                htmlFor="comp-resolution"
                className="block font-medium text-zinc-300 mb-1.5"
              >
                Target Resolution
              </label>
              <select
                id="comp-resolution"
                value={draft.resolution}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    resolution: e.target.value as CompositionTargetResolution,
                  })
                }
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
              >
                <option value="720p">720p (HD)</option>
                <option value="1080p">1080p (Full HD · Recommended)</option>
                <option value="4K">4K (Timeline Only)</option>
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="comp-fps" className="block font-medium text-zinc-300 mb-1.5">
                Frame Rate
              </label>
              <select
                id="comp-fps"
                value={draft.fps}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    fps: Number(e.target.value) as CompositionTargetFps,
                  })
                }
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>

            <div className="min-w-0">
              <label htmlFor="comp-aspect" className="block font-medium text-zinc-300 mb-1.5">
                Canvas Fit Intent
              </label>
              <select
                id="comp-aspect"
                value={draft.aspectFitMode}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    aspectFitMode: e.target.value as CompositionAspectFitMode,
                  })
                }
                className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
              >
                <option value="fit">Contain Fit (No Crop)</option>
                <option value="fill">Fill Intent (Editor Safe)</option>
                <option value="preserve">Preserve Source</option>
              </select>
            </div>
          </div>

          {/* Automatic Effects & Transitions */}
          <div className="rounded-xl border border-zinc-800 bg-[#09090B] p-3.5 space-y-3">
            <div className="flex items-center gap-1.5">
              <Sparkles className="h-3.5 w-3.5 text-violet-400" />
              <h3 className="text-xs font-semibold text-zinc-200">
                Automatic Effects &amp; Transitions
              </h3>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="min-w-0">
                <label
                  htmlFor="comp-effect-mode"
                  className="block font-medium text-zinc-300 mb-1"
                >
                  Visual Effect Mode
                </label>
                <select
                  id="comp-effect-mode"
                  value={effectMode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      effectMode: e.target.value as CompositionEffectMode,
                    })
                  }
                  className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                >
                  <option value="ai_recommended">AI Storyboard Recommended</option>
                  <option value="neutral">Neutral / Original Look</option>
                  <option value="global_preset">Uniform Preset Across All Scenes</option>
                </select>
              </div>

              {effectMode === "global_preset" ? (
                <div className="min-w-0">
                  <label
                    htmlFor="comp-global-effect"
                    className="block font-medium text-zinc-300 mb-1"
                  >
                    Global Effect Preset
                  </label>
                  <select
                    id="comp-global-effect"
                    value={draft.globalEffectPreset ?? "none"}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        globalEffectPreset: e.target.value as EffectPreset,
                      })
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                  >
                    {EFFECT_PRESETS.map((preset) => (
                      <option key={preset.value} value={preset.value}>
                        {preset.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-end text-[11px] text-zinc-400 pb-1">
                  {effectMode === "ai_recommended"
                    ? "Maps each scene's AI preset directly to V1 clip color filters."
                    : "Keeps all V1 clips neutral (Original) while saving AI suggestions in provenance."}
                </div>
              )}

              <div className="min-w-0">
                <label
                  htmlFor="comp-transition-mode"
                  className="block font-medium text-zinc-300 mb-1"
                >
                  Scene Transition Mode
                </label>
                <select
                  id="comp-transition-mode"
                  value={transitionMode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      transitionMode: e.target.value as CompositionTransitionMode,
                    })
                  }
                  className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                >
                  <option value="ai_recommended">AI Storyboard Recommended</option>
                  <option value="direct_cuts">Direct Cuts Only (No Fades/Xfades)</option>
                  <option value="global_transition">Uniform Seam Transition</option>
                </select>
              </div>

              {transitionMode === "global_transition" ? (
                <div className="min-w-0">
                  <label
                    htmlFor="comp-global-transition"
                    className="block font-medium text-zinc-300 mb-1"
                  >
                    Global Seam Transition
                  </label>
                  <select
                    id="comp-global-transition"
                    value={draft.globalTransitionType ?? "dissolve"}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        globalTransitionType: e.target.value as TransitionType,
                      })
                    }
                    className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                  >
                    {TRANSITION_OPTIONS.filter((t) => t.value !== "none").map((opt) => (
                      <option key={opt.value} value={opt.value}>
                        {opt.label}
                      </option>
                    ))}
                  </select>
                </div>
              ) : (
                <div className="flex items-end text-[11px] text-zinc-400 pb-1">
                  {transitionMode === "ai_recommended"
                    ? "Applies each scene's AI transition safely to V1 seams (clamped to fit short clips)."
                    : "Applies crisp hard cuts across every scene boundary."}
                </div>
              )}
            </div>

            {transitionMode !== "direct_cuts" && (
              <div className="pt-2.5 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <label htmlFor="comp-transition-dur" className="text-[11px] text-zinc-300">
                      Default Transition Duration
                    </label>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      {transitionDurationSec.toFixed(1)}s
                    </span>
                  </div>
                  <input
                    id="comp-transition-dur"
                    type="range"
                    min={0.2}
                    max={2.0}
                    step={0.1}
                    value={transitionDurationSec}
                    onChange={(e) =>
                      setDraft({
                        ...draft,
                        transitionDurationSec: Number(e.target.value),
                      })
                    }
                    className="w-full accent-amber-400"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 min-h-[44px] sm:min-h-[28px] cursor-pointer text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={fadeInFirstScene}
                      onChange={(e) =>
                        setDraft({ ...draft, fadeInFirstScene: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-400"
                    />
                    <span>Fade in first scene from black</span>
                  </label>
                  <label className="flex items-center gap-2 min-h-[44px] sm:min-h-[28px] cursor-pointer text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={fadeOutLastScene}
                      onChange={(e) =>
                        setDraft({ ...draft, fadeOutLastScene: e.target.checked })
                      }
                      className="h-4 w-4 accent-amber-400"
                    />
                    <span>Fade out last scene to black</span>
                  </label>
                </div>
              </div>
            )}

            <div className="pt-2.5 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <div className="min-w-0">
                <label
                  htmlFor="comp-camera-motion-mode"
                  className="block font-medium text-zinc-300 mb-1"
                >
                  Camera Motion / Ken Burns Mode
                </label>
                <select
                  id="comp-camera-motion-mode"
                  value={cameraMotionMode}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      cameraMotionMode: e.target.value as CompositionCameraMotionMode,
                    })
                  }
                  className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500"
                >
                  <option value="ai_recommended">
                    AI Recommended (Still Images Only)
                  </option>
                  <option value="none">None / Static (No Ken Burns Keyframes)</option>
                </select>
              </div>
              <p className="text-[11px] text-zinc-400 leading-relaxed">
                Automatic camera movement is applied only to supported still-image clips. Existing
                video clips and manual animations are preserved.
              </p>
            </div>

            <p className="text-[11px] text-zinc-400 leading-relaxed">
              Every applied effect, transition, and Ken Burns keyframe curve remains editable per
              clip inside the Editor Inspector.
            </p>
          </div>

          {/* Tracks & Audio Mixing */}
          <div className="rounded-xl border border-zinc-800 bg-[#09090B] p-3.5 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-200">
              Track Inclusion &amp; Audio Balance
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-start gap-2 min-h-[44px] sm:min-h-[32px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeVoiceovers}
                  onChange={(e) =>
                    setDraft({ ...draft, includeVoiceovers: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-violet-500"
                />
                <span>
                  <span className="block font-medium text-zinc-200">
                    Include Voiceovers on Track A1
                  </span>
                  <span className="block text-[11px] text-zinc-400">
                    Keeps clip speed at 1.0× (TTS speed already baked in).
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 min-h-[44px] sm:min-h-[32px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeSubtitles}
                  onChange={(e) =>
                    setDraft({ ...draft, includeSubtitles: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-violet-500"
                />
                <span>
                  <span className="block font-medium text-zinc-200">
                    Include Timed Subtitles
                  </span>
                  <span className="block text-[11px] text-zinc-400">
                    Remaps scene caption cues to global timeline timestamps.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 min-h-[44px] sm:min-h-[32px] cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeOnScreenText}
                  onChange={(e) =>
                    setDraft({ ...draft, includeOnScreenText: e.target.checked })
                  }
                  className="mt-0.5 h-4 w-4 accent-violet-500"
                />
                <span>
                  <span className="block font-medium text-zinc-200">
                    Include On-Screen Text on Track T1
                  </span>
                  <span className="block text-[11px] text-zinc-400">
                    Places safe-positioned text overlays above bottom subtitles.
                  </span>
                </span>
              </label>

              <div className="min-w-0">
                <label
                  htmlFor="comp-t1-pos"
                  className="block font-medium text-zinc-300 mb-1"
                >
                  T1 Overlay Safe Position
                </label>
                <select
                  id="comp-t1-pos"
                  disabled={!draft.includeOnScreenText}
                  value={draft.onScreenTextPosition}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      onScreenTextPosition: e.target.value as CompositionT1PositionPreset,
                    })
                  }
                  className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 focus:border-violet-500 disabled:opacity-50"
                >
                  <option value="top">Top Headline (Y 16%)</option>
                  <option value="upper_third">Upper Third (Y 26%)</option>
                  <option value="center">Center Title (Y 46–50%)</option>
                </select>
              </div>
            </div>

            {draft.includeVoiceovers && (
              <div className="pt-2.5 border-t border-zinc-800/80 grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[11px] text-zinc-300">Voiceover Gain (A1)</span>
                    <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                      {Math.round(draft.voiceoverGain * 100)}%
                    </span>
                  </div>
                  <input
                    type="range"
                    min={0.5}
                    max={2}
                    step={0.05}
                    value={draft.voiceoverGain}
                    onChange={(e) =>
                      setDraft({ ...draft, voiceoverGain: Number(e.target.value) })
                    }
                    className="w-full accent-violet-500"
                  />
                </div>

                <div className="space-y-1.5">
                  <label className="flex items-center gap-2 min-h-[44px] sm:min-h-[28px] cursor-pointer text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={draft.muteOriginalVideoAudioWhenVoiceoverPresent}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          muteOriginalVideoAudioWhenVoiceoverPresent: e.target.checked,
                        })
                      }
                      className="h-4 w-4 accent-violet-500"
                    />
                    <span>Mute original V1 video audio when voiceover is present</span>
                  </label>
                  {!draft.muteOriginalVideoAudioWhenVoiceoverPresent && (
                    <div>
                      <div className="flex items-center justify-between mb-1">
                        <span className="text-[11px] text-zinc-400">V1 Ambient Level</span>
                        <span className="font-mono text-[11px] text-zinc-400 tabular-nums">
                          {Math.round(draft.originalVideoVolumeWithVoiceover * 100)}%
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0}
                        max={1}
                        step={0.05}
                        value={draft.originalVideoVolumeWithVoiceover}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            originalVideoVolumeWithVoiceover: Number(e.target.value),
                          })
                        }
                        className="w-full accent-violet-500"
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {/* Short Video Policy */}
          <div className="rounded-xl border border-zinc-800 bg-[#09090B] p-3.5 space-y-2">
            <label
              htmlFor="comp-short-policy"
              className="block font-medium text-zinc-200"
            >
              Short Video Clip Policy (When V1 Video Is Shorter Than Scene Duration)
            </label>
            <select
              id="comp-short-policy"
              value={draft.shortVideoPolicy}
              onChange={(e) =>
                setDraft({
                  ...draft,
                  shortVideoPolicy: e.target.value as CompositionShortVideoPolicy,
                })
              }
              className="w-full min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500"
            >
              <option value="block">
                Strict Block (Recommended — Require sufficient video length)
              </option>
              <option value="warn_use_available">
                Warn &amp; Clamp Scene Slot to Available Video Duration (Gapless V1)
              </option>
            </select>
          </div>

          {hasMatchingLastFingerprint && (
            <label className="flex items-center gap-2 min-h-[44px] sm:min-h-[36px] rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(draft.forceRecompose)}
                onChange={(e) =>
                  setDraft({ ...draft, forceRecompose: e.target.checked })
                }
                className="h-4 w-4 accent-violet-500"
              />
              <span className="text-[11px] text-zinc-300">
                Create a fresh copy instead of reusing the previously composed project for these
                identical storyboard settings
              </span>
            </label>
          )}
        </div>

        <div className="px-4 sm:px-5 py-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onClose}
            className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onApply(draft, false)}
            className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-700"
          >
            Save Options
          </button>
          <button
            type="button"
            onClick={() => onApply(draft, true)}
            className="inline-flex items-center justify-center min-h-[44px] sm:min-h-[38px] rounded-lg bg-violet-600 px-4 py-2 text-xs font-medium text-white hover:bg-violet-500"
          >
            Apply &amp; Compose Project
          </button>
        </div>
      </div>
    </div>
  );
}
