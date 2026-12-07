import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import http from "node:http";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { UserModel } from "../server/models/User.ts";
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  sanitizedErrorHandler,
  sanitizeRequestInputMiddleware,
  securityHeadersMiddleware,
} from "../server/middleware/security.middleware.ts";
import { apiRouter, integrationsStatusRateLimiter } from "../server/routes/index.ts";

async function startTempServer(app: express.Express): Promise<{ server: http.Server; baseUrl: string }> {
  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

async function runTests() {
  console.log("Running Phase 6.2.3 deployment readiness & security hardening verification...");

  const envSnapshot = {
    MONGODB_URI: process.env.MONGODB_URI,
    JWT_SECRET: process.env.JWT_SECRET,
    GEMINI_API_KEY: process.env.GEMINI_API_KEY,
    GEMINI_MODEL: process.env.GEMINI_MODEL,
    VIDEO_PROCESSOR_URL: process.env.VIDEO_PROCESSOR_URL,
    VIDEO_PROCESSOR_API_KEY: process.env.VIDEO_PROCESSOR_API_KEY,
    PEXELS_API_KEY: process.env.PEXELS_API_KEY,
    STOCK_MEDIA_PROVIDER: process.env.STOCK_MEDIA_PROVIDER,
    RATE_LIMIT_INTEGRATIONS_MAX: process.env.RATE_LIMIT_INTEGRATIONS_MAX,
  };

  const connObj = mongoose.connection as unknown as { readyState: number };
  const prevReadyState = connObj.readyState;
  const origFindById = UserModel.findById;

  let healthCalls = 0;
  let ttsStatusCalls = 0;
  let captionsStatusCalls = 0;
  let mockProcPort = 0;

  const mockProcApp = express();
  mockProcApp.get("/health", (_req, res) => {
    healthCalls += 1;
    setTimeout(() => {
      res.json({
        status: "ok",
        ffmpeg_available: true,
        ffprobe_available: true,
        faster_whisper_available: true,
      });
    }, 25);
  });
  mockProcApp.get("/api/v1/tts/status", (_req, res) => {
    ttsStatusCalls += 1;
    res.json({
      enabled: true,
      available: true,
      configured_provider: "auto",
      active_provider: "espeak_ng",
      default_language: "en",
      supported_languages: ["en", "hi", "bn"],
      mp3_supported: true,
      max_text_chars: 1500,
      max_audio_mb: 25,
      providers: [],
      message: `Mock eSpeak NG active from C:\\secret\\bin\\espeak.exe at http://127.0.0.1:${mockProcPort}/internal`,
    });
  });
  mockProcApp.get("/api/v1/captions/status", (_req, res) => {
    captionsStatusCalls += 1;
    res.json({
      enabled: true,
      default_mode: "script",
      script_mode_available: true,
      audio_transcription_available: true,
      faster_whisper_installed: true,
      local_model_ready: true,
      local_files_only: true,
      model: "small",
      device: "cpu",
      compute_type: "int8",
      max_audio_mb: 20,
      max_duration_sec: 90,
      max_concurrent_jobs: 1,
      max_segments_per_scene: 100,
      max_batch_scenes: 12,
      supported_languages: ["en", "hi", "bn"],
      message: `Whisper ready at /app/.cache/huggingface using http://127.0.0.1:${mockProcPort}/captions`,
    });
  });

  const mockProc = await startTempServer(mockProcApp);
  mockProcPort = Number(new URL(mockProc.baseUrl).port);

  const userId = new mongoose.Types.ObjectId().toString();
  const jwtSecret = "phase623-jwt-secret-key-at-least-32-chars";
  const geminiSecretValue = "AIzaTestFakeGeminiSecretDoNotLeak12345";
  const pexelsSecretValue = "pexels-secret-token-do-not-leak-98765";
  const procApiKey = "processor-shared-secret-key-32-chars";

  process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/verify_phase623";
  process.env.JWT_SECRET = jwtSecret;
  process.env.GEMINI_API_KEY = geminiSecretValue;
  process.env.GEMINI_MODEL = "gemini-3.5-flash";
  process.env.VIDEO_PROCESSOR_URL = mockProc.baseUrl;
  process.env.VIDEO_PROCESSOR_API_KEY = procApiKey;
  process.env.STOCK_MEDIA_PROVIDER = "pexels";
  process.env.PEXELS_API_KEY = pexelsSecretValue;
  process.env.RATE_LIMIT_INTEGRATIONS_MAX = "20";
  connObj.readyState = 1;

  UserModel.findById = ((id: string) => {
    if (String(id) === userId) {
      return Promise.resolve({
        _id: new mongoose.Types.ObjectId(userId),
        fullName: "Phase 6.2.3 Tester",
        email: "tester623@example.com",
      });
    }
    return Promise.resolve(null);
  }) as unknown as typeof UserModel.findById;

  const app = express();
  app.use(securityHeadersMiddleware);
  app.use(corsAllowlistMiddleware);
  app.use(cookieParser());
  app.use(express.json({ limit: "2mb" }));
  app.use(sanitizeRequestInputMiddleware);
  app.use("/api", csrfProtectionMiddleware, apiRouter);
  app.use(sanitizedErrorHandler);

  const token = jwt.sign({ sub: userId, email: "tester623@example.com" }, jwtSecret, {
    expiresIn: "1h",
  });
  const cookieName = (process.env.AUTH_COOKIE_NAME || "ai_studio_token").trim() || "ai_studio_token";
  const cookie = `${cookieName}=${token}`;
  const { server, baseUrl } = await startTempServer(app);

  try {
    integrationsStatusRateLimiter.reset();

    // 1. Unauthenticated /api/integrations/status returns minimal sanitized capabilities without internal details/secrets
    const pubRes = await fetch(`${baseUrl}/api/integrations/status`);
    assert.equal(pubRes.status, 200);
    assert.match(pubRes.headers.get("cache-control") || "", /no-store/i);
    const pubText = await pubRes.text();
    const pubJson = JSON.parse(pubText) as {
      accessScope: string;
      integrations: Record<string, { id: string; connected: boolean; provider: string; summary: string }>;
      checkedAt: string;
    };

    assert.equal(pubJson.accessScope, "public");
    assert.equal(Object.keys(pubJson.integrations).length, 12);
    assert.equal(pubJson.integrations.aiAssistant.connected, true);
    assert.equal(pubJson.integrations.renderWorker.connected, true);
    assert.equal(pubJson.integrations.tts.connected, true);
    assert.equal(pubJson.integrations.storyboardCaptions.connected, true);

    // Must not expose secrets, internal hosts/ports, model IDs, engine names, or env variable names to public callers
    for (const forbidden of [
      geminiSecretValue,
      pexelsSecretValue,
      procApiKey,
      String(mockProcPort),
      "127.0.0.1",
      "gemini-3.5-flash",
      "faster-whisper",
      "espeak_ng",
      "Mongoose",
      "BullMQ",
      "Uvicorn",
      "GEMINI_API_KEY",
      "MONGODB_URI",
      "JWT_SECRET",
      "PEXELS_API_KEY",
      "VIDEO_PROCESSOR_URL",
      "C:\\secret",
      "/app/.cache",
    ]) {
      assert.equal(
        pubText.includes(forbidden),
        false,
        `Public /api/integrations/status must not expose "${forbidden}"`
      );
    }
    console.log("[PASS] 1. Unauthenticated /api/integrations/status returns minimal sanitized capabilities only");

    // 2. Authenticated /api/integrations/status returns rich sanitized diagnostics without leaking secrets/paths/ports
    const authRes = await fetch(`${baseUrl}/api/integrations/status`, {
      headers: { Cookie: cookie },
    });
    assert.equal(authRes.status, 200);
    const authText = await authRes.text();
    const authJson = JSON.parse(authText) as {
      accessScope: string;
      integrations: Record<string, { id: string; connected: boolean; provider: string; summary: string }>;
    };
    assert.equal(authJson.accessScope, "authenticated");
    assert.match(authJson.integrations.aiAssistant.provider, /Gemini \(gemini-3\.5-flash\)/);
    assert.match(authJson.integrations.tts.provider, /espeak_ng/);
    assert.match(authJson.integrations.storyboardCaptions.provider, /faster-whisper \(small\)/);

    for (const forbidden of [
      geminiSecretValue,
      pexelsSecretValue,
      procApiKey,
      String(mockProcPort),
      "127.0.0.1",
      "C:\\secret",
      "/app/.cache",
    ]) {
      assert.equal(
        authText.includes(forbidden),
        false,
        `Authenticated /api/integrations/status must redact "${forbidden}"`
      );
    }
    assert.ok(authJson.integrations.tts.summary.includes("[server-path]"));
    assert.ok(authJson.integrations.tts.summary.includes("[service-endpoint]"));
    console.log("[PASS] 2. Authenticated /api/integrations/status exposes operational status with full redaction");

    // 3. Coalescing concurrent requests prevents fan-out multiplication
    integrationsStatusRateLimiter.reset();
    healthCalls = 0;
    ttsStatusCalls = 0;
    captionsStatusCalls = 0;
    const burst = await Promise.all(
      Array.from({ length: 5 }, () => fetch(`${baseUrl}/api/integrations/status`))
    );
    assert.ok(burst.every((r) => r.status === 200));
    assert.equal(healthCalls, 1, "Concurrent requests should coalesce /health probe");
    assert.equal(ttsStatusCalls, 1, "Concurrent requests should coalesce /api/v1/tts/status probe");
    assert.equal(captionsStatusCalls, 1, "Concurrent requests should coalesce /api/v1/captions/status probe");
    console.log("[PASS] 3. Concurrent requests coalesce outbound Python probes cleanly");

    // 4. Per-client rate limiting enforces 429 + Retry-After cleanly
    integrationsStatusRateLimiter.reset();
    process.env.RATE_LIMIT_INTEGRATIONS_MAX = "2";
    const r1 = await fetch(`${baseUrl}/api/integrations/status`);
    assert.equal(r1.status, 200);
    assert.equal(r1.headers.get("x-ratelimit-limit"), "2");
    assert.equal(r1.headers.get("x-ratelimit-remaining"), "1");

    const r2 = await fetch(`${baseUrl}/api/integrations/status`);
    assert.equal(r2.status, 200);
    assert.equal(r2.headers.get("x-ratelimit-remaining"), "0");

    const r3 = await fetch(`${baseUrl}/api/integrations/status`);
    assert.equal(r3.status, 429);
    assert.ok(Number(r3.headers.get("retry-after") || "0") >= 1);
    const r3Json = (await r3.json()) as { error: string; retryAfterSeconds: number };
    assert.ok(r3Json.retryAfterSeconds >= 1);

    // Authenticated user has separate user-scoped rate-limit bucket
    const authBucketFirst = await fetch(`${baseUrl}/api/integrations/status`, {
      headers: { Cookie: cookie },
    });
    assert.equal(authBucketFirst.status, 200);
    console.log("[PASS] 4. Rate limiting on GET /api/integrations/status enforces 429 + Retry-After");

    // 5. Same-origin CSRF & CORS allowlist protection remain intact
    const csrfBlocked = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Cookie: cookie,
        "Sec-Fetch-Site": "cross-site",
      },
      body: JSON.stringify({ name: "Blocked" }),
    });
    assert.equal(csrfBlocked.status, 403);

    const corsBlocked = await fetch(`${baseUrl}/api/integrations/status`, {
      headers: { Origin: "https://untrusted.example.com" },
    });
    assert.equal(corsBlocked.status, 403);
    console.log("[PASS] 5. Same-origin CSRF and CORS allowlist protections remain strictly enforced");

    // 6. video-processor/Dockerfile parity checks
    const dockerfile = await fsp.readFile(path.resolve("video-processor/Dockerfile"), "utf8");
    for (const expected of [
      "FROM python:3.11-slim",
      "espeak-ng",
      "fontconfig",
      "fonts-noto-core",
      "fonts-dejavu-core",
      "HF_HOME=/app/.cache/huggingface",
      "WHISPER_LOCAL_FILES_ONLY=true",
      "ARG PRECACHE_WHISPER_MODEL",
      "USER appuser",
      "chmod 1777 /tmp/ai-studio-video-processor",
      "HEALTHCHECK",
      "--timeout-graceful-shutdown 15",
    ]) {
      assert.ok(dockerfile.includes(expected), `Dockerfile missing expected directive: ${expected}`);
    }
    console.log("[PASS] 6. video-processor/Dockerfile includes TTS, fonts, Whisper cache, non-root & healthcheck");
  } finally {
    integrationsStatusRateLimiter.reset();
    await new Promise<void>((resolve) => server.close(() => resolve()));
    await new Promise<void>((resolve) => mockProc.server.close(() => resolve()));
    UserModel.findById = origFindById;
    connObj.readyState = prevReadyState;
    for (const [key, val] of Object.entries(envSnapshot)) {
      if (val === undefined) {
        delete process.env[key];
      } else {
        process.env[key] = val;
      }
    }
  }
}

runTests().catch((err) => {
  console.error("Phase 6.2.3 verification failed:", err);
  process.exit(1);
});
