import { getLibraryFile } from "@/lib/catalog";
import { getAccessToken } from "@/lib/google/auth";
import { getFile } from "@/lib/google/drive";
import { getStill } from "@/lib/media/frame";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * A still for a video, for cards, banners and episode lists: a frame from the middle
 * of the file. Falls back to Drive's own thumbnail (usually from the first seconds).
 */
export async function GET(_request: Request, ctx: RouteContext<"/api/thumb/[id]">) {
  const { id } = await ctx.params;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind !== "video") return new Response("Not found.", { status: 404 });

  const jpg = await getStill(id).catch(() => null);
  if (jpg) {
    return new Response(jpg, { headers: { "Content-Type": "image/jpeg", "Cache-Control": "private, max-age=604800" } });
  }
  return driveThumbnail(id);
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
    return new Response(res.body, {
      headers: { "Content-Type": res.headers.get("content-type")!, "Cache-Control": "private, max-age=3600" },
    });
  } catch {
    return new Response("Thumbnail unavailable.", { status: 502 });
  }
}
