"use client";

import { useEffect } from "react";
import { registerMediaWorker } from "@/lib/directMedia";

/** Starts the worker that streams video straight from Google Drive (see public/media-sw.js). */
export default function MediaWorker() {
  useEffect(() => registerMediaWorker(), []);
  return null;
}
