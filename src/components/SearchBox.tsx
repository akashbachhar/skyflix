"use client";

import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CloseIcon, SearchIcon } from "./icons";

export default function SearchBox() {
  const pathname = usePathname();
  const router = useRouter();
  const params = useSearchParams();
  const [query, setQuery] = useState(() => (pathname === "/search" ? params.get("q") ?? "" : ""));
  const [open, setOpen] = useState(pathname === "/search");
  const input = useRef<HTMLInputElement>(null);
  const lastBrowse = useRef("/");

  useEffect(() => {
    if (pathname !== "/search") lastBrowse.current = pathname;
  }, [pathname]);

  const run = (q: string) => {
    setQuery(q);
    if (q.trim()) router.replace(`/search?q=${encodeURIComponent(q)}`, { scroll: false });
    else if (pathname === "/search") router.replace(lastBrowse.current);
  };

  const reveal = () => {
    setOpen(true);
    requestAnimationFrame(() => input.current?.focus());
  };

  return (
    <div className={`nav-search ${open ? "open" : ""}`}>
      <button onClick={open ? () => input.current?.focus() : reveal} aria-label="Search">
        <SearchIcon />
      </button>
      <input
        ref={input}
        value={query}
        placeholder="Titles, genres, episodes"
        onChange={(e) => run(e.target.value)}
        onBlur={() => !query && setOpen(false)}
        onKeyDown={(e) => {
          if (e.key === "Escape") {
            run("");
            input.current?.blur();
          }
        }}
        tabIndex={open ? 0 : -1}
        aria-label="Search your library"
      />
      {open && query && (
        <button onClick={() => run("")} aria-label="Clear search">
          <CloseIcon />
        </button>
      )}
    </div>
  );
}
