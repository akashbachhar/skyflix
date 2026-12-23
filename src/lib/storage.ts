"use client";

import { useSyncExternalStore } from "react";
import type { ProgressEntry, ProgressMap } from "./playback";

/** Tiny localStorage-backed store that React can subscribe to. */
function createStore<T>(key: string, initial: T) {
  let cache: T | undefined;
  const listeners = new Set<() => void>();

  const get = (): T => {
    if (cache !== undefined) return cache;
    try {
      const raw = localStorage.getItem(key);
      cache = raw ? (JSON.parse(raw) as T) : initial;
    } catch {
      cache = initial;
    }
    return cache;
  };

  const set = (value: T) => {
    cache = value;
    try {
      localStorage.setItem(key, JSON.stringify(value));
    } catch {
      /* storage full or disabled */
    }
    listeners.forEach((l) => l());
  };

  const subscribe = (listener: () => void) => {
    listeners.add(listener);
    const onStorage = (e: StorageEvent) => {
      if (e.key === key) {
        cache = undefined;
        listener();
      }
    };
    window.addEventListener("storage", onStorage);
    return () => {
      listeners.delete(listener);
      window.removeEventListener("storage", onStorage);
    };
  };

  const use = () => useSyncExternalStore(subscribe, get, () => initial);

  return { get, set, use };
}

/* ---------- Watch progress ---------- */

const EMPTY_PROGRESS: ProgressMap = {};
const progressStore = createStore<ProgressMap>("skyflix:progress", EMPTY_PROGRESS);

export const useProgressMap = () => progressStore.use();

export function getProgress(key: string): ProgressEntry | undefined {
  return progressStore.get()[key];
}

export function saveProgress(key: string, entry: Omit<ProgressEntry, "at">) {
  progressStore.set({ ...progressStore.get(), [key]: { ...entry, at: Date.now() } });
}

export function clearProgress(titleId: string) {
  const next = { ...progressStore.get() };
  for (const [k, v] of Object.entries(next)) if (v.titleId === titleId) delete next[k];
  progressStore.set(next);
}

/* ---------- Player preferences ---------- */

/** How subtitles look. */
export type SubStyle = {
  /** step on SUB_SIZES (0 = smallest) */
  size: number;
  /** opacity of the box behind the text, 0 (none) to 1 (solid black) */
  bg: number;
};
/** Text sizes, as a multiple of the normal size. */
export const SUB_SIZES = [0.7, 0.85, 1, 1.2, 1.45, 1.75];
export const DEFAULT_SUB_STYLE: SubStyle = { size: 2, bg: 0.55 };

export type PlayerPrefs = {
  volume: number;
  muted: boolean;
  subtitleLang: string | null;
  /** the viewer turned subtitles off themselves (so default tracks stay off) */
  subtitlesOff?: boolean;
  audioLang?: string | null;
  subStyle?: SubStyle;
};
const DEFAULT_PREFS: PlayerPrefs = { volume: 1, muted: false, subtitleLang: null };
const prefsStore = createStore<PlayerPrefs>("skyflix:player", DEFAULT_PREFS);

export const getPrefs = () => ({ ...DEFAULT_PREFS, ...prefsStore.get() });
/** Subtitle look, kept in sync across open tabs. */
export const useSubStyle = (): SubStyle => cleanStyle(prefsStore.use().subStyle);
export const saveSubStyle = (patch: Partial<SubStyle>) => savePrefs({ subStyle: cleanStyle({ ...getPrefs().subStyle, ...patch }) });

function cleanStyle(s: Partial<SubStyle> | undefined): SubStyle {
  const size = typeof s?.size === "number" ? Math.round(s.size) : DEFAULT_SUB_STYLE.size;
  const bg = typeof s?.bg === "number" ? s.bg : DEFAULT_SUB_STYLE.bg;
  return { size: Math.min(SUB_SIZES.length - 1, Math.max(0, size)), bg: Math.min(1, Math.max(0, bg)) };
}
export const savePrefs = (patch: Partial<PlayerPrefs>) => prefsStore.set({ ...getPrefs(), ...patch });
