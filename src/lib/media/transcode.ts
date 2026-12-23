import { spawn } from "node:child_process";
import { existsSync } from "node:fs";
import type { MkvTrack } from "./mkv";

/**
 * Audio formats a browser can't decode (Dolby AC3/E-AC3, DTS) are converted to
 * AAC on the server, one short piece at a time, with ffmpeg.
 */
const INPUT_FORMAT: Record<string, string> = {
  A_AC3: "ac3",
  "A_EAC3": "eac3",
  "A_E-AC-3": "eac3",
  A_DTS: "dts",
};

/** ffmpeg's AAC encoder puts this many silent "priming" samples in front of every piece. */
export const AAC_PRIMING_SAMPLES = 1024;

export function transcodable(track: MkvTrack) {
  return INPUT_FORMAT[track.codec.replace(/\/.*$/, "")] !== undefined && ffmpegPath() !== null;
}

let cached: string | null | undefined;

export function ffmpegPath(): string | null {
  if (cached !== undefined) return cached;
  const candidates = [process.env.FFMPEG_PATH];
  try {
    // bundled binary (used on Vercel); optional locally
    // eslint-disable-next-line @typescript-eslint/no-require-imports
    candidates.push(require("ffmpeg-static") as string);
  } catch {
    /* not installed */
  }
  cached = candidates.find((p): p is string => !!p && existsSync(p)) ?? "ffmpeg"; // else: whatever is on PATH
  return cached;
}

/** Converts raw AC3/E-AC3/DTS frames to stereo AAC in ADTS (what MediaSource takes as audio/aac). */
export function toAac(track: MkvTrack, frames: Uint8Array[]): Promise<Uint8Array<ArrayBuffer>> {
  const format = INPUT_FORMAT[track.codec.replace(/\/.*$/, "")];
  const rate = String(Math.round(track.sampleRate ?? 48000));
  return new Promise((resolve, reject) => {
    const ff = spawn(
      /* turbopackIgnore: true */ ffmpegPath()!, // the binary is added to the bundle in next.config.ts
      ["-hide_banner", "-loglevel", "error", "-f", format, "-i", "pipe:0", "-vn", "-ac", "2", "-ar", rate, "-c:a", "aac", "-b:a", "192k", "-f", "adts", "pipe:1"],
      { stdio: ["pipe", "pipe", "pipe"] },
    );
    const out: Buffer[] = [];
    let err = "";
    const timer = setTimeout(() => ff.kill("SIGKILL"), 30_000);
    ff.stdout.on("data", (d: Buffer) => out.push(d));
    ff.stderr.on("data", (d: Buffer) => (err += d.toString()));
    ff.on("error", (e) => {
      clearTimeout(timer);
      reject(new Error(`Couldn't start ffmpeg: ${e.message}`));
    });
    ff.on("close", (code) => {
      clearTimeout(timer);
      if (code !== 0) return reject(new Error(`ffmpeg failed: ${err.slice(0, 300)}`));
      const buf = Buffer.concat(out);
      const body = new Uint8Array(new ArrayBuffer(buf.length));
      body.set(buf);
      resolve(body);
    });
    ff.stdin.on("error", () => {}); // ffmpeg may close its input early on bad data; "close" reports it
    for (const f of frames) ff.stdin.write(f);
    ff.stdin.end();
  });
}
