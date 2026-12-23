"use client";

import Logo from "@/components/Logo";

export default function LibraryError({ reset }: { error: Error; reset: () => void }) {
  return (
    <main className="lost">
      <Logo className="lost-logo" />
      <h1>Couldn&apos;t load your library</h1>
      <p className="muted">Google Drive didn&apos;t answer properly. Check your connection and the Drive settings, then try again.</p>
      <button className="btn btn-play" onClick={reset}>
        Try Again
      </button>
    </main>
  );
}
