/**
 * Minimal Matroska (MKV) reader, server side.
 *
 * Reads just what Skyflix needs, using byte-range requests:
 *   - the track list (languages, codecs, default flags)
 *   - the Cues index (where clusters and subtitle blocks are)
 *   - subtitle text from inside the file
 *   - frames of one audio track for a time window
 */

export type ByteReader = (start: number, end: number) => Promise<Uint8Array>; // end inclusive

export type MkvTrack = {
  number: number;
  type: "video" | "audio" | "subtitle" | "other";
  codec: string;
  lang?: string;
  name?: string;
  isDefault: boolean;
  forced: boolean;
  codecPrivate?: Uint8Array;
  channels?: number;
  sampleRate?: number;
};

export type CuePoint = { time: number; track: number; clusterPos: number; relPos?: number; duration?: number };

export type MkvMeta = {
  /** absolute byte offset where the Segment's data starts */
  segmentStart: number;
  /** nanoseconds per timestamp unit */
  timescale: number;
  duration?: number;
  tracks: MkvTrack[];
  cuesPos?: number;
};

/* ---------- EBML primitives ---------- */

const ID = {
  EBML: 0x1a45dfa3,
  Segment: 0x18538067,
  SeekHead: 0x114d9b74,
  Seek: 0x4dbb,
  SeekID: 0x53ab,
  SeekPosition: 0x53ac,
  Info: 0x1549a966,
  TimestampScale: 0x2ad7b1,
  Duration: 0x4489,
  Tracks: 0x1654ae6b,
  TrackEntry: 0xae,
  TrackNumber: 0xd7,
  TrackType: 0x83,
  CodecID: 0x86,
  CodecPrivate: 0x63a2,
  Language: 0x22b59c,
  LanguageBCP47: 0x22b59d,
  Name: 0x536e,
  FlagDefault: 0x88,
  FlagForced: 0x55aa,
  Audio: 0xe1,
  SamplingFrequency: 0xb5,
  Channels: 0x9f,
  Cues: 0x1c53bb6b,
  CuePoint: 0xbb,
  CueTime: 0xb3,
  CueTrackPositions: 0xb7,
  CueTrack: 0xf7,
  CueClusterPosition: 0xf1,
  CueRelativePosition: 0xf0,
  CueDuration: 0xb2,
  Cluster: 0x1f43b675,
  Timestamp: 0xe7,
  SimpleBlock: 0xa3,
  BlockGroup: 0xa0,
  Block: 0xa1,
  BlockDuration: 0x9b,
} as const;

function vint(b: Uint8Array, pos: number): { value: number; length: number; unknown: boolean } {
  const first = b[pos];
  if (first === undefined) throw new RangeError("vint past end");
  let length = 1;
  let mask = 0x80;
  while (length <= 8 && !(first & mask)) {
    length++;
    mask >>= 1;
  }
  if (length > 8) throw new Error("bad vint");
  if (pos + length > b.length) throw new RangeError("vint past end");
  let value = first & (mask - 1);
  let allOnes = value === mask - 1;
  for (let i = 1; i < length; i++) {
    value = value * 256 + b[pos + i];
    if (b[pos + i] !== 0xff) allOnes = false;
  }
  return { value, length, unknown: allOnes };
}

function elementId(b: Uint8Array, pos: number): { id: number; length: number } {
  const first = b[pos];
  if (first === undefined) throw new RangeError("id past end");
  let length = 1;
  let mask = 0x80;
  while (length <= 4 && !(first & mask)) {
    length++;
    mask >>= 1;
  }
  if (length > 4 || pos + length > b.length) throw new RangeError("bad id");
  let id = 0;
  for (let i = 0; i < length; i++) id = id * 256 + b[pos + i];
  return { id, length };
}

type El = { id: number; start: number; dataStart: number; dataEnd: number; unknownSize: boolean };

function header(b: Uint8Array, pos: number, limit = b.length): El {
  const id = elementId(b, pos);
  const size = vint(b, pos + id.length);
  const dataStart = pos + id.length + size.length;
  return { id: id.id, start: pos, dataStart, dataEnd: size.unknown ? limit : dataStart + size.value, unknownSize: size.unknown };
}

function* children(b: Uint8Array, start: number, end: number): Generator<El> {
  let pos = start;
  const limit = Math.min(end, b.length);
  while (pos < limit) {
    let el: El;
    try {
      el = header(b, pos, end);
    } catch {
      return;
    }
    yield el;
    if (el.unknownSize) return;
    pos = el.dataEnd;
  }
}

