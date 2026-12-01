import React, { useEffect, useState } from "react";
import { SlidersHorizontal, X } from "lucide-react";
import type {
  CompositionAspectFitMode,
  CompositionShortVideoPolicy,
  CompositionT1PositionPreset,
  CompositionTargetFps,
  CompositionTargetResolution,
  StoryboardCompositionOptions,
} from "../../types/studio";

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

  useEffect(() => {
    if (open) {
      setDraft(options);
    }
  }, [open, options]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-sm p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Timeline Composition Options"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-zinc-800 bg-[#111114] shadow-2xl overflow-hidden flex flex-col max-h-[90vh]">
        <div className="flex items-center justify-between px-5 py-4 border-b border-zinc-800">
          <div className="flex items-center gap-2">
            <SlidersHorizontal className="h-4 w-4 text-violet-400" />
            <h2 className="font-display text-sm font-semibold text-white">
              Timeline Composition Options
            </h2>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-zinc-400 hover:bg-zinc-800 hover:text-white"
            aria-label="Close composition options"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="p-5 space-y-4 overflow-y-auto text-xs">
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
              className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-white focus:border-violet-500 focus:outline-none"
            />
          </div>

          {/* Resolution, FPS, Framing */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            <div>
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
                className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                <option value="720p">720p (HD)</option>
                <option value="1080p">1080p (Full HD · Recommended)</option>
                <option value="4K">4K (Timeline Only)</option>
              </select>
            </div>

            <div>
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
                className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                <option value={24}>24 fps</option>
                <option value={30}>30 fps</option>
                <option value={60}>60 fps</option>
              </select>
            </div>

            <div>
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
                className="w-full rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 focus:outline-none"
              >
                <option value="fit">Contain Fit (No Crop)</option>
                <option value="fill">Fill Intent (Editor Safe)</option>
                <option value="preserve">Preserve Source</option>
              </select>
            </div>
          </div>

          {/* Tracks & Audio Mixing */}
          <div className="rounded-xl border border-zinc-800 bg-[#09090B] p-3.5 space-y-3">
            <h3 className="text-xs font-semibold text-zinc-200">
              Track Inclusion &amp; Audio Balance
            </h3>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeVoiceovers}
                  onChange={(e) =>
                    setDraft({ ...draft, includeVoiceovers: e.target.checked })
                  }
                  className="mt-0.5 accent-violet-500"
                />
                <span>
                  <span className="block font-medium text-zinc-200">
                    Include Voiceovers on Track A1
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    Keeps clip speed at 1.0× (TTS speed already baked in).
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeSubtitles}
                  onChange={(e) =>
                    setDraft({ ...draft, includeSubtitles: e.target.checked })
                  }
                  className="mt-0.5 accent-violet-500"
                />
                <span>
                  <span className="block font-medium text-zinc-200">
                    Include Timed Subtitles
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    Remaps scene caption cues to global timeline timestamps.
                  </span>
                </span>
              </label>

              <label className="flex items-start gap-2 cursor-pointer">
                <input
                  type="checkbox"
                  checked={draft.includeOnScreenText}
                  onChange={(e) =>
                    setDraft({ ...draft, includeOnScreenText: e.target.checked })
                  }
                  className="mt-0.5 accent-violet-500"
                />
                <span>
                  <span className="block font-medium text-zinc-200">
                    Include On-Screen Text on Track T1
                  </span>
                  <span className="block text-[11px] text-zinc-500">
                    Places safe-positioned text overlays above bottom subtitles.
                  </span>
                </span>
              </label>

              <div>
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
                  className="w-full rounded-lg border border-zinc-800 bg-[#111114] px-2.5 py-1.5 text-xs text-zinc-100 disabled:opacity-50"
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
                  <label className="flex items-center gap-2 cursor-pointer text-[11px] text-zinc-300">
                    <input
                      type="checkbox"
                      checked={draft.muteOriginalVideoAudioWhenVoiceoverPresent}
                      onChange={(e) =>
                        setDraft({
                          ...draft,
                          muteOriginalVideoAudioWhenVoiceoverPresent: e.target.checked,
                        })
                      }
                      className="accent-violet-500"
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
              className="w-full rounded-lg border border-zinc-800 bg-[#111114] px-3 py-2 text-xs text-zinc-100 focus:border-violet-500 focus:outline-none"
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
            <label className="flex items-center gap-2 rounded-lg border border-zinc-800 bg-[#09090B] px-3 py-2.5 cursor-pointer">
              <input
                type="checkbox"
                checked={Boolean(draft.forceRecompose)}
                onChange={(e) =>
                  setDraft({ ...draft, forceRecompose: e.target.checked })
                }
                className="accent-violet-500"
              />
              <span className="text-[11px] text-zinc-300">
                Create a fresh copy instead of reusing the previously composed project for these
                identical storyboard settings
              </span>
            </label>
          )}
        </div>

        <div className="px-5 py-3.5 border-t border-zinc-800 flex flex-wrap items-center justify-end gap-2">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-zinc-800 bg-zinc-900 px-3.5 py-2 text-xs font-medium text-zinc-300 hover:text-white"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => onApply(draft, false)}
            className="rounded-lg border border-zinc-700 bg-zinc-800 px-3.5 py-2 text-xs font-medium text-white hover:bg-zinc-700"
          >
            Save Options
          </button>
          <button
            type="button"
            onClick={() => onApply(draft, true)}
            className="rounded-lg bg-gradient-to-r from-violet-600 to-blue-600 px-4 py-2 text-xs font-medium text-white hover:from-violet-500 hover:to-blue-500"
          >
            Apply &amp; Compose Project
          </button>
        </div>
      </div>
    </div>
  );
}
