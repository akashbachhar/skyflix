"use client";

import { useEffect, useState } from "react";
import Logo from "./Logo";

/**
 * Logo reveal shown once per browser session. An inline script in the root
 * layout adds `no-intro` to <html> before paint when it has already played.
 */
export default function Intro() {
  const [done, setDone] = useState(false);

  useEffect(() => {
    // when `no-intro` is set, CSS keeps this hidden and we just unmount it later
    if (!document.documentElement.classList.contains("no-intro")) sessionStorage.setItem("skyflix:intro", "1");
    const t = window.setTimeout(() => setDone(true), 2600);
    return () => window.clearTimeout(t);
  }, []);

  if (done) return null;

  return (
    <div className="intro" aria-hidden="true" onClick={() => setDone(true)}>
      <div className="intro-stage">
        <div className="intro-beam" />
        <Logo className="intro-logo" />
      </div>
    </div>
  );
}
