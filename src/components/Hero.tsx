"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import type { Title } from "@/lib/types";
import { episodesOf, playHref, progressRatio, latestEntry } from "@/lib/playback";
import { lengthLabel } from "@/lib/format";
import { useProgressMap } from "@/lib/storage";
import { HERO_PREVIEW } from "@/lib/config";
import { useApp } from "./AppProvider";
import Artwork from "./Artwork";
import { InfoIcon, PlayIcon, ReplayIcon, VolumeIcon } from "./icons";

export default function Hero({ title }: { title: Title }) {
  const { openDetails } = useApp();
  const progress = useProgressMap();
  const resume = progressRatio(latestEntry(title, progress)) !== null;
  const previewSrc = title.video?.src ?? episodesOf(title)[0]?.video.src;

  const root = useRef<HTMLElement>(null);
  const video = useRef<HTMLVideoElement>(null);
  const [armed, setArmed] = useState(false); // delay before mounting the preview
  const [showing, setShowing] = useState(false);
  const [muted, setMuted] = useState(true);
  const [ended, setEnded] = useState(false);

  useEffect(() => {
    // Drive videos are proxied through the server, so skip the autoplay teaser for them
    if (!HERO_PREVIEW || !previewSrc || previewSrc.startsWith("/api/")) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const t = window.setTimeout(() => setArmed(true), 2500);
    return () => window.clearTimeout(t);
  }, [previewSrc]);

  // pause the preview when the billboard scrolls out of view or the tab is hidden
  useEffect(() => {
    if (!armed) return;
    const el = root.current;
    const v = video.current;
    if (!el || !v) return;
    const io = new IntersectionObserver(([entry]) => {
      if (entry.intersectionRatio < 0.4 || document.hidden) v.pause();
      else if (!v.ended) v.play().catch(() => {});
    }, { threshold: [0, 0.4, 1] });
    io.observe(el);
    return () => io.disconnect();
  }, [armed]);

  const replay = () => {
    const v = video.current;
    if (!v) return;
    v.currentTime = Math.min(v.duration * 0.12, 90) || 0;
    setEnded(false);
    v.play().catch(() => {});
  };

  return (
    <section className="hero" ref={root}>
      <div className={`hero-media ${showing && !ended ? "is-playing" : ""}`}>
        <Artwork id={title.id} name={title.title} src={title.backdrop} className="hero-still" eager />
        {armed && previewSrc && (
          <video
            ref={video}
            className="hero-video"
            src={previewSrc}
            muted={muted}
            playsInline
            autoPlay
            preload="auto"
            onLoadedMetadata={(e) => {
              const v = e.currentTarget;
              // jump past opening credits
              v.currentTime = Math.min(v.duration * 0.12, 90) || 0;
            }}
            onPlaying={() => setShowing(true)}
            onTimeUpdate={(e) => {
              const v = e.currentTarget;
              // keep the teaser short
              if (v.currentTime > Math.min(v.duration * 0.12, 90) + 45) {
                v.pause();
                setEnded(true);
              }
            }}
            onEnded={() => setEnded(true)}
            onError={() => setArmed(false)}
          />
        )}
        <div className="hero-vignette" />
        <div className="hero-fade" />
      </div>

      <div className="hero-content">
        <div className="hero-kicker">
          <span className="kicker-mark">S</span>
          {title.type === "series" ? "SERIES" : "FILM"}
        </div>
        <h1 className={`display-title hero-title ${showing && !ended ? "shrink" : ""}`}>{title.title}</h1>
        <div className={`hero-copy ${showing && !ended ? "fade" : ""}`}>
          <div className="meta-line">
            {title.year && <span className="meta-year">{title.year}</span>}
            {lengthLabel(title) && <span>{lengthLabel(title)}</span>}
            <span className="muted">{title.genres.slice(0, 3).join(" • ")}</span>
          </div>
          <p className="hero-overview">{title.overview}</p>
        </div>
        <div className="hero-actions">
          <Link href={playHref(title, progress)} className="btn btn-play">
            <PlayIcon /> {resume ? "Resume" : "Play"}
          </Link>
          <button className="btn btn-glass" onClick={() => openDetails(title)}>
            <InfoIcon /> More Info
          </button>
        </div>
      </div>

      <div className="hero-side">
        {showing &&
          (ended ? (
            <button className="circle-btn ghost" onClick={replay} aria-label="Replay preview">
              <ReplayIcon />
            </button>
          ) : (
            <button className="circle-btn ghost" onClick={() => setMuted((m) => !m)} aria-label={muted ? "Unmute" : "Mute"}>
              <VolumeIcon level={muted ? 0 : 2} />
            </button>
          ))}
        {title.rating && <span className="hero-rating">{title.rating}</span>}
      </div>
    </section>
  );
}
