import { NextResponse } from "next/server";
import { getAuthenticatedUser } from "@/lib/auth";
import { listPairedDevices, revokePairedDevice } from "@/lib/db";

export async function GET(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const devices = listPairedDevices(auth.user.id);
  return NextResponse.json({ devices });
}

export async function DELETE(req: Request) {
  const auth = await getAuthenticatedUser(req);
  if (!auth) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const url = new URL(req.url);
  const id = url.searchParams.get("id");
  if (!id) {
    return NextResponse.json({ error: "Missing device id" }, { status: 400 });
  }
  const revoked = revokePairedDevice(auth.user.id, id);
  if (!revoked) {
    return NextResponse.json({ error: "Device not found" }, { status: 404 });
  }
  return NextResponse.json({ ok: true });
}
