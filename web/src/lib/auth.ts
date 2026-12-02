import crypto from "node:crypto";
import { cookies } from "next/headers";
import { getStorageMode } from "./config";
import { hashToken, signPayload, verifySignedPayload } from "./crypto";
import {
  findDeviceByTokenHash,
  getUserById,
  upsertUser,
} from "./db";
import type { StorageMode, UserAccount } from "./types";

export const SESSION_COOKIE_NAME = "savelater_session";
export const OAUTH_STATE_COOKIE_NAME = "savelater_oauth_state";

export const DEMO_ACCOUNTS = [
  {
    id: "demo-alex",
    email: "alex.demo@mindspace.local",
    name: "Alex (Demo)",
  },
  {
    id: "demo-sam",
    email: "sam.demo@mindspace.local",
    name: "Sam (Demo)",
  },
] as const;

interface SessionPayload {
  userId: string;
  mode: StorageMode;
  exp: number;
}

export function createSessionCookieValue(userId: string, mode: StorageMode): string {
  const payload: SessionPayload = {
    userId,
    mode,
    exp: Date.now() + 1000 * 60 * 60 * 24 * 30, // 30 days
  };
  return signPayload(payload);
}

export function parseSessionCookieValue(value: string | undefined): SessionPayload | null {
  if (!value) return null;
  const payload = verifySignedPayload<SessionPayload>(value);
  if (!payload) return null;
  if (!payload.userId || typeof payload.exp !== "number") return null;
  if (Date.now() > payload.exp) return null;
  return payload;
}

function parseCookieHeader(header: string | null, name: string): string | undefined {
  if (!header) return undefined;
  const parts = header.split(";");
  for (const part of parts) {
    const idx = part.indexOf("=");
    if (idx === -1) continue;
    const k = part.slice(0, idx).trim();
    if (k === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

export async function getAuthenticatedUser(req?: Request): Promise<{
  user: UserAccount;
  authVia: "cookie" | "bearer";
  deviceId?: string;
} | null> {
  // 1. Check Bearer token (Android / mobile / API)
  const authHeader = req?.headers.get("authorization");
  if (authHeader && authHeader.toLowerCase().startsWith("bearer ")) {
    const rawToken = authHeader.slice(7).trim();
    if (rawToken) {
      const device = findDeviceByTokenHash(hashToken(rawToken));
      if (device) {
        const user = getUserById(device.userId);
        if (user) {
          return { user, authVia: "bearer", deviceId: device.id };
        }
      }
    }
    return null;
  }

  // 2. Check signed httpOnly session cookie
  let cookieVal: string | undefined;
  if (req) {
    cookieVal = parseCookieHeader(req.headers.get("cookie"), SESSION_COOKIE_NAME);
  } else {
    const cookieStore = await cookies();
    cookieVal = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  }

  const session = parseSessionCookieValue(cookieVal);
  if (!session) return null;

  const user = getUserById(session.userId);
  if (!user) return null;

  // Ensure session mode matches active server mode
  const activeMode = getStorageMode();
  if (activeMode === "google" && user.mode !== "google") {
    return null;
  }

  return { user, authVia: "cookie" };
}

export function ensureDemoUser(demoId: string): UserAccount | null {
  const found = DEMO_ACCOUNTS.find((a) => a.id === demoId);
  if (!found) return null;
  return upsertUser({
    id: found.id,
    email: found.email,
    name: found.name,
    avatarUrl: null,
    mode: "demo",
  });
}

export function generateRandomToken(bytes = 32): string {
  return crypto.randomBytes(bytes).toString("base64url");
}

export function generatePairingCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  const bytes = crypto.randomBytes(8);
  let out = "";
  for (let i = 0; i < 8; i++) {
    out += alphabet[bytes[i] % alphabet.length];
  }
  return `${out.slice(0, 4)}-${out.slice(4)}`;
}

export function verifyPkceS256(verifier: string, challenge: string): boolean {
  const computed = crypto
    .createHash("sha256")
    .update(verifier)
    .digest("base64url");
  return computed === challenge;
}
