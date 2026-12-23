import { getLibraryFile } from "@/lib/catalog";
import { downloadFromDrive, driveErrorResponse } from "@/lib/google/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BYTES = 10 * 1024 * 1024;

/** Small library files: subtitles and artwork found next to the videos. */
export async function GET(_request: Request, ctx: RouteContext<"/api/file/[id]">) {
  const { id } = await ctx.params;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind === "video") return new Response("Not found.", { status: 404 });
  if (file.size && file.size > MAX_BYTES) return new Response("File too large.", { status: 413 });

  const upstream = await downloadFromDrive(id);
  if (!upstream.ok) return driveErrorResponse(upstream);

  const type = file.kind === "subtitle" ? "text/plain; charset=utf-8" : file.mimeType;
  return new Response(upstream.body, {
    headers: { "Content-Type": type, "Cache-Control": "private, max-age=86400", "X-Content-Type-Options": "nosniff" },
  });
}
