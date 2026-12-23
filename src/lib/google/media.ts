import { driveFetch } from "./drive";

export { playableMime } from "../mime";

/** Maps a Drive download failure to a short, safe response. */
export async function driveErrorResponse(res: Response): Promise<Response> {
  const body = (await res.json().catch(() => ({}))) as { error?: { message?: string; errors?: { reason?: string }[] } };
  const reason = body.error?.errors?.[0]?.reason ?? "";
  if (/quota|rateLimit/i.test(reason)) {
    return new Response("Google Drive's download limit was reached for this file. Try again later.", { status: 503 });
  }
  if (res.status === 404) return new Response("Not found in Drive.", { status: 404 });
  return new Response(`Drive error (${res.status}${reason ? `: ${reason}` : ""}).`, { status: 502 });
}

/** Downloads a file's bytes from Drive, optionally a byte range. */
export function downloadFromDrive(id: string, range?: string, signal?: AbortSignal) {
  return driveFetch(`files/${encodeURIComponent(id)}?alt=media&supportsAllDrives=true&acknowledgeAbuse=true`, {
    headers: range ? { Range: range } : undefined,
    signal,
  });
}

/* ---------- stall-proof range reads ---------- */

const FIRST_BYTE_MS = 10_000; // Drive normally answers in ~1 s
const STALL_MS = 6_000; // no data for this long: drop the connection and resume
const MAX_RECONNECTS = 6;

class DriveStatusError extends Error {
  constructor(public response: Response) {
    super(`Drive answered ${response.status}`);
  }
}

/** Opens bytes [pos, end] with a time limit on the first byte. */
async function openRange(id: string, pos: number, end: number, outer?: AbortSignal) {
  const ctrl = new AbortController();
  const onAbort = () => ctrl.abort();
  outer?.addEventListener("abort", onAbort, { once: true });
  const timer = setTimeout(() => ctrl.abort(), FIRST_BYTE_MS);
  try {
    const res = await downloadFromDrive(id, `bytes=${pos}-${end}`, ctrl.signal);
    if (!res.ok || !res.body) throw new DriveStatusError(res);
    return { reader: res.body.getReader(), ctrl, done: () => outer?.removeEventListener("abort", onAbort) };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Streams bytes [start, end] of a Drive file. If Drive stalls or drops the
 * connection (it does, at random), it reconnects and carries on from the
 * exact byte, so the player never sees the hiccup.
 * Throws DriveStatusError (with Drive's response) if the first request is refused.
 */
export async function driveRangeStream(id: string, start: number, end: number, signal?: AbortSignal): Promise<ReadableStream<Uint8Array>> {
  let pos = start;
  let conn = await openWithRetry();
  let reconnects = 0;

  async function openWithRetry() {
    for (let attempt = 1; ; attempt++) {
      try {
        return await openRange(id, pos, end, signal);
      } catch (e) {
        const status = e instanceof DriveStatusError ? e.response.status : 0;
        const retryable = !status || [403, 429, 500, 502, 503, 504].includes(status);
        if (signal?.aborted || !retryable || attempt >= 3) throw e;
        await new Promise((r) => setTimeout(r, attempt * 700));
      }
    }
  }

  return new ReadableStream<Uint8Array>({
    async pull(controller) {
      while (true) {
        let timer: NodeJS.Timeout | undefined;
        try {
          const stalled = new Promise<never>((_, reject) => {
            timer = setTimeout(() => reject(new Error("stalled")), STALL_MS);
          });
          const { value, done } = await Promise.race([conn.reader.read(), stalled]);
          clearTimeout(timer);
          if (done) {
            conn.done();
            if (pos <= end) throw new Error("ended early");
            controller.close();
            return;
          }
          pos += value.length;
          controller.enqueue(value);
          return;
        } catch (e) {
          clearTimeout(timer);
          conn.ctrl.abort();
          conn.done();
          if (signal?.aborted) {
            controller.error(e);
            return;
          }
          if (pos > end) {
            controller.close();
            return;
          }
          if (++reconnects > MAX_RECONNECTS) {
            controller.error(e);
            return;
          }
          try {
            conn = await openWithRetry();
          } catch (err) {
            controller.error(err);
            return;
          }
        }
      }
    },
    cancel() {
      conn.ctrl.abort();
      conn.done();
    },
  });
}

/** Reads bytes [start, end] of a Drive file into memory, stall-proof. */
export async function driveRangeBytes(id: string, start: number, end: number, signal?: AbortSignal): Promise<Uint8Array> {
  const stream = await driveRangeStream(id, start, end, signal);
  const out = new Uint8Array(end - start + 1);
  let pos = 0;
  const reader = stream.getReader();
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    out.set(value.subarray(0, out.length - pos), pos);
    pos += value.length;
  }
  return out.subarray(0, Math.min(pos, out.length));
}

export function isDriveStatusError(e: unknown): e is { response: Response } {
  return e instanceof DriveStatusError;
}
