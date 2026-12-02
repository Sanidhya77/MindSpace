import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import {
  createSessionCookieValue,
  OAUTH_STATE_COOKIE_NAME,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getAppUrl, isGoogleConfigured } from "@/lib/config";
import { verifySignedPayload } from "@/lib/crypto";
import { saveOAuthTokens, upsertUser } from "@/lib/db";
import { logError, logInfo } from "@/lib/logger";

interface OAuthStateCookie {
  state: string;
  next: string;
  exp: number;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const appUrl = getAppUrl(url.origin);

  if (!isGoogleConfigured()) {
    return NextResponse.redirect(`${appUrl}/?authError=google_not_configured`);
  }

  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  if (error || !code || !state) {
    return NextResponse.redirect(
      `${appUrl}/?authError=${encodeURIComponent(error || "missing_code")}`
    );
  }

  const cookieStore = await cookies();
  const stateCookie = cookieStore.get(OAUTH_STATE_COOKIE_NAME)?.value;
  const parsedState = stateCookie
    ? verifySignedPayload<OAuthStateCookie>(stateCookie)
    : null;

  if (
    !parsedState ||
    parsedState.state !== state ||
    Date.now() > parsedState.exp
  ) {
    return NextResponse.redirect(`${appUrl}/?authError=invalid_state`);
  }

  try {
    const redirectUri = `${appUrl}/api/auth/google/callback`;
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: process.env.GOOGLE_CLIENT_ID!.trim(),
        client_secret: process.env.GOOGLE_CLIENT_SECRET!.trim(),
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });

    if (!tokenRes.ok) {
      throw new Error(`Token exchange failed (${tokenRes.status})`);
    }

    const tokenJson = (await tokenRes.json()) as {
      access_token: string;
      refresh_token?: string;
      expires_in: number;
      scope?: string;
    };

    const userInfoRes = await fetch(
      "https://www.googleapis.com/oauth2/v3/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      }
    );

    if (!userInfoRes.ok) {
      throw new Error(`Userinfo fetch failed (${userInfoRes.status})`);
    }

    const profile = (await userInfoRes.json()) as {
      sub: string;
      email: string;
      name?: string;
      picture?: string;
    };

    const userId = `google:${profile.sub}`;
    const user = upsertUser({
      id: userId,
      email: profile.email,
      name: profile.name || profile.email,
      avatarUrl: profile.picture || null,
      mode: "google",
    });

    saveOAuthTokens(user.id, {
      accessToken: tokenJson.access_token,
      refreshToken: tokenJson.refresh_token ?? null,
      expiresAt: Date.now() + (tokenJson.expires_in || 3600) * 1000,
      scope: tokenJson.scope ?? null,
    });

    logInfo("auth.google.signed_in", { userId: user.id });

    const safeNext =
      parsedState.next?.startsWith("/") && !parsedState.next.startsWith("//")
        ? parsedState.next
        : "/";

    const res = NextResponse.redirect(`${appUrl}${safeNext}`);
    res.cookies.set(OAUTH_STATE_COOKIE_NAME, "", {
      httpOnly: true,
      sameSite: "lax",
      path: "/",
      maxAge: 0,
    });
    res.cookies.set(
      SESSION_COOKIE_NAME,
      createSessionCookieValue(user.id, "google"),
      {
        httpOnly: true,
        sameSite: "lax",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      }
    );
    return res;
  } catch (err) {
    logError("auth.google.callback_failed", err);
    return NextResponse.redirect(`${appUrl}/?authError=oauth_exchange_failed`);
  }
}
