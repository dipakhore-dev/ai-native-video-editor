import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";

async function readSrc(relPath: string): Promise<string> {
  return fsp.readFile(path.resolve(relPath), "utf8");
}

async function runWave1ResponsiveChecks() {
  console.log("Running Phase 6.3 Wave 1 responsive layout verification...");

  const [studioShell, editorPage, aiPanel, previewStage, timeline] = await Promise.all([
    readSrc("src/components/layout/StudioShell.tsx"),
    readSrc("src/pages/EditorPage.tsx"),
    readSrc("src/components/editor/AiAssistantPanel.tsx"),
    readSrc("src/components/editor/EditorPreviewStage.tsx"),
    readSrc("src/components/editor/MultitrackTimeline.tsx"),
  ]);

  // 1. Mobile editor header overflow prevention & preserved actions
  assert.match(studioShell, /min-h-14\s+shrink-0[^>]*z-30/);
  assert.match(studioShell, /hidden sm:inline[^>]*>\s*Workspace/s);
  assert.match(studioShell, /hidden xl:inline text-zinc-400 truncate/);
  assert.match(editorPage, /aria-label="More editor actions"/);
  assert.match(editorPage, /aria-haspopup="menu"/);
  assert.match(editorPage, /role="menu"/);
  assert.match(editorPage, /e\.key === "Escape"/);
  assert.match(editorPage, /<span className="sm:hidden">Export<\/span>/);
  assert.match(editorPage, /<span className="hidden sm:inline">Export Video<\/span>/);
  assert.match(editorPage, /<span className="sm:hidden">Save<\/span>/);
  assert.match(editorPage, /setRightPanelTab\("subtitles"\)/);
  assert.match(editorPage, /Switch Project/);
  console.log("[PASS] 1. Mobile editor header prevents narrow overflow & preserves all actions");

  // 2. Laptop (1024px-1279px / lg) layout avoids vertical stacking & timeline cutoff while preserving xl
  assert.match(studioShell, /fullBleed \? "min-h-screen lg:h-screen lg:overflow-hidden" : "min-h-screen"/);
  assert.match(studioShell, /fullBleed\s*\?\s*"flex-1 min-h-0 flex flex-col lg:overflow-y-auto"/);
  assert.match(editorPage, /flex-1 flex flex-col min-h-0 lg:h-full/);
  assert.match(editorPage, /flex-1 min-h-0 flex flex-col lg:flex-row/);
  assert.doesNotMatch(editorPage, /flex-col xl:flex-row/);
  assert.match(editorPage, /w-full lg:w-48 xl:w-64 shrink-0/);
  assert.match(aiPanel, /w-full lg:w-72 xl:w-84 shrink-0 border-t lg:border-t-0 lg:border-l/);
  assert.doesNotMatch(aiPanel, /w-full xl:w-84/);
  assert.match(previewStage, /lg:max-w-\[460px\] xl:max-w-3xl/);
  assert.match(previewStage, /max-h-\[250px\] xl:max-h-\[340px\]/);
  assert.match(timeline, /shrink-0 border-t border-zinc-800\/80/);
  assert.match(timeline, /min-h-\[200px\] max-h-\[240px\] xl:min-h-\[245px\] xl:max-h-\[290px\]/);
  assert.match(timeline, /w-28 sm:w-36 md:w-44 shrink-0/);
  console.log("[PASS] 2. Laptop (1024-1279px) editor panels use non-overlapping lg layout & preserve xl desktop layout");
}

runWave1ResponsiveChecks().catch((err) => {
  console.error("Wave 1 responsive verification failed:", err);
  process.exit(1);
});
