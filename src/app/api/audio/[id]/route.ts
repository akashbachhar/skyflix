import { getLibraryFile } from "@/lib/catalog";
import { driveReader, getCues, getMeta } from "@/lib/media/embedded";
import { adts, audioStreamType, clusterIndex, extractAudio } from "@/lib/media/mkv";
import { AAC_PRIMING_SAMPLES, toAac, transcodable } from "@/lib/media/transcode";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";
export const maxDuration = 60;

/**
 * One audio track from inside an MKV, for a time window:
 *   /api/audio/<file>?track=3&t=120&d=30
 * Returns raw frames (ADTS for AAC) plus X-Start / X-End headers in seconds.
 * The player feeds these into MediaSource and keeps them in sync with the video.
 */
export async function GET(request: Request, ctx: RouteContext<"/api/audio/[id]">) {
  const { id } = await ctx.params;
  const q = new URL(request.url).searchParams;
  const trackNo = Number(q.get("track"));
  const from = Math.max(0, Number(q.get("t")) || 0);
  const seconds = Math.min(30, Math.max(5, Number(q.get("d")) || 30));

  const file = await getLibraryFile(id).catch(() => undefined);
  if (!file || file.kind !== "video" || !file.size) return new Response("Not found.", { status: 404 });

  const t0 = performance.now();
  const lap: string[] = [];
  const mark = (name: string, since: number) => lap.push(`${name};dur=${Math.round(performance.now() - since)}`);
  try {
    const [meta, cues] = await Promise.all([getMeta(id), getCues(id)]);
    mark("layout", t0);
    const track = meta.tracks.find((t) => t.number === trackNo && t.type === "audio");
    const convert = !!track && !audioStreamType(track) && transcodable(track);
    const type = track && (convert ? "audio/aac" : audioStreamType(track));
    if (!track || !type) return new Response("This audio track can't be streamed.", { status: 415 });

    if (meta.duration && from >= meta.duration) {
      return new Response(new Uint8Array(0), { headers: { "Content-Type": type, "X-Start": String(from), "X-End": String(from) } });
    }

    const piece = await audioPiece(`${id}:${trackNo}:${from}:${seconds}`, request.signal, async (signal) => {
      const t1 = performance.now();
      const win = await extractAudio(driveReader(id, signal), meta, clusterIndex(meta, cues), file.size!, trackNo, from, seconds);
      mark("read", t1);
      const t2 = performance.now();
      if (!win.frames.length) return { body: new Uint8Array(0), start: from, end: from, priming: 0 };
      // Dolby/DTS: converted to AAC here; the encoder adds a short silent lead-in that the player trims off
      const body = convert ? await toAac(track, win.frames) : type === "audio/aac" ? adts(track, win.frames) : concat(win.frames);
      mark("convert", t2);
      const priming = convert ? AAC_PRIMING_SAMPLES / Math.round(track.sampleRate ?? 48000) : 0;
      return { body, start: win.start, end: win.end, priming };
    });
    return new Response(piece.body, {
      headers: {
        "Content-Type": type,
        "X-Priming": piece.priming.toFixed(6),
        "X-Start": piece.start.toFixed(3),
        "X-End": piece.end.toFixed(3),
        "Cache-Control": "public, max-age=3600, s-maxage=2592000",
        "Server-Timing": lap.join(", "),
      },
    });
  } catch (e) {
    return new Response(e instanceof Error ? e.message : "Couldn't read audio.", { status: 502 });
  }
}

function concat(parts: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0));
  let pos = 0;
  for (const p of parts) {
    out.set(p, pos);
    pos += p.length;
  }
  return out;
}

type Piece = { body: Uint8Array<ArrayBuffer>; start: number; end: number; priming: number };

/**
 * Recent pieces, by request. A player that asks again for the same moment (or two tabs)
 * shares one read from Drive; once nobody is waiting for an unfinished piece any more
 * (the viewer jumped elsewhere), its Drive reads are cancelled.
 */
type Slot = { piece: Promise<Piece>; ctrl: AbortController; waiting: number; done: boolean };
const pieces = new Map<string, Slot>();

async function audioPiece(key: string, signal: AbortSignal, make: (signal: AbortSignal) => Promise<Piece>): Promise<Piece> {
  let slot = pieces.get(key);
  if (!slot) {
    const ctrl = new AbortController();
    const s: Slot = { piece: make(ctrl.signal), ctrl, waiting: 0, done: false };
    s.piece.then(
      () => (s.done = true),
      () => pieces.get(key) === s && pieces.delete(key),
    );
    pieces.set(key, s);
    if (pieces.size > 40) pieces.delete(pieces.keys().next().value!);
    slot = s;
  }
  const s = slot;
  s.waiting++;
  const leave = () => {
    if (--s.waiting > 0 || s.done) return;
    s.ctrl.abort();
    if (pieces.get(key) === s) pieces.delete(key);
  };
  signal.addEventListener("abort", leave, { once: true });
  try {
    return await s.piece;
  } finally {
    signal.removeEventListener("abort", leave);
    if (!signal.aborted) s.waiting--;
  }
}
