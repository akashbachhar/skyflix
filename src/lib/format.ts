import type { Title } from "./types";

export function formatTime(sec: number): string {
  if (!Number.isFinite(sec) || sec < 0) sec = 0;
  const s = Math.floor(sec % 60);
  const m = Math.floor((sec / 60) % 60);
  const h = Math.floor(sec / 3600);
  const ss = String(s).padStart(2, "0");
  return h ? `${h}:${String(m).padStart(2, "0")}:${ss}` : `${m}:${ss}`;
}

export function formatRuntime(min?: number): string | undefined {
  if (!min) return undefined;
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h ? `${h}h ${m}m` : `${m}m`;
}

export function lengthLabel(t: Title): string | undefined {
  if (t.type === "movie") return formatRuntime(t.durationMin);
  const seasons = t.seasons?.length ?? 0;
  if (seasons > 1) return `${seasons} Seasons`;
  const eps = t.seasons?.[0]?.episodes.length ?? 0;
  return eps ? `${eps} Episode${eps === 1 ? "" : "s"}` : undefined;
}

/** Stable hue per title, used for generated artwork. */
export function hueFor(id: string): number {
  let h = 0;
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) >>> 0;
  return h % 360;
}