const uint = (b: Uint8Array, s: number, e: number) => {
  let v = 0;
  for (let i = s; i < e; i++) v = v * 256 + b[i];
  return v;
};
const float = (b: Uint8Array, s: number, e: number) => {
  const dv = new DataView(b.buffer, b.byteOffset + s, e - s);
  return e - s === 4 ? dv.getFloat32(0) : dv.getFloat64(0);
};
const str = (b: Uint8Array, s: number, e: number) => new TextDecoder().decode(b.subarray(s, e)).replace(/\0+$/, "");

/* ---------- metadata ---------- */

function parseTracks(b: Uint8Array, s: number, e: number): MkvTrack[] {
  const tracks: MkvTrack[] = [];
  for (const te of children(b, s, e)) {
    if (te.id !== ID.TrackEntry) continue;
    const t: MkvTrack = { number: 0, type: "other", codec: "", isDefault: true, forced: false };
    let bcp47: string | undefined;
    for (const c of children(b, te.dataStart, te.dataEnd)) {
      switch (c.id) {
        case ID.TrackNumber:
          t.number = uint(b, c.dataStart, c.dataEnd);
          break;
        case ID.TrackType: {
          const v = uint(b, c.dataStart, c.dataEnd);
          t.type = v === 1 ? "video" : v === 2 ? "audio" : v === 0x11 ? "subtitle" : "other";
          break;
        }
        case ID.CodecID:
          t.codec = str(b, c.dataStart, c.dataEnd);
          break;
        case ID.CodecPrivate:
          t.codecPrivate = b.slice(c.dataStart, c.dataEnd);
          break;
        case ID.Language:
          t.lang = str(b, c.dataStart, c.dataEnd);
          break;
        case ID.LanguageBCP47:
          bcp47 = str(b, c.dataStart, c.dataEnd);
          break;
        case ID.Name:
          t.name = str(b, c.dataStart, c.dataEnd);
          break;
        case ID.FlagDefault:
          t.isDefault = uint(b, c.dataStart, c.dataEnd) === 1;
          break;
        case ID.FlagForced:
          t.forced = uint(b, c.dataStart, c.dataEnd) === 1;
          break;
        case ID.Audio:
          for (const a of children(b, c.dataStart, c.dataEnd)) {
            if (a.id === ID.SamplingFrequency) t.sampleRate = float(b, a.dataStart, a.dataEnd);
            if (a.id === ID.Channels) t.channels = uint(b, a.dataStart, a.dataEnd);
          }
          break;
      }
    }
    if (bcp47) t.lang = bcp47;
    tracks.push(t);
  }
  return tracks;
}

/** Reads the header: tracks, timescale and where the Cues are. */
export async function readMeta(read: ByteReader): Promise<MkvMeta> {
  let buf = await read(0, 512 * 1024 - 1);
  const ebml = header(buf, 0);
  if (ebml.id !== ID.EBML) throw new Error("Not a Matroska file.");
  const seg = header(buf, ebml.dataEnd);
  if (seg.id !== ID.Segment) throw new Error("No Matroska segment.");
  const segmentStart = seg.dataStart;
  const meta: MkvMeta = { segmentStart, timescale: 1_000_000, tracks: [] };
  const seeks = new Map<number, number>();

  for (const el of children(buf, seg.dataStart, seg.dataEnd)) {
    if (el.id === ID.Cluster) break;
    if (el.dataEnd > buf.length) continue; // handled through the SeekHead below
    if (el.id === ID.SeekHead) {
      for (const s of children(buf, el.dataStart, el.dataEnd)) {
        if (s.id !== ID.Seek) continue;
        let id = 0;
        let pos = -1;
        for (const f of children(buf, s.dataStart, s.dataEnd)) {
          if (f.id === ID.SeekID) id = uint(buf, f.dataStart, f.dataEnd);
          if (f.id === ID.SeekPosition) pos = uint(buf, f.dataStart, f.dataEnd);
        }
        if (id && pos >= 0) seeks.set(id, pos);
      }
    } else if (el.id === ID.Info) {
      for (const f of children(buf, el.dataStart, el.dataEnd)) {
        if (f.id === ID.TimestampScale) meta.timescale = uint(buf, f.dataStart, f.dataEnd);
        if (f.id === ID.Duration) meta.duration = float(buf, f.dataStart, f.dataEnd);
      }
    } else if (el.id === ID.Tracks) {
      meta.tracks = parseTracks(buf, el.dataStart, el.dataEnd);
    }
  }

  if (!meta.tracks.length && seeks.has(ID.Tracks)) {
    const at = segmentStart + seeks.get(ID.Tracks)!;
    buf = await read(at, at + 256 * 1024 - 1);
    const el = header(buf, 0);
    if (el.dataEnd > buf.length) buf = await read(at, at + el.dataEnd - 1);
    meta.tracks = parseTracks(buf, el.dataStart, el.dataEnd);
  }
  if (meta.duration) meta.duration = (meta.duration * meta.timescale) / 1e9; // → seconds
  meta.cuesPos = seeks.get(ID.Cues);
  return meta;
}

