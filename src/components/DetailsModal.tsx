"use client";

import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import type { Season, Title } from "@/lib/types";
import { episodeCode, latestEntry, playHref, progressRatio, watchHref } from "@/lib/playback";
import { formatRuntime, lengthLabel } from "@/lib/format";
import { useProgressMap } from "@/lib/storage";
import { useApp } from "./AppProvider";
import Artwork from "./Artwork";
import DownloadButton from "./DownloadButton";
import { CheckIcon, ChevronDownIcon, CloseIcon, PlayIcon } from "./icons";

export default function DetailsModal({ title }: { title: Title }) {
  const { titles, closeDetails, openDetails } = useApp();
  const progress = useProgressMap();
  const last = latestEntry(title, progress);
  const [season, setSeason] = useState(() => {
    const ep = last?.episodeId;
    return title.seasons?.find((s) => s.episodes.some((e) => e.id === ep))?.number ?? title.seasons?.[0]?.number ?? 1;
  });

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && closeDetails();
    document.addEventListener("keydown", onKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = prev;
    };
  }, [closeDetails]);

  const similar = useMemo(
    () =>
      titles
        .filter((t) => t.id !== title.id)
        .map((t) => ({ t, score: t.genres.filter((g) => title.genres.includes(g)).length + (t.type === title.type ? 0.5 : 0) }))
        .sort((a, b) => b.score - a.score)
        .slice(0, 6)
        .map((x) => x.t),
    [titles, title],
  );

  const resumeRatio = progressRatio(last);
  const playLabel = resumeRatio !== null ? "Resume" : "Play";
  const currentSeason = title.seasons?.find((s) => s.number === season);

  return (
    <div className="modal-backdrop" onMouseDown={(e) => e.target === e.currentTarget && closeDetails()}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={title.title}>
        <button className="modal-close" onClick={closeDetails} aria-label="Close">
          <CloseIcon />
        </button>

        <div className="modal-hero">
          <Artwork id={title.id} name={title.title} src={title.backdrop} eager />
          <div className="modal-hero-shade" />
          <div className="modal-hero-content">
            <h2 className="display-title">{title.title}</h2>
            <div className="modal-actions">
              <Link className="btn btn-play" href={playHref(title, progress)} onClick={closeDetails}>
                <PlayIcon /> {playLabel}
              </Link>
              {title.type === "movie" && <DownloadButton video={title.video} size="lg" />}
            </div>
            {resumeRatio !== null && (
              <div className="modal-resume">
                <div className="progress-track">
                  <i style={{ width: `${resumeRatio * 100}%` }} />
                </div>
              </div>
            )}
          </div>
        </div>

        <div className="modal-body">
          <div className="modal-grid">
            <div>
              <div className="meta-line">
                {title.year && <span className="meta-year">{title.year}</span>}
                {title.rating && <span className="badge-rating">{title.rating}</span>}
                {lengthLabel(title) && <span>{lengthLabel(title)}</span>}
                <span className="badge-hd">HD</span>
              </div>
              {title.tagline && <p className="modal-tagline">{title.tagline}</p>}
              {title.overview && <p className="modal-overview">{title.overview}</p>}
            </div>
            <div className="modal-side">
              {title.genres.length > 0 && (
                <p>
                  <span className="muted">Genres: </span>
                  {title.genres.join(", ")}
                </p>
              )}
              <p>
                <span className="muted">Type: </span>
                {title.type === "movie" ? "Movie" : "Series"}
              </p>
            </div>
          </div>

          {title.type === "series" && title.seasons && (
            <section className="episodes">
              <div className="episodes-head">
                <h3>Episodes</h3>
                <SeasonPicker seasons={title.seasons} value={season} onChange={setSeason} />
              </div>
              <ol className="episode-list">
                {currentSeason?.episodes.map((ep) => {
                  const r = progressRatio(progress[ep.id]);
                  return (
                    <li key={ep.id}>
                      <Link href={watchHref(title, ep)} className="episode" onClick={closeDetails}>
                        <span className="episode-num">{ep.number}</span>
                        <div className="episode-thumb">
                          <Artwork id={ep.id} name={ep.title} src={ep.still} />
                          <span className="episode-play">
                            <PlayIcon />
                          </span>
                          {r !== null && (
                            <div className="progress-track thin">
                              <i style={{ width: `${r * 100}%` }} />
                            </div>
                          )}
                        </div>
                        <div className="episode-text">
                          <div className="episode-title">
                            <span>{ep.title}</span>
                            <span className="muted">{formatRuntime(ep.durationMin) ?? episodeCode(ep)}</span>
                          </div>
                          {ep.overview && <p>{ep.overview}</p>}
                        </div>
                      </Link>
                      <DownloadButton video={ep.video} />
                    </li>
                  );
                })}
              </ol>
            </section>
          )}

          {similar.length > 0 && (
            <section className="similar">
              <h3>More Like This</h3>
              <div className="similar-grid">
                {similar.map((t) => (
                  <button key={t.id} className="similar-card" onClick={() => openDetails(t)}>
                    <Artwork id={t.id} name={t.title} src={t.backdrop} />
                    <div className="similar-body">
                      <div className="meta-line small">
                        {t.rating && <span className="badge-rating">{t.rating}</span>}
                        {t.year && <span>{t.year}</span>}
                        {lengthLabel(t) && <span className="muted">{lengthLabel(t)}</span>}
                      </div>
                      <strong>{t.title}</strong>
                      <p>{t.overview}</p>
                    </div>
                  </button>
                ))}
              </div>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}

const seasonName = (n: number) => (n === 0 ? "Specials" : `Season ${n}`);

/** Netflix-style season dropdown: "Season 1 ▾", opening a list with episode counts. */
function SeasonPicker({ seasons, value, onChange }: { seasons: Season[]; value: number; onChange: (n: number) => void }) {
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const outside = (e: MouseEvent) => !box.current?.contains(e.target as Node) && setOpen(false);
    // Escape closes the list first, not the whole details window
    const esc = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      e.stopImmediatePropagation();
      setOpen(false);
    };
    document.addEventListener("mousedown", outside);
    document.addEventListener("keydown", esc, true);
    return () => {
      document.removeEventListener("mousedown", outside);
      document.removeEventListener("keydown", esc, true);
    };
  }, [open]);

  return (
    <div className="season-picker" ref={box}>
      <button className="season-btn" onClick={() => setOpen((o) => !o)} aria-haspopup="listbox" aria-expanded={open}>
        {seasonName(value)}
        <ChevronDownIcon className={open ? "up" : ""} />
      </button>
      {open && (
        <ul className="season-list" role="listbox" aria-label="Seasons">
          {seasons.map((s) => (
            <li key={s.number}>
              <button
                role="option"
                aria-selected={s.number === value}
                className={s.number === value ? "sel" : ""}
                onClick={() => {
                  onChange(s.number);
                  setOpen(false);
                }}
              >
                <span>
                  {seasonName(s.number)} <small>({s.episodes.length} {s.episodes.length === 1 ? "Episode" : "Episodes"})</small>
                </span>
                {s.number === value && <CheckIcon />}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
