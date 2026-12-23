"use client";

import { useCallback, useEffect, useRef, useState, type RefObject } from "react";
import type { SubtitleTrack } from "@/lib/types";

type Cue = { start: number; end: number; text: string };

/** Subtitles inside the video file are fetched this many seconds at a time. */
const WINDOW = 300;

const isEmbedded = (src: string) => src.startsWith("/api/subtitles/");

const stripTags = (s: string) => s.replace(/<[^>]+>/g, "").replace(/\{\\[^}]+\}/g, "");

function seconds(ts: string): number {
  const parts = ts.replace(",", ".").split(":").map(Number);
  return parts.reduce((acc, x) => acc * 60 + x, 0);
}

/** Parses SRT or WebVTT text into cues. */
function parseCues(text: string): Cue[] {
  const out: Cue[] = [];
  const blocks = text.replace(/^﻿/, "").replace(/\r/g, "").split(/\n{2,}/);
  for (const block of blocks) {
    const lines = block.split("\n");
    const at = lines.findIndex((l) => l.includes("-->"));
    if (at < 0) continue;
    const m = lines[at].match(/((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})\s*-->\s*((?:\d+:)?\d{1,2}:\d{2}[.,]\d{1,3})/);
    if (!m) continue;
    const body = stripTags(lines.slice(at + 1).join("\n")).trim();
    if (body) out.push({ start: seconds(m[1]), end: seconds(m[2]), text: body });
  }
  return out.sort((a, b) => a.start - b.start);
}

/**
 * Loads subtitles and exposes the line to show right now; the player draws it itself.
 * Separate .srt/.vtt files are loaded whole. Subtitles inside the video file are
 * loaded a few minutes at a time around the playhead, so they appear quickly.
 */
export function useSubtitles(videoRef: RefObject<HTMLVideoElement | null>, tracks: SubtitleTrack[]) {
  const [active, setActive] = useState(-1);
  const [cue, setCue] = useState("");
  const [ready, setReady] = useState<boolean[]>([]);

  // per track: cues so far, and which windows are loaded or loading
  const store = useRef(new Map<number, { cues: Cue[]; windows: Set<number>; whole: boolean }>());

  const markReady = useCallback((i: number) => {
    setReady((r) => {
      if (r[i]) return r;
      const next = [...r];
      next[i] = true;
      return next;
    });
  }, []);

  const ensure = useCallback(
    (i: number, t: number) => {
      const track = tracks[i];
      if (!track) return;
      let s = store.current.get(i);
      if (!s) {
        s = { cues: [], windows: new Set(), whole: !isEmbedded(track.src) };
        store.current.set(i, s);
      }
      const state = s;
      const load = async (url: string, key: number) => {
        state.windows.add(key);
        try {
          const res = await fetch(url);
          if (!res.ok) throw new Error(String(res.status));
          const fresh = parseCues(await res.text());
          const seen = new Set(state.cues.map((c) => `${c.start}|${c.text}`));
          state.cues = [...state.cues, ...fresh.filter((c) => !seen.has(`${c.start}|${c.text}`))].sort((a, b) => a.start - b.start);
          markReady(i);
        } catch {
          setTimeout(() => state.windows.delete(key), 4000); // try again in a few seconds
        }
      };
      if (state.whole) {
        if (!state.windows.has(-1)) void load(track.src, -1);
        return;
      }
      const w = Math.max(0, Math.floor(t / WINDOW));
      for (const k of [w, w + 1]) {
        if (!state.windows.has(k)) void load(`${track.src}&from=${k * WINDOW}&to=${(k + 1) * WINDOW}`, k);
      }
    },
    [tracks, markReady],
  );

  // follow the video: load what's needed and pick the current line
  useEffect(() => {
    const v = videoRef.current;
    if (!v || active < 0) return;
    const update = () => {
      const t = v.currentTime;
      ensure(active, t);
      const cues = store.current.get(active)?.cues ?? [];
      const now = cues.filter((c) => c.start <= t && t < c.end).map((c) => c.text);
      setCue(now.join("\n"));
    };
    update();
    v.addEventListener("timeupdate", update);
    v.addEventListener("seeked", update);
    return () => {
      v.removeEventListener("timeupdate", update);
      v.removeEventListener("seeked", update);
    };
  }, [active, ensure, videoRef]);

  const select = useCallback(
    (i: number) => {
      setActive(i);
      if (i >= 0) ensure(i, videoRef.current?.currentTime ?? 0);
    },
    [ensure, videoRef],
  );

  return { active, ready, cue: active >= 0 ? cue : "", select };
}
