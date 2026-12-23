"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, type PointerEvent as RPointerEvent } from "react";
import type { Playback } from "@/lib/playback";
import type { AudioTrack, SubtitleTrack, VideoSource } from "@/lib/types";
import { formatTime } from "@/lib/format";
import { getPrefs, getProgress, savePrefs, saveProgress, saveSubStyle, SUB_SIZES, useSubStyle } from "@/lib/storage";
import { NEXT_EPISODE_COUNTDOWN, SEEK_STEP } from "@/lib/config";
import { Monogram } from "../Logo";
import {
  ArrowLeftIcon,
  Back10Icon,
  CheckIcon,
  ExitFullscreenIcon,
  Fwd10Icon,
  FullscreenIcon,
  MinusIcon,
  NextIcon,
  OpacityIcon,
  PauseIcon,
  PipIcon,
  PlayIcon,
  PlusIcon,
  ReplayIcon,
  SpeedIcon,
  SubtitlesIcon,
  TextSizeIcon,
  VolumeIcon,
} from "../icons";
import { useSubtitles } from "./useSubtitles";
import { StreamedAudio } from "./streamedAudio";
import { directSrc, useMediaSrc } from "@/lib/directMedia";

const SPEEDS = [0.5, 0.75, 1, 1.25, 1.5, 2];
const HIDE_AFTER_MS = 3000;
const NO_TRACKS: SubtitleTrack[] = [];
const NO_AUDIO: AudioTrack[] = [];

type Flash = { key: number; kind: "play" | "pause" | "back" | "fwd" | "text"; text?: string };
type Menu = null | "speed" | "subs";

type Props = Playback & { titleId: string; backHref: string; tracksPending?: boolean };

/** Subtitles to start with: the viewer's language, else a track the file marks as default. */
function pickSubtitle(tracks: SubtitleTrack[], prefs: { subtitleLang: string | null; subtitlesOff?: boolean }): number {
  if (prefs.subtitlesOff) return -1;
  if (prefs.subtitleLang) {
    const i = tracks.findIndex((t) => t.lang === prefs.subtitleLang);
    if (i >= 0) return i;
  }
  return tracks.findIndex((t) => t.default);
}

/**
 * Audio to start with (-1 = the sound inside the video itself): the viewer's last
 * language if this file has it, else the language the file marks as default.
 */
function pickAudio(tracks: AudioTrack[], builtIn: string | undefined, preferred: string | null | undefined, ok: (t: AudioTrack) => boolean): number {
  if (preferred) {
    if (preferred === builtIn) return -1;
    const i = tracks.findIndex((t) => t.lang === preferred && ok(t));
    if (i >= 0) return i;
  }
  return tracks.findIndex((t) => t.default && ok(t));
}

/* ---------- phones and tablets: turn to landscape in fullscreen ---------- */

type LockableOrientation = ScreenOrientation & { lock?: (o: string) => Promise<void> };
const isTouchDevice = () => typeof window !== "undefined" && window.matchMedia("(pointer: coarse)").matches;

/** Turns the screen sideways for a wide video (Android Chrome; iOS turns with the device itself). */
function lockLandscape(v: HTMLVideoElement | null) {
  if (!isTouchDevice()) return;
  const tall = v && v.videoWidth && v.videoHeight && v.videoHeight > v.videoWidth;
  if (tall) return; // a portrait video stays upright
  (screen.orientation as LockableOrientation | undefined)?.lock?.("landscape").catch(() => {});
}

function unlockRotation() {
  try {
    screen.orientation?.unlock?.();
  } catch {
    /* not locked / not supported */
  }
}

const clamp = (n: number, lo: number, hi: number) => Math.min(hi, Math.max(lo, n));

function describeError(err: MediaError | null): string {
  switch (err?.code) {
    case MediaError.MEDIA_ERR_SRC_NOT_SUPPORTED:
      return "This file can't be played in your browser. Its format or codec isn't supported. MP4 or WebM with H.264/VP9 video and AAC/Opus audio works everywhere.";
    case MediaError.MEDIA_ERR_NETWORK:
      return "The video stopped loading because of a network problem.";
    case MediaError.MEDIA_ERR_DECODE:
      return "The video file seems to be damaged, or it uses an encoding your device can't decode.";
    default:
      return "Something went wrong while playing this title.";
  }
}

