import { NextResponse } from "next/server";
import { analyzeSavedItem } from "@/lib/ai";
import { getAuthenticatedUser } from "@/lib/auth";
import { getItemById } from "@/lib/db";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const existing = getItemById(auth.user.id, id);
  if (!existing) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (!auth.user.aiOptIn) {
    return NextResponse.json(
      { error: "AI organization is turned off. Opt in via Settings first." },
      { status: 403 }
    );
  }

  const updated = await analyzeSavedItem(auth.user, id);
  return NextResponse.json({ item: updated });
}
