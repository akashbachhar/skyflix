"use client";

import { useEffect, useState } from "react";
import { playableMime } from "./mime";
import type { VideoSource } from "./types";

/*
 * Straight-from-Drive playback. A service worker (public/media-sw.js) serves
 * /media/<id> by fetching from Google Drive with a short-lived token, so the video
 * never passes through the Skyflix server. Where service workers can't run (plain
 * http on a LAN address, private windows, a hard reload) the server route is used.
 */

const SW_URL = "/media-sw.js";

export function registerMediaWorker() {
  if (typeof navigator === "undefined" || !("serviceWorker" in navigator) || !window.isSecureContext) return;
  navigator.serviceWorker.register(SW_URL, { scope: "/" }).catch(() => {});
}

const driveId = (src: string) => src.match(/^\/api\/stream\/([\w-]+)$/)?.[1];

/** /media/<id>, which the worker answers from Drive. */
export function mediaUrl(video: VideoSource, opts: { download?: boolean } = {}): string | null {
  const id = driveId(video.src);
  if (!id) return null;
  const q = new URLSearchParams();
  if (video.file?.size) q.set("size", String(video.file.size));
  q.set("type", playableMime(video.mime ?? "", video.file?.name ?? ""));
  if (opts.download && video.file?.name) q.set("download", video.file.name);
  return `/media/${id}?${q}`;
}

/** A plain file address (e.g. a separate audio-language file), straight from Drive when possible. */
export function directSrc(src: string): string {
  const id = driveId(src);
  return id && directReady() ? `/media/${id}` : src;
}

/** The worker is running and handling this page's requests. */
export const directReady = () => typeof navigator !== "undefined" && !!navigator.serviceWorker?.controller;

/**
 * The address to play a video from: straight from Drive when the worker is ready
 * (waiting a moment for it on the very first visit), else the server route.
 * Undefined until decided, so the video doesn't start on one and switch.
 */
export function useMediaSrc(video: VideoSource): string | undefined {
  const [src, setSrc] = useState<string>();
  // decided once per file (not again when other details of the video change)
  const { src: base, mime } = video;
  const size = video.file?.size;
  const name = video.file?.name;
  useEffect(() => {
    const video: VideoSource = { src: base, mime, file: size && name ? { size, name } : undefined };
    let done = false;
    const pick = (direct: boolean) => {
      if (done) return;
      done = true;
      setSrc((direct && mediaUrl(video)) || video.src);
    };
    const sw = typeof navigator !== "undefined" && "serviceWorker" in navigator && window.isSecureContext ? navigator.serviceWorker : null;
    if (!sw || !driveId(video.src)) {
      queueMicrotask(() => pick(false));
      return;
    }
    if (sw.controller) {
      queueMicrotask(() => pick(true));
      return;
    }
    // first visit: the worker installs and takes over within a moment
    const onChange = () => pick(!!sw.controller);
    sw.addEventListener("controllerchange", onChange);
    const timer = window.setTimeout(() => pick(!!sw.controller), 2500);
    return () => {
      done = true;
      sw.removeEventListener("controllerchange", onChange);
      window.clearTimeout(timer);
    };
  }, [base, mime, size, name]);
  return src;
}
