import { getLibraryFile } from "@/lib/catalog";
import { getAccessToken } from "@/lib/google/auth";
import { getFile } from "@/lib/google/drive";
import { getStill } from "@/lib/media/frame";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/* A finished still never changes: Vercel's CDN keeps it, so it is made once, not per visit. */
const KEEP = "public, max-age=86400, s-maxage=31536000, stale-while-revalidate=31536000";
const QUICK = "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800";

/**
 * Stills for cards, banners and episode lists.
 *  ?v=drive  Drive's own thumbnail: instant, but usually from the opening seconds.
 *  ?v=mid    a frame from the middle of the film: takes a few seconds the first time.
 * The page shows the quick one first and swaps in the middle frame once it has loaded.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/thumb/[id]">) {
  const { id } = await ctx.params;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind !== "video") return new Response("Not found.", { status: 404 });

  if (new URL(request.url).searchParams.get("v") === "drive") return driveThumbnail(id);

  const jpg = await getStill(id).catch(() => null);
  if (!jpg) return new Response("No still.", { status: 404, headers: { "Cache-Control": "public, max-age=300, s-maxage=600" } });
  return new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": KEEP } });
}

async function driveThumbnail(id: string): Promise<Response> {
  try {
    const meta = await getFile(id, "thumbnailLink");
    const link = (meta as { thumbnailLink?: string }).thumbnailLink;
    if (!link) return new Response("No thumbnail.", { status: 404 });

    const big = link.replace(/=s\d+$/, "=w1280");
    const res = await fetch(big, { headers: { Authorization: `Bearer ${await getAccessToken()}` }, cache: "no-store" });
    if (!res.ok || !res.headers.get("content-type")?.startsWith("image/")) {
      return new Response("Thumbnail unavailable.", { status: 404 });
    }
    return new Response(res.body, { headers: { "Content-Type": res.headers.get("content-type")!, "Cache-Control": QUICK } });
  } catch {
    return new Response("Thumbnail unavailable.", { status: 502 });
  }
}