/** Reads the Cues index (seconds are converted later by the caller via timescale). */
export async function readCues(read: ByteReader, meta: MkvMeta): Promise<CuePoint[]> {
  if (meta.cuesPos === undefined) throw new Error("This file has no index (Cues).");
  const at = meta.segmentStart + meta.cuesPos;
  const head = await read(at, at + 15);
  const el = header(head, 0, Number.MAX_SAFE_INTEGER);
  if (el.id !== ID.Cues) throw new Error("Cues not found where the index says.");
  const buf = await read(at, at + el.dataEnd - 1);
  const out: CuePoint[] = [];
  for (const cp of children(buf, el.dataStart, el.dataEnd)) {
    if (cp.id !== ID.CuePoint) continue;
    let time = 0;
    for (const c of children(buf, cp.dataStart, cp.dataEnd)) {
      if (c.id === ID.CueTime) time = uint(buf, c.dataStart, c.dataEnd);
      if (c.id !== ID.CueTrackPositions) continue;
      const p: CuePoint = { time, track: 0, clusterPos: 0 };
      for (const f of children(buf, c.dataStart, c.dataEnd)) {
        const v = uint(buf, f.dataStart, f.dataEnd);
        if (f.id === ID.CueTrack) p.track = v;
        else if (f.id === ID.CueClusterPosition) p.clusterPos = v;
        else if (f.id === ID.CueRelativePosition) p.relPos = v;
        else if (f.id === ID.CueDuration) p.duration = v;
      }
      out.push(p);
    }
  }
  return out;
}

/* ---------- blocks ---------- */

type Block = { track: number; timecode: number; frames: Uint8Array[]; duration?: number };

/** Parses a (Simple)Block payload, including lacing. */
function parseBlock(b: Uint8Array, s: number, e: number): Block {
  const tn = vint(b, s);
  let pos = s + tn.length;
  const timecode = (b[pos] << 24) >> 16 | b[pos + 1]; // signed 16-bit
  const flags = b[pos + 2];
  pos += 3;
  const lacing = (flags >> 1) & 3;
  if (lacing === 0) return { track: tn.value, timecode, frames: [b.subarray(pos, e)] };

  const count = b[pos] + 1;
  pos += 1;
  const sizes: number[] = [];
  if (lacing === 1) {
    // Xiph
    for (let i = 0; i < count - 1; i++) {
      let size = 0;
      let byte: number;
      do {
        byte = b[pos++];
        size += byte;
      } while (byte === 255);
      sizes.push(size);
    }
  } else if (lacing === 3) {
    // EBML
    const first = vint(b, pos);
    pos += first.length;
    sizes.push(first.value);
    for (let i = 1; i < count - 1; i++) {
      const d = vint(b, pos);
      pos += d.length;
      const signed = d.value - (2 ** (7 * d.length - 1) - 1);
      sizes.push(sizes[i - 1] + signed);
    }
  } else {
    // fixed
    const each = Math.floor((e - pos) / count);
    for (let i = 0; i < count - 1; i++) sizes.push(each);
  }
  const used = sizes.reduce((a, x) => a + x, 0);
  sizes.push(e - pos - used);
  const frames: Uint8Array[] = [];
  for (const size of sizes) {
    frames.push(b.subarray(pos, pos + size));
    pos += size;
  }
  return { track: tn.value, timecode, frames };
}

