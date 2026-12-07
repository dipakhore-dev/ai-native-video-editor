import type { CookieOptions, NextFunction, Request, Response } from "express";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import { getAuthCookieMaxAgeMs, getEnvConfig, isJwtConfigured } from "../config/env.ts";
import { isDatabaseConnected } from "../config/database.ts";
import { UserModel, type IUser } from "../models/User.ts";
import { isOriginAllowedForRequest, isProxyTrustedForRequest } from "./security.middleware.ts";

export interface AuthenticatedRequest extends Request {
  user?: IUser;
  userId?: string;
}

interface JwtPayload {
  sub: string;
  email: string;
}

export function isHttpsRequest(req?: Request): boolean {
  const { isProd, clientOrigin } = getEnvConfig();
  if (req) {
    if (req.secure) {
      return true;
    }
    if (isProxyTrustedForRequest(req)) {
      const forwardedProto = req.headers["x-forwarded-proto"];
      const protoValue = Array.isArray(forwardedProto) ? forwardedProto[0] : forwardedProto;
      if (protoValue?.split(",")[0]?.trim().toLowerCase() === "https") {
        return true;
      }
    }
    const originHeader = typeof req.headers.origin === "string" ? req.headers.origin : "";
    if (/^https:\/\//i.test(originHeader) && isOriginAllowedForRequest(originHeader, req)) {
      return true;
    }
    const refererHeader = typeof req.headers.referer === "string" ? req.headers.referer : "";
    if (/^https:\/\//i.test(refererHeader) && isOriginAllowedForRequest(refererHeader, req)) {
      return true;
    }
    return false;
  }
  return isProd || /^https:\/\//i.test(clientOrigin);
}

export function getAuthCookieOptions(req?: Request): CookieOptions {
  const isHttps = isHttpsRequest(req);
  return {
    httpOnly: true,
    sameSite: isHttps ? "none" : "lax",
    secure: isHttps,
    ...(isHttps ? { partitioned: true } : {}),
    path: "/",
  } as CookieOptions;
}

export function setAuthCookie(res: Response, token: string, req?: Request): void {
  const { authCookieName } = getEnvConfig();
  res.cookie(authCookieName, token, {
    ...getAuthCookieOptions(req),
    maxAge: getAuthCookieMaxAgeMs(),
  });
}

export function clearAuthCookie(res: Response, req?: Request): void {
  const { authCookieName } = getEnvConfig();
  res.clearCookie(authCookieName, getAuthCookieOptions(req));
}

function extractAuthTokenFromRequest(req: Request, cookieName: string): string | undefined {
  const fromParsed = req.cookies?.[cookieName];
  if (typeof fromParsed === "string" && fromParsed) {
    return fromParsed;
  }
  const rawCookieHeader = req.headers.cookie;
  if (typeof rawCookieHeader === "string" && rawCookieHeader.trim()) {
    for (const part of rawCookieHeader.split(";")) {
      const idx = part.indexOf("=");
      if (idx <= 0) continue;
      const key = part.slice(0, idx).trim();
      if (key !== cookieName) continue;
      const rawValue = part.slice(idx + 1).trim();
      if (!rawValue) continue;
      try {
        return decodeURIComponent(rawValue);
      } catch {
        return rawValue;
      }
    }
  }
  return undefined;
}

export async function requireAuth(
  req: AuthenticatedRequest,
  res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDatabaseConnected()) {
    res.status(503).json({
      status: "database_not_connected",
      error: "MongoDB is not connected in this runtime. Set MONGODB_URI to enable authenticated MERN routes.",
    });
    return;
  }

  if (!isJwtConfigured()) {
    res.status(500).json({
      error: "JWT_SECRET is not configured on the server.",
    });
    return;
  }

  const { authCookieName, jwtSecret } = getEnvConfig();
  const token = extractAuthTokenFromRequest(req, authCookieName);
  if (!token) {
    res.status(401).json({ error: "Authentication required. Please sign in." });
    return;
  }

  try {
    const decoded = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] }) as JwtPayload;
    if (!decoded?.sub || typeof decoded.sub !== "string" || !mongoose.Types.ObjectId.isValid(decoded.sub)) {
      clearAuthCookie(res, req);
      res.status(401).json({ error: "Invalid authentication session." });
      return;
    }

    const user = await UserModel.findById(decoded.sub);
    if (!user) {
      clearAuthCookie(res, req);
      res.status(401).json({ error: "Session user no longer exists." });
      return;
    }

    req.user = user;
    req.userId = user._id.toString();
    next();
  } catch {
    clearAuthCookie(res, req);
    res.status(401).json({ error: "Invalid or expired authentication cookie." });
  }
}

export async function optionalAuth(
  req: AuthenticatedRequest,
  _res: Response,
  next: NextFunction
): Promise<void> {
  if (!isDatabaseConnected() || !isJwtConfigured()) {
    next();
    return;
  }

  const { authCookieName, jwtSecret } = getEnvConfig();
  const token = extractAuthTokenFromRequest(req, authCookieName);
  if (!token) {
    next();
    return;
  }

  try {
    const decoded = jwt.verify(token, jwtSecret, { algorithms: ["HS256"] }) as JwtPayload;
    if (decoded?.sub && typeof decoded.sub === "string" && mongoose.Types.ObjectId.isValid(decoded.sub)) {
      const user = await UserModel.findById(decoded.sub);
      if (user) {
        req.user = user;
        req.userId = user._id.toString();
      }
    }
  } catch {
    // Ignore invalid optional cookie
  }
  next();
}
