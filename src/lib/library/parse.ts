/** Helpers that turn messy file and folder names into clean titles. */

export const VIDEO_EXT = /\.(mp4|m4v|mkv|webm|mov|avi|wmv|ts|m2ts|mpg|mpeg|ogv)$/i;
export const SUB_EXT = /\.(srt|vtt)$/i;
export const AUDIO_EXT = /\.(m4a|aac|mp3|opus|oga|ogg|weba)$/i;
export const IMAGE_EXT = /\.(jpe?g|png|webp)$/i;

const stripExt = (name: string) => name.replace(/\.[a-z0-9]{2,4}$/i, "");

/** Words that mark the start of release junk: "Movie.2010.1080p.BluRay.x264-GRP" */
const JUNK =
  /\b(2160p|1080p|720p|576p|480p|4k|uhd|hdr10?|dv|bluray|blu-ray|brrip|bdrip|web-?dl|webrip|web|hdtv|dvdrip|remux|x26[45]|h\.?26[45]|hevc|avc|aac\d?(\.\d)?|ac3|dts(-hd)?|ddp?\d?(\.\d)?|atmos|10bit|8bit|proper|repack|extended|unrated|imax|yts|yify|rarbg|esub|dual audio|hindi|multi)\b/i;

const LANGS: Record<string, string> = {
  en: "English", eng: "English", english: "English",
  hi: "Hindi", hin: "Hindi", hindi: "Hindi",
  es: "Spanish", spa: "Spanish", fr: "French", fre: "French", fra: "French",
  de: "German", ger: "German", deu: "German", it: "Italian", ita: "Italian",
  ja: "Japanese", jpn: "Japanese", ko: "Korean", kor: "Korean",
  pt: "Portuguese", por: "Portuguese", ru: "Russian", rus: "Russian",
  ar: "Arabic", ara: "Arabic", zh: "Chinese", chi: "Chinese", zho: "Chinese",
  ta: "Tamil", tam: "Tamil", te: "Telugu", tel: "Telugu", bn: "Bengali", ben: "Bengali",
};

function tidy(s: string): string {
  return s
    .replace(/[._]+/g, " ")
    .replace(/\[[^\]]*\]|\{[^}]*\}/g, " ")
    .replace(/\s+-\s*$/, "")
    .replace(/\s{2,}/g, " ")
    .trim();
}

/** "The.Matrix.1999.1080p.BluRay.x264.mkv" → { title: "The Matrix", year: 1999 } */
export function parseMovieName(raw: string): { title: string; year?: number } {
  let s = tidy(stripExt(raw));
  let year: number | undefined;
  const y = s.match(/^(.+?)[\s(]+((?:19|20)\d{2})(?:\)|\b)/);
  if (y && y[1].trim().length > 0) {
    year = Number(y[2]);
    s = y[1];
  } else {
    const junk = s.search(JUNK);
    if (junk > 0) s = s.slice(0, junk);
  }
  s = s.replace(/[(\s-]+$/, "").trim();
  return { title: s || tidy(stripExt(raw)), year };
}

/** Reads S01E02 / 1x02 / "Episode 3" style markers. */
export function parseEpisodeName(raw: string): { season?: number; episode?: number; title?: string } {
  const s = tidy(stripExt(raw));
  let m = s.match(/\bS(\d{1,2})\s?E(\d{1,3})(?:\s?-?\s?E?\d{1,3})?\b/i) ?? s.match(/\b(\d{1,2})x(\d{1,3})\b/);
  if (m) {
    const after = s.slice((m.index ?? 0) + m[0].length);
    const junk = after.search(JUNK);
    const title = tidy((junk >= 0 ? after.slice(0, junk) : after).replace(/^[\s-]+/, ""));
    return { season: Number(m[1]), episode: Number(m[2]), title: title || undefined };
  }
  m = s.match(/\b(?:episode|ep|e)\s?(\d{1,3})\b/i);
  if (m) {
    // "E01 - Title" / "Episode 3. Title": keep the title after the number
    const after = s.slice((m.index ?? 0) + m[0].length);
    const junk = after.search(JUNK);
    const title = tidy((junk >= 0 ? after.slice(0, junk) : after).replace(/^[\s.:-]+/, ""));
    return { episode: Number(m[1]), title: title || undefined };
  }
  m = s.match(/^(\d{1,3})\b[\s.-]*(.*)$/);
  if (m) return { episode: Number(m[1]), title: tidy(m[2]) || undefined };
  return {};
}

/** "Season 2", "S02", "Series 2" → 2 */
export function parseSeasonFolder(name: string): number | undefined {
  const m = name.match(/^\s*(?:season|series|s)\s*0*(\d{1,2})\b/i);
  if (m) return Number(m[1]);
  if (/\bspecials?\b/i.test(name)) return 0;
  return undefined;
}

/** "Movie.en.srt" → { lang: "en", label: "English" } */
export function parseSubtitleLang(fileName: string): { lang: string; label: string } {
  const parts = stripExt(fileName).split(".");
  const flags = parts.slice(-3).map((p) => p.toLowerCase());
  const forced = flags.includes("forced");
  const sdh = flags.includes("sdh") || flags.includes("cc");
  const code = flags.reverse().find((p) => LANGS[p]);
  const label = (code ? LANGS[code] : "Subtitles") + (forced ? " (Forced)" : sdh ? " (SDH)" : "");
  return { lang: code ? code.slice(0, 2) : "und", label };
}

/**
 * Splits a trailing language tag off a file stem:
 * "Ex Machina (2015).hin" → { stem: "Ex Machina (2015)", lang: { lang: "hi", label: "Hindi" } }
 */
export function splitLangTag(fileName: string): { stem: string; lang?: { lang: string; label: string } } {
  let stem = stripExt(fileName);
  let lang: { lang: string; label: string } | undefined;
  // strip up to two trailing tags such as ".eng.forced" or ".hin"
  for (let i = 0; i < 2; i++) {
    const m = stem.match(/\.([a-z]{2,7})$/i);
    const tag = m?.[1].toLowerCase();
    if (!tag || !(LANGS[tag] || ["forced", "sdh", "cc"].includes(tag))) break;
    if (LANGS[tag] && !lang) lang = { lang: tag.slice(0, 2), label: LANGS[tag] };
    stem = stem.slice(0, -m![0].length);
  }
  return { stem, lang };
}

export const slugify = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 60) || "title";

/** Files that are almost never the main feature. */
export const isExtra = (name: string) => /\b(sample|trailer|teaser|featurette|behind the scenes|deleted scene)s?\b/i.test(tidy(name));
