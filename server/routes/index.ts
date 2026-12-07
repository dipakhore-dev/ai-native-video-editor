import { Router } from "express";
import { getDatabaseStatus } from "../config/database.ts";
import {
  getEnvConfig,
  isGeminiConfigured,
  isJwtConfigured,
  isVideoGenProviderConfigured,
} from "../config/env.ts";
import {
  optionalAuth,
  type AuthenticatedRequest,
} from "../middleware/auth.middleware.ts";
import { createRateLimiter } from "../middleware/rateLimit.middleware.ts";
import { sanitizeErrorMessage } from "../middleware/security.middleware.ts";
import { getVideoQueueStatus } from "../queues/videoQueue.ts";
import {
  checkVideoProcessorHealth,
  isVideoServerShuttingDown,
} from "../services/videoProcessor.service.ts";
import { authRouter } from "./auth.routes.ts";
import { projectRouter } from "./project.routes.ts";
import { mediaRouter } from "./media.routes.ts";
import { aiRouter } from "./ai.routes.ts";
import { exportRouter } from "./export.routes.ts";
import { videoProcessingRouter } from "./videoProcessing.routes.ts";
import { stockMediaRouter } from "./stockMedia.routes.ts";
import { ttsRouter } from "./tts.routes.ts";
import { captionsRouter } from "./captions.routes.ts";
import { getStockMediaStatus } from "../services/stockMedia.service.ts";
import { fetchProcessorTtsStatus } from "../services/tts.service.ts";
import { fetchProcessorCaptionsStatus } from "../services/captions.service.ts";

export const apiRouter = Router();

export const integrationsStatusRateLimiter = createRateLimiter({
  name: "integrations-status",
  windowMs: 60_000,
  maxRequests: () => getEnvConfig().rateLimitIntegrationsMax,
  message:
    "Too many integration status checks. Please wait briefly before retrying.",
});

type ProcessorProbeSnapshot = readonly [
  Awaited<ReturnType<typeof checkVideoProcessorHealth>>,
  Awaited<ReturnType<typeof fetchProcessorTtsStatus>>,
  Awaited<ReturnType<typeof fetchProcessorCaptionsStatus>>,
];

const activeProcessorProbes = new Map<string, Promise<ProcessorProbeSnapshot>>();

async function getCoalescedProcessorProbes(
  processorUrlKey: string
): Promise<ProcessorProbeSnapshot> {
  const existing = activeProcessorProbes.get(processorUrlKey);
  if (existing) {
    return existing;
  }
  const probePromise = Promise.all([
    checkVideoProcessorHealth(),
    fetchProcessorTtsStatus(),
    fetchProcessorCaptionsStatus(),
  ]).finally(() => {
    if (activeProcessorProbes.get(processorUrlKey) === probePromise) {
      activeProcessorProbes.delete(processorUrlKey);
    }
  });
  activeProcessorProbes.set(processorUrlKey, probePromise);
  return probePromise;
}

function sanitizeIntegrationText(raw: string | undefined | null, fallback: string): string {
  const cleaned = sanitizeErrorMessage(raw || "", fallback)
    .replace(/\b(?:GEMINI_API_KEY|MONGODB_URI|JWT_SECRET|PEXELS_API_KEY|VIDEO_PROCESSOR_API_KEY|VIDEO_PROCESSOR_URL|REDIS_URL|VIDEO_GEN_PROVIDER_URL|STOCK_MEDIA_PROVIDER|TTS_ENABLED|CAPTIONS_ENABLED)\b/g, "server configuration")
    .trim();
  return cleaned || fallback;
}

