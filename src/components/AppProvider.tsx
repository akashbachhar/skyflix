"use client";

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react";
import type { Title } from "@/lib/types";
import DetailsModal from "./DetailsModal";

type AppCtx = {
  titles: Title[];
  openDetails: (t: Title) => void;
  closeDetails: () => void;
};

const Ctx = createContext<AppCtx | null>(null);

export function useApp() {
  const ctx = useContext(Ctx);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

export default function AppProvider({ titles, children }: { titles: Title[]; children: ReactNode }) {
  const [current, setCurrent] = useState<Title | null>(null);
  const openDetails = useCallback((t: Title) => setCurrent(t), []);
  const closeDetails = useCallback(() => setCurrent(null), []);
  const value = useMemo(() => ({ titles, openDetails, closeDetails }), [titles, openDetails, closeDetails]);

  return (
    <Ctx.Provider value={value}>
      {children}
      {current && <DetailsModal key={current.id} title={current} />}
    </Ctx.Provider>
  );
}
