import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import fsp from "node:fs/promises";
import http from "node:http";
import net from "node:net";
import path from "node:path";
import cookieParser from "cookie-parser";
import express from "express";
import {
  getEnvConfig,
  parseTrustProxySetting,
  validateStartupEnv,
} from "../server/config/env.ts";
import {
  getAuthCookieOptions,
  isHttpsRequest,
  setAuthCookie,
} from "../server/middleware/auth.middleware.ts";
import { createRateLimiter } from "../server/middleware/rateLimit.middleware.ts";
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  isOriginAllowedForRequest,
  isProxyTrustedForRequest,
  securityHeadersMiddleware,
} from "../server/middleware/security.middleware.ts";

async function findFreePort(): Promise<number> {
  return await new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on("error", reject);
    srv.listen(0, "127.0.0.1", () => {
      const addr = srv.address();
      if (!addr || typeof addr !== "object") {
        srv.close(() => reject(new Error("Failed to acquire ephemeral port")));
        return;
      }
      const { port } = addr;
      srv.close(() => resolve(port));
    });
  });
}

async function startTempApp(
  trustProxy: boolean | number | string | string[]
): Promise<{ server: http.Server; baseUrl: string }> {
  const app = express();
  app.set("trust proxy", trustProxy);
  app.use(securityHeadersMiddleware);
  app.use(corsAllowlistMiddleware);
  app.use(express.json());
  app.use(cookieParser());
  app.use("/api", csrfProtectionMiddleware);

  const limiter = createRateLimiter({
    name: "test-trust-proxy",
    windowMs: 60_000,
    maxRequests: 2,
  });

  app.get("/api/test/inspect", (req, res) => {
    res.json({
      ip: req.ip,
      secure: req.secure,
      proxyTrusted: isProxyTrustedForRequest(req),
      httpsDetected: isHttpsRequest(req),
    });
  });

  app.post("/api/test/cookie", limiter, (req, res) => {
    setAuthCookie(res, "dummy.jwt.token", req);
    res.json({
      ok: true,
      ip: req.ip,
      cookieOptions: getAuthCookieOptions(req),
    });
  });

  const server = http.createServer(app);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const addr = server.address();
  assert.ok(addr && typeof addr === "object");
  return { server, baseUrl: `http://127.0.0.1:${addr.port}` };
}

function getSetCookies(res: Response): string[] {
  const anyHeaders = res.headers as Headers & { getSetCookie?: () => string[] };
  if (typeof anyHeaders.getSetCookie === "function") {
    return anyHeaders.getSetCookie();
  }
  const single = res.headers.get("set-cookie");
  return single ? [single] : [];
}

