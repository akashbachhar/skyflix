"use client";

import Link from "next/link";
import type { Title } from "@/lib/types";
import { latestEntry, playHref, progressRatio } from "@/lib/playback";
import { lengthLabel } from "@/lib/format";
import { useProgressMap } from "@/lib/storage";
import { useApp } from "./AppProvider";
import Artwork from "./Artwork";
import { ChevronDownIcon, PlayIcon } from "./icons";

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
