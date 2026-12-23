import { getLibraryFile } from "@/lib/catalog";
import { downloadFromDrive, driveErrorResponse, driveRangeStream, isDriveStatusError, playableMime } from "@/lib/google/media";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * Streams a video from Drive with HTTP Range support so seeking works.
 *
 * Each response is capped at STREAM_CHUNK_MB (default 4 MB, under Vercel's 4.5 MB response limit). The browser just
 * asks for the next piece, so no single request runs for long, which keeps it
 * inside serverless time limits.
 */
const CHUNK = Math.max(1, Number(process.env.STREAM_CHUNK_MB) || 4) * 1024 * 1024;

export async function GET(request: Request, ctx: RouteContext<"/api/stream/[id]">) {
  const { id } = await ctx.params;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || (file.kind !== "video" && file.kind !== "audio")) return new Response("Not found.", { status: 404 });

  const size = file.size;
  const rangeHeader = request.headers.get("range");
  let upstreamRange: string | undefined;

  if (rangeHeader && size) {
    const m = /^bytes=(\d*)-(\d*)$/.exec(rangeHeader.trim());
    if (!m || (m[1] === "" && m[2] === "")) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    let start: number;
    let end: number;
    if (m[1] === "") {
      start = Math.max(0, size - Number(m[2])); // "bytes=-500": the last 500 bytes
      end = size - 1;
    } else {
      start = Number(m[1]);
      end = m[2] ? Math.min(Number(m[2]), size - 1) : size - 1;
    }
    if (start >= size || start > end) {
      return new Response(null, { status: 416, headers: { "Content-Range": `bytes */${size}` } });
    }
    end = Math.min(end, start + CHUNK - 1);
    upstreamRange = `bytes=${start}-${end}`;
  } else if (size) {
    // no Range header: answer with the first chunk as a partial response
    upstreamRange = `bytes=0-${Math.min(size, CHUNK) - 1}`;
  }

  const headers = new Headers({
    "Content-Type": playableMime(file.mimeType, file.name),
    "Accept-Ranges": "bytes",
    "Cache-Control": "private, max-age=3600",
    "X-Content-Type-Options": "nosniff",
  });

  // known size: stream the range ourselves, reconnecting if Drive stalls mid-way
  if (size && upstreamRange) {
    const [start, end] = upstreamRange.slice(6).split("-").map(Number);
    try {
      const body = await driveRangeStream(id, start, end, request.signal);
      headers.set("Content-Length", String(end - start + 1));
      headers.set("Content-Range", `bytes ${start}-${end}/${size}`);
      return new Response(body, { status: 206, headers });
    } catch (e) {
      if (isDriveStatusError(e)) return driveErrorResponse(e.response);
      return new Response("Google Drive isn't responding right now.", { status: 504 });
    }
  }

  const upstream = await downloadFromDrive(id, upstreamRange, request.signal);
  if (!upstream.ok) return driveErrorResponse(upstream);
  const length = upstream.headers.get("content-length");
  const contentRange = upstream.headers.get("content-range");
  if (length) headers.set("Content-Length", length);
  if (contentRange) headers.set("Content-Range", contentRange);

  return new Response(upstream.body, { status: upstream.status, headers });
}
