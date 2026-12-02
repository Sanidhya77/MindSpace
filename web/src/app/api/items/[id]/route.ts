import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { deleteItem, getItemById, upsertItem } from "@/lib/db";
import { syncMetadataToIndex } from "@/lib/storage";
import { deleteDemoFile } from "@/lib/storage/demo";

export async function GET(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const { id } = await context.params;
  const item = getItemById(auth.user.id, id);
  if (!item) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }
  return NextResponse.json({ item });
}

export async function PATCH(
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

  let body: {
    title?: string;
    userNote?: string;
    sourceUrl?: string;
    rawText?: string;
    tags?: string[] | string;
  };
  try {
    body = (await req.json()) as typeof body;
  } catch {
    return NextResponse.json({ error: "Invalid JSON" }, { status: 400 });
  }

  let nextTags = existing.tags;
  if (Array.isArray(body.tags)) {
    nextTags = Array.from(
      new Set(
        body.tags.map((t) => String(t).trim().toLowerCase()).filter(Boolean)
      )
    );
  } else if (typeof body.tags === "string") {
    nextTags = Array.from(
      new Set(
        body.tags
          .split(",")
          .map((t) => t.trim().toLowerCase())
          .filter(Boolean)
      )
    );
  }

  let updated = upsertItem({
    ...existing,
    title:
      typeof body.title === "string" ? body.title.trim() : existing.title,
    userNote:
      typeof body.userNote === "string" ? body.userNote : existing.userNote,
    sourceUrl:
      typeof body.sourceUrl === "string"
        ? body.sourceUrl.trim()
        : existing.sourceUrl,
    rawText:
      typeof body.rawText === "string" ? body.rawText : existing.rawText,
    tags: nextTags,
    updatedAt: new Date().toISOString(),
  });

  updated = await syncMetadataToIndex(auth.user, updated);
  return NextResponse.json({ item: updated });
}

export async function DELETE(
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

  if (existing.localFileName) {
    deleteDemoFile(auth.user.id, existing.localFileName);
  }
  deleteItem(auth.user.id, id);
  return NextResponse.json({ ok: true });
}
