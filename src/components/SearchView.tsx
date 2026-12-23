"use client";

import { useMemo } from "react";
import { episodesOf } from "@/lib/playback";
import { useApp } from "./AppProvider";
import TitleGrid from "./TitleGrid";

const norm = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "");

export default function SearchView({ query }: { query: string }) {
  const { titles } = useApp();
  const q = norm(query.trim());

  const results = useMemo(() => {
    if (!q) return [];
    return titles
      .map((t) => {
        let score = 0;
        const name = norm(t.title);
        if (name.startsWith(q)) score += 10;
        else if (name.includes(q)) score += 6;
        if (t.genres.some((g) => norm(g).includes(q))) score += 4;
        if (episodesOf(t).some((e) => norm(e.title).includes(q))) score += 3;
        if (norm(t.overview).includes(q)) score += 1;
        if (t.year && String(t.year) === q) score += 5;
        return { t, score };
      })
      .filter((r) => r.score > 0)
      .sort((a, b) => b.score - a.score)
      .map((r) => r.t);
  }, [titles, q]);

  return (
    <main className="page">
      {results.length ? (
        <>
          <p className="search-label muted">
            Results for <strong>&ldquo;{query}&rdquo;</strong>
          </p>
          <TitleGrid items={results} />
        </>
      ) : (
        <div className="empty">
          <p>{q ? <>Nothing in your library matches &ldquo;{query}&rdquo;.</> : "Start typing to search your library."}</p>
          {q && <p className="muted">Try a different title, genre or episode name.</p>}
        </div>
      )}
    </main>
  );
}
