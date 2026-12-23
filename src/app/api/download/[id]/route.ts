import { getLibraryFile } from "@/lib/catalog";
import { downloadFromDrive, driveErrorResponse } from "@/lib/google/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Whole-file download, used only by browsers that can't save into a folder
 * (Firefox, Safari). Chrome and Edge download in 4 MB pieces through /api/stream instead.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/download/[id]">) {
  const { id } = await ctx.params;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind !== "video") return new Response("Not found.", { status: 404 });

  const upstream = await downloadFromDrive(id, undefined, request.signal);
  if (!upstream.ok) return driveErrorResponse(upstream);

  const ascii = file.name.replace(/[^\x20-\x7e]/g, "_").replace(/["\\]/g, "");
  const headers = new Headers({
    "Content-Type": "application/octet-stream",
    "Content-Disposition": `attachment; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(file.name)}`,
    "Cache-Control": "private, no-store",
  });
  const length = upstream.headers.get("content-length");
  if (length) headers.set("Content-Length", length);
  return new Response(upstream.body, { headers });
}
