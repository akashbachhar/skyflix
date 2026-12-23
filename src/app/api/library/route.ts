import { driveEnabled, getDriveLibrary } from "@/lib/catalog";
import { episodesOf } from "@/lib/playback";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

/**
 * Library check: what the app found in Drive. Behind the password like everything else.
 * Add ?refresh=1 to rescan Drive now instead of waiting for the 5-minute cache.
 */
export async function GET(request: Request) {
  if (!driveEnabled()) return Response.json({ source: "demo" });
  const refresh = new URL(request.url).searchParams.has("refresh");
  try {
    const lib = await getDriveLibrary(refresh);
    return Response.json({
      source: "google-drive",
      scannedAt: new Date(lib.loadedAt).toISOString(),
      counts: {
        movies: lib.titles.filter((t) => t.type === "movie").length,
        series: lib.titles.filter((t) => t.type === "series").length,
        videoFiles: [...lib.files.values()].filter((f) => f.kind === "video").length,
      },
      titles: lib.titles.map((t) => ({
        id: t.id,
        type: t.type,
        title: t.title,
        year: t.year,
        durationMin: t.durationMin,
        artwork: !!t.backdrop,
        subtitles: t.video?.subtitles?.map((s) => s.label),
        file: t.video ? lib.files.get(t.video.src.split("/").pop()!)?.name : undefined,
        seasons: t.seasons?.map((s) => ({ season: s.number, episodes: s.episodes.map((e) => `E${e.number} ${e.title}`) })),
        episodeCount: t.type === "series" ? episodesOf(t).length : undefined,
      })),
      warnings: lib.warnings,
    });
  } catch (e) {
    return Response.json({ source: "google-drive", error: e instanceof Error ? e.message : "Failed to read Drive." }, { status: 502 });
  }
}
