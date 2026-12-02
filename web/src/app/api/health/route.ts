import { NextResponse } from "next/server";
import { getPublicConfigInfo } from "@/lib/config";

export async function GET() {
  return NextResponse.json({
    ok: true,
    ...getPublicConfigInfo(),
  });
}
