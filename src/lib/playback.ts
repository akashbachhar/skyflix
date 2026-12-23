import type { Episode, Title, VideoSource } from "./types";

export type ProgressEntry = {
  /** seconds watched */
  t: number;
  /** total duration in seconds */
  d: number;
  /** last updated (epoch ms) */
  at: number;
  titleId: string;
  episodeId?: string;
};

export type ProgressMap = Record<string, ProgressEntry>;

export type Playback = {
  video: VideoSource;
  heading: string;
  subheading?: string;
  progressKey: string;
  episodeId?: string;
  artwork?: string;
  next?: { href: string; label: string; still?: string };
};

export const episodesOf = (t: Title): Episode[] => t.seasons?.flatMap((s) => s.episodes) ?? [];

export const watchHref = (t: Title, ep?: Episode) =>
  ep ? `/watch/${t.id}?ep=${encodeURIComponent(ep.id)}` : `/watch/${t.id}`;

export const episodeCode = (ep: Episode) => `S${ep.season}:E${ep.number}`;

export function resolvePlayback(t: Title, episodeId?: string): Playback | null {
  if (t.type === "movie") {
    if (!t.video) return null;
    return { video: t.video, heading: t.title, progressKey: t.id, artwork: t.backdrop };
  }
  const eps = episodesOf(t);
  if (!eps.length) return null;
  let i = episodeId ? eps.findIndex((e) => e.id === episodeId) : 0;
  if (i < 0) i = 0;
  const ep = eps[i];
  const nextEp = eps[i + 1];
  return {
    video: ep.video,
    heading: t.title,
    subheading: `${episodeCode(ep)} “${ep.title}”`,
    progressKey: ep.id,
    episodeId: ep.id,
    artwork: ep.still ?? t.backdrop,
    next: nextEp && {
      href: watchHref(t, nextEp),
      label: `${episodeCode(nextEp)} ${nextEp.title}`,
      still: nextEp.still,
    },
  };
}

const FINISHED = 0.95;

/** Most recent progress entry for a title (any episode). */
export function latestEntry(t: Title, progress: ProgressMap): ProgressEntry | undefined {
  let best: ProgressEntry | undefined;
  for (const e of Object.values(progress)) {
    if (e.titleId === t.id && (!best || e.at > best.at)) best = e;
  }
  return best;
}

/** Where "Play" should take you: resumes the last episode, or moves on if it was finished. */
export function playHref(t: Title, progress: ProgressMap): string {
  if (t.type === "movie") return watchHref(t);
  const eps = episodesOf(t);
  const last = latestEntry(t, progress);
  if (!last?.episodeId) return watchHref(t, eps[0]);
  const i = eps.findIndex((e) => e.id === last.episodeId);
  if (i < 0) return watchHref(t, eps[0]);
  const finished = last.d > 0 && last.t / last.d >= FINISHED;
  return watchHref(t, finished && eps[i + 1] ? eps[i + 1] : eps[i]);
}

/** 0..1 ratio for the card progress bar, or null if not in progress. */
export function progressRatio(entry?: ProgressEntry): number | null {
  if (!entry || !entry.d) return null;
  const r = entry.t / entry.d;
  return r > 0.01 && r < FINISHED ? r : null;
}

export function isInProgress(t: Title, progress: ProgressMap): boolean {
  const last = latestEntry(t, progress);
  if (!last) return false;
  if (progressRatio(last) !== null) return true;
  // finished an episode but there is a next one waiting
  if (t.type === "series" && last.episodeId) {
    const eps = episodesOf(t);
    const i = eps.findIndex((e) => e.id === last.episodeId);
    return i >= 0 && i < eps.length - 1;
  }
  return false;
}