async function runTests() {
  console.log("Running Phase 6.2.2 startup & TRUST_PROXY verification...");

  // 1. Package script uses cross-platform Node launcher (no POSIX-only inline NODE_ENV=)
  const pkgRaw = await fsp.readFile(path.resolve("package.json"), "utf8");
  const pkg = JSON.parse(pkgRaw) as { scripts: Record<string, string> };
  assert.equal(pkg.scripts.start, "node scripts/start-prod.mjs");
  assert.equal(pkg.scripts.dev, "tsx server.ts");

  // 2. TRUST_PROXY parser and startup validator
  assert.deepEqual(parseTrustProxySetting(undefined), { value: false, valid: true });
  assert.deepEqual(parseTrustProxySetting(""), { value: false, valid: true });
  assert.deepEqual(parseTrustProxySetting("false"), { value: false, valid: true });
  assert.deepEqual(parseTrustProxySetting("0"), { value: false, valid: true });
  assert.deepEqual(parseTrustProxySetting("1"), { value: 1, valid: true });
  assert.deepEqual(parseTrustProxySetting("2"), { value: 2, valid: true });
  assert.deepEqual(parseTrustProxySetting("loopback"), { value: "loopback", valid: true });
  assert.deepEqual(parseTrustProxySetting("loopback, 10.0.0.0/8"), {
    value: ["loopback", "10.0.0.0/8"],
    valid: true,
  });
  assert.deepEqual(parseTrustProxySetting("true"), {
    value: 1,
    valid: true,
    usedBooleanTrue: true,
  });
  assert.equal(parseTrustProxySetting("*").valid, false);
  assert.equal(parseTrustProxySetting("99").valid, false);
  assert.equal(parseTrustProxySetting("10.0.0.1/99").valid, false);

  const validEnvCheck = validateStartupEnv({
    NODE_ENV: "production",
    JWT_SECRET: "strong-production-jwt-secret-1234",
    TRUST_PROXY: "loopback",
  });
  assert.equal(validEnvCheck.ok, true);
  assert.equal(validEnvCheck.errors.length, 0);

  const legacyTrueCheck = validateStartupEnv({
    NODE_ENV: "production",
    JWT_SECRET: "strong-production-jwt-secret-1234",
    TRUST_PROXY: "true",
  });
  assert.equal(legacyTrueCheck.ok, true);
  assert.ok(legacyTrueCheck.warnings.some((w) => w.includes("TRUST_PROXY=true")));

  const badEnvCheck = validateStartupEnv({
    NODE_ENV: "production",
    JWT_SECRET: "strong-production-jwt-secret-1234",
    TRUST_PROXY: "arbitrary-untrusted-string",
  });
  assert.equal(badEnvCheck.ok, false);
  assert.ok(badEnvCheck.errors.some((e) => e.includes("TRUST_PROXY")));
  console.log("[PASS] 1. TRUST_PROXY config parsing & validation");

  // 3. Direct HTTP with TRUST_PROXY=false rejects spoofed X-Forwarded-* headers
  const prevNodeEnv = process.env.NODE_ENV;
  const prevCors = process.env.CORS_ALLOWED_ORIGINS;
  process.env.NODE_ENV = "production";
  process.env.CORS_ALLOWED_ORIGINS = "";

  const direct = await startTempApp(getEnvConfig({ TRUST_PROXY: "false" }).trustProxy);
  try {
    const inspectSpoof = await fetch(`${direct.baseUrl}/api/test/inspect`, {
      headers: {
        "X-Forwarded-Proto": "https",
        "X-Forwarded-For": "203.0.113.77",
      },
    });
    assert.equal(inspectSpoof.status, 200);
    assert.equal(inspectSpoof.headers.get("strict-transport-security"), null);
    const inspectBody = (await inspectSpoof.json()) as {
      ip: string;
      secure: boolean;
      proxyTrusted: boolean;
      httpsDetected: boolean;
    };
    assert.equal(inspectBody.proxyTrusted, false);
    assert.equal(inspectBody.secure, false);
    assert.equal(inspectBody.httpsDetected, false);
    assert.notEqual(inspectBody.ip, "203.0.113.77");

    // X-Forwarded-Host must NOT allow CORS/CSRF bypass when TRUST_PROXY=false
    const csrfBypassAttempt = await fetch(`${direct.baseUrl}/api/test/cookie`, {
      method: "POST",
      headers: {
        Origin: "https://attacker.example",
        "X-Forwarded-Host": "attacker.example",
      },
    });
    assert.equal(csrfBypassAttempt.status, 403);

    // Rate limiter must NOT be bypassed by changing X-Forwarded-For when TRUST_PROXY=false
    const r1 = await fetch(`${direct.baseUrl}/api/test/cookie`, {
      method: "POST",
      headers: { Origin: direct.baseUrl, "X-Forwarded-For": "198.51.100.1" },
    });
    assert.equal(r1.status, 200);
    const cookieLine = getSetCookies(r1)[0] || "";
    assert.match(cookieLine, /SameSite=Lax/i);
    assert.doesNotMatch(cookieLine, /;\s*Secure/i);

    const r2 = await fetch(`${direct.baseUrl}/api/test/cookie`, {
      method: "POST",
      headers: { Origin: direct.baseUrl, "X-Forwarded-For": "198.51.100.2" },
    });
    assert.equal(r2.status, 200);

    const r3 = await fetch(`${direct.baseUrl}/api/test/cookie`, {
      method: "POST",
      headers: { Origin: direct.baseUrl, "X-Forwarded-For": "198.51.100.3" },
    });
    assert.equal(r3.status, 429);
    console.log("[PASS] 2. TRUST_PROXY=false blocks X-Forwarded-Proto/Host/For spoofing");
  } finally {
    await new Promise<void>((resolve) => direct.server.close(() => resolve()));
  }

  // 4. TRUST_PROXY=loopback honors forwarded headers from 127.0.0.1 and rejects untrusted CIDR
  process.env.CORS_ALLOWED_ORIGINS = "https://studio.example.com";
  const loopbackProxy = await startTempApp(getEnvConfig({ TRUST_PROXY: "loopback" }).trustProxy);
  try {
    const resHttps = await fetch(`${loopbackProxy.baseUrl}/api/test/cookie`, {
      method: "POST",
      headers: {
        Origin: "https://studio.example.com",
        "X-Forwarded-Proto": "https",
        "X-Forwarded-For": "198.51.100.44",
      },
    });
    assert.equal(resHttps.status, 200);
    assert.match(resHttps.headers.get("strict-transport-security") || "", /max-age=/i);
    const cookieLine = getSetCookies(resHttps)[0] || "";
    assert.match(cookieLine, /SameSite=None/i);
    assert.match(cookieLine, /;\s*Secure/i);
    assert.match(cookieLine, /Partitioned/i);
    const body = (await resHttps.json()) as { ip: string };
    assert.equal(body.ip, "198.51.100.44");
  } finally {
    await new Promise<void>((resolve) => loopbackProxy.server.close(() => resolve()));
  }

  const nonLoopbackProxy = await startTempApp(getEnvConfig({ TRUST_PROXY: "10.0.0.0/8" }).trustProxy);
  try {
    const inspectNonTrusted = await fetch(`${nonLoopbackProxy.baseUrl}/api/test/inspect`, {
      headers: {
        "X-Forwarded-Proto": "https",
        "X-Forwarded-For": "198.51.100.99",
      },
    });
    assert.equal(inspectNonTrusted.status, 200);
    const body = (await inspectNonTrusted.json()) as {
      proxyTrusted: boolean;
      secure: boolean;
      httpsDetected: boolean;
      ip: string;
    };
    assert.equal(body.proxyTrusted, false);
    assert.equal(body.secure, false);
    assert.equal(body.httpsDetected, false);
    assert.notEqual(body.ip, "198.51.100.99");
    console.log("[PASS] 3. TRUST_PROXY=loopback & CIDR isolation verified");
  } finally {
    await new Promise<void>((resolve) => nonLoopbackProxy.server.close(() => resolve()));
    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevCors === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = prevCors;
  }

  // 5. Synthetic request without req.app fails closed on X-Forwarded-Host
  assert.equal(
    isOriginAllowedForRequest("https://spoofed.example", {
      headers: { host: "localhost:3000", "x-forwarded-host": "spoofed.example" },
      protocol: "http",
      secure: false,
    }),
    false
  );

  // 6. Real child process execution of scripts/start-prod.mjs (production boot + /api/health)
  const testPort = await findFreePort();
  const child = spawn(process.execPath, [path.resolve("scripts/start-prod.mjs")], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      NODE_ENV: "development", // Launcher must override to production before server.ts runs
      PORT: String(testPort),
      MONGODB_URI: "",
      JWT_SECRET: "verify-phase622-prod-jwt-secret-32chars",
      TRUST_PROXY: "false",
      CORS_ALLOWED_ORIGINS: `http://127.0.0.1:${testPort}`,
    },
    stdio: ["ignore", "pipe", "pipe"],
  });

  let stdout = "";
  let stderr = "";
  child.stdout?.on("data", (chunk) => {
    stdout += chunk.toString();
  });
  child.stderr?.on("data", (chunk) => {
    stderr += chunk.toString();
  });

  try {
    const deadline = Date.now() + 15_000;
    let liveOk = false;
    while (Date.now() < deadline) {
      if (child.exitCode !== null) {
        throw new Error(
          `start-prod.mjs exited prematurely (${child.exitCode}): stdout=${stdout} stderr=${stderr}`
        );
      }
      try {
        const res = await fetch(`http://127.0.0.1:${testPort}/api/health/live`);
        if (res.status === 200) {
          liveOk = true;
          break;
        }
      } catch {
        // Server still booting
      }
      await new Promise((r) => setTimeout(r, 200));
    }
    assert.equal(liveOk, true, `Server did not become live in time. stderr=${stderr}`);

    // Verify dist/index.html is served (confirming NODE_ENV=production static branch ran)
    const htmlRes = await fetch(`http://127.0.0.1:${testPort}/`);
    assert.equal(htmlRes.status, 200);
    const htmlText = await htmlRes.text();
    assert.match(htmlText, /<!doctype html>/i);

    child.kill("SIGTERM");
    const exitCode = await new Promise<number | null>((resolve) => {
      const timer = setTimeout(() => {
        child.kill("SIGKILL");
        resolve(null);
      }, 6000);
      child.once("exit", (code) => {
        clearTimeout(timer);
        resolve(code);
      });
    });
    assert.equal(exitCode, 0, `Expected clean exit 0, got ${exitCode}. stderr=${stderr}`);
    console.log("[PASS] 4. scripts/start-prod.mjs boots production server cleanly & handles SIGTERM");
  } finally {
    if (child.exitCode === null) {
      child.kill("SIGKILL");
    }
  }
}

runTests().catch((err) => {
  console.error("Phase 6.2.2 verification failed:", err);
  process.exit(1);
});
