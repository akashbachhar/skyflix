import { getLibraryFile } from "../catalog";
import { shared } from "../shared-cache";
import { driveRangeBytes } from "../google/media";
import { parseSubtitleLang } from "../library/parse";
import type { AudioTrack, SubtitleTrack, VideoSource } from "../types";
import { audioStreamType, readCues, readMeta, type ByteReader, type CuePoint, type MkvMeta, type MkvTrack } from "./mkv";
import { transcodable } from "./transcode";

/** Range reader for a Drive file, with retries for brief rate limits. */
export function driveReader(fileId: string, signal?: AbortSignal): ByteReader {
  const one = readOnce(fileId, signal);
  // big reads go faster as several parallel 4 MB requests
  return async (start, end) => {
    const PART = 4 * 1024 * 1024;
    if (end - start + 1 <= PART * 1.5) return one(start, end);
    const parts: [number, number][] = [];
    for (let s = start; s <= end; s += PART) parts.push([s, Math.min(end, s + PART - 1)]);
    const chunks = await Promise.all(parts.map(([s, e]) => one(s, e)));
    const out = new Uint8Array(end - start + 1);
    let pos = 0;
    for (const c of chunks) {
      out.set(c, pos);
      pos += c.length;
    }
    return out.subarray(0, pos);
  };
}

function readOnce(fileId: string, signal?: AbortSignal): ByteReader {
  return async (start, end) => {
    for (let attempt = 1; ; attempt++) {
      try {
        return await driveRangeBytes(fileId, start, end, signal);
      } catch (e) {
        if (attempt >= 3 || signal?.aborted) throw new Error(e instanceof Error ? `Drive read failed: ${e.message}` : "Drive read failed.");
        await new Promise((r) => setTimeout(r, attempt * 800));
      }
    }
  };
}

/* a file's layout (tracks, where each part of the film is) never changes; shared by all instances */
const LAYOUT_TTL = 30 * 86_400;

type Entry = { meta: Promise<MkvMeta>; cues?: Promise<CuePoint[]>; at: number };
const cache = new Map<string, Entry>();

function entry(fileId: string): Entry {
  let e = cache.get(fileId);
  if (!e) {
    e = { meta: shared(`mkv-meta:v1:${fileId}`, LAYOUT_TTL, () => readMeta(driveReader(fileId))), at: Date.now() };
    e.meta.catch(() => cache.delete(fileId));
    cache.set(fileId, e);
    if (cache.size > 30) cache.delete(cache.keys().next().value!); // keep the cache small
  }
  return e;
}

export const getMeta = (fileId: string) => entry(fileId).meta;

export function getCues(fileId: string): Promise<CuePoint[]> {
  const e = entry(fileId);
  e.cues ??= shared(`mkv-cues:v1:${fileId}`, LAYOUT_TTL, () => e.meta.then((m) => readCues(driveReader(fileId), m)));
  e.cues.catch(() => (e.cues = undefined));
  return e.cues;
}

/** Audio formats browsers decode inside a video file. */
const browserPlays = (t: MkvTrack) => /^A_(AAC|MPEG\/L3|OPUS|VORBIS|FLAC)/.test(t.codec);

const isMkv = (name: string, mime: string) => /\.(mkv|webm)$/i.test(name) || /matroska|webm/i.test(mime);

const LABEL_FALLBACK = { audio: "Audio", subtitle: "Subtitles" };

function label(lang: string | undefined, name: string | undefined, kind: "audio" | "subtitle", forced = false) {
  const fromLang = lang ? parseSubtitleLang(`x.${lang}.srt`).label : "";
  let text = fromLang && fromLang !== "Subtitles" ? fromLang : name || LABEL_FALLBACK[kind];
  if (name && fromLang && fromLang !== "Subtitles" && !name.toLowerCase().includes(fromLang.toLowerCase())) text += ` · ${name}`;
  return forced ? `${text} (Forced)` : text;
}

/**
 * Adds the audio and subtitle tracks found inside an MKV to a video source,
 * so the player's menu can offer them.
 */
export async function withEmbeddedTracks(video: VideoSource): Promise<VideoSource> {
  const id = video.src.match(/^\/api\/stream\/([\w-]+)$/)?.[1];
  if (!id) return video;
  const file = await getLibraryFile(id);
  if (!file || file.kind !== "video" || !isMkv(file.name, file.mimeType)) return video;

  const meta = await getMeta(id);
  getCues(id).catch(() => {}); // warm the index for subtitles/audio

  const audios = meta.tracks.filter((t) => t.type === "audio");
  // The browser plays the first audio track it can decode and ignores the rest, whatever the
  // file marks as default (Chrome can't decode Dolby AC3, so it skips to the next one).
  const main = audios.find(browserPlays);
  const fileDefault = audios.find((t) => t.isDefault) ?? audios[0];
  const audioTracks: AudioTrack[] = audios
    .filter((t) => t !== main)
    .map((t) => {
      const type = audioStreamType(t) ?? (transcodable(t) ? "audio/aac" : null);
      return {
        label: label(t.lang, t.name, "audio"),
        lang: (t.lang ?? "und").slice(0, 2),
        src: `/api/audio/${id}?track=${t.number}`,
        stream: type ?? undefined,
        unavailable: type ? undefined : `${t.codec.replace(/^A_/, "")} audio can't play in a browser`,
        // the file's default language: picked automatically, like VLC does
        default: t === fileDefault || undefined,
      };
    });

  const subs = meta.tracks.filter((t) => t.type === "subtitle" && /^S_TEXT\//.test(t.codec));
  const subtitles: SubtitleTrack[] = subs
    .map((t) => ({
      // many files flag their only subtitle track "forced" even when it has every line,
      // so only say "Forced" when there is another track in the same language to tell apart
      label: label(t.lang, t.name, "subtitle", t.forced && subs.filter((o) => o.lang === t.lang).length > 1),
      lang: (t.lang ?? "und").slice(0, 2),
      src: `/api/subtitles/${id}?track=${t.number}`,
      default: t.forced || t.isDefault || undefined,
    }));

  return {
    ...video,
    audioLabel: main ? label(main.lang, main.name, "audio") : audios.length ? "No sound" : video.audioLabel,
    audioLang: main ? (main.lang ?? "und").slice(0, 2) : undefined,
    audioTracks: [...audioTracks, ...(video.audioTracks ?? [])],
    subtitles: [...subtitles, ...(video.subtitles ?? [])],
  };
}
