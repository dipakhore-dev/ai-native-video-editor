import assert from "node:assert/strict";
import fsp from "node:fs/promises";
import http from "node:http";
import bcrypt from "bcryptjs";
import cookieParser from "cookie-parser";
import express from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import React from "react";
import { renderToString } from "react-dom/server";
import { apiRouter } from "../server/routes/index.ts";
import {
  corsAllowlistMiddleware,
  csrfProtectionMiddleware,
  sanitizeRequestInputMiddleware,
  sanitizedErrorHandler,
  securityHeadersMiddleware,
} from "../server/middleware/security.middleware.ts";
import { UserModel } from "../server/models/User.ts";
import { ProjectModel } from "../server/models/Project.ts";
import { StudioProvider, getPathForRoute, parseRouteFromLocation } from "../src/context/StudioContext.tsx";
import { AiGeneratorPage } from "../src/pages/AiGeneratorPage.tsx";
import { AuthPage } from "../src/pages/AuthPage.tsx";
import { LandingPage } from "../src/pages/LandingPage.tsx";
import { SettingsPage } from "../src/pages/SettingsPage.tsx";
import type { AppRoute } from "../src/types/studio.ts";

interface StoredUser {
  _id: mongoose.Types.ObjectId;
  fullName: string;
  email: string;
  passwordHash: string;
  avatarUrl: string;
  workspaceName: string;
  defaultFps: 24 | 30 | 60;
  defaultResolution: "720p" | "1080p" | "4K";
  createdAt: Date;
  updatedAt: Date;
}

interface StoredProject {
  _id: mongoose.Types.ObjectId;
  userId: mongoose.Types.ObjectId;
  name: string;
  description: string;
  aspectRatio: "16:9" | "9:16" | "1:1";
  resolution: "720p" | "1080p" | "4K";
  fps: 24 | 30 | 60;
  tracks: unknown[];
  clips: unknown[];
  subtitles: unknown[];
  createdAt: Date;
  updatedAt: Date;
}

