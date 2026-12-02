import { NextResponse } from "next/server";
import { analyzeSavedItem, getAiProvider } from "@/lib/ai";
import { getAuthenticatedUser } from "@/lib/auth";
import { getStorageMode } from "@/lib/config";
import { retryCaptureSync } from "@/lib/storage";

export async function POST(
  req: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { id } = await context.params;
  const allowSimulation =
    getStorageMode() === "demo" || process.env.NODE_ENV !== "production";
  const simHeader = req.headers.get("x-simulate-failure")?.trim().toLowerCase();
  const simulateFailure =
    allowSimulation && (simHeader === "drive" || simHeader === "sheet")
      ? simHeader
      : null;

  const result = await retryCaptureSync(auth.user, id, simulateFailure);
  if (!result) {
    return NextResponse.json({ error: "Not found" }, { status: 404 });
  }

  if (result.error) {
    return NextResponse.json(
      { error: result.error, item: result.item, recoverable: true },
      { status: 502 }
    );
  }

  if (
    auth.user.aiOptIn &&
    getAiProvider().isConfigured() &&
    result.item.status === "saved" &&
    result.item.aiStatus !== "completed"
  ) {
    void analyzeSavedItem(auth.user, result.item.id);
  }

  return NextResponse.json({
    item: result.item,
    deduplicated: result.deduplicated,
  });
}
