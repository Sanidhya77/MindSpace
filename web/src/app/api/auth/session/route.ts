import { NextResponse } from "next/server";
import {
  DEMO_ACCOUNTS,
  getAuthenticatedUser,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getPublicConfigInfo } from "@/lib/config";

export async function GET(req: Request) {
  const auth = await getAuthenticatedUser(req);
  const config = getPublicConfigInfo();

  if (!auth) {
    return NextResponse.json({
      authenticated: false,
      user: null,
      config,
      demoAccounts: config.storageMode === "demo" ? DEMO_ACCOUNTS : [],
    });
  }

  return NextResponse.json({
    authenticated: true,
    user: auth.user,
    config,
    demoAccounts: config.storageMode === "demo" ? DEMO_ACCOUNTS : [],
  });
}

export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return res;
}
