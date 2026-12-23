/*
 * Skyflix media worker. The player asks for /media/<Drive file id>; this fetches the
 * bytes straight from Google Drive (with a short-lived read-only token from
 * /api/media-token), so video never passes through the Skyflix server.
 * Seeking works as usual: the browser's Range requests are passed on to Drive.
 */
const PREFIX = "/media/";
const DRIVE = "https://www.googleapis.com/drive/v3/files/";

let token = null; // { token, expiresAt }
let pending = null;

async function getToken(force) {
  if (!force && token && Date.now() < token.expiresAt - 5 * 60_000) return token.token;
  pending ??= fetch("/api/media-token", { credentials: "same-origin", cache: "no-store" })
    .then((r) => {
      if (!r.ok) throw new Error("token " + r.status);
      return r.json();
    })
    .then((t) => (token = t))
    .finally(() => (pending = null));
  return (await pending).token;
}

self.addEventListener("install", () => self.skipWaiting());
self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));

self.addEventListener("fetch", (e) => {
  const url = new URL(e.request.url);
  if (url.origin !== self.location.origin || !url.pathname.startsWith(PREFIX) || e.request.method !== "GET") return;
  e.respondWith(serve(e.request, url));
});

async function serve(req, url) {
  const id = decodeURIComponent(url.pathname.slice(PREFIX.length));
  if (!/^[\w-]+$/.test(id)) return new Response("Bad file id.", { status: 400 });
  const size = Number(url.searchParams.get("size")) || 0;
  const type = url.searchParams.get("type") || "";
  const download = url.searchParams.get("download");
  const range = req.headers.get("range");

  let res;
  try {
    for (let attempt = 0; attempt < 2; attempt++) {
      const headers = { Authorization: "Bearer " + (await getToken(attempt > 0)) };
      if (range) headers.Range = range;
      res = await fetch(`${DRIVE}${id}?alt=media&supportsAllDrives=true&acknowledgeAbuse=true`, {
        headers,
        signal: req.signal,
        cache: "no-store",
      });
      if (res.status !== 401) break; // expired token: get a fresh one and try once more
    }
  } catch (e) {
    if (req.signal.aborted) throw e;
    res = null;
  }

  // Drive refused or is unreachable from here: fall back to the server route
  if (!res || (res.status !== 200 && res.status !== 206)) {
    const fallback = download ? `/api/download/${id}` : `/api/stream/${id}`;
    const r = await fetch(fallback, { headers: range ? { Range: range } : {}, signal: req.signal });
    const fh = new Headers(r.headers);
    fh.set("X-Skyflix-Source", "server");
    return new Response(r.body, { status: r.status, headers: fh });
  }

  const h = new Headers();
  h.set("Content-Type", type || res.headers.get("content-type") || "application/octet-stream");
  h.set("Accept-Ranges", "bytes");
  h.set("X-Skyflix-Source", "drive"); // where these bytes came from (handy when checking)
  const len = res.headers.get("content-length");
  if (len) h.set("Content-Length", len);
  if (res.status === 206) {
    // Drive's own Content-Range isn't readable from here, so rebuild it
    const start = Number(/bytes=(\d+)-/.exec(range || "")?.[1] ?? 0);
    const end = len ? start + Number(len) - 1 : size ? size - 1 : "";
    h.set("Content-Range", `bytes ${start}-${end}/${size || "*"}`);
  }
  if (download) h.set("Content-Disposition", `attachment; filename*=UTF-8''${encodeURIComponent(download)}`);
  return new Response(res.body, { status: res.status, headers: h });
}
