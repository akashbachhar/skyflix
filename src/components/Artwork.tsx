"use client";

import { useEffect, useState } from "react";
import { hueFor } from "@/lib/format";

/**
 * Landscape artwork with a generated fallback, so titles without
 * artwork (or broken links) still look intentional.
 *
 * A middle-of-the-film still (`?v=mid`) is asked for straight away. Once made it is
 * stored and arrives at once; the very first time it can take a while, so Drive's quick
 * thumbnail fills in until it arrives.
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
  const [slow, setSlow] = useState<string | null>(null); // the still that is taking a while
  const quick = src?.includes("v=mid") ? src.replace("v=mid", "v=drive") : undefined;
  const waiting = !!quick && ready !== src && slow !== src && failedSrc !== quick;
  const shown = !quick || ready === src || failedSrc === quick ? src : quick;
  const failed = !src || failedSrc === shown;
  const hue = hueFor(id);

  // fetch the real still right away; the quick picture shows only until it arrives
  useEffect(() => {
    if (!quick || !src) return;
    let live = true;
    const img = new Image();
    img.onload = () => live && setReady(src);
    img.onerror = () => live && setSlow(src);
    img.src = src;
    // a stored still arrives almost at once; only show the stand-in if it doesn't
    const timer = setTimeout(() => live && setSlow(src), 800);
    return () => {
      live = false;
      img.onload = img.onerror = null;
      clearTimeout(timer);
    };
  }, [quick, src]);

  return (
    <div className={`artwork ${className ?? ""}`}>
      {waiting ? null : failed ? (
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
          onError={() => setFailedSrc(shown ?? null)}
        />
      )}
    </div>
  );
}
