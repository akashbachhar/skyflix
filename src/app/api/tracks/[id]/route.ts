import { withEmbeddedTracks } from "@/lib/media/embedded";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Audio languages and subtitles stored inside a video file. */
export async function GET(_request: Request, ctx: RouteContext<"/api/tracks/[id]">) {
  const { id } = await ctx.params;
  if (!/^[\w-]+$/.test(id)) return Response.json({ error: "Not found." }, { status: 404 });
  try {
    const v = await withEmbeddedTracks({ src: `/api/stream/${id}` });
    return Response.json(
      { audioLabel: v.audioLabel ?? null, audioLang: v.audioLang ?? null, audioTracks: v.audioTracks ?? [], subtitles: v.subtitles ?? [] },
      { headers: { "Cache-Control": "public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800" } },
    );
  } catch {
    return Response.json({ error: "Couldn't read the file's tracks." }, { status: 502 });
  }
}