/** A SimpleBlock or BlockGroup element at `pos`. */
function blockAt(b: Uint8Array, pos: number): Block | null {
  const el = header(b, pos);
  if (el.dataEnd > b.length) return null;
  if (el.id === ID.SimpleBlock) return parseBlock(b, el.dataStart, el.dataEnd);
  if (el.id !== ID.BlockGroup) return null;
  let block: Block | null = null;
  let duration: number | undefined;
  for (const c of children(b, el.dataStart, el.dataEnd)) {
    if (c.id === ID.Block) block = parseBlock(b, c.dataStart, c.dataEnd);
    if (c.id === ID.BlockDuration) duration = uint(b, c.dataStart, c.dataEnd);
  }
  if (block) block.duration = duration;
  return block;
}

/* ---------- subtitles ---------- */

export type SubtitleCue = { start: number; end: number; text: string };

async function pool<T>(items: T[], size: number, run: (item: T) => Promise<void>) {
  let i = 0;
  await Promise.all(
    Array.from({ length: Math.min(size, items.length) }, async () => {
      while (i < items.length) await run(items[i++]);
    }),
  );
}

/**
 * Pulls the text of one subtitle track out of the file using the Cues index,
 * reading only the few bytes of each subtitle block.
 */
export async function extractSubtitles(
  read: ByteReader,
  meta: MkvMeta,
  cues: CuePoint[],
  trackNo: number,
  from = 0,
  to = Infinity,
): Promise<SubtitleCue[]> {
  const track = meta.tracks.find((t) => t.number === trackNo);
  if (!track || track.type !== "subtitle") throw new Error("Not a subtitle track.");
  const all = cues.filter((c) => c.track === trackNo);
  if (!all.length) throw new Error("This subtitle track isn't in the file's index.");
  if (all.some((p) => p.relPos === undefined)) throw new Error("This file's index doesn't point at subtitle blocks.");

  const toSec = (t: number) => (t * meta.timescale) / 1e9;
  // a line that started up to 10s before the window may still be on screen
  const points = all.filter((p) => toSec(p.time) >= from - 10 && toSec(p.time) < to);
  if (!points.length) return [];
  const headerLen = new Map<number, number>();
  const clusterHeader = async (clusterPos: number) => {
    let len = headerLen.get(clusterPos);
    if (len === undefined) {
      const at = meta.segmentStart + clusterPos;
      const h = header(await read(at, at + 15), 0, Number.MAX_SAFE_INTEGER);
      len = h.dataStart;
      headerLen.set(clusterPos, len);
    }
    return len;
  };
  // Most muxers write every cluster header the same length, so guess from the first and verify each block.
  const typicalLen = await clusterHeader(points[0].clusterPos);

  const out: SubtitleCue[] = [];
  const ass = /ASS|SSA/i.test(track.codec);
  await pool(points, 12, async (p) => {
    const tryAt = async (len: number) => {
      const at = meta.segmentStart + p.clusterPos + len + p.relPos!;
      const buf = await read(at, at + 4095);
      const block = blockAt(buf, 0);
      return block && block.track === trackNo ? block : null;
    };
    let block = await tryAt(typicalLen).catch(() => null);
    if (!block) block = await tryAt(await clusterHeader(p.clusterPos)).catch(() => null);
    if (!block) return;
    let text = new TextDecoder().decode(block.frames[0]).trim();
    if (ass) text = text.split(",").slice(8).join(",").replace(/\{[^}]*\}/g, "").replace(/\\N/gi, "\n");
    if (!text) return;
    const start = toSec(p.time);
    const dur = block.duration ?? p.duration;
    out.push({ start, end: dur ? start + toSec(dur) : start + 3, text });
  });
  return out.sort((a, b) => a.start - b.start);
}

