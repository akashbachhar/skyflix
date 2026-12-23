import { getLibraryFile } from "@/lib/catalog";
import { driveReader, getCues, getMeta } from "@/lib/media/embedded";
import { extractSubtitles, toVtt } from "@/lib/media/mkv";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 120;

const done = new Map<string, Promise<string>>();
const remember = (key: string, value: Promise<string>) => {
  done.set(key, value);
  if (done.size > 200) done.delete(done.keys().next().value!);
};

/** Subtitles stored inside an MKV, returned as WebVTT. */
export async function GET(request: Request, ctx: RouteContext<"/api/subtitles/[id]">) {
  const { id } = await ctx.params;
  const q = new URL(request.url).searchParams;
  const track = Number(q.get("track"));
  const from = q.has("from") ? Math.max(0, Number(q.get("from")) || 0) : undefined;
  const to = q.has("to") ? Number(q.get("to")) || undefined : undefined;
  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind !== "video" || !Number.isInteger(track)) return new Response("Not found.", { status: 404 });

  const key = `${id}:${track}:${from ?? ""}:${to ?? ""}`;
  let vtt = done.get(key);
  if (!vtt) {
    vtt = (async () => {
      const [meta, cues] = await Promise.all([getMeta(id), getCues(id)]);
      return toVtt(await extractSubtitles(driveReader(id), meta, cues, track, from, to));
    })();
    remember(key, vtt);
    vtt.catch(() => done.delete(key));
  }
  try {
    return new Response(await vtt, {
      headers: { "Content-Type": "text/vtt; charset=utf-8", "Cache-Control": "public, max-age=86400, s-maxage=2592000" },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Couldn't read subtitles.", { status: 502 });
  }
}
