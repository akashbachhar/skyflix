import { spawn } from "node:child_process";
import { getAccessToken } from "../google/auth";
import { getFile } from "../google/drive";
import { ffmpegPath } from "./transcode";
import { waitUntil } from "@vercel/functions";
import { shared } from "../shared-cache";

/**
 * Picks a still for a video from the middle of the file (not the opening seconds,
 * which are often black or a logo). ffmpeg jumps straight to each moment with range
 * requests, so only a few MB around each frame is downloaded.
 */
const SPOTS = [0.42, 0.58]; // of the running time, tried in order
const FALLBACK_SECONDS = [900, 1300]; // when Drive doesn't know the length
const DETAILED = 25_000; // a JPEG this big is a real scene; dark or empty shots compress far smaller

export async function middleFrame(fileId: string, durationSec: number | undefined): Promise<Uint8Array | null> {
  const times = durationSec && durationSec > 60 ? SPOTS.map((f) => durationSec * f) : FALLBACK_SECONDS;
  const token = await getAccessToken();
  let best: Uint8Array | null = null;
  // one frame is usually enough; look further only when it is dark or empty
  for (const t of times) {
    const f = await queued(() => grab(fileId, token, t).catch(() => null));
    if (f && f.length > 4000 && (!best || f.length > best.length)) best = f;
    if (best && best.length >= DETAILED) break;
  }
  return best;
}

function grab(fileId: string, token: string, at: number): Promise<Uint8Array> {
  const url = `https://www.googleapis.com/drive/v3/files/${encodeURIComponent(fileId)}?alt=media&supportsAllDrives=true&acknowledgeAbuse=true`;
  return new Promise((resolve, reject) => {
    const ff = spawn(
      /* turbopackIgnore: true */ ffmpegPath()!,
      [
        "-hide_banner", "-loglevel", "error",
        "-ss", at.toFixed(1),
        "-headers", `Authorization: Bearer ${token}\r\n`,
        "-i", url,
        "-frames:v", "1", "-an", "-sn",
        "-vf", "scale=1280:-2",
        "-q:v", "3", "-f", "image2", "-c:v", "mjpeg", "pipe:1",
      ],
      { stdio: ["ignore", "pipe", "pipe"] },
    );
    const out: Buffer[] = [];
    const timer = setTimeout(() => ff.kill("SIGKILL"), 25_000);
    ff.stdout.on("data", (d: Buffer) => out.push(d));
    ff.stderr.resume(); // errors can contain the request URL; not logged
    ff.on("error", (e) => {
      clearTimeout(timer);
      reject(e);
    });
    ff.on("close", (code) => {
      clearTimeout(timer);
      const jpg = Buffer.concat(out);
      if (code !== 0 || !jpg.length) return reject(new Error("no frame"));
      resolve(new Uint8Array(jpg));
    });
  });
}

/* at most three ffmpeg runs at once: a page of episodes asks for many stills together */
let running = 0;
const waiting: (() => void)[] = [];
async function queued<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 3) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/* stills already made, by file (each is ~30–60 KB): in memory here, and in the shared
   cache so every server instance (and every new deployment) reuses them */
const stills = new Map<string, Promise<Uint8Array<ArrayBuffer> | null>>();
const STILL_TTL = 365 * 86_400;

/** The still for a video file: made once, then kept. */
export function getStill(id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  let p = stills.get(id);
  if (!p) {
    p = shared(`still:v2:${id}`, STILL_TTL, async () => {
      const meta = (await getFile(id, "videoMediaMetadata")) as { videoMediaMetadata?: { durationMillis?: string } };
      const ms = Number(meta.videoMediaMetadata?.durationMillis);
      const frame = await middleFrame(id, ms > 0 ? ms / 1000 : undefined);
      if (!frame) throw new Error("no frame"); // not stored: tried again next time
      const out = new Uint8Array(new ArrayBuffer(frame.length));
      out.set(frame);
      return out;
    }).catch(() => null);
    stills.set(id, p);
    p.then((v) => v ?? stills.delete(id));
    if (stills.size > 300) stills.delete(stills.keys().next().value!);
  }
  return p;
}

/** Makes any missing stills in the background (e.g. right after the library is read). */
export function warmStills(ids: string[]) {
  const work = Promise.all(ids.map((id) => getStill(id))).catch(() => {});
  try {
    waitUntil(work); // on Vercel, keep the instance alive until they're done
  } catch {
    /* outside a request: nothing to keep alive */
  }
}
