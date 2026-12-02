import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getPublicConfigInfo } from "@/lib/config";
import { updateUserSettings } from "@/lib/db";

export async function GET(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  return NextResponse.json({
    user: auth.user,
    config: getPublicConfigInfo(),
  });
}

export async function PATCH(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  let body: { aiOptIn?: boolean };
  try {
    body = (await req.json()) as { aiOptIn?: boolean };
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  if (typeof body.aiOptIn !== "boolean") {
    return NextResponse.json(
      { error: "aiOptIn must be a boolean" },
      { status: 400 }
    );
  }

  const updated = updateUserSettings(auth.user.id, {
    aiOptIn: body.aiOptIn,
  });

  return NextResponse.json({
    user: updated,
    config: getPublicConfigInfo(),
  });
}