export function toVtt(cues: SubtitleCue[]): string {
  const ts = (s: number) => {
    const ms = Math.max(0, Math.round(s * 1000));
    const h = Math.floor(ms / 3_600_000);
    const m = Math.floor((ms % 3_600_000) / 60_000);
    const sec = Math.floor((ms % 60_000) / 1000);
    return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}:${String(sec).padStart(2, "0")}.${String(ms % 1000).padStart(3, "0")}`;
  };
  return "WEBVTT\n\n" + cues.map((c) => `${ts(c.start)} --> ${ts(c.end)}\n${c.text}\n`).join("\n");
}

/* ---------- audio ---------- */

export type AudioWindow = { start: number; end: number; frames: Uint8Array[] };

/** Clusters as (time in seconds, byte position) from the Cues, sorted and de-duplicated. */
export function clusterIndex(meta: MkvMeta, cues: CuePoint[]): { time: number; pos: number }[] {
  const seen = new Map<number, number>();
  for (const c of cues) {
    const t = (c.time * meta.timescale) / 1e9;
    const prev = seen.get(c.clusterPos);
    if (prev === undefined || t < prev) seen.set(c.clusterPos, t);
  }
  return [...seen.entries()].map(([pos, time]) => ({ pos, time })).sort((a, b) => a.pos - b.pos);
}

/**
 * Frames of one audio track covering roughly [from, from + seconds).
 * Reads the clusters for that span in one range request.
 */
export async function extractAudio(
  read: ByteReader,
  meta: MkvMeta,
  index: { time: number; pos: number }[],
  fileSize: number,
  trackNo: number,
  from: number,
  seconds: number,
): Promise<AudioWindow> {
  let i = 0;
  while (i + 1 < index.length && index[i + 1].time <= from) i++;
  let j = i + 1;
  while (j < index.length && index[j].time < from + seconds) j++;
  const startByte = meta.segmentStart + index[i].pos;
  const endByte = j < index.length ? meta.segmentStart + index[j].pos - 1 : fileSize - 1;
  const buf = await read(startByte, Math.min(endByte, startByte + 64 * 1024 * 1024 - 1));

  const toSec = (t: number) => (t * meta.timescale) / 1e9;
  const frames: Uint8Array[] = [];
  let start = -1;
  let last = 0;
  for (const cl of children(buf, 0, buf.length)) {
    if (cl.id !== ID.Cluster) continue;
    let clusterTs = 0;
    for (const c of children(buf, cl.dataStart, cl.dataEnd)) {
      if (c.id === ID.Timestamp) clusterTs = uint(buf, c.dataStart, c.dataEnd);
      if (c.id !== ID.SimpleBlock && c.id !== ID.BlockGroup) continue;
      if (c.dataEnd > buf.length) break;
      const block = blockAt(buf, c.start);
      if (!block || block.track !== trackNo) continue;
      const t = toSec(clusterTs + block.timecode);
      if (start < 0) start = t;
      last = t;
      frames.push(...block.frames);
    }
  }
  return { start: Math.max(0, start), end: last, frames };
}

/** Wraps raw AAC frames in ADTS headers so the browser's MediaSource can play them. */
export function adts(track: MkvTrack, frames: Uint8Array[]): Uint8Array<ArrayBuffer> {
  const RATES = [96000, 88200, 64000, 48000, 44100, 32000, 24000, 22050, 16000, 12000, 11025, 8000, 7350];
  let profile = 1; // AAC LC
  let freqIdx = RATES.indexOf(Math.round(track.sampleRate ?? 48000));
  let channels = track.channels ?? 2;
  const asc = track.codecPrivate;
  if (asc && asc.length >= 2) {
    const aot = asc[0] >> 3;
    profile = aot >= 1 && aot <= 4 ? aot - 1 : 1; // HE-AAC is signalled as LC with implicit SBR
    freqIdx = ((asc[0] & 7) << 1) | (asc[1] >> 7);
    channels = (asc[1] >> 3) & 15 || channels;
  } else if (/MAIN/.test(track.codec)) profile = 0;
  if (freqIdx < 0 || freqIdx > 12) freqIdx = 3;
  if (channels === 8) channels = 7; // 7.1 uses channel config 7

  const total = frames.reduce((n, f) => n + f.length + 7, 0);
  const out = new Uint8Array(total);
  let pos = 0;
  for (const f of frames) {
    const len = f.length + 7;
    out[pos] = 0xff;
    out[pos + 1] = 0xf1;
    out[pos + 2] = ((profile & 3) << 6) | ((freqIdx & 15) << 2) | ((channels >> 2) & 1);
    out[pos + 3] = ((channels & 3) << 6) | ((len >> 11) & 3);
    out[pos + 4] = (len >> 3) & 0xff;
    out[pos + 5] = ((len & 7) << 5) | 0x1f;
    out[pos + 6] = 0xfc;
    out.set(f, pos + 7);
    pos += len;
  }
  return out;
}

/** How the browser can play an embedded audio track on its own, if at all. */
export function audioStreamType(track: MkvTrack): "audio/aac" | "audio/mpeg" | null {
  if (track.codec.startsWith("A_AAC")) return "audio/aac";
  if (track.codec === "A_MPEG/L3") return "audio/mpeg";
  return null;
}
