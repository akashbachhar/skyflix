import { spawn } from "node:child_process";
import { getAccessToken } from "../google/auth";
import { getFile } from "../google/drive";
import { ffmpegPath } from "./transcode";

/**
 * Picks a still for a video from the middle of the file (not the opening seconds,
 * which are often black or a logo). ffmpeg jumps straight to each moment with range
 * requests, so only a few MB around each frame is downloaded.
 */
const SPOTS = [0.35, 0.5, 0.62]; // of the running time
const FALLBACK_SECONDS = [600, 900, 1200]; // when Drive doesn't know the length

export async function middleFrame(fileId: string, durationSec: number | undefined): Promise<Uint8Array | null> {
  const times = durationSec && durationSec > 60 ? SPOTS.map((f) => durationSec * f) : FALLBACK_SECONDS;
  const token = await getAccessToken();
  const frames = await Promise.all(times.map((t) => queued(() => grab(fileId, token, t).catch(() => null))));
  // the most detailed picture compresses worst: a dark or empty shot makes a small JPEG
  const best = frames.filter((f): f is Uint8Array => !!f && f.length > 4000).sort((a, b) => b.length - a.length)[0];
  return best ?? null;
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
    const timer = setTimeout(() => ff.kill("SIGKILL"), 40_000);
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

/* at most two ffmpeg runs at once: a page of episodes asks for many stills together */
let running = 0;
const waiting: (() => void)[] = [];
async function queued<T>(job: () => Promise<T>): Promise<T> {
  if (running >= 2) await new Promise<void>((r) => waiting.push(r));
  running++;
  try {
    return await job();
  } finally {
    running--;
    waiting.shift()?.();
  }
}

/* stills already made, by file (each is ~50–200 KB) */
const stills = new Map<string, Promise<Uint8Array<ArrayBuffer> | null>>();

/** The still for a video file: made once, then kept in memory. */
export function getStill(id: string): Promise<Uint8Array<ArrayBuffer> | null> {
  let p = stills.get(id);
  if (!p) {
    p = (async () => {
      const meta = (await getFile(id, "videoMediaMetadata")) as { videoMediaMetadata?: { durationMillis?: string } };
      const ms = Number(meta.videoMediaMetadata?.durationMillis);
      const frame = await middleFrame(id, ms > 0 ? ms / 1000 : undefined);
      if (!frame) return null;
      const out = new Uint8Array(new ArrayBuffer(frame.length));
      out.set(frame);
      return out;
    })();
    stills.set(id, p);
    p.then((v) => v ?? stills.delete(id), () => stills.delete(id)); // retry failures next time
    if (stills.size > 300) stills.delete(stills.keys().next().value!);
  }
  return p;
}

/** Starts making stills in the background (e.g. right after the library is read). */
export function warmStills(ids: string[]) {
  for (const id of ids) getStill(id).catch(() => {});
}
