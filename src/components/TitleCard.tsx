"use client";

import Link from "next/link";
import type { Title } from "@/lib/types";
import { latestEntry, playHref, progressRatio } from "@/lib/playback";
import { lengthLabel } from "@/lib/format";
import { useProgressMap } from "@/lib/storage";
import { useApp } from "./AppProvider";
import Artwork from "./Artwork";
import { ChevronDownIcon, PlayIcon } from "./icons";

const HOVER_SCALE = 1.32; // keep in step with .card:hover in globals.css

/**
 * A hovered card grows from its centre, unless that would push it past the edge of
 * its row or grid (inside the page margins, and on screen): then it grows inward.
 */
function growInward(e: React.SyntheticEvent<HTMLElement>) {
  const card = e.currentTarget;
  const r = card.getBoundingClientRect();
  const box = card.parentElement;
  let left = 0;
  let right = document.documentElement.clientWidth;
  if (box) {
    const b = box.getBoundingClientRect();
    const cs = getComputedStyle(box);
    left = Math.max(left, b.left + parseFloat(cs.paddingLeft));
    right = Math.min(right, b.right - parseFloat(cs.paddingRight));
  }
  const grow = (r.width * (HOVER_SCALE - 1)) / 2;
  card.style.transformOrigin = r.left - grow < left + 4 ? "left center" : r.right + grow > right - 4 ? "right center" : "";
}

export default function TitleCard({ title, showProgress }: { title: Title; showProgress?: boolean }) {
  const { openDetails } = useApp();
  const progress = useProgressMap();
  const ratio = showProgress ? progressRatio(latestEntry(title, progress)) : null;
  const stop = (e: React.SyntheticEvent) => e.stopPropagation();

  return (
    <div
      className="card"
      role="button"
      tabIndex={0}
      aria-label={title.title}
      onClick={() => openDetails(title)}
      onKeyDown={(e) => e.key === "Enter" && openDetails(title)}
      onMouseEnter={growInward}
      onFocus={growInward}
    >
      <div className="card-media">
        <Artwork id={title.id} name={title.title} src={title.backdrop} />
        <div className="card-shade" />
        <span className="card-name">{title.title}</span>
        {ratio !== null && (
          <div className="progress-track card-progress">
            <i style={{ width: `${ratio * 100}%` }} />
          </div>
        )}
      </div>
      <div className="card-info" onClick={stop}>
        <div className="card-actions">
          <Link href={playHref(title, progress)} className="circle-btn solid" aria-label={`Play ${title.title}`}>
            <PlayIcon />
          </Link>
          <button className="circle-btn push-right" onClick={() => openDetails(title)} aria-label="More info" title="More info">
            <ChevronDownIcon />
          </button>
        </div>
        <div className="meta-line small">
          {title.rating && <span className="badge-rating">{title.rating}</span>}
          {lengthLabel(title) && <span>{lengthLabel(title)}</span>}
          <span className="badge-hd">HD</span>
        </div>
        <div className="card-genres">
          {title.genres.slice(0, 3).map((g) => (
            <span key={g}>{g}</span>
          ))}
        </div>
      </div>
    </div>
  );
}
