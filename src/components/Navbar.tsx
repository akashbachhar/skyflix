"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import Logo, { Monogram } from "./Logo";
import { ChevronDownIcon } from "./icons";
import SearchBox from "./SearchBox";

const LINKS = [
  { href: "/movies", label: "Movies" },
  { href: "/series", label: "Series" },
];

export default function Navbar({
  canSignOut = false,
}: {
  canSignOut?: boolean;
}) {
  const pathname = usePathname();
  const [scrolled, setScrolled] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 8);
    onScroll();
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  return (
    <header className={`nav ${scrolled ? "solid" : ""}`}>
      <Link href="/" className="nav-logo" aria-label="Skyflix home">
        <Logo />
      </Link>

      <nav className="nav-links">
        {LINKS.map((l) => (
          <Link
            key={l.href}
            href={l.href}
            className={pathname === l.href ? "active" : ""}
          >
            {l.label}
          </Link>
        ))}
      </nav>

      <div className="nav-browse">
        <button onClick={() => setMenuOpen((o) => !o)} aria-expanded={menuOpen}>
          Browse <ChevronDownIcon />
        </button>
        {menuOpen && (
          <div className="dropdown" onClick={() => setMenuOpen(false)}>
            {LINKS.map((l) => (
              <Link
                key={l.href}
                href={l.href}
                className={pathname === l.href ? "active" : ""}
              >
                {l.label}
              </Link>
            ))}
          </div>
        )}
      </div>

      <div className="nav-right">
        <Suspense fallback={<div className="nav-search" />}>
          <SearchBox />
        </Suspense>

        <div className="nav-profile">
          <button
            onClick={() => setProfileOpen((o) => !o)}
            aria-label="Account menu"
            aria-expanded={profileOpen}
          >
            <Monogram className="avatar" />
            <ChevronDownIcon className={`caret ${profileOpen ? "up" : ""}`} />
          </button>
          {profileOpen && canSignOut && (
            <div
              className="dropdown right"
              onClick={() => setProfileOpen(false)}
            >
              <a href="/api/logout">Sign out of Skyflix</a>
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
