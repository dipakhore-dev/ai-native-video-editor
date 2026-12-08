import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import path from "node:path";
import { classifyIntegrationStatus } from "../src/utils/integrationStatus";
import type { IntegrationStatusItem } from "../src/types/studio";

async function readSrc(relPath: string): Promise<string> {
  return fsp.readFile(path.resolve(relPath), "utf8");
}

async function runWave4PolishChecks() {
  console.log("Running Phase 6.3 Wave 4 content, consistency, and layout verification...");

  const [
    landingPage,
    settingsPage,
    dashboardPage,
    authPage,
    createProjectModal,
    slideGeneratorModal,
    exportModal,
    aiGeneratorPage,
    mediaPrepSection,
    compositionSection,
    captionInspector,
  ] = await Promise.all([
    readSrc("src/pages/LandingPage.tsx"),
    readSrc("src/pages/SettingsPage.tsx"),
    readSrc("src/pages/DashboardPage.tsx"),
    readSrc("src/pages/AuthPage.tsx"),
    readSrc("src/components/common/CreateProjectModal.tsx"),
    readSrc("src/components/generator/SlideGeneratorModal.tsx"),
    readSrc("src/components/editor/ExportModal.tsx"),
    readSrc("src/pages/AiGeneratorPage.tsx"),
    readSrc("src/components/generator/StoryboardMediaPrepSection.tsx"),
    readSrc("src/components/generator/StoryboardCompositionSection.tsx"),
    readSrc("src/components/generator/CaptionStyleInspector.tsx"),
  ]);

  // 1. LandingPage accurate local-first MongoDB + IndexedDB + Python FFmpeg copy
  assert.doesNotMatch(landingPage, /S3 object storage/i);
  assert.doesNotMatch(landingPage, /PostgreSQL \/ Firestore/i);
  assert.doesNotMatch(landingPage, /FFmpeg cloud render/i);
  assert.doesNotMatch(landingPage, /cloud transcoding/i);
  assert.doesNotMatch(landingPage, /Storyboard Studio/);
  assert.match(landingPage, /MongoDB/);
  assert.match(landingPage, /IndexedDB/);
  assert.match(landingPage, /Python FFmpeg/);
  assert.match(landingPage, /Open AI Video Generator/);
  assert.match(landingPage, /Open Video Editor/);
  console.log("[PASS] 1. LandingPage copy accurately reflects MongoDB, IndexedDB, Gemini, and local Python FFmpeg stack");

  // 2. SettingsPage read-only authenticated email, responsive tabs, & accurate integration status classification
  assert.match(settingsPage, /readOnly=\{isAuthenticated\}/);
  assert.match(settingsPage, /aria-describedby="settings-email-help"/);
  assert.match(settingsPage, /Managed by your signed-in account/);
  assert.match(settingsPage, /Sign In \/ Create Account/);
  assert.doesNotMatch(settingsPage, /Connect Identity Provider/);
  assert.match(settingsPage, /flex flex-wrap sm:inline-flex/);
  assert.match(settingsPage, /text-left sm:text-right/);
  assert.match(settingsPage, /classifyIntegrationStatus/);

  // Unit check classifyIntegrationStatus across all 5 categories
  const mk = (overrides: Partial<IntegrationStatusItem>): IntegrationStatusItem => ({
    id: "test",
    label: "Test",
    connected: false,
    provider: "Test",
    endpoint: "/api/test",
    summary: "Summary",
    ...overrides,
  });

  assert.equal(classifyIntegrationStatus(mk({ connected: true })).label, "Available");
  assert.equal(classifyIntegrationStatus(mk({ id: "objectStorage" })).label, "Local IndexedDB Active");
  assert.equal(
    classifyIntegrationStatus(mk({ id: "videoGeneration", provider: "Disabled (Free Mode)" })).label,
    "Optional (Disabled)"
  );
  assert.equal(
    classifyIntegrationStatus(mk({ id: "jobQueue", provider: "Optional (Sync Processing Active Without Redis)" })).label,
    "Optional (Sync Active)"
  );
  assert.equal(
    classifyIntegrationStatus(mk({ id: "renderWorker", provider: "Unavailable (Processor Offline)" })).label,
    "Unavailable"
  );
  assert.equal(
    classifyIntegrationStatus(mk({ id: "aiAssistant", provider: "Not Configured" })).label,
    "Not Configured"
  );
  console.log("[PASS] 2. SettingsPage read-only email, responsive tabs, and integration state classification verified");

  // 3. Consistency & Responsive Form Grids
  assert.match(dashboardPage, /classifyIntegrationStatus/);
  assert.doesNotMatch(dashboardPage, /Integration Required/);
  assert.doesNotMatch(settingsPage, /Integration Required/);
  assert.match(authPage, /sync MongoDB projects/);
  assert.match(createProjectModal, /grid-cols-1 sm:grid-cols-3/);
  assert.match(slideGeneratorModal, /grid-cols-1 sm:grid-cols-3/);
  assert.match(exportModal, /flex-wrap items-center justify-between gap-2/);
  assert.match(aiGeneratorPage, /grid-cols-1 sm:grid-cols-3/);
  assert.doesNotMatch(mediaPrepSection, /Phase 5\.5\.2/);
  assert.doesNotMatch(compositionSection, /compositionReady: true/);
  assert.doesNotMatch(captionInspector, /Phase 5\.5\.5\+/);
  console.log("[PASS] 3. Cross-page terminology consistency and responsive narrow-screen grids verified");
}

runWave4PolishChecks().catch((err) => {
  console.error("Wave 4 polish verification failed:", err);
  process.exit(1);
});