apiRouter.get("/health", (_req, res) => {
  const db = getDatabaseStatus();
  const queue = getVideoQueueStatus();
  const shuttingDown = isVideoServerShuttingDown();
  res.json({
    status: shuttingDown ? "shutting_down" : "ok",
    runtime: `Node ${process.version}`,
    uptimeSeconds: Math.round(process.uptime()),
    database: {
      configured: db.configured,
      connected: db.connected,
      readyState: db.readyState,
    },
    redisQueue: queue,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get("/health/live", (_req, res) => {
  res.status(200).json({
    status: "ok",
    live: true,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get("/health/ready", (_req, res) => {
  const db = getDatabaseStatus();
  const shuttingDown = isVideoServerShuttingDown();
  const dbRequiredButDisconnected = db.configured && !db.connected;
  const ready = !shuttingDown && !dbRequiredButDisconnected;

  res.status(ready ? 200 : 503).json({
    status: ready ? "ready" : "not_ready",
    ready,
    shuttingDown,
    databaseConnected: db.connected,
    databaseConfigured: db.configured,
    timestamp: new Date().toISOString(),
  });
});

apiRouter.get(
  "/integrations/status",
  optionalAuth,
  integrationsStatusRateLimiter,
  async (req: AuthenticatedRequest, res) => {
    res.setHeader("Cache-Control", "no-store, no-cache, must-revalidate, private");
    const authenticated = Boolean(req.userId);
    const cfg = getEnvConfig();
    const db = getDatabaseStatus();
    const geminiReady = isGeminiConfigured();
    const jwtReady = isJwtConfigured();
    const videoGenReady = isVideoGenProviderConfigured();
    const queueStatus = getVideoQueueStatus();
    const [processorHealth, ttsStatus, captionsStatus] = await getCoalescedProcessorProbes(
      cfg.videoProcessorUrl || "__unconfigured__"
    );
    const stockStatus = getStockMediaStatus();
    const renderConnected =
      processorHealth.reachable &&
      processorHealth.ffprobeAvailable &&
      processorHealth.ffmpegAvailable;
    const subtitlesConnected =
      processorHealth.reachable && processorHealth.fasterWhisperAvailable;
    const ttsConnected = ttsStatus.enabled && ttsStatus.available;
    const captionsConnected = captionsStatus.enabled && captionsStatus.scriptModeAvailable;

    if (!authenticated) {
      res.json({
        accessScope: "public",
        integrations: {
          database: {
            id: "database",
            label: "Account & Project Persistence",
            connected: db.connected,
            provider: db.connected ? "Server Database Ready" : "Browser Session Storage",
            endpoint: "/api/projects",
            summary: db.connected
              ? "Persistent account and project storage is available once signed in."
              : "Database persistence is inactive; projects remain in browser local storage.",
          },
          objectStorage: {
            id: "objectStorage",
            label: "Media Object Storage",
            connected: false,
            provider: "Local Browser Storage",
            endpoint: "/api/media",
            summary:
              "Source media files persist locally inside this browser session without external cloud bucket uploads.",
          },
          aiAssistant: {
            id: "aiAssistant",
            label: "Editorial AI Assistant",
            connected: geminiReady,
            provider: geminiReady ? "Server AI Ready" : "Not Configured",
            endpoint: "POST /api/ai/assistant",
            summary: geminiReady
              ? "Server-side AI timeline editing assistant is available."
              : "AI timeline assistant is not configured on this server.",
          },
          aiStoryboard: {
            id: "aiStoryboard",
            label: "AI Script & Storyboard Planner",
            connected: geminiReady && db.connected && jwtReady,
            provider:
              geminiReady && db.connected && jwtReady
                ? "AI Storyboard Ready (Sign-In Required)"
                : "Not Configured",
            endpoint: "POST /api/ai/storyboard",
            summary:
              geminiReady && db.connected && jwtReady
                ? "Authenticated script and storyboard planning is available after sign-in."
                : "Requires server AI and persistent account configuration.",
          },
          videoGeneration: {
            id: "videoGeneration",
            label: "Paid Text-to-Video Generation",
            connected: videoGenReady,
            provider: videoGenReady ? "External Provider Enabled" : "Disabled (Free Mode)",
            endpoint: "POST /api/ai/generate-video",
            summary: videoGenReady
              ? "External video generation adapter is configured."
              : "Paid generative video synthesis is disabled; use storyboard composition and local rendering.",
          },
          renderWorker: {
            id: "renderWorker",
            label: "Video Processing & Export Service",
            connected: renderConnected,
            provider: renderConnected ? "Media Processor Ready" : "Unavailable",
            endpoint: "POST /api/video/export-mp4",
            summary: renderConnected
              ? "Media processing, thumbnails, trimming, and MP4 export are available."
              : "Media processing service is currently unavailable on this server.",
          },
          localSubtitles: {
            id: "localSubtitles",
            label: "Speech-to-Subtitles Transcription",
            connected: subtitlesConnected,
            provider: subtitlesConnected ? "Speech Transcription Ready" : "Unavailable",
            endpoint: "POST /api/video/subtitles",
            summary: subtitlesConnected
              ? "Offline speech-to-subtitle transcription is available."
              : "Audio speech-to-subtitle transcription is currently unavailable.",
          },
          jobQueue: {
            id: "jobQueue",
            label: "Background Job Queue (Optional)",
            connected: queueStatus.connected,
            provider: queueStatus.connected ? "Async Queue Ready" : "Direct Processing Mode",
            endpoint: "GET /api/video/jobs",
            summary: queueStatus.connected
              ? "Asynchronous background job queueing is active."
              : "Direct synchronous processing mode is active.",
          },
          authProvider: {
            id: "authProvider",
            label: "Account Authentication",
            connected: db.connected && jwtReady,
            provider: db.connected && jwtReady ? "Account Sign-In Ready" : "Unavailable",
            endpoint: "POST /api/auth/login",
            summary:
              db.connected && jwtReady
                ? "HTTP-only session cookie authentication is active."
                : "Account authentication is not configured in this runtime.",
          },
          stockMedia: {
            id: "stockMedia",
            label: "Free Stock Media Provider",
            connected: stockStatus.enabled,
            provider: stockStatus.enabled ? "Stock Media Ready" : "Not Configured",
            endpoint: "POST /api/stock-media/search",
            summary: stockStatus.enabled
              ? "Server-proxied stock photo and video search is available for signed-in users."
              : "Optional stock media search is not configured.",
          },
          tts: {
            id: "tts",
            label: "Local Text-to-Speech (Voiceover)",
            connected: ttsConnected,
            provider: !ttsStatus.enabled
              ? "Disabled"
              : ttsStatus.available
                ? "Voiceover Ready"
                : "Unavailable",
            endpoint: "POST /api/tts/generate",
            summary: !ttsStatus.enabled
              ? "Voiceover synthesis is disabled on this server."
              : ttsStatus.available
                ? "Offline text-to-speech voiceover generation is available."
                : "Offline voiceover synthesis is currently unavailable.",
          },
          storyboardCaptions: {
            id: "storyboardCaptions",
            label: "Storyboard Captions",
            connected: captionsConnected,
            provider: !captionsStatus.enabled
              ? "Disabled"
              : captionsStatus.audioTranscriptionAvailable
                ? "Script & Audio Captions Ready"
                : captionsStatus.scriptModeAvailable
                  ? "Script Captions Ready"
                  : "Unavailable",
            endpoint: "POST /api/captions/from-audio",
            summary: !captionsStatus.enabled
              ? "Storyboard caption generation is disabled."
              : captionsStatus.audioTranscriptionAvailable
                ? "Script timing and audio transcription captions are available."
                : "Script-timed captions are ready; audio transcription requires the media processor.",
          },
        },
        checkedAt: new Date().toISOString(),
      });
      return;
    }

    res.json({
      accessScope: "authenticated",
      integrations: {
        database: {
          id: "database",
          label: "MongoDB & Mongoose",
          connected: db.connected,
          provider: db.connected ? "MongoDB (Connected via Mongoose)" : "MongoDB (Unconfigured)",
          endpoint: "/api/projects",
          summary: db.connected
            ? "Connected to MongoDB for persistent projects, timelines, media metadata, and job tracking."
            : "Database connection is inactive in this runtime. Projects and timelines remain in browser local storage.",
        },
        objectStorage: {
          id: "objectStorage",
          label: "Media Object Storage",
          connected: false,
          provider: "Local Browser IndexedDB (₹0 Free Mode)",
          endpoint: "/api/media",
          summary:
            "Media Blobs persist locally in your browser's IndexedDB across refreshes/restarts while stable asset IDs and metadata sync to MongoDB (no paid cloud bucket required).",
        },
        aiAssistant: {
          id: "aiAssistant",
          label: "Editorial AI Assistant",
          connected: geminiReady,
          provider: geminiReady
            ? `Gemini (${cfg.geminiModel}) via @google/genai`
            : "Server LLM Endpoint (Unconfigured)",
          endpoint: "POST /api/ai/assistant",
          summary: geminiReady
            ? `Connected to Gemini (${cfg.geminiModel}) on the Node.js server with Zod-validated timeline editing operations.`
            : "Server AI key is not configured to translate natural-language editing instructions.",
        },
        aiStoryboard: {
          id: "aiStoryboard",
          label: "AI Script & Storyboard Planner",
          connected: geminiReady && db.connected && jwtReady,
          provider: geminiReady
            ? `Gemini (${cfg.geminiModel}) Structured JSON (@google/genai)`
            : "AI Storyboard (Unconfigured)",
          endpoint: "POST /api/ai/storyboard",
          summary:
            geminiReady && db.connected && jwtReady
              ? `Connected to Gemini (${cfg.geminiModel}) and MongoDB for authenticated script and scene-by-scene storyboard planning.`
              : "Requires server AI, database connectivity, and session signing configuration.",
        },
        videoGeneration: {
          id: "videoGeneration",
          label: "Paid Text-to-Video Generation",
          connected: videoGenReady,
          provider: videoGenReady
            ? "External Provider Configured"
            : "Disabled (Use AI Storyboard + FFmpeg Composition)",
          endpoint: "POST /api/ai/generate-video",
          summary: videoGenReady
            ? "External generative video provider adapter is configured."
            : "Paid generative video synthesis is disabled in ₹0 local mode. Use AI Script & Storyboard planning instead.",
        },
        renderWorker: {
          id: "renderWorker",
          label: "Local Python FFmpeg/FFprobe Service",
          connected: renderConnected,
          provider: !processorHealth.configured
            ? "Unavailable (Not Configured)"
            : processorHealth.reachable && processorHealth.ffprobeAvailable
              ? "FastAPI + FFmpeg/FFprobe (Active)"
              : "Unavailable (Processor Offline)",
          endpoint: "POST /api/video/export-mp4",
          summary: !processorHealth.configured
            ? "Local video processor endpoint is not configured on the server."
            : processorHealth.reachable && processorHealth.ffprobeAvailable
              ? "Local Python FastAPI service is active for synchronous metadata, thumbnails, trimming, aspect-ratio conversion, clip merging, and MP4 export."
              : "Video processor is configured, but currently unreachable.",
        },
        localSubtitles: {
          id: "localSubtitles",
          label: "Local Subtitles (faster-whisper)",
          connected: subtitlesConnected,
          provider: subtitlesConnected
            ? "faster-whisper CPU (Active)"
            : "Unavailable (Processor Offline)",
          endpoint: "POST /api/video/subtitles",
          summary: subtitlesConnected
            ? "Local faster-whisper speech-to-subtitle transcription is active on CPU at ₹0 cost."
            : "Runs locally via faster-whisper inside the Python media service (no paid transcription API required).",
        },
        jobQueue: {
          id: "jobQueue",
          label: "Redis & BullMQ Queue (Optional)",
          connected: queueStatus.connected,
          provider: queueStatus.connected
            ? "Redis + BullMQ Worker (Active)"
            : "Optional (Sync Processing Active Without Redis)",
          endpoint: "GET /api/video/jobs",
          summary: queueStatus.connected
            ? "Connected to Redis for asynchronous background video processing."
            : "Redis is optional. Basic synchronous metadata and short-video FFmpeg operations run without Redis.",
        },
        authProvider: {
          id: "authProvider",
          label: "JWT HTTP-Only Cookie Auth",
          connected: db.connected && jwtReady,
          provider:
            db.connected && jwtReady
              ? "Mongoose Users + JWT Cookies (Active)"
              : "JWT + Mongoose Auth (Inactive)",
          endpoint: "POST /api/auth/login",
          summary:
            db.connected && jwtReady
              ? "User registration, bcrypt password hashing, and HTTP-only JWT cookie authentication are active."
              : "Authentication becomes active once database connectivity and session signing are configured.",
        },
        stockMedia: {
          id: "stockMedia",
          label: "Free Stock Media Provider",
          connected: stockStatus.enabled,
          provider: stockStatus.enabled
            ? "Pexels Free Stock API (Active Proxy)"
            : stockStatus.provider === "pexels"
              ? "Pexels (Unconfigured)"
              : "Optional (Disabled)",
          endpoint: "POST /api/stock-media/search",
          summary: sanitizeIntegrationText(
            stockStatus.message,
            stockStatus.enabled
              ? "Stock media search proxy is active."
              : "Optional stock media search is not configured."
          ),
        },
        tts: {
          id: "tts",
          label: "Local Text-to-Speech (Voiceover)",
          connected: ttsConnected,
          provider: !ttsStatus.enabled
            ? "Disabled"
            : ttsStatus.available
              ? `Local Offline TTS (${ttsStatus.activeProvider || "active"})`
              : "Optional (Install eSpeak NG or Piper TTS)",
          endpoint: "POST /api/tts/generate",
          summary: sanitizeIntegrationText(
            ttsStatus.message,
            ttsConnected
              ? "Local offline voiceover synthesis is active."
              : "Local offline voiceover synthesis is unavailable."
          ),
        },
        storyboardCaptions: {
          id: "storyboardCaptions",
          label: "Storyboard Captions (Script + faster-whisper)",
          connected: captionsConnected,
          provider: !captionsStatus.enabled
            ? "Disabled"
            : captionsStatus.audioTranscriptionAvailable
              ? `Script Timing + faster-whisper (${captionsStatus.model || "cached"})`
              : captionsStatus.localModelReady === false && captionsStatus.fasterWhisperInstalled
                ? "Script Timing Ready (Whisper Model Not Cached Locally)"
                : "Script Timing Ready (Audio Transcription Requires Local video-processor)",
          endpoint: "POST /api/captions/from-audio",
          summary: sanitizeIntegrationText(
            captionsStatus.message,
            captionsConnected
              ? "Storyboard captioning is active."
              : "Storyboard captioning is unavailable."
          ),
        },
      },
      checkedAt: new Date().toISOString(),
    });
  }
);

apiRouter.use("/auth", authRouter);
apiRouter.use("/projects", projectRouter);
apiRouter.use("/media", mediaRouter);
apiRouter.use("/ai", aiRouter);
apiRouter.use("/exports", exportRouter);
apiRouter.use("/video", videoProcessingRouter);
apiRouter.use("/stock-media", stockMediaRouter);
apiRouter.use("/tts", ttsRouter);
apiRouter.use("/captions", captionsRouter);
