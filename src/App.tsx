import { Suspense, lazy } from "react";
import { StudioProvider, useStudio } from "./context/StudioContext";
import { CreateProjectModal } from "./components/common/CreateProjectModal";
import { ErrorBoundary } from "./components/common/ErrorBoundary";
import { LandingPage } from "./pages/LandingPage";

const DashboardPage = lazy(() =>
  import("./pages/DashboardPage").then((m) => ({ default: m.DashboardPage }))
);
const EditorPage = lazy(() =>
  import("./pages/EditorPage").then((m) => ({ default: m.EditorPage }))
);
const AiGeneratorPage = lazy(() =>
  import("./pages/AiGeneratorPage").then((m) => ({ default: m.AiGeneratorPage }))
);
const MediaLibraryPage = lazy(() =>
  import("./pages/MediaLibraryPage").then((m) => ({ default: m.MediaLibraryPage }))
);
const ProjectsPage = lazy(() =>
  import("./pages/ProjectsPage").then((m) => ({ default: m.ProjectsPage }))
);
const ExportsPage = lazy(() =>
  import("./pages/ExportsPage").then((m) => ({ default: m.ExportsPage }))
);
const AuthPage = lazy(() =>
  import("./pages/AuthPage").then((m) => ({ default: m.AuthPage }))
);
const SettingsPage = lazy(() =>
  import("./pages/SettingsPage").then((m) => ({ default: m.SettingsPage }))
);

function RouteLoadingFallback() {
  return (
    <div className="min-h-screen bg-[#09090B] text-zinc-300 flex items-center justify-center text-sm">
      Loading studio workspace...
    </div>
  );
}

function ActiveRouteView() {
  const { route } = useStudio();

  switch (route) {
    case "landing":
      return <LandingPage />;
    case "dashboard":
      return <DashboardPage />;
    case "editor":
      return <EditorPage />;
    case "generator":
      return <AiGeneratorPage />;
    case "media":
      return <MediaLibraryPage />;
    case "projects":
      return <ProjectsPage />;
    case "exports":
      return <ExportsPage />;
    case "auth":
      return <AuthPage />;
    case "settings":
      return <SettingsPage />;
    default:
      return <LandingPage />;
  }
}

export default function App() {
  return (
    <ErrorBoundary>
      <StudioProvider>
        <Suspense fallback={<RouteLoadingFallback />}>
          <ActiveRouteView />
        </Suspense>
        <CreateProjectModal />
      </StudioProvider>
    </ErrorBoundary>
  );
}
