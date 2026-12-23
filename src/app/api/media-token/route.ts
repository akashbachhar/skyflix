import { NextResponse } from "next/server";
import { driveEnabled } from "@/lib/catalog";
import { getMediaToken } from "@/lib/google/auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * A short-lived, read-only Google token so the browser can stream video straight
 * from Google Drive instead of through this server. Behind the site's login
 * (see proxy.ts) when that is on.
 */
export async function GET() {
  if (!driveEnabled()) return NextResponse.json({ error: "Drive is not set up." }, { status: 404 });
  try {
    const t = await getMediaToken();
    return NextResponse.json({ token: t.value, expiresAt: t.expiresAt }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Couldn't get a Google token." }, { status: 502 });
  }
}
