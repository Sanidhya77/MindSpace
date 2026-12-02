import { NextResponse } from "next/server";
import { generatePairingCode, getAuthenticatedUser } from "@/lib/auth";
import { getAppUrl } from "@/lib/config";
import { createPairingCode } from "@/lib/db";
import { logInfo } from "@/lib/logger";

export async function POST(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let deviceName = "Android Device";
  let codeChallenge: string | null = null;
  try {
    const body = (await req.json()) as {
      deviceName?: string;
      codeChallenge?: string;
    };
    if (body?.deviceName?.trim()) {
      deviceName = body.deviceName.trim().slice(0, 60);
    }
    if (body?.codeChallenge?.trim()) {
      codeChallenge = body.codeChallenge.trim();
    }
  } catch {
    // optional body
  }

  const code = generatePairingCode();
  const expiresAt = Date.now() + 1000 * 60 * 10; // 10 minutes
  createPairingCode({
    code,
    userId: auth.user.id,
    codeChallenge,
    deviceName,
    expiresAt,
  });

  logInfo("mobile.pair_code_created", { userId: auth.user.id });

  const origin = new URL(req.url).origin;
  return NextResponse.json({
    code,
    expiresAt,
    serverUrl: getAppUrl(origin),
  });
}
