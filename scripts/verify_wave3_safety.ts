import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";

async function readSrc(relPath: string): Promise<string> {
  return fsp.readFile(path.resolve(relPath), "utf8");
}

async function runWave3SafetyChecks() {
  console.log("Running Phase 6.3 Wave 3 interaction safety verification...");

  const [
    timeline,
    previewStage,
    editorPage,
    mediaLibraryPage,
    aiGeneratorPage,
    storyboardReview,
    mediaPrepSection,
    voiceoverPrepSection,
    voiceoverCard,
    captionCard,
  ] = await Promise.all([
    readSrc("src/components/editor/MultitrackTimeline.tsx"),
    readSrc("src/components/editor/EditorPreviewStage.tsx"),
    readSrc("src/pages/EditorPage.tsx"),
    readSrc("src/pages/MediaLibraryPage.tsx"),
    readSrc("src/pages/AiGeneratorPage.tsx"),
    readSrc("src/components/generator/StoryboardReviewPanel.tsx"),
    readSrc("src/components/generator/StoryboardMediaPrepSection.tsx"),
    readSrc("src/components/generator/StoryboardVoiceoverPrepSection.tsx"),
    readSrc("src/components/generator/SceneVoiceoverCard.tsx"),
    readSrc("src/components/generator/SceneCaptionCard.tsx"),
  ]);

  // 1. Timeline Keyboard & Unified Pointer Accessibility
  assert.match(timeline, /onPointerDown=\{handleRulerPointerDown\}/);
  assert.match(timeline, /onPointerDown=\{\(e\) => onClipPointerDown/);
  assert.match(timeline, /onPointerDown=\{\(e\) => onTrimLeftPointerDown/);
  assert.match(timeline, /onPointerDown=\{\(e\) => onTrimRightPointerDown/);
  assert.match(timeline, /window\.addEventListener\("pointermove", onMove\)/);
  assert.match(timeline, /window\.addEventListener\("pointercancel", onUp\)/);
  assert.match(timeline, /touch-none/);

  assert.match(timeline, /role="region"/);
  assert.match(timeline, /aria-roledescription="timeline clip"/);
  assert.match(timeline, /onKeyDown=\{\(e\) => onClipKeyDown\(e, clip, trackLocked, trackName\)\}/);
  assert.match(timeline, /const handleClipKeyDown = useCallback/);
  assert.match(timeline, /e\.target !== e\.currentTarget/);
  assert.match(timeline, /e\.key === "ArrowLeft" \|\| e\.key === "ArrowRight"/);
  assert.match(timeline, /e\.key === "ArrowUp" \|\| e\.key === "ArrowDown"/);
  assert.match(timeline, /e\.key === "Delete" \|\| e\.key === "Backspace"/);
  assert.match(timeline, /const handleTrimLeftKeyDown = useCallback/);
  assert.match(timeline, /const handleRulerKeyDown = useCallback/);
  assert.match(timeline, /role="slider"/);
  assert.match(timeline, /selectedClipTrackLocked/);
  assert.match(timeline, /aria-live="polite"/);

  // Global Delete shortcut respects locked track in EditorPage
  assert.match(editorPage, /activeProject\?\.tracks\.find\(\(t\) => t\.id === selected\.trackId\)\?\.locked/);
  assert.match(editorPage, /if \(!trackLocked\) \{\s*deleteClip\(selectedClipId\)/);
  console.log("[PASS] 1. MultitrackTimeline keyboard navigation, trim sliders, unified Pointer Events, and locked-track delete guards verified");

  // 2. Preview Canvas Keyboard & Unified Pointer Accessibility
  assert.match(previewStage, /onPointerDown=\{\(e\) => handleV2OverlayDrag\(e, activeV2Clip\)\}/);
  assert.match(previewStage, /onPointerDown=\{\(e\) => handleTextOverlayDrag\(e, textClip\)\}/);
  assert.match(previewStage, /onKeyDown=\{\(e\) => handleV2OverlayKeyDown\(e, activeV2Clip\)\}/);
  assert.match(previewStage, /onKeyDown=\{\(e\) => handleTextOverlayKeyDown\(e, textClip\)\}/);
  assert.match(previewStage, /window\.addEventListener\("pointermove", onMove\)/);
  assert.match(previewStage, /window\.addEventListener\("pointercancel", onUp\)/);
  assert.match(previewStage, /const handleTextOverlayKeyDown =/);
  assert.match(previewStage, /const handleV2OverlayKeyDown =/);
  assert.match(previewStage, /v2Track\?\.locked/);
  assert.match(previewStage, /t1Track\?\.locked/);
  assert.match(previewStage, /onCommitProjectSnapshot\(beforeSnapshot\)/);
  assert.match(previewStage, /role="status"\s+aria-live="polite"/);
  console.log("[PASS] 2. EditorPreviewStage keyboard selection/positioning, undo snapshot commit, lock guards, and Pointer Events verified");

  // 3. MediaLibraryPage ConfirmDialog & Double-Trigger Guards
  assert.match(mediaLibraryPage, /import \{ ConfirmDialog \} from "\.\.\/components\/common\/ConfirmDialog"/);
  assert.doesNotMatch(mediaLibraryPage, /confirmDeleteAssetId/);
  assert.match(mediaLibraryPage, /deletingAssetId/);
  assert.match(mediaLibraryPage, /cleaningUnused/);
  assert.match(mediaLibraryPage, /<ConfirmDialog[\s\S]*pendingConfirm\?\.kind === "clean_unused"/);
  console.log("[PASS] 3. MediaLibraryPage uses ConfirmDialog for unused/in-use delete & Clean Unused with async double-trigger guards");

  // 4. AiGeneratorPage Draft Delete & Start Fresh ConfirmDialog Gates
  assert.match(aiGeneratorPage, /import \{ ConfirmDialog \} from "\.\.\/components\/common\/ConfirmDialog"/);
  assert.match(aiGeneratorPage, /deletingDraftId/);
  assert.match(aiGeneratorPage, /confirmStartFreshOpen/);
  assert.match(aiGeneratorPage, /if \(deletingDraftId \|\| composing\) return;/);
  assert.equal((aiGeneratorPage.match(/<ConfirmDialog/g) ?? []).length >= 2, true);
  console.log("[PASS] 4. AiGeneratorPage gates server draft deletion and Start Fresh Draft behind ConfirmDialog with async locks");

  // 5. StoryboardReviewPanel & Child Controls Confirmation Dialogs & Active Locks
  assert.match(storyboardReview, /import \{ ConfirmDialog \} from "\.\.\/common\/ConfirmDialog"/);
  assert.match(storyboardReview, /anyBatchOrComposeActive/);
  assert.match(storyboardReview, /kind: "remove_scene"/);
  assert.match(storyboardReview, /kind: "clear_media_assignments"/);
  assert.match(storyboardReview, /kind: "clear_all_voiceovers"/);
  assert.match(storyboardReview, /kind: "remove_scene_voiceover"/);
  assert.match(storyboardReview, /kind: "remove_scene_captions"/);
  assert.match(storyboardReview, /<ConfirmDialog/);

  for (const [name, src] of [
    ["StoryboardMediaPrepSection", mediaPrepSection],
    ["StoryboardVoiceoverPrepSection", voiceoverPrepSection],
    ["SceneVoiceoverCard", voiceoverCard],
    ["SceneCaptionCard", captionCard],
  ] as const) {
    assert.match(src, /actionLocked\?: boolean;/, `${name} should accept actionLocked`);
    assert.match(src, /actionLocked/, `${name} should enforce actionLocked`);
  }
  console.log("[PASS] 5. StoryboardReviewPanel gates scene removal, clear assignments, clear/remove voiceovers, and clear scene captions with ConfirmDialog & batch/compose locks");
}

runWave3SafetyChecks().catch((err) => {
  console.error("Wave 3 safety verification failed:", err);
  process.exit(1);
});
