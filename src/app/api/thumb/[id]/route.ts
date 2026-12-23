import { after } from "next/server";
import { getLibraryFile } from "@/lib/catalog";
import { getAccessToken } from "@/lib/google/auth";
import { getFile } from "@/lib/google/drive";
import { getStill } from "@/lib/media/frame";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* A finished still never changes: Vercel's CDN keeps it, so it is made once, not per visit. */
const KEEP = "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=31536000";
/* Drive's own thumbnail stands in briefly, until the real still is ready. */
const STAND_IN = "public, max-age=60, s-maxage=120";
const WAIT_MS = 7000;

/**
 * A still for a video, for cards, banners and episode lists: a frame from the middle
 * of the file. If that takes too long, Drive's own thumbnail (usually from the first
 * seconds) is sent instead while the still keeps being made for the next request.
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/thumb/[id]">) {
  const { id } = await ctx.params;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind !== "video") return new Response("Not found.", { status: 404 });

  const making = getStill(id).catch(() => null);
  const jpg = await Promise.race([making, new Promise<"late">((r) => setTimeout(() => r("late"), WAIT_MS))]);
  if (jpg === "late") {
    after(() => making); // keep this instance working on it
    return driveThumbnail(id, STAND_IN);
  }
  if (jpg) {
    return new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": KEEP } });
  }
  return driveThumbnail(id, KEEP);
}

async function driveThumbnail(id: string, cache: string): Promise<Response> {
  try {
    const meta = await getFile(id, "thumbnailLink");
    const link = (meta as { thumbnailLink?: string }).thumbnailLink;
    if (!link) return new Response("No thumbnail.", { status: 404 });

    const big = link.replace(/=s\d+$/, "=w1280");
    const res = await fetch(big, { headers: { Authorization: `Bearer ${await getAccessToken()}` }, cache: "no-store" });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) {
      return new Response("Thumbnail unavailable.", { status: 404 });
    }
    return new Response(res.body, {
      headers: { "Content-Type": res.headers.get("content-type")!, "Cache-Control": cache },
    });
  } catch {
    return new Response("Thumbnail unavailable.", { status: 502 });
  }
}
