"use client";

import { useState } from "react";
import { hueFor } from "@/lib/format";

/**
 * Landscape artwork with a generated fallback, so titles without
 * artwork (or broken links) still look intentional.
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
  const failed = !src || failedSrc === src;
  const hue = hueFor(id);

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
          src={src}
          alt=""
          loading={eager ? "eager" : "lazy"}
          decoding="async"
          draggable={false}
          onError={() => setFailedSrc(src)}
        />
      )}
    </div>
  );
}
