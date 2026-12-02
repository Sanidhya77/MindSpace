import crypto from "node:crypto";
import { NextResponse } from "next/server";
import { generateRandomToken, verifyPkceS256 } from "@/lib/auth";
import { getAppUrl } from "@/lib/config";
import { hashToken } from "@/lib/crypto";
import {
  consumePairingCode,
  createDeviceToken,
  getUserById,
} from "@/lib/db";
import { logInfo } from "@/lib/logger";

export async function POST(req: Request) {
  let body: {
    code?: string;
    codeVerifier?: string;
    deviceName?: string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON body" }, { status: 400 });
  }

  const normalizedCode = (body.code || "").trim().toUpperCase();
  if (!normalizedCode) {
    return NextResponse.json(
      { error: "Pairing code is required." },
      { status: 400 }
    );
  }

  const consumed = consumePairingCode(normalizedCode);
  if (!consumed) {
    return NextResponse.json(
      { error: "Invalid, expired, or already used pairing code." },
      { status: 401 }
    );
  }

  if (consumed.codeChallenge) {
    if (
      !body.codeVerifier ||
      !verifyPkceS256(body.codeVerifier, consumed.codeChallenge)
    ) {
      return NextResponse.json(
        { error: "PKCE verification failed." },
        { status: 401 }
      );
    }
  }

  const user = getUserById(consumed.userId);
  if (!user) {
    return NextResponse.json({ error: "Account not found." }, { status: 404 });
  }

  const rawToken = `sl_${generateRandomToken(32)}`;
  const deviceId = crypto.randomUUID();
  const deviceName =
    body.deviceName?.trim().slice(0, 60) || consumed.deviceName;

  createDeviceToken({
    id: deviceId,
    tokenHash: hashToken(rawToken),
    userId: user.id,
    deviceName,
  });

  logInfo("mobile.device_paired", { userId: user.id, deviceId });

  const origin = new URL(req.url).origin;
  return NextResponse.json({
    token: rawToken,
    deviceId,
    deviceName,
    serverUrl: getAppUrl(origin),
    user: {
      id: user.id,
      email: user.email,
      name: user.name,
      mode: user.mode,
    },
  });
}
