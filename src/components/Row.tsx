"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { Title } from "@/lib/types";
import TitleCard from "./TitleCard";
import { ChevronLeftIcon, ChevronRightIcon } from "./icons";

export default function Row({ name, items, showProgress }: { name: string; items: Title[]; showProgress?: boolean }) {
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

  const measure = useCallback(() => {
    const el = track.current;
    if (!el) return;
    setEdges({ start: el.scrollLeft < 8, end: el.scrollLeft + el.clientWidth >= el.scrollWidth - 8 });
  }, []);

  useEffect(() => {
    measure();
    window.addEventListener("resize", measure);
    return () => window.removeEventListener("resize", measure);
  }, [measure, items.length]);

  const page = (dir: 1 | -1) => {
    const el = track.current;
    if (el) el.scrollBy({ left: dir * el.clientWidth * 0.92, behavior: "smooth" });
  };

  if (!items.length) return null;

  return (
    <section className="row">
      <h2 className="row-title">{name}</h2>
      <div className="row-frame">
        {!edges.start && (
          <button className="row-arrow left" onClick={() => page(-1)} aria-label="Scroll left">
            <ChevronLeftIcon />
          </button>
        )}
        <div className="row-track" ref={track} onScroll={measure}>
          {items.map((t) => (
            <TitleCard key={t.id} title={t} showProgress={showProgress} />
          ))}
        </div>
        {!edges.end && (
          <button className="row-arrow right" onClick={() => page(1)} aria-label="Scroll right">
            <ChevronRightIcon />
          </button>
        )}
      </div>
    </section>
  );
}
