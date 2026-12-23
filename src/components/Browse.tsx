"use client";

import { useMemo } from "react";
import type { CatalogRow, Title } from "@/lib/types";
import { isInProgress, latestEntry } from "@/lib/playback";
import { useProgressMap } from "@/lib/storage";
import { useApp } from "./AppProvider";
import Hero from "./Hero";
import Row from "./Row";
import TitleGrid from "./TitleGrid";

/**
 * Home: billboard + Movies and Series rows.
 * Category pages: billboard + a grid of everything in that category.
 */
export default function Browse({
  featured,
  rows = [],
  grid,
  heading,
  filter,
}: {
  featured?: Title;
  rows?: CatalogRow[];
  grid?: Title[];
  heading?: string;
  filter?: Title["type"];
}) {
  const { titles } = useApp();
  const progress = useProgressMap();

  const continueWatching = useMemo(
    () =>
      titles
        .filter((t) => (!filter || t.type === filter) && isInProgress(t, progress))
        .sort((a, b) => (latestEntry(b, progress)?.at ?? 0) - (latestEntry(a, progress)?.at ?? 0)),
    [titles, progress, filter],
  );

  const empty = !rows.length && !grid?.length;

  return (
    <main className="browse">
      {featured ? <Hero title={featured} /> : <div className="nav-spacer" />}
      <div className={`rows ${featured ? "overlap" : ""}`}>
        {continueWatching.length > 0 && <Row name="Continue Watching" items={continueWatching} showProgress />}
        {rows.map((r) => (
          <Row key={r.id} name={r.name} items={r.items} />
        ))}
        {grid && grid.length > 0 && (
          <section className="category">
            {heading && <h2 className="row-title">{heading}</h2>}
            <TitleGrid items={grid} />
          </section>
        )}
        {empty && (
          <div className="empty">
            <p>Nothing here yet.</p>
            <p className="muted">Add videos to your Google Drive folder and they&apos;ll show up within a few minutes.</p>
          </div>
        )}
      </div>
    </main>
  );
}
