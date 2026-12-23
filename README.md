# SKYFLIX

A private, Netflix-style streaming site for my own library. It runs on Next.js 16 and deploys to Vercel.

## Run locally

```bash
npm install
npm run dev        # http://localhost:3000
```

## Where things live

| Path | What it is |
| --- | --- |
| `src/lib/catalog.ts` | **The one place the library comes from.** Demo data today, Google Drive next. |
| `src/lib/demo-data.ts` | Demo titles: Blender open movies (CC BY) and short test clips |
| `src/lib/types.ts` | `Title`, `Episode`, `VideoSource`: the shape the Drive importer must produce |
| `src/components/player/` | Custom video player (no Drive or YouTube embed) |
| `src/components/` | Billboard, rows, hover cards, details modal, navbar, logo |
| `src/proxy.ts` | Password gate (off for now; turns on with `SKYFLIX_AUTH=on`) |

## Environment variables

| Name | Purpose |
| --- | --- |
| `SKYFLIX_AUTH` | Set to `on` to lock the site behind the password. Without it the site is open. |
| `SKYFLIX_PASSWORD` | The password, used when `SKYFLIX_AUTH=on`. |
| `SKYFLIX_SECRET` | Any random string, used to sign the session cookie. |

## Player shortcuts

`Space`/`K` play/pause · `←`/`→` ±10s · `↑`/`↓` volume · `M` mute · `F` fullscreen ·
`C` subtitles · `N` next episode · `0–9` jump to 0–90% · `<`/`>` speed

## Video format notes

Browsers play **MP4 (H.264 + AAC)** and **WebM (VP9/AV1 + Opus)**. MKV files with HEVC/x265 video
or AC3/DTS audio will not play in most browsers. Re-encode them, or remux to MP4 if the codecs are already H.264/AAC.
Subtitles can be `.vtt` or `.srt`.

## Audio languages and subtitles inside the file

For MKV files, the player reads the file's own track list:

- **Subtitles** stored in the file (SRT/ASS text) appear under *Subtitles*. They are pulled out a few minutes at a time around where you're watching.
- **Audio languages**: the browser plays the first track it can decode (AAC, MP3, Opus…) with the video; the menu labels it with that track's language. Every other track appears under *Audio* and is streamed alongside the video, kept in sync. Dolby AC3/E-AC3 and DTS tracks, which browsers can't decode, are converted to AAC on the server with ffmpeg, a few seconds at a time (the `ffmpeg-static` package bundles it; `FFMPEG_PATH` overrides it). The language the file marks as default is picked automatically, as VLC does; after that the player remembers your choice.
- Separate files next to the video still work too: `Movie.eng.srt`, `Movie.eng.m4a`.

## Video straight from Google Drive

The Skyflix server never carries the video itself. A small service worker (`public/media-sw.js`) answers the player's `/media/<file>` requests by fetching the bytes straight from Google Drive, using a short-lived, read-only token from `/api/media-token` (behind the login when it's on). Seeking works as usual: the browser's range requests go to Drive.

The server only sends small things: pages, thumbnails, subtitles, and audio languages it converts (about 150 MB for a whole movie in a converted language). That keeps a deployment well inside Vercel's free 10 GB a month.

Service workers need `https` (or `localhost`). On a plain `http://` LAN address (a phone on home Wi-Fi), or after a hard reload, the player falls back to `/api/stream`, which goes through the server.

## Deploying to Vercel

1. Import the project (or run `npx vercel` in this folder). `vercel.json` runs the server code in Mumbai (`bom1`).
2. In Project Settings → Environment Variables, add:
   - `GOOGLE_SERVICE_ACCOUNT_JSON`: the whole contents of `service-account.json`
   - `GOOGLE_DRIVE_FOLDER_ID`
   - `SKYFLIX_AUTH` = `on`, `SKYFLIX_PASSWORD`, `SKYFLIX_SECRET`
3. Deploy. `service-account.json` and `.env*` are never uploaded (`.vercelignore`).
