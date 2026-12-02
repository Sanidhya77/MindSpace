import { NextResponse } from "next/server";
import { analyzeSavedItem, getAiProvider } from "@/lib/ai";
import { getAuthenticatedUser } from "@/lib/auth";
import { getStorageMode } from "@/lib/config";
import { listItems } from "@/lib/db";
import { saveCapture } from "@/lib/storage";
import type { CreateCaptureInput, ItemStatus, ItemType } from "@/lib/types";

function parseTags(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw
      .map((t) => String(t).trim().toLowerCase())
      .filter(Boolean);
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (!trimmed) return [];
    if (trimmed.startsWith("[")) {
      try {
        const parsed = JSON.parse(trimmed);
        if (Array.isArray(parsed)) {
          return parsed
            .map((t) => String(t).trim().toLowerCase())
            .filter(Boolean);
        }
      } catch {
        // fall through to comma split
      }
    }
    return trimmed
      .split(",")
      .map((t) => t.trim().toLowerCase())
      .filter(Boolean);
  }
  return [];
}

function getSimulateFailure(req: Request): "drive" | "sheet" | null {
  const allowSimulation =
    getStorageMode() === "demo" || process.env.NODE_ENV !== "production";
  if (!allowSimulation) return null;
  const val = req.headers.get("x-simulate-failure")?.trim().toLowerCase();
  if (val === "drive" || val === "sheet") return val;
  return null;
}

export async function GET(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(req.url);
  const q = url.searchParams.get("q") || undefined;
  const typeParam = url.searchParams.get("type") || "all";
  const statusParam = url.searchParams.get("status") || "all";

  const items = listItems(auth.user.id, {
    q,
    type: (["image", "link", "text", "all"].includes(typeParam)
      ? typeParam
      : "all") as ItemType | "all",
    status: (["queued", "partial_drive_only", "failed", "saved", "all"].includes(
      statusParam
    )
      ? statusParam
      : "all") as ItemStatus | "all",
  });

  return NextResponse.json({ items });
}

export async function POST(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const contentType = req.headers.get("content-type") || "";
  const simulateFailure = getSimulateFailure(req);
  const url = new URL(req.url);
  const syncAi = url.searchParams.get("syncAi") === "true";

  let input: CreateCaptureInput = { simulateFailure };

  try {
    if (contentType.includes("multipart/form-data")) {
      const form = await req.formData();
      const file = form.get("file");
      let fileBuffer: Buffer | undefined;
      let fileName: string | undefined;
      let mimeType: string | undefined;

      if (file && file instanceof Blob && file.size > 0) {
        fileBuffer = Buffer.from(await file.arrayBuffer());
        fileName = "name" in file && typeof file.name === "string" ? file.name : "capture.png";
        mimeType = file.type || "image/png";
      }

      input = {
        id: form.get("id")?.toString() || undefined,
        type: (form.get("type")?.toString() as ItemType | undefined) || undefined,
        title: form.get("title")?.toString() || undefined,
        sourceUrl: form.get("sourceUrl")?.toString() || undefined,
        userNote: form.get("userNote")?.toString() ?? undefined,
        rawText: form.get("rawText")?.toString() ?? undefined,
        tags: parseTags(form.get("tags")?.toString() || ""),
        sourceApp: form.get("sourceApp")?.toString() || undefined,
        captureTime: form.get("captureTime")?.toString() || undefined,
        fileBuffer,
        fileName,
        mimeType,
        simulateFailure,
      };
    } else {
      const body = (await req.json()) as Record<string, unknown>;
      input = {
        id: typeof body.id === "string" ? body.id : undefined,
        type:
          typeof body.type === "string"
            ? (body.type as ItemType)
            : undefined,
        title: typeof body.title === "string" ? body.title : undefined,
        sourceUrl:
          typeof body.sourceUrl === "string" ? body.sourceUrl : undefined,
        userNote:
          typeof body.userNote === "string" ? body.userNote : undefined,
        rawText: typeof body.rawText === "string" ? body.rawText : undefined,
        tags: parseTags(body.tags),
        sourceApp:
          typeof body.sourceApp === "string" ? body.sourceApp : undefined,
        captureTime:
          typeof body.captureTime === "string" ? body.captureTime : undefined,
        simulateFailure,
      };
    }
  } catch {
    return NextResponse.json(
      { error: "Malformed capture payload." },
      { status: 400 }
    );
  }

  const hasContent = Boolean(
    (input.fileBuffer && input.fileBuffer.length > 0) ||
      input.sourceUrl?.trim() ||
      input.rawText?.trim() ||
      input.userNote?.trim() ||
      input.title?.trim()
  );

  if (!hasContent) {
    return NextResponse.json(
      { error: "Capture must include an image, link, text, or note." },
      { status: 400 }
    );
  }

  const result = await saveCapture(auth.user, input);

  if (result.error) {
    return NextResponse.json(
      {
        error: result.error,
        item: result.item,
        recoverable: true,
      },
      { status: 502 }
    );
  }

  let finalItem = result.item;
  if (
    auth.user.aiOptIn &&
    getAiProvider().isConfigured() &&
    !result.deduplicated &&
    finalItem.status === "saved"
  ) {
    if (syncAi) {
      finalItem = (await analyzeSavedItem(auth.user, finalItem.id)) || finalItem;
    } else {
      void analyzeSavedItem(auth.user, finalItem.id);
    }
  }

  return NextResponse.json(
    {
      item: finalItem,
      deduplicated: result.deduplicated,
    },
    { status: result.deduplicated ? 200 : 201 }
  );
}
