import { NextResponse } from "next/server";
import { generateRandomToken, OAUTH_STATE_COOKIE_NAME } from "@/lib/auth";
import { getAppUrl, getStorageMode, isGoogleConfigured } from "@/lib/config";
import { signPayload } from "@/lib/crypto";

export async function GET(req: Request) {
  if (!isGoogleConfigured() || getStorageMode() !== "google") {
    return NextResponse.json(
      {
        error:
          "Google OAuth is not configured on this server. Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET and set SAVELATER_DEMO_MODE=false.",
      },
      { status: 400 }
    );
  }

  const url = new URL(req.url);
  const nextParam = url.searchParams.get("next") || "/";
  const safeNext =
    nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/";

  const appUrl = getAppUrl(url.origin);
  const redirectUri = `${appUrl}/api/auth/google/callback`;
  const state = generateRandomToken(24);

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", process.env.GOOGLE_CLIENT_ID!.trim());
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set(
    "scope",
    "openid email profile https://www.googleapis.com/auth/drive.file"
  );
  authUrl.searchParams.set("access_type", "offline");
  authUrl.searchParams.set("prompt", "consent");
  authUrl.searchParams.set("state", state);

  const signedState = signPayload({
    state,
    next: safeNext,
    exp: Date.now() + 1000 * 60 * 10,
  });

  const res = NextResponse.redirect(authUrl.toString());
  res.cookies.set(OAUTH_STATE_COOKIE_NAME, signedState, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 600,
  });
  return res;
}
