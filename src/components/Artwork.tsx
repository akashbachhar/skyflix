"use client";

import { useRef, useState } from "react";
import { hueFor } from "@/lib/format";

/**
 * Landscape artwork with a generated fallback, so titles without
 * artwork (or broken links) still look intentional.
 *
 * A middle-of-the-film still (`?v=mid`) can take a few seconds the first time it is
 * made, so Drive's quick thumbnail is shown first and the still replaces it once loaded.
 */
export default function Artwork({
  id,
  name,
  src,
  className,
  eager,
}: {
  id: string;
  name: string;
  src?: string;
  className?: string;
  eager?: boolean;
}) {
  const [failedSrc, setFailedSrc] = useState<string | null>(null);
  const [ready, setReady] = useState<string | null>(null); // the still that has finished loading
  const asked = useRef<string | null>(null);
  const quick = src?.includes("v=mid") ? src.replace("v=mid", "v=drive") : undefined;
  const shown = !quick || ready === src || failedSrc === quick ? src : quick;
  const failed = !src || failedSrc === shown;
  const hue = hueFor(id);

  // once the quick picture is on screen, fetch the real still and swap it in
  const upgrade = () => {
    if (!quick || !src || asked.current === src) return;
    asked.current = src;
    const want = src;
    const img = new Image();
    img.onload = () => setReady(want);
    img.src = want;
  };

  return (
    <div className={`artwork ${className ?? ""}`}>
      {failed ? (
        <div
          className="artwork-fallback"
          style={{
            background: `radial-gradient(120% 90% at 20% 10%, hsl(${hue} 70% 32%), transparent 60%),
              radial-gradient(100% 100% at 90% 100%, hsl(${(hue + 50) % 360} 80% 18%), transparent 60%),
              linear-gradient(135deg, hsl(${hue} 40% 12%), #050507)`,
          }}
        >
          <span>{name}</span>
        </div>
      ) : (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={shown}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onLoad={shown === quick ? upgrade : undefined}
          onError={() => setFailedSrc(shown ?? null)}
        />
      )}
    </div>
  );
}
