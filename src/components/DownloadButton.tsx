"use client";

import type { VideoSource } from "@/lib/types";
import { directReady, mediaUrl } from "@/lib/directMedia";
import { DownloadIcon } from "./icons";

const sizeLabel = (bytes: number) => (bytes >= 1e9 ? `${(bytes / 1e9).toFixed(1)} GB` : `${Math.round(bytes / 1e6)} MB`);

/** Plain download of the original video file to the PC. */
export default function DownloadButton({ video, size = "md" }: { video?: VideoSource; size?: "md" | "lg" }) {
  if (!video?.file || !video.src.startsWith("/api/stream/")) return null;
  const label = `Download (${sizeLabel(video.file.size)})`;
  return (
    <a
      className={`circle-btn dl-btn ${size === "lg" ? "lg" : ""}`}
      href={video.src.replace("/api/stream/", "/api/download/")}
      download={video.file.name}
      title={label}
      aria-label={label}
      onClick={(e) => {
        e.stopPropagation();
        // straight from Google Drive when the media worker is running
        const direct = directReady() && mediaUrl(video, { download: true });
        if (direct) e.currentTarget.href = direct;
      }}
    >
      <DownloadIcon />
    </a>
  );
}