export default function Player(p: Props) {
  const router = useRouter();
  const wrap = useRef<HTMLDivElement>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const bar = useRef<HTMLDivElement>(null);
  const hideTimer = useRef<number | undefined>(undefined);
  const lastSave = useRef(0);
  const flashKey = useRef(0);

  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [buffered, setBuffered] = useState(0);
  const [volume, setVolume] = useState(1);
  const [muted, setMuted] = useState(false);
  const [rate, setRate] = useState(1);
  const [loading, setLoading] = useState(true);
  /** the video is held while the chosen language loads (the video's own events don't know) */
  const [audioWait, setAudioWait] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [ended, setEnded] = useState(false);
  const [fullscreen, setFullscreen] = useState(false);
  const [idle, setIdle] = useState(false);
  const [menu, setMenu] = useState<Menu>(null);
  const [hover, setHover] = useState<{ pct: number; t: number } | null>(null);
  const [scrub, setScrub] = useState<number | null>(null);
  const [flash, setFlash] = useState<Flash | null>(null);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [pipSupported, setPipSupported] = useState(false);

  // tracks inside the file, when the page didn't have them yet (Drive was slow)
  const [embedded, setEmbedded] = useState<Pick<VideoSource, "audioLabel" | "audioLang" | "audioTracks" | "subtitles"> | null>(null);
  const video = useMemo(
    () =>
      embedded
        ? {
            ...p.video,
            audioLabel: embedded.audioLabel ?? p.video.audioLabel,
            audioLang: embedded.audioLang ?? p.video.audioLang,
            audioTracks: [...(embedded.audioTracks ?? []), ...(p.video.audioTracks ?? [])],
            subtitles: [...(embedded.subtitles ?? []), ...(p.video.subtitles ?? [])],
          }
        : p.video,
    [embedded, p.video],
  );

  const tracks = video.subtitles ?? NO_TRACKS;
  const tracksLoading = !!p.tracksPending && !embedded;
  const subs = useSubtitles(videoRef, tracks);
  // straight from Google Drive when possible (see lib/directMedia.ts)
  const mediaSrc = useMediaSrc(p.video);
  const subStyle = useSubStyle();

  /* ---------- audio languages ----------
   * Browsers can't switch the audio tracks inside a video file, so other languages
   * are separate audio files. When one is chosen, the video is muted and that file
   * plays in sync with it.
   */
  const audioTracks = video.audioTracks ?? NO_AUDIO;
  const canPlay = (t: AudioTrack) => !t.unavailable && (!t.stream || StreamedAudio.supported(t.stream));
  const audioRef = useRef<HTMLAudioElement>(null);
  const extActive = useRef(false);
  const pendingVol = useRef({ vol: 1, mute: false });
  const [audioSel, setAudioSel] = useState(-1);
  const builtInAudio = video.audioLabel ?? (audioTracks.length ? "Original audio" : "Default");

  /** The element that currently makes the sound. */
  const soundEl = useCallback(() => (extActive.current ? audioRef.current : videoRef.current), []);

  useEffect(() => {
    const v = videoRef.current;
    const a = audioRef.current;
    if (audioSel < 0 || !v || !a) return;
    const track = audioTracks[audioSel];
    // a separate audio file plays directly; a track inside the video file is streamed in pieces
    const streamed = track.stream ? new StreamedAudio(a, track.src, track.stream, v.currentTime, v.duration) : null;
    if (!streamed) a.src = directSrc(track.src);
    a.volume = pendingVol.current.vol;
    a.muted = pendingVol.current.mute;
    a.playbackRate = v.playbackRate;

    const sync = () => {
      const d = a.currentTime - v.currentTime;
      if (Math.abs(d) > 0.5) {
        a.currentTime = v.currentTime; // far off: jump
        a.playbackRate = v.playbackRate;
      } else if (Math.abs(d) > 0.04) {
        a.playbackRate = v.playbackRate * (d > 0 ? 0.96 : 1.04); // slightly off: catch up smoothly
      } else {
        a.playbackRate = v.playbackRate;
      }
    };
    const play = () => {
      sync();
      if (!v.paused) a.play().catch(blocked);
    };
    // the browser refused to start the sound (no click on the page yet): stop the
    // muted video too, so the next press of Play starts both together
    const blocked = (e: unknown) => {
      if ((e as DOMException)?.name !== "NotAllowedError" || v.paused) return;
      v.pause();
      flashKey.current += 1;
      setFlash({ key: flashKey.current, kind: "text", text: "Press play for sound" });
    };
    const pause = () => a.pause();
    const rate = () => (a.playbackRate = v.playbackRate);
    // while the chosen audio is still loading, hold the video so nothing plays silently
    let held = false;
    const hold = () => {
      if (held || v.paused || v.ended || a.readyState >= 3) return;
      held = true;
      v.pause();
      setAudioWait(true);
    };
    const release = () => {
      if (!held || a.readyState < 3) return;
      held = false;
      setAudioWait(false);
      v.play().catch(() => {});
    };
    const seeked = () => {
      streamed?.seekHint(v.currentTime);
      a.currentTime = v.currentTime;
      play();
      window.setTimeout(hold, 300);
    };
    // move the audio as soon as a jump starts, so both load at the same time
    // (and a download for the old position stops)
    const seeking = () => {
      streamed?.seekHint(v.currentTime);
      if (Math.abs(a.currentTime - v.currentTime) > 0.5) a.currentTime = v.currentTime;
    };

    a.currentTime = v.currentTime;
    play();
    a.addEventListener("loadedmetadata", seeked);
    a.addEventListener("waiting", hold);
    a.addEventListener("canplay", release);
    a.addEventListener("canplaythrough", release);
    v.addEventListener("play", play);
    v.addEventListener("playing", play);
    v.addEventListener("pause", pause);
    v.addEventListener("waiting", pause);
    v.addEventListener("ended", pause);
    v.addEventListener("seeking", seeking);
    v.addEventListener("seeked", seeked);
    v.addEventListener("ratechange", rate);
    const drift = window.setInterval(() => {
      if (v.paused) return;
      if (a.readyState < 3) return hold();
      if (a.paused) a.play().catch(blocked);
      else sync();
    }, 500);
    return () => {
      window.clearInterval(drift);
      a.removeEventListener("loadedmetadata", seeked);
      a.removeEventListener("waiting", hold);
      a.removeEventListener("canplay", release);
      a.removeEventListener("canplaythrough", release);
      if (held) {
        setAudioWait(false);
        v.play().catch(() => {});
      }
      v.removeEventListener("play", play);
      v.removeEventListener("playing", play);
      v.removeEventListener("pause", pause);
      v.removeEventListener("waiting", pause);
      v.removeEventListener("ended", pause);
      v.removeEventListener("seeking", seeking);
      v.removeEventListener("seeked", seeked);
      v.removeEventListener("ratechange", rate);
      a.pause();
      if (streamed) streamed.dispose();
      else {
        a.removeAttribute("src");
        a.load();
      }
    };
  }, [audioSel, audioTracks]);


  const showUi = !idle || !playing || menu !== null || scrub !== null || !!error || ended;

  /* ---------- helpers ---------- */

  const poke = useCallback(() => {
    setIdle(false);
    window.clearTimeout(hideTimer.current);
    hideTimer.current = window.setTimeout(() => setIdle(true), HIDE_AFTER_MS);
  }, []);

  const showFlash = useCallback((kind: Flash["kind"], text?: string) => {
    flashKey.current += 1;
    setFlash({ key: flashKey.current, kind, text });
  }, []);

  const persist = useCallback(() => {
    const v = videoRef.current;
    if (!v || !Number.isFinite(v.duration) || !v.duration) return;
    saveProgress(p.progressKey, { t: v.currentTime, d: v.duration, titleId: p.titleId, episodeId: p.episodeId });
  }, [p.progressKey, p.titleId, p.episodeId]);

  const togglePlay = useCallback(() => {
    const v = videoRef.current;
    if (!v) return;
    if (v.paused || v.ended) {
      v.play().catch(() => {});
      // start the chosen language inside the click itself, so the browser allows the sound
      if (extActive.current) audioRef.current?.play().catch(() => {});
      showFlash("play");
    } else {
      v.pause();
      showFlash("pause");
    }
  }, [showFlash]);

  const seekBy = useCallback(
    (delta: number) => {
      const v = videoRef.current;
      if (!v || !Number.isFinite(v.duration)) return;
      v.currentTime = clamp(v.currentTime + delta, 0, v.duration);
      showFlash(delta < 0 ? "back" : "fwd");
      poke();
    },
    [poke, showFlash],
  );

  const setVol = useCallback(
    (value: number) => {
      const el = soundEl();
      if (!el) return;
      el.volume = clamp(value, 0, 1);
      el.muted = el.volume === 0;
    },
    [soundEl],
  );

  const toggleMute = useCallback(() => {
    const el = soundEl();
    if (!el) return;
    if (el.muted && el.volume === 0) el.volume = 0.5;
    el.muted = !el.muted;
  }, [soundEl]);

  const toggleFullscreen = useCallback(() => {
    const el = wrap.current as (HTMLDivElement & { webkitRequestFullscreen?: () => void }) | null;
    const v = videoRef.current as (HTMLVideoElement & { webkitEnterFullscreen?: () => void }) | null;
    const doc = document as Document & { webkitFullscreenElement?: Element; webkitExitFullscreen?: () => void };
    if (document.fullscreenElement || doc.webkitFullscreenElement) {
      // second press: back to normal, and let the screen turn freely again
      unlockRotation();
      if (document.exitFullscreen) document.exitFullscreen().catch(() => {});
      else doc.webkitExitFullscreen?.();
    } else if (el?.requestFullscreen) {
      el.requestFullscreen({ navigationUI: "hide" })
        .then(() => lockLandscape(v))
        .catch(() => {});
    } else if (el?.webkitRequestFullscreen) {
      el.webkitRequestFullscreen();
    } else {
      v?.webkitEnterFullscreen?.(); // iPhone: its own fullscreen player, which turns with the phone
    }
  }, []);

  const togglePip = useCallback(async () => {
    const v = videoRef.current;
    if (!v) return;
    try {
      if (document.pictureInPictureElement) await document.exitPictureInPicture();
      else await v.requestPictureInPicture();
    } catch {
      /* not allowed */
    }
  }, []);

  const changeRate = useCallback(
    (r: number) => {
      const v = videoRef.current;
      if (v) v.playbackRate = r;
      showFlash("text", `${r}×`);
    },
    [showFlash],
  );

  const chooseSub = useCallback(
    (i: number) => {
      subs.select(i);
      savePrefs({ subtitleLang: i >= 0 ? tracks[i].lang : null, subtitlesOff: i < 0 });
      showFlash("text", i >= 0 ? tracks[i].label : "Subtitles off");
    },
    [subs, tracks, showFlash],
  );

  const chooseAudio = useCallback(
    (i: number) => {
      const v = videoRef.current;
      const from = soundEl();
      if (!v || !from) return;
      if (i >= 0 && !canPlay(audioTracks[i])) return;
      pendingVol.current = { vol: from.volume, mute: from.muted };
      extActive.current = i >= 0;
      if (i < 0) {
        audioRef.current?.pause();
        v.volume = pendingVol.current.vol;
        v.muted = pendingVol.current.mute;
      } else {
        v.muted = true;
      }
      setAudioSel(i);
      savePrefs({ audioLang: i >= 0 ? audioTracks[i].lang : (video.audioLang ?? null) });
      showFlash("text", i >= 0 ? audioTracks[i].label : builtInAudio);
    },
    [soundEl, audioTracks, builtInAudio, showFlash, video.audioLang],
  );

  const goNext = useCallback(() => {
    if (p.next) router.push(p.next.href);
  }, [p.next, router]);

  /* ---------- setup ---------- */

  useEffect(() => {
    const v = videoRef.current;
    if (!v) return;
    const prefs = getPrefs();
    v.volume = prefs.volume;
    v.muted = prefs.muted;
    setPipSupported(typeof document !== "undefined" && "pictureInPictureEnabled" in document && document.pictureInPictureEnabled);
    {
      const i = pickSubtitle(tracks, prefs);
      if (i >= 0) subs.select(i);
    }
    {
      const i = pickAudio(audioTracks, video.audioLang, prefs.audioLang, canPlay);
      if (i >= 0) window.setTimeout(() => chooseAudio(i), 0); // once the video element is ready
    }
    poke();
    return () => window.clearTimeout(hideTimer.current);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // the page gave up waiting for the file's tracks: fetch them here and offer them when they arrive
  useEffect(() => {
    const id = p.tracksPending ? p.video.src.match(/^\/api\/stream\/([\w-]+)$/)?.[1] : undefined;
    if (!id) return;
    let cancelled = false;
    (async () => {
      for (let attempt = 0; attempt < 3 && !cancelled; attempt++) {
        try {
          const res = await fetch(`/api/tracks/${id}`);
          if (res.ok) {
            const data = await res.json();
            if (!cancelled) setEmbedded({ audioLabel: data.audioLabel ?? undefined, audioLang: data.audioLang ?? undefined, audioTracks: data.audioTracks, subtitles: data.subtitles });
            return;
          }
        } catch {
          /* retry */
        }
        await new Promise((r) => setTimeout(r, 3000));
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [p.tracksPending, p.video.src]);

  // apply saved language choices to tracks that arrived late
  const appliedLate = useRef(false);
  useEffect(() => {
    if (!embedded || appliedLate.current) return;
    appliedLate.current = true;
    const prefs = getPrefs();
    const timer = window.setTimeout(() => {
      if (subs.active < 0) {
        const i = pickSubtitle(tracks, prefs);
        if (i >= 0) subs.select(i);
      }
      if (audioSel < 0) {
        const i = pickAudio(audioTracks, video.audioLang, prefs.audioLang, canPlay);
        if (i >= 0) chooseAudio(i);
      }
    }, 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded]);

  // save progress when leaving the page or closing the tab
  useEffect(() => {
    const onHide = () => persist();
    window.addEventListener("pagehide", onHide);
    return () => {
      window.removeEventListener("pagehide", onHide);
      persist();
    };
  }, [persist]);

  useEffect(() => {
    const onFs = () => {
      const on = !!document.fullscreenElement;
      setFullscreen(on);
      if (!on) unlockRotation(); // left with the back gesture / Esc
    };
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);

  // lock screen / media keys / headset buttons
  useEffect(() => {
    if (!("mediaSession" in navigator)) return;
    navigator.mediaSession.metadata = new MediaMetadata({
      title: p.subheading ? `${p.heading} · ${p.subheading}` : p.heading,
      artist: "Skyflix",
      artwork: p.artwork ? [{ src: p.artwork, sizes: "1280x720", type: "image/jpeg" }] : [],
    });
    const ms = navigator.mediaSession;
    ms.setActionHandler("play", () => videoRef.current?.play());
    ms.setActionHandler("pause", () => videoRef.current?.pause());
    ms.setActionHandler("seekbackward", () => seekBy(-SEEK_STEP));
    ms.setActionHandler("seekforward", () => seekBy(SEEK_STEP));
    ms.setActionHandler("nexttrack", p.next ? goNext : null);
    return () => {
      (["play", "pause", "seekbackward", "seekforward", "nexttrack"] as const).forEach((a) => ms.setActionHandler(a, null));
    };
  }, [p.heading, p.subheading, p.artwork, p.next, seekBy, goNext]);

  // next-episode countdown
  useEffect(() => {
    if (countdown === null) return;
    if (countdown <= 0) {
      goNext();
      return;
    }
    const t = window.setTimeout(() => setCountdown((c) => (c === null ? null : c - 1)), 1000);
    return () => window.clearTimeout(t);
  }, [countdown, goNext]);

  /* ---------- keyboard ---------- */

  const keyHandler = useRef<(e: KeyboardEvent) => void>(() => {});
  useEffect(() => {
  keyHandler.current = (e: KeyboardEvent) => {
    const target = e.target as HTMLElement;
    if (target.closest("input, select, textarea")) return;
    if (e.metaKey || e.ctrlKey || e.altKey) return;
    const v = videoRef.current;
    if (!v) return;
    let handled = true;
    switch (e.key) {
      case " ":
      case "k":
      case "K":
        togglePlay();
        break;
      case "ArrowLeft":
      case "j":
      case "J":
        seekBy(-SEEK_STEP);
        break;
      case "ArrowRight":
      case "l":
      case "L":
        seekBy(SEEK_STEP);
        break;
      case "ArrowUp": {
        const el = soundEl() ?? v;
        setVol(el.volume + 0.1);
        el.muted = false;
        showFlash("text", `Volume ${Math.round(el.volume * 100)}%`);
        break;
      }
      case "ArrowDown": {
        const el = soundEl() ?? v;
        setVol(el.volume - 0.1);
        showFlash("text", `Volume ${Math.round(el.volume * 100)}%`);
        break;
      }
      case "m":
      case "M": {
        toggleMute();
        const el = soundEl() ?? v;
        showFlash("text", el.muted ? "Muted" : "Sound on");
        break;
      }
      case "f":
      case "F":
        toggleFullscreen();
        break;
      case "c":
      case "C":
        if (tracks.length) chooseSub(subs.active + 1 >= tracks.length ? -1 : subs.active + 1);
        break;
      case "n":
      case "N":
        if (p.next) goNext();
        break;
      case ">":
        changeRate(SPEEDS[Math.min(SPEEDS.indexOf(v.playbackRate) + 1, SPEEDS.length - 1)] ?? 1);
        break;
      case "<":
        changeRate(SPEEDS[Math.max(SPEEDS.indexOf(v.playbackRate) - 1, 0)] ?? 1);
        break;
      case "Escape":
        if (menu) setMenu(null);
        else handled = false;
        break;
      case "Home":
        v.currentTime = 0;
        break;
      case "End":
        if (Number.isFinite(v.duration)) v.currentTime = v.duration - 1;
        break;
      default:
        if (/^[0-9]$/.test(e.key) && Number.isFinite(v.duration)) {
          v.currentTime = (Number(e.key) / 10) * v.duration;
        } else handled = false;
    }
    if (handled) {
      e.preventDefault();
      poke();
    }
  };
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => keyHandler.current(e);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  /* ---------- seek bar ---------- */

  const ratioAt = (clientX: number) => {
    const r = bar.current?.getBoundingClientRect();
    if (!r || !r.width) return 0;
    return clamp((clientX - r.left) / r.width, 0, 1);
  };

  const onBarDown = (e: RPointerEvent<HTMLDivElement>) => {
    if (!duration) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    setScrub(ratioAt(e.clientX) * duration);
  };
  const onBarMove = (e: RPointerEvent<HTMLDivElement>) => {
    if (!duration) return;
    const r = ratioAt(e.clientX);
    setHover({ pct: r * 100, t: r * duration });
    if (scrub !== null) setScrub(r * duration);
  };
  const onBarUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (scrub === null) return;
    const v = videoRef.current;
    if (v) v.currentTime = ratioAt(e.clientX) * duration;
    setScrub(null);
    if (e.pointerType !== "mouse") setHover(null);
  };

  /* ---------- surface (click / tap) ---------- */

  const onSurfaceUp = (e: RPointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    if (menu) {
      setMenu(null);
      return;
    }
    if (e.pointerType === "mouse") {
      togglePlay();
      poke();
    } else if (idle) {
      poke(); // first tap reveals the controls
    } else {
      setIdle(true);
    }
  };

  /* ---------- derived ---------- */

  const shown = scrub ?? time;
  const pct = duration ? (shown / duration) * 100 : 0;
  const bufPct = duration ? (buffered / duration) * 100 : 0;
  const volLevel: 0 | 1 | 2 = muted || volume === 0 ? 0 : volume < 0.5 ? 1 : 2;
  const remaining = duration - time;
  const nearEnd = !!p.next && duration > 0 && remaining < 30 && remaining > 0 && !ended;

  return (
    <div
      ref={wrap}
      className={`player ${showUi ? "ui-on" : "ui-off"}`}
      onPointerMove={(e) => e.pointerType === "mouse" && poke()}
    >
      <video
        ref={videoRef}
        className="player-video"
        src={mediaSrc}
        autoPlay
        playsInline
        preload="auto"
        onPlay={() => {
          setPlaying(true);
          setEnded(false);
          setCountdown(null);
        }}
        onPause={() => {
          setPlaying(false);
          persist();
        }}
        onLoadedMetadata={(e) => {
          const v = e.currentTarget;
          setDuration(v.duration);
          const saved = getProgress(p.progressKey);
          if (saved && saved.t > 5 && saved.t < v.duration - 20) {
            v.currentTime = saved.t;
            showFlash("text", `Resuming from ${formatTime(saved.t)}`);
          }
        }}
        onDurationChange={(e) => setDuration(e.currentTarget.duration)}
        onTimeUpdate={(e) => {
          const v = e.currentTarget;
          setTime(v.currentTime);
          if (Date.now() - lastSave.current > 5000) {
            lastSave.current = Date.now();
            persist();
          }
        }}
        onProgress={(e) => {
          const v = e.currentTarget;
          for (let i = 0; i < v.buffered.length; i++) {
            if (v.buffered.start(i) <= v.currentTime + 0.5 && v.buffered.end(i) >= v.currentTime) {
              setBuffered(v.buffered.end(i));
              return;
            }
          }
        }}
        onWaiting={() => setLoading(true)}
        onSeeking={() => setLoading(true)}
        onCanPlay={() => setLoading(false)}
        onPlaying={() => setLoading(false)}
        onSeeked={() => setLoading(false)}
        onVolumeChange={(e) => {
          if (extActive.current) return; // a separate audio file is playing; its volume is what counts
          const v = e.currentTarget;
          setVolume(v.volume);
          setMuted(v.muted);
          savePrefs({ volume: v.volume, muted: v.muted });
        }}
        onRateChange={(e) => setRate(e.currentTarget.playbackRate)}
        onEnded={() => {
          setEnded(true);
          setPlaying(false);
          persist();
          if (p.next) setCountdown(NEXT_EPISODE_COUNTDOWN);
        }}
        onError={(e) => {
          setError(describeError(e.currentTarget.error));
          setLoading(false);
        }}
      >
      </video>

      {/* other audio languages (separate files), kept in sync with the video */}
      <audio
        ref={audioRef}
        preload="auto"
        onVolumeChange={(e) => {
          if (!extActive.current) return;
          const a = e.currentTarget;
          setVolume(a.volume);
          setMuted(a.muted);
          savePrefs({ volume: a.volume, muted: a.muted });
        }}
      />

      {/* click / tap surface */}
      <div className="player-surface" onPointerUp={onSurfaceUp} onDoubleClick={toggleFullscreen} />

      {/* subtitles, rendered by us so they can move out of the way of the controls */}
      {(subs.cue || menu === "subs") && (
        <div
          className={`player-cue raised-${menu === "subs" ? "menu" : showUi ? "y" : "n"} ${subStyle.bg < 0.2 ? "outlined" : ""} ${subs.cue ? "" : "is-sample"}`}
          style={{ "--cue-scale": SUB_SIZES[subStyle.size], "--cue-bg": subStyle.bg } as React.CSSProperties}
        >
          {/* with the menu open and nothing being said, a sample line shows the chosen look */}
          {(subs.cue || "This is how subtitles will look").split("\n").map((line, i) => (
            <span key={i}>{line}</span>
          ))}
        </div>
      )}

      {(loading || audioWait) && !error && (
        <div className="player-spinner" aria-label="Loading">
          <Monogram className="spinner-mark" />
          <div className="spinner-ring" />
        </div>
      )}

      {flash && (
        <div key={flash.key} className={`player-flash ${flash.kind === "text" ? "is-text" : ""}`} onAnimationEnd={() => setFlash(null)}>
          {flash.kind === "play" && <PlayIcon />}
          {flash.kind === "pause" && <PauseIcon />}
          {flash.kind === "back" && <Back10Icon />}
          {flash.kind === "fwd" && <Fwd10Icon />}
          {flash.kind === "text" && <span>{flash.text}</span>}
        </div>
      )}

      {!playing && !loading && !audioWait && !error && !ended && (
        <button className="player-bigplay" onClick={togglePlay} aria-label="Play">
          <PlayIcon />
        </button>
      )}

      {/* top bar */}
      <div className="player-top">
        <Link href={p.backHref} className="player-back" aria-label="Back to browse">
          <ArrowLeftIcon />
        </Link>
        {!playing && !error && (
          <div className="player-paused-info">
            <span className="muted">You&apos;re watching</span>
            <h1>{p.heading}</h1>
            {p.subheading && <h2>{p.subheading}</h2>}
          </div>
        )}
      </div>

      {nearEnd && p.next && (
        <button className="player-next-pill" onClick={goNext}>
          <NextIcon /> Next Episode
        </button>
      )}

      {/* bottom controls */}
      <div className="player-bottom" onPointerUp={(e) => e.stopPropagation()}>
        <div className="seek-row">
          <div
            ref={bar}
            className={`seek ${scrub !== null ? "scrubbing" : ""}`}
            onPointerDown={onBarDown}
            onPointerMove={onBarMove}
            onPointerUp={onBarUp}
            onPointerLeave={() => scrub === null && setHover(null)}
            role="slider"
            aria-label="Seek"
            aria-valuemin={0}
            aria-valuemax={Math.round(duration)}
            aria-valuenow={Math.round(shown)}
            aria-valuetext={formatTime(shown)}
            tabIndex={-1}
          >
            <div className="seek-rail">
              <div className="seek-buffer" style={{ width: `${bufPct}%` }} />
              {hover && <div className="seek-hover" style={{ width: `${hover.pct}%` }} />}
              <div className="seek-fill" style={{ width: `${pct}%` }} />
            </div>
            <div className="seek-thumb" style={{ left: `${pct}%` }} />
            {(hover || scrub !== null) && (
              <div className="seek-tip" style={{ left: `${scrub !== null ? pct : hover!.pct}%` }}>
                {formatTime(scrub ?? hover!.t)}
              </div>
            )}
          </div>
          <span className="seek-time">{formatTime(duration ? duration - shown : 0)}</span>
        </div>

        <div className="ctrl-row">
          <div className="ctrl-group">
            <button className="ctrl" onClick={togglePlay} aria-label={playing ? "Pause (space)" : "Play (space)"} title={playing ? "Pause" : "Play"}>
              {playing ? <PauseIcon /> : <PlayIcon />}
            </button>
            <button className="ctrl" onClick={() => seekBy(-SEEK_STEP)} aria-label="Back 10 seconds" title="Back 10s (←)">
              <Back10Icon />
            </button>
            <button className="ctrl" onClick={() => seekBy(SEEK_STEP)} aria-label="Forward 10 seconds" title="Forward 10s (→)">
              <Fwd10Icon />
            </button>
            <div className="volume">
              <button className="ctrl" onClick={toggleMute} aria-label={muted ? "Unmute (m)" : "Mute (m)"} title="Mute (m)">
                <VolumeIcon level={volLevel} />
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.01}
                value={muted ? 0 : volume}
                onChange={(e) => {
                  const el = soundEl();
                  if (!el) return;
                  el.volume = Number(e.target.value);
                  el.muted = el.volume === 0;
                }}
                aria-label="Volume"
                style={{ "--fill": `${(muted ? 0 : volume) * 100}%` } as React.CSSProperties}
              />
            </div>
            <span className="ctrl-time">
              {formatTime(shown)} / {formatTime(duration)}
            </span>
          </div>

          <div className="ctrl-title">
            <strong>{p.heading}</strong>
            {p.subheading && <span>{p.subheading}</span>}
          </div>

          <div className="ctrl-group right">
            {p.next && (
              <button className="ctrl" onClick={goNext} aria-label="Next episode (n)" title="Next episode (n)">
                <NextIcon />
              </button>
            )}
            {
              <div className="menu-anchor">
                <button
                  className={`ctrl ${subs.active >= 0 || audioSel >= 0 ? "on" : ""}`}
                  onClick={() => setMenu(menu === "subs" ? null : "subs")}
                  aria-label="Audio and subtitles (c)"
                  title="Audio & Subtitles (c)"
                >
                  <SubtitlesIcon />
                </button>
                {menu === "subs" && (
                  <div className="menu lang-menu">
                    <div className="lang-col">
                      <h4>Audio</h4>
                      <button className={audioSel === -1 ? "sel" : ""} onClick={() => chooseAudio(-1)}>
                        <CheckIcon /> {builtInAudio}
                      </button>
                      {audioTracks.map((t, i) =>
                        canPlay(t) ? (
                          <button key={t.src} className={audioSel === i ? "sel" : ""} onClick={() => chooseAudio(i)}>
                            <CheckIcon /> {t.label}
                          </button>
                        ) : (
                          <button key={t.src} disabled className="na" title={t.unavailable ?? "Your browser can't play this track"}>
                            <CheckIcon /> {t.label}
                            <small>{t.unavailable ?? "Not supported in this browser"}</small>
                          </button>
                        ),
                      )}
                    </div>
                    <div className="lang-col">
                      <h4>Subtitles</h4>
                      <button className={subs.active === -1 ? "sel" : ""} onClick={() => chooseSub(-1)}>
                        <CheckIcon /> Off
                      </button>
                      {tracks.map((t, i) => (
                        <button key={t.src} className={subs.active === i ? "sel" : ""} onClick={() => chooseSub(i)}>
                          <CheckIcon /> {t.label}
                          {subs.active === i && !subs.ready[i] && <small>Loading…</small>}
                        </button>
                      ))}
                      {tracks.length === 0 && (
                        <p className="lang-none">{tracksLoading ? "Checking the file…" : "No subtitles in this file"}</p>
                      )}
                      {tracks.length > 0 && (
                        <div className="sub-style">
                          <div className="sub-row sub-size" title="Text size">
                            <button
                              className="sub-step"
                              onClick={() => saveSubStyle({ size: subStyle.size - 1 })}
                              disabled={subStyle.size <= 0}
                              aria-label="Smaller subtitles"
                              title="Smaller"
                            >
                              <MinusIcon />
                            </button>
                            <TextSizeIcon className="sub-row-icon" />
                            <button
                              className="sub-step"
                              onClick={() => saveSubStyle({ size: subStyle.size + 1 })}
                              disabled={subStyle.size >= SUB_SIZES.length - 1}
                              aria-label="Bigger subtitles"
                              title="Bigger"
                            >
                              <PlusIcon />
                            </button>
                          </div>
                          <div className="sub-row" title="Background">
                            <OpacityIcon className="sub-row-icon" />
                            <input
                              type="range"
                              min={0}
                              max={100}
                              step={5}
                              value={Math.round(subStyle.bg * 100)}
                              onChange={(e) => saveSubStyle({ bg: Number(e.target.value) / 100 })}
                              aria-label="Subtitle background"
                              style={{ "--fill": `${subStyle.bg * 100}%` } as React.CSSProperties}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            }
            <div className="menu-anchor">
              <button className="ctrl" onClick={() => setMenu(menu === "speed" ? null : "speed")} aria-label="Playback speed" title="Playback speed (< >)">
                <SpeedIcon />
              </button>
              {menu === "speed" && (
                <div className="menu speed-menu">
                  <h4>Playback Speed</h4>
                  <div className="speed-scale">
                    {SPEEDS.map((s) => (
                      <button key={s} className={rate === s ? "sel" : ""} onClick={() => changeRate(s)}>
                        <i />
                        <span>{s === 1 ? "1× (Normal)" : `${s}×`}</span>
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
            {pipSupported && (
              <button className="ctrl" onClick={togglePip} aria-label="Picture in picture" title="Picture in picture">
                <PipIcon />
              </button>
            )}
            <button className="ctrl" onClick={toggleFullscreen} aria-label="Fullscreen (f)" title="Fullscreen (f)">
              {fullscreen ? <ExitFullscreenIcon /> : <FullscreenIcon />}
            </button>
          </div>
        </div>
      </div>

      {/* end of title */}
      {ended && (
        <div className="player-end">
          {p.next ? (
            <div className="end-card">
              <span className="muted">Up next</span>
              <h3>{p.next.label}</h3>
              <div className="end-actions">
                <button className="btn btn-play" onClick={goNext}>
                  <PlayIcon /> Play Now {countdown !== null && <span className="count">({countdown})</span>}
                </button>
                {countdown !== null && (
                  <button className="btn btn-glass" onClick={() => setCountdown(null)}>
                    Cancel
                  </button>
                )}
              </div>
            </div>
          ) : (
            <div className="end-card">
              <h3>{p.heading}</h3>
              <div className="end-actions">
                <button
                  className="btn btn-play"
                  onClick={() => {
                    const v = videoRef.current;
                    if (v) {
                      v.currentTime = 0;
                      v.play().catch(() => {});
                    }
                  }}
                >
                  <ReplayIcon /> Watch Again
                </button>
                <Link className="btn btn-glass" href={p.backHref}>
                  Back to Browse
                </Link>
              </div>
            </div>
          )}
        </div>
      )}

      {error && (
        <div className="player-error">
          <h3>Playback error</h3>
          <p>{error}</p>
          <div className="end-actions">
            <button className="btn btn-play" onClick={() => window.location.reload()}>
              Try Again
            </button>
            <Link className="btn btn-glass" href={p.backHref}>
              Back to Browse
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
