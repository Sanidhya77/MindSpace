import { NextResponse } from "next/server";
import {
  createSessionCookieValue,
  DEMO_ACCOUNTS,
  ensureDemoUser,
  SESSION_COOKIE_NAME,
} from "@/lib/auth";
import { getStorageMode } from "@/lib/config";
import { seedDemoUserIfEmpty } from "@/lib/sample-data";

export async function POST(req: Request) {
  if (getStorageMode() !== "demo") {
    return NextResponse.json(
      { error: "Demo mode is disabled when Google OAuth is active." },
      { status: 403 }
    );
  }

  let accountId: string = DEMO_ACCOUNTS[0].id;
  try {
    const body = (await req.json()) as { accountId?: string };
    if (body?.accountId) {
      accountId = body.accountId;
    }
  } catch {
    // default account
  }

  const user = ensureDemoUser(accountId);
  if (!user) {
    return NextResponse.json({ error: "Unknown demo account." }, { status: 400 });
  }

  seedDemoUserIfEmpty(user.id);

  const cookieValue = createSessionCookieValue(user.id, "demo");
  const res = NextResponse.json({ user });
  res.cookies.set(SESSION_COOKIE_NAME, cookieValue, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
