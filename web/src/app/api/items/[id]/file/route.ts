import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { getItemById } from "@/lib/db";
import { loadOriginalFileBytes } from "@/lib/storage";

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

  try {
    const file = await loadOriginalFileBytes(auth.user, item);
    if (!file) {
      return NextResponse.json(
        { error: "No binary file stored for this item" },
        { status: 404 }
      );
    }

    return new NextResponse(new Uint8Array(file.buffer), {
      status: 200,
      headers: {
        "Content-Type": file.mimeType,
        "Cache-Control": "private, max-age=60",
      },
    });
  } catch {
    return NextResponse.json(
      { error: "Unable to load original file" },
      { status: 502 }
    );
  }
}
