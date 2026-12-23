import type { Metadata } from "next";
import { notFound } from "next/navigation";
import Player from "@/components/player/Player";
import { getTitle } from "@/lib/catalog";
import { resolvePlayback } from "@/lib/playback";
import { withEmbeddedTracks } from "@/lib/media/embedded";

export async function generateMetadata({ params }: PageProps<"/watch/[id]">): Promise<Metadata> {
  const title = await getTitle((await params).id);
  return { title: title ? `Watching ${title.title}` : "Not found" };
}

export default async function WatchPage({ params, searchParams }: PageProps<"/watch/[id]">) {
  const { id } = await params;
  const { ep } = await searchParams;
  const title = await getTitle(id);
  if (!title) notFound();

  const playback = resolvePlayback(title, typeof ep === "string" ? ep : undefined);
  if (!playback) notFound();

  // Audio languages and subtitles stored inside the file (MKV). Usually cached and instant;
  // if Drive is slow, don't hold the page: the player fetches them itself.
  const timeout = new Promise<null>((r) => setTimeout(() => r(null), 2500));
  const embedded = await Promise.race([withEmbeddedTracks(playback.video).catch(() => playback.video), timeout]);

  // key: remount the player (fresh state) when moving to the next episode
  return (
    <Player
      key={playback.progressKey}
      {...playback}
      video={embedded ?? playback.video}
      tracksPending={!embedded}
      titleId={title.id}
      backHref="/"
    />
  );
}
