"use client";

import type { Title } from "@/lib/types";
import TitleCard from "./TitleCard";

export default function TitleGrid({ items }: { items: Title[] }) {
  return (
    <div className="grid">
      {items.map((t) => (
        <TitleCard key={t.id} title={t} showProgress />
      ))}
    </div>
  );
}