async function startTempServer(
  app: express.Express
): Promise<{ server: http.Server; baseUrl: string }> {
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

function extractCookiePair(setCookies: string[], cookieName: string): {
  pair: string;
  rawLine: string;
} {
  const line = setCookies.find((c) => c.startsWith(`${cookieName}=`));
  assert.ok(line, `Expected Set-Cookie for ${cookieName}, got: ${JSON.stringify(setCookies)}`);
  const pair = line.split(";")[0];
  return { pair, rawLine: line };
}

async function runWithMockedMongo(
  fn: (ctx: {
    baseUrl: string;
    userStore: Map<string, StoredUser>;
    projectStore: Map<string, StoredProject>;
  }) => Promise<void>
) {
  const prevNodeEnv = process.env.NODE_ENV;
  const prevJwtSecret = process.env.JWT_SECRET;
  const prevJwtExpires = process.env.JWT_EXPIRES_IN;
  const prevMongoUri = process.env.MONGODB_URI;
  const prevCors = process.env.CORS_ALLOWED_ORIGINS;

  process.env.JWT_SECRET = "test-auth-persistence-jwt-secret-32chars";
  process.env.JWT_EXPIRES_IN = "7d";
  process.env.MONGODB_URI = "mongodb://127.0.0.1:27017/verify_auth_persistence";
  process.env.CORS_ALLOWED_ORIGINS = "https://studio.example.com";

  const connObj = mongoose.connection as unknown as { readyState: number };
  const prevReadyState = connObj.readyState;
  connObj.readyState = 1;

  const userStore = new Map<string, StoredUser>();
  const projectStore = new Map<string, StoredProject>();

  const origUserFindOne = UserModel.findOne;
  const origUserCreate = UserModel.create;
  const origUserFindById = UserModel.findById;
  const origUserFindByIdAndUpdate = UserModel.findByIdAndUpdate;

  const origProjCreate = ProjectModel.create;
  const origProjFind = ProjectModel.find;
  const origProjFindOne = ProjectModel.findOne;
  const origProjFindOneAndUpdate = ProjectModel.findOneAndUpdate;
  const origProjFindOneAndDelete = ProjectModel.findOneAndDelete;

  UserModel.findOne = ((query: { email?: string }) => {
    const email = String(query?.email || "").toLowerCase();
    const match = Array.from(userStore.values()).find((u) => u.email === email) ?? null;
    const makeResult = (includeHash: boolean) => {
      if (!match) return null;
      if (includeHash) return match;
      const { passwordHash: _pw, ...safe } = match;
      return safe;
    };
    const promise = Promise.resolve(makeResult(false)) as Promise<unknown> & {
      select: (fields: string) => Promise<unknown>;
    };
    promise.select = (fields: string) => Promise.resolve(makeResult(fields.includes("+passwordHash")));
    return promise;
  }) as unknown as typeof UserModel.findOne;

  UserModel.create = (async (doc: Record<string, unknown>) => {
    const email = String(doc.email).toLowerCase();
    if (Array.from(userStore.values()).some((u) => u.email === email)) {
      throw Object.assign(new Error("Duplicate email"), { code: 11000 });
    }
    const id = new mongoose.Types.ObjectId();
    const now = new Date();
    const user: StoredUser = {
      _id: id,
      fullName: String(doc.fullName),
      email,
      passwordHash: String(doc.passwordHash),
      avatarUrl: String(doc.avatarUrl || ""),
      workspaceName: String(doc.workspaceName || "Personal Studio"),
      defaultFps: (doc.defaultFps as 24 | 30 | 60) || 24,
      defaultResolution: (doc.defaultResolution as "720p" | "1080p" | "4K") || "1080p",
      createdAt: now,
      updatedAt: now,
    };
    userStore.set(id.toString(), user);
    return user;
  }) as unknown as typeof UserModel.create;

  UserModel.findById = (async (id: unknown) => {
    return userStore.get(String(id)) ?? null;
  }) as unknown as typeof UserModel.findById;

  UserModel.findByIdAndUpdate = (async (
    id: unknown,
    update: { $set?: Partial<StoredUser> }
  ) => {
    const existing = userStore.get(String(id));
    if (!existing) return null;
    const next: StoredUser = {
      ...existing,
      ...(update?.$set ?? {}),
      updatedAt: new Date(),
    };
    userStore.set(String(id), next);
    return next;
  }) as unknown as typeof UserModel.findByIdAndUpdate;

  ProjectModel.create = (async (doc: Record<string, unknown>) => {
    const id = new mongoose.Types.ObjectId();
    const now = new Date();
    const proj: StoredProject = {
      _id: id,
      userId: new mongoose.Types.ObjectId(String(doc.userId)),
      name: String(doc.name || "Untitled"),
      description: String(doc.description || ""),
      aspectRatio: (doc.aspectRatio as "16:9" | "9:16" | "1:1") || "16:9",
      resolution: (doc.resolution as "720p" | "1080p" | "4K") || "1080p",
      fps: (doc.fps as 24 | 30 | 60) || 24,
      tracks: (doc.tracks as unknown[]) || [],
      clips: (doc.clips as unknown[]) || [],
      subtitles: (doc.subtitles as unknown[]) || [],
      createdAt: now,
      updatedAt: now,
    };
    projectStore.set(id.toString(), proj);
    return proj;
  }) as unknown as typeof ProjectModel.create;

  ProjectModel.find = ((filter: { userId?: unknown }) => {
    const uid = String(filter?.userId || "");
    const list = Array.from(projectStore.values()).filter((p) => p.userId.toString() === uid);
    return {
      sort: () => ({
        limit: async (n: number) => list.slice(0, n),
      }),
    };
  }) as unknown as typeof ProjectModel.find;

  ProjectModel.findOne = (async (filter: { _id?: unknown; userId?: unknown }) => {
    const found = projectStore.get(String(filter?._id || ""));
    if (!found || found.userId.toString() !== String(filter?.userId || "")) return null;
    return found;
  }) as unknown as typeof ProjectModel.findOne;

  ProjectModel.findOneAndUpdate = (async (
    filter: { _id?: unknown; userId?: unknown },
    update: { $set?: Record<string, unknown> }
  ) => {
    const found = projectStore.get(String(filter?._id || ""));
    if (!found || found.userId.toString() !== String(filter?.userId || "")) return null;
    const updated = {
      ...found,
      ...(update?.$set ?? {}),
      updatedAt: new Date(),
    };
    projectStore.set(found._id.toString(), updated);
    return updated;
  }) as unknown as typeof ProjectModel.findOneAndUpdate;

  ProjectModel.findOneAndDelete = (async (filter: { _id?: unknown; userId?: unknown }) => {
    const found = projectStore.get(String(filter?._id || ""));
    if (!found || found.userId.toString() !== String(filter?.userId || "")) return null;
    projectStore.delete(found._id.toString());
    return found;
  }) as unknown as typeof ProjectModel.findOneAndDelete;

  const app = express();
  app.set("trust proxy", 1);
  app.use(securityHeadersMiddleware);
  app.use(corsAllowlistMiddleware);
  app.use(express.json({ limit: "2mb" }));
  app.use(cookieParser());
  app.use("/api", sanitizeRequestInputMiddleware);
  app.use("/api", csrfProtectionMiddleware);
  app.use("/api", apiRouter);
  app.use(sanitizedErrorHandler);

  const { server, baseUrl } = await startTempServer(app);
  try {
    await fn({ baseUrl, userStore, projectStore });
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    connObj.readyState = prevReadyState;
    UserModel.findOne = origUserFindOne;
    UserModel.create = origUserCreate;
    UserModel.findById = origUserFindById;
    UserModel.findByIdAndUpdate = origUserFindByIdAndUpdate;
    ProjectModel.create = origProjCreate;
    ProjectModel.find = origProjFind;
    ProjectModel.findOne = origProjFindOne;
    ProjectModel.findOneAndUpdate = origProjFindOneAndUpdate;
    ProjectModel.findOneAndDelete = origProjFindOneAndDelete;

    if (prevNodeEnv === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = prevNodeEnv;
    if (prevJwtSecret === undefined) delete process.env.JWT_SECRET;
    else process.env.JWT_SECRET = prevJwtSecret;
    if (prevJwtExpires === undefined) delete process.env.JWT_EXPIRES_IN;
    else process.env.JWT_EXPIRES_IN = prevJwtExpires;
    if (prevMongoUri === undefined) delete process.env.MONGODB_URI;
    else process.env.MONGODB_URI = prevMongoUri;
    if (prevCors === undefined) delete process.env.CORS_ALLOWED_ORIGINS;
    else process.env.CORS_ALLOWED_ORIGINS = prevCors;
  }
}

async function runTests() {
  console.log("Running Authentication Persistence & Session Restoration verification suite...");

  await runWithMockedMongo(async ({ baseUrl, userStore }) => {
    // 1. Register -> Login -> Refresh (/api/auth/me) on local HTTP (even with NODE_ENV=production)
    process.env.NODE_ENV = "production";
    const regRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: baseUrl,
      },
      body: JSON.stringify({
        fullName: "Elena Vance",
        email: "elena@example.com",
        password: "StrongPassword123",
      }),
    });
    assert.equal(regRes.status, 201);
    assert.match(regRes.headers.get("cache-control") || "", /no-store/i);
    assert.equal(regRes.headers.get("access-control-allow-credentials"), "true");

    const regCookies = getSetCookies(regRes);
    const { pair: httpCookiePair, rawLine: httpRawCookie } = extractCookiePair(
      regCookies,
      "ai_studio_token"
    );
    assert.match(httpRawCookie, /HttpOnly/i);
    assert.match(httpRawCookie, /Path=\//i);
    assert.match(httpRawCookie, /SameSite=Lax/i);
    assert.doesNotMatch(httpRawCookie, /;\s*Secure/i, "Plain HTTP localhost must not force Secure cookie");
    assert.doesNotMatch(httpRawCookie, /Partitioned/i);
    assert.match(httpRawCookie, /Max-Age=604800/i, "Cookie must persist across browser restarts (7d)");
    assert.match(httpRawCookie, /Expires=/i);

    // Explicit login flow
    const loginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: baseUrl,
      },
      body: JSON.stringify({
        email: "elena@example.com",
        password: "StrongPassword123",
      }),
    });
    assert.equal(loginRes.status, 200);
    const { pair: loginHttpPair } = extractCookiePair(getSetCookies(loginRes), "ai_studio_token");
    const loginBody = (await loginRes.json()) as {
      status: string;
      user: { id: string; email: string; fullName: string };
    };
    assert.equal(loginBody.user.email, "elena@example.com");
    assert.equal("passwordHash" in loginBody.user, false);

    // Simulate page refresh calling GET /api/auth/me with browser cookie
    const meRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: loginHttpPair },
    });
    assert.equal(meRes.status, 200);
    assert.match(meRes.headers.get("cache-control") || "", /no-store/i);
    const meBody = (await meRes.json()) as { user: { id: string; fullName: string; email: string } };
    assert.equal(meBody.user.id, loginBody.user.id);
    assert.equal(meBody.user.fullName, "Elena Vance");

    // Profile update persists and reflects after another refresh (/api/auth/me)
    const patchProf = await fetch(`${baseUrl}/api/auth/profile`, {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        Origin: baseUrl,
        Cookie: loginHttpPair,
      },
      body: JSON.stringify({ workspaceName: "Elena Cinema Lab", defaultFps: 30 }),
    });
    assert.equal(patchProf.status, 200);

    const meAfterProfile = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: loginHttpPair },
    });
    assert.equal(meAfterProfile.status, 200);
    const meAfterJson = (await meAfterProfile.json()) as {
      user: { workspaceName: string; defaultFps: number };
    };
    assert.equal(meAfterJson.user.workspaceName, "Elena Cinema Lab");
    assert.equal(meAfterJson.user.defaultFps, 30);
    console.log("[PASS] 1. Local HTTP registration, login, Max-Age persistence, profile update & /api/auth/me refresh");

    // 2. HTTPS proxy / cross-site iframe cookie attributes (Secure; SameSite=None; Partitioned)
    process.env.JWT_EXPIRES_IN = "1h";
    const httpsLoginRes = await fetch(`${baseUrl}/api/auth/login`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: "https://studio.example.com",
        "X-Forwarded-Proto": "https",
      },
      body: JSON.stringify({
        email: "elena@example.com",
        password: "StrongPassword123",
      }),
    });
    assert.equal(httpsLoginRes.status, 200);
    const { pair: httpsCookiePair, rawLine: httpsRawCookie } = extractCookiePair(
      getSetCookies(httpsLoginRes),
      "ai_studio_token"
    );
    assert.match(httpsRawCookie, /HttpOnly/i);
    assert.match(httpsRawCookie, /Secure/i);
    assert.match(httpsRawCookie, /SameSite=None/i);
    assert.match(httpsRawCookie, /Partitioned/i);
    assert.match(httpsRawCookie, /Path=\//i);
    assert.match(httpsRawCookie, /Max-Age=3600/i);

    const httpsMeRes = await fetch(`${baseUrl}/api/auth/me`, {
      headers: {
        Cookie: httpsCookiePair,
        "X-Forwarded-Proto": "https",
        Origin: "https://studio.example.com",
      },
    });
    assert.equal(httpsMeRes.status, 200);
    assert.equal(httpsMeRes.headers.get("access-control-allow-credentials"), "true");
    process.env.JWT_EXPIRES_IN = "7d";
    console.log("[PASS] 2. HTTPS / iframe proxy cookies emit HttpOnly; Secure; SameSite=None; Partitioned");

    // 3. Protected routes + cross-user ownership isolation
    const userAId = loginBody.user.id;
    const createProjRes = await fetch(`${baseUrl}/api/projects`, {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Origin: baseUrl,
        Cookie: httpCookiePair,
      },
      body: JSON.stringify({
        name: "Persisted Studio Sequence",
        aspectRatio: "16:9",
        resolution: "1080p",
        fps: 24,
        tracks: [{ id: "track_v1", name: "V1", type: "video", muted: false, locked: false }],
        clips: [],
      }),
    });
    assert.equal(createProjRes.status, 201);
    const createdProjJson = (await createProjRes.json()) as { project: { _id: string } };
    const projectAId = createdProjJson.project._id;

    // Register User B
    const regBRes = await fetch(`${baseUrl}/api/auth/register`, {
      method: "POST",
      headers: { "Content-Type": "application/json", Origin: baseUrl },
      body: JSON.stringify({
        fullName: "Marcus Cole",
        email: "marcus@example.com",
        password: "AnotherStrongPassword99",
      }),
    });
    assert.equal(regBRes.status, 201);
    const { pair: cookieB } = extractCookiePair(getSetCookies(regBRes), "ai_studio_token");

    // User A sees own project after refresh
    const listA = await fetch(`${baseUrl}/api/projects`, { headers: { Cookie: loginHttpPair } });
    assert.equal(listA.status, 200);
    const listAJson = (await listA.json()) as { projects: Array<{ _id: string }> };
    assert.equal(listAJson.projects.some((p) => String(p._id) === projectAId), true);

    // User B cannot see, fetch, modify, or delete User A's project
    const listB = await fetch(`${baseUrl}/api/projects`, { headers: { Cookie: cookieB } });
    assert.equal(listB.status, 200);
    const listBJson = (await listB.json()) as { projects: unknown[] };
    assert.equal(listBJson.projects.length, 0);

    const getB = await fetch(`${baseUrl}/api/projects/${projectAId}`, {
      headers: { Cookie: cookieB },
    });
    assert.equal(getB.status, 404);

    const patchB = await fetch(`${baseUrl}/api/projects/${projectAId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json", Origin: baseUrl, Cookie: cookieB },
      body: JSON.stringify({ name: "Hijacked" }),
    });
    assert.equal(patchB.status, 404);

    const delB = await fetch(`${baseUrl}/api/projects/${projectAId}`, {
      method: "DELETE",
      headers: { Origin: baseUrl, Cookie: cookieB },
    });
    assert.equal(delB.status, 404);
    console.log("[PASS] 3. Protected routes & strict per-user project ownership isolation");

    // 4. Logout clears cookie with matching attributes and blocks protected routes afterwards
    const logoutHttps = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: {
        Origin: "https://studio.example.com",
        "X-Forwarded-Proto": "https",
        Cookie: httpsCookiePair,
      },
    });
    assert.equal(logoutHttps.status, 200);
    assert.match(logoutHttps.headers.get("cache-control") || "", /no-store/i);
    const { rawLine: clearedHttpsLine, pair: clearedPair } = extractCookiePair(
      getSetCookies(logoutHttps),
      "ai_studio_token"
    );
    assert.match(clearedHttpsLine, /Expires=Thu, 01 Jan 1970/i);
    assert.match(clearedHttpsLine, /Partitioned/i);
    assert.match(clearedHttpsLine, /SameSite=None/i);
    assert.match(clearedHttpsLine, /Secure/i);

    const unauthMe = await fetch(`${baseUrl}/api/auth/me`, {
      headers: { Cookie: clearedPair },
    });
    assert.equal(unauthMe.status, 401);

    const unauthProjects = await fetch(`${baseUrl}/api/projects`);
    assert.equal(unauthProjects.status, 401);
    console.log("[PASS] 4. Logout clears cookie properly and subsequent protected requests return 401");

    // 5. Expired / invalid / tampered / deleted-user tokens rejected (401) & cookie cleared
    const secret = process.env.JWT_SECRET!;
    const expiredJwt = jwt.sign(
      { sub: userAId, email: "elena@example.com" },
      secret,
      { algorithm: "HS256", expiresIn: -10 }
    );
    const wrongSecretJwt = jwt.sign(
      { sub: userAId, email: "elena@example.com" },
      "completely-different-secret-key-32chars",
      { algorithm: "HS256" }
    );
    const algNoneJwt =
      Buffer.from(JSON.stringify({ alg: "none", typ: "JWT" })).toString("base64url") +
      "." +
      Buffer.from(JSON.stringify({ sub: userAId, email: "elena@example.com" })).toString("base64url") +
      ".";
    const nonObjectIdJwt = jwt.sign(
      { sub: "not-an-object-id", email: "elena@example.com" },
      secret,
      { algorithm: "HS256" }
    );
    const deletedUserJwt = jwt.sign(
      { sub: new mongoose.Types.ObjectId().toString(), email: "ghost@example.com" },
      secret,
      { algorithm: "HS256" }
    );

    for (const [label, badToken] of [
      ["expired JWT", expiredJwt],
      ["wrong-secret JWT", wrongSecretJwt],
      ["alg=none JWT", algNoneJwt],
      ["non-ObjectId sub JWT", nonObjectIdJwt],
      ["deleted user JWT", deletedUserJwt],
    ] as const) {
      const badRes = await fetch(`${baseUrl}/api/auth/me`, {
        headers: { Cookie: `ai_studio_token=${badToken}` },
      });
      assert.equal(badRes.status, 401, `Expected 401 for ${label}`);
      const { rawLine: clearedBad } = extractCookiePair(getSetCookies(badRes), "ai_studio_token");
      assert.match(clearedBad, /Expires=Thu, 01 Jan 1970/i, `Cookie must clear on ${label}`);
    }

    // Also verify UserModel stores salted bcrypt hash, not plaintext password
    const savedElena = userStore.get(userAId);
    assert.ok(savedElena);
    assert.notEqual(savedElena.passwordHash, "StrongPassword123");
    assert.equal(await bcrypt.compare("StrongPassword123", savedElena.passwordHash), true);
    console.log("[PASS] 5. Expired, tampered, alg=none, and orphaned tokens return 401 & clear cookie");

    // 6. CSRF / CORS protection preserved
    const evilCors = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { Origin: "https://evil.attacker.test", Cookie: loginHttpPair },
    });
    assert.equal(evilCors.status, 403);

    const crossSitePost = await fetch(`${baseUrl}/api/auth/logout`, {
      method: "POST",
      headers: { "Sec-Fetch-Site": "cross-site", Cookie: loginHttpPair },
    });
    assert.equal(crossSitePost.status, 403);
    console.log("[PASS] 6. CSRF and CORS allowlist protections intact");
  });

  // 7. Route persistence round-trip & client storage/credentials checks
  const expectedRoutes: Array<[AppRoute, string]> = [
    ["landing", "/"],
    ["dashboard", "/dashboard"],
    ["editor", "/editor"],
    ["generator", "/generator"],
    ["media", "/media"],
    ["projects", "/projects"],
    ["exports", "/exports"],
    ["auth", "/auth"],
    ["settings", "/settings"],
  ];
  for (const [route, path] of expectedRoutes) {
    assert.equal(getPathForRoute(route), path);
    assert.equal(parseRouteFromLocation(path), route);
    assert.equal(parseRouteFromLocation(`${path}/`), route);
  }
  assert.equal(parseRouteFromLocation("/unknown-route"), "landing");

  const apiSrc = await fsp.readFile("src/services/api.ts", "utf8");
  assert.ok(apiSrc.includes('credentials: "include"'));
  assert.ok(apiSrc.includes("xhr.withCredentials = true"));
  assert.ok(apiSrc.includes('cache: "no-store"'));
  assert.equal(/localStorage|sessionStorage/i.test(apiSrc), false, "API client must never store tokens in Web Storage");

  const ctxSrc = await fsp.readFile("src/context/StudioContext.tsx", "utf8");
  assert.ok(ctxSrc.includes("window.history.pushState"));
  assert.ok(ctxSrc.includes("popstate"));
  assert.ok(ctxSrc.includes("authLoading"));
  assert.ok(ctxSrc.includes("authEpochRef"));
  assert.equal(ctxSrc.includes('setRoute("editor")'), false, "Opening editor must use navigate(\"editor\") to keep URL in sync");

  for (const [label, Component] of [
    ["LandingPage", LandingPage],
    ["AuthPage", AuthPage],
    ["SettingsPage", SettingsPage],
    ["AiGeneratorPage", AiGeneratorPage],
  ] as const) {
    const html = renderToString(
      React.createElement(StudioProvider, null, React.createElement(Component))
    );
    assert.ok(html.length > 100, `${label} SSR output should render cleanly`);
  }
  console.log("[PASS] 7. Frontend URL route persistence, credentials, no-WebStorage tokens, & SSR UI checks");
  console.log("\nAll authentication persistence verification checks passed.");
}

runTests().catch((err) => {
  console.error("Auth persistence verification failed:", err);
  process.exit(1);
});
