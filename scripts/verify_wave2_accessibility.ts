import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";

async function readSrc(relPath: string): Promise<string> {
  return fsp.readFile(path.resolve(relPath), "utf8");
}

async function runWave2AccessibilityChecks() {
  console.log("Running Phase 6.3 Wave 2 accessibility verification...");

  const [
    indexCss,
    dialogHook,
    confirmDialog,
    createProjectModal,
    compOptionsModal,
    compResultDialog,
    slideGeneratorModal,
    exportModal,
    mediaPickerModal,
    mediaLibraryPage,
    exportsPage,
    studioShell,
    storyboardReview,
    settingsPage,
    editorPage,
    aiPanel,
    subtitlesPanel,
    timeline,
    previewStage,
    captionPreview,
  ] = await Promise.all([
    readSrc("src/index.css"),
    readSrc("src/utils/useDialogAccessibility.ts"),
    readSrc("src/components/common/ConfirmDialog.tsx"),
    readSrc("src/components/common/CreateProjectModal.tsx"),
    readSrc("src/components/generator/CompositionOptionsModal.tsx"),
    readSrc("src/components/generator/CompositionResultDialog.tsx"),
    readSrc("src/components/generator/SlideGeneratorModal.tsx"),
    readSrc("src/components/editor/ExportModal.tsx"),
    readSrc("src/components/generator/MediaPickerModal.tsx"),
    readSrc("src/pages/MediaLibraryPage.tsx"),
    readSrc("src/pages/ExportsPage.tsx"),
    readSrc("src/components/layout/StudioShell.tsx"),
    readSrc("src/components/generator/StoryboardReviewPanel.tsx"),
    readSrc("src/pages/SettingsPage.tsx"),
    readSrc("src/pages/EditorPage.tsx"),
    readSrc("src/components/editor/AiAssistantPanel.tsx"),
    readSrc("src/components/editor/SubtitlesPanel.tsx"),
    readSrc("src/components/editor/MultitrackTimeline.tsx"),
    readSrc("src/components/editor/EditorPreviewStage.tsx"),
    readSrc("src/components/generator/CaptionPreview.tsx"),
  ]);

  // 1. Shared dialog focus management hook & wiring across all 10 modals + mobile drawer
  assert.match(dialogHook, /openDialogStack/);
  assert.match(dialogHook, /e\.key === "Escape"/);
  assert.match(dialogHook, /e\.key === "Tab"/);
  assert.match(dialogHook, /previousActiveRef\.current/);
  assert.match(dialogHook, /prev\.focus\(/);

  const dialogConsumers: Array<[string, string, number]> = [
    ["ConfirmDialog", confirmDialog, 1],
    ["CreateProjectModal", createProjectModal, 1],
    ["CompositionOptionsModal", compOptionsModal, 1],
    ["CompositionResultDialog", compResultDialog, 1],
    ["SlideGeneratorModal", slideGeneratorModal, 1],
    ["ExportModal", exportModal, 1],
    ["MediaPickerModal", mediaPickerModal, 1],
    ["MediaLibraryPage (2 modals)", mediaLibraryPage, 2],
    ["ExportsPage", exportsPage, 1],
    ["StudioShell mobile drawer", studioShell, 1],
    ["StoryboardReviewPanel preview modal", storyboardReview, 1],
  ];

  for (const [name, src, expectedCalls] of dialogConsumers) {
    const matches = src.match(/useDialogAccessibility\(/g) ?? [];
    assert.equal(
      matches.length,
      expectedCalls,
      `${name} should invoke useDialogAccessibility ${expectedCalls} time(s)`
    );
    assert.match(src, /role="dialog"/, `${name} should declare role="dialog"`);
    assert.match(src, /aria-modal="true"/, `${name} should declare aria-modal="true"`);
    assert.match(src, /aria-labelledby="/, `${name} should declare aria-labelledby`);
  }
  console.log("[PASS] 1. All 10 modals & StudioShell mobile drawer wire focus trap, Escape, return focus & semantic dialog ARIA");

  // 2. Global :focus-visible outline styles outside @layer
  assert.match(indexCss, /:focus-visible/);
  assert.match(indexCss, /outline:\s*2px solid #8b5cf6/i);
  assert.match(indexCss, /input:focus-visible/);
  console.log("[PASS] 2. Global high-contrast :focus-visible styles defined in src/index.css");

  // 3. Navigation, Tablist, and Mobile Drawer Parity
  assert.equal((studioShell.match(/aria-current=\{active \? "page" : undefined\}/g) ?? []).length, 2);
  assert.match(studioShell, /aria-expanded=\{mobileMenuOpen\}/);
  assert.match(studioShell, /aria-controls="mobile-nav-drawer"/);
  assert.match(studioShell, /id="mobile-nav-drawer"/);
  assert.match(studioShell, /aria-label="Mobile Workspace Navigation"/);

  for (const [name, src] of [
    ["SettingsPage", settingsPage],
    ["MediaLibraryPage", mediaLibraryPage],
    ["MediaPickerModal", mediaPickerModal],
    ["AiAssistantPanel", aiPanel],
  ] as const) {
    assert.match(src, /role="tablist"/, `${name} missing role="tablist"`);
    assert.match(src, /role="tab"/, `${name} missing role="tab"`);
    assert.match(src, /aria-selected=/, `${name} missing aria-selected`);
  }
  console.log("[PASS] 3. Navigation aria-current, drawer controls, and semantic tablist/tab/aria-selected implemented");

  // 4. Label associations & ARIA names/pressed states
  assert.match(createProjectModal, /htmlFor="project-aspect-ratio"/);
  assert.match(createProjectModal, /htmlFor="project-resolution"/);
  assert.match(createProjectModal, /htmlFor="project-fps"/);

  assert.match(settingsPage, /htmlFor="settings-display-name"/);
  assert.match(settingsPage, /htmlFor="settings-email"/);
  assert.match(settingsPage, /htmlFor="settings-workspace"/);
  assert.match(settingsPage, /htmlFor="settings-resolution"/);
  assert.match(settingsPage, /htmlFor="settings-fps"/);

  assert.match(exportModal, /htmlFor="export-format"/);
  assert.match(exportModal, /htmlFor="export-fps"/);
  assert.match(exportModal, /htmlFor="export-profile"/);
  assert.match(exportModal, /htmlFor="export-engine"/);

  assert.match(slideGeneratorModal, /htmlFor="slide-template"/);
  assert.match(slideGeneratorModal, /htmlFor="slide-heading"/);
  assert.match(slideGeneratorModal, /htmlFor="slide-font-size"/);

  assert.match(mediaLibraryPage, /htmlFor="media-meta-tags"/);
  assert.match(mediaLibraryPage, /htmlFor="media-meta-description"/);
  assert.match(mediaLibraryPage, /aria-pressed=\{viewMode === "grid"\}/);

  assert.match(storyboardReview, /htmlFor="sb-description"/);
  assert.match(storyboardReview, /htmlFor="sb-music-mood"/);
  assert.match(storyboardReview, /htmlFor="sb-full-script"/);
  assert.match(storyboardReview, /htmlFor="sb-caption-preview"/);
  assert.match(storyboardReview, /htmlFor=\{`scene-\$\{scene\.id\}-media-type`\}/);
  assert.match(storyboardReview, /htmlFor=\{`scene-\$\{scene\.id\}-camera-motion`\}/);

  assert.match(editorPage, /aria-label="Filter project media bin"/);
  assert.match(aiPanel, /htmlFor="clip-overlay-text"/);
  assert.match(aiPanel, /htmlFor="clip-start-time"/);
  assert.match(aiPanel, /htmlFor="clip-duration"/);
  assert.match(aiPanel, /aria-label="Reset clip audio volume to 100%"/);
  assert.match(aiPanel, /aria-label="Inspect AI edit plan JSON"/);
  assert.match(aiPanel, /aria-label="Describe a video editing instruction"/);

  assert.match(subtitlesPanel, /htmlFor="sub-source-clip"/);
  assert.match(subtitlesPanel, /htmlFor="sub-language"/);
  assert.match(subtitlesPanel, /htmlFor="sub-font-size"/);
  assert.match(subtitlesPanel, /htmlFor="sub-bg-opacity"/);
  assert.match(subtitlesPanel, /aria-pressed=\{style\.enabled\}/);
  assert.match(subtitlesPanel, /aria-label=\{`Cue \$\{idx \+ 1\} subtitle text`\}/);

  assert.match(timeline, /aria-pressed=\{activeTool === "select"\}/);
  assert.match(timeline, /aria-pressed=\{activeTool === "razor"\}/);
  assert.match(timeline, /aria-pressed=\{snapEnabled\}/);
  assert.match(timeline, /aria-pressed=\{track\.muted\}/);
  assert.match(timeline, /aria-pressed=\{track\.locked\}/);
  assert.match(timeline, /aria-label=\{track\.muted \? `Unmute \$\{track\.name\}` : `Mute \$\{track\.name\}`\}/);
  assert.match(timeline, /aria-label=\{track\.locked \? `Unlock \$\{track\.name\}` : `Lock \$\{track\.name\}`\}/);

  assert.match(previewStage, /aria-label="Jump to start"/);
  assert.match(previewStage, /aria-label="Step back 1 frame"/);
  assert.match(previewStage, /aria-label="Step forward 1 frame"/);
  assert.match(previewStage, /aria-label="Jump to end"/);
  console.log("[PASS] 4. Labels, search inputs, transport buttons, and timeline toggles have semantic names/states");

  // 5. Live regions & readable text contrast
  assert.match(exportModal, /aria-live="polite"/);
  assert.match(mediaLibraryPage, /aria-live="polite"/);
  assert.match(storyboardReview, /role="status"/);
  assert.match(subtitlesPanel, /aria-live=/);
  assert.match(studioShell, /role="status"/);

  assert.doesNotMatch(timeline, /Drop MP3, WAV, or M4A audio clips onto A1[\s\S]{0,120}text-zinc-600/);
  assert.match(timeline, /text-zinc-400">\s*Drop MP3, WAV, or M4A audio clips onto A1/);
  assert.doesNotMatch(captionPreview, /text-zinc-600[^>]*>\{sceneTitle\}/);
  assert.match(captionPreview, /text-zinc-400[^>]*>\{sceneTitle\}/);
  console.log("[PASS] 5. Live feedback announcements added and failing text-zinc-600 readable text remediated");
}

runWave2AccessibilityChecks().catch((err) => {
  console.error("Wave 2 accessibility verification failed:", err);
  process.exit(1);
});
