import { FOLDER_MIME, walkFolder, type DriveNode } from "../google/drive";
import type { AudioTrack, Episode, Season, SubtitleTrack, Title } from "../types";
import {
  IMAGE_EXT,
  isExtra,
  parseEpisodeName,
  parseMovieName,
  parseSeasonFolder,
  parseSubtitleLang,
  slugify,
  SUB_EXT,
  AUDIO_EXT,
  splitLangTag,
  VIDEO_EXT,
} from "./parse";

export type FileKind = "video" | "audio" | "subtitle" | "image";

/** Files the app is allowed to serve. Anything else in Drive is refused. */
export type LibraryFile = { id: string; name: string; kind: FileKind; mimeType: string; size?: number };

export type DriveLibrary = {
  titles: Title[];
  files: Map<string, LibraryFile>;
  /** human-readable notes about things that were skipped */
  warnings: string[];
  loadedAt: number;
};

const isFolder = (n: DriveNode) => n.mimeType === FOLDER_MIME;
const isVideo = (n: DriveNode) => !isFolder(n) && (n.mimeType.startsWith("video/") || VIDEO_EXT.test(n.name));
const isSub = (n: DriveNode) => !isFolder(n) && SUB_EXT.test(n.name);
const isAudio = (n: DriveNode) => !isFolder(n) && AUDIO_EXT.test(n.name);
const isImage = (n: DriveNode) => !isFolder(n) && (n.mimeType.startsWith("image/") || IMAGE_EXT.test(n.name));

const baseName = (name: string) => name.replace(/\.[^.]+$/, "").toLowerCase();

const MOVIE_ROOTS = /^(movies?|films?)$/i;
const SERIES_ROOTS = /^(series|shows?|tv|tv shows?|tv series)$/i;

export const streamUrl = (id: string) => `/api/stream/${id}`;
export const fileUrl = (id: string) => `/api/file/${id}`;
// ?v= changes when the way stills are made changes, so browsers drop old cached ones
export const thumbUrl = (id: string) => `/api/thumb/${id}?v=mid`;

const fileInfo = (n: DriveNode) => (n.size ? { name: n.name, size: Number(n.size) } : undefined);

function minutes(n: DriveNode): number | undefined {
  const ms = Number(n.videoMediaMetadata?.durationMillis);
  return ms > 0 ? Math.max(1, Math.round(ms / 60000)) : undefined;
}

/** Flattens a folder tree into files, remembering the folder each came from. */
function flatten(nodes: DriveNode[], parents: DriveNode[] = []): { node: DriveNode; parents: DriveNode[] }[] {
  return nodes.flatMap((n) => (isFolder(n) ? flatten(n.children ?? [], [...parents, n]) : [{ node: n, parents }]));
}

class Builder {
  files = new Map<string, LibraryFile>();
  warnings: string[] = [];
  usedIds = new Set<string>();

  register(n: DriveNode, kind: FileKind) {
    this.files.set(n.id, { id: n.id, name: n.name, kind, mimeType: n.mimeType, size: n.size ? Number(n.size) : undefined });
  }

  titleId(name: string, driveId: string) {
    let id = slugify(name);
    if (this.usedIds.has(id)) id = `${id}-${driveId.slice(-6).toLowerCase()}`;
    this.usedIds.add(id);
    return id;
  }

  /** Subtitle files in the same folder; prefers ones named after the video. */
  subtitlesFor(video: DriveNode, siblings: DriveNode[], strict: boolean): SubtitleTrack[] {
    const base = splitLangTag(video.name).stem.toLowerCase();
    const subs = siblings.filter(isSub);
    const matching = subs.filter((s) => baseName(s.name).startsWith(base));
    const chosen = matching.length || strict ? matching : subs;
    return chosen.map((s) => {
      this.register(s, "subtitle");
      return { ...parseSubtitleLang(s.name), src: fileUrl(s.id) };
    });
  }

  /** Separate audio files for other languages, e.g. "Movie.eng.m4a" next to "Movie.hin.mp4". */
  audioFor(video: DriveNode, siblings: DriveNode[], strict: boolean): AudioTrack[] {
    const base = splitLangTag(video.name).stem.toLowerCase();
    const tracks = siblings.filter(isAudio);
    const matching = tracks.filter((a) => baseName(a.name).startsWith(base));
    const chosen = matching.length || strict ? matching : tracks;
    return chosen.map((a, i) => {
      this.register(a, "audio");
      const { lang } = splitLangTag(a.name);
      return { label: lang?.label ?? `Audio ${i + 2}`, lang: lang?.lang ?? "und", src: streamUrl(a.id) };
    });
  }

  /** Video source with its subtitles and extra audio languages. */
  source(node: DriveNode, siblings: DriveNode[], strict: boolean) {
    return {
      src: streamUrl(node.id),
      mime: node.mimeType,
      file: fileInfo(node),
      audioLabel: splitLangTag(node.name).lang?.label,
      audioTracks: this.audioFor(node, siblings, strict),
      subtitles: this.subtitlesFor(node, siblings, strict),
    };
  }

  /** Artwork from images in the folder, else Drive's own video thumbnail. */
  artwork(images: DriveNode[], fallbackVideo?: DriveNode): { backdrop?: string; poster?: string } {
    const find = (re: RegExp) => images.find((i) => re.test(baseName(i.name)));
    const backdropImg = find(/^(fanart|backdrop|background|landscape|banner|thumb)/) ?? images.find((i) => !/^(poster|folder|cover)/.test(baseName(i.name)));
    const posterImg = find(/^(poster|folder|cover)/);
    if (backdropImg) this.register(backdropImg, "image");
    if (posterImg) this.register(posterImg, "image");
    return {
      backdrop: backdropImg ? fileUrl(backdropImg.id) : fallbackVideo?.hasThumbnail ? thumbUrl(fallbackVideo.id) : posterImg ? fileUrl(posterImg.id) : undefined,
      poster: posterImg ? fileUrl(posterImg.id) : undefined,
    };
  }

  movies(root: DriveNode[]): Title[] {
    const entries = flatten(root);
    const titles: Title[] = [];
    for (const { node, parents } of entries) {
      if (!isVideo(node)) continue;
      if (isExtra(node.name)) continue;
      const folder = parents.at(-1);
      const siblings = folder ? folder.children ?? [] : root;
      const videosInFolder = siblings.filter((s) => isVideo(s) && !isExtra(s.name));
      // a movie in its own folder: the folder name is usually the cleanest title
      const ownFolder = folder && videosInFolder.length === 1;
      const { title, year } = parseMovieName(ownFolder ? folder.name : node.name);
      const id = this.titleId(year ? `${title} ${year}` : title, node.id);

      this.register(node, "video");
      const art = this.artwork(ownFolder ? siblings.filter(isImage) : [], node);
      titles.push({
        id,
        type: "movie",
        title,
        overview: "",
        year,
        durationMin: minutes(node),
        genres: [],
        ...art,
        addedAt: node.createdTime,
        video: this.source(node, siblings, !ownFolder),
      });
    }
    return titles;
  }

  series(root: DriveNode[]): Title[] {
    const titles: Title[] = [];
    for (const show of root) {
      if (!isFolder(show)) {
        if (isVideo(show)) this.warnings.push(`"${show.name}" sits loose in the Series folder; put it in a folder named after the show.`);
        continue;
      }
      const entries = flatten(show.children ?? []).filter(({ node }) => isVideo(node) && !isExtra(node.name));
      if (!entries.length) {
        this.warnings.push(`Series folder "${show.name}" has no video files.`);
        continue;
      }
      const { title, year } = parseMovieName(show.name);
      const id = this.titleId(title, show.id);

      const bySeason = new Map<number, Episode[]>();
      const counters = new Map<number, number>();
      for (const { node, parents } of entries) {
        const parsed = parseEpisodeName(node.name);
        const folderSeason = parents.map((p) => parseSeasonFolder(p.name)).filter((n) => n !== undefined).at(-1);
        const season = parsed.season ?? folderSeason ?? 1;
        const nextNum = (counters.get(season) ?? 0) + 1;
        const number = parsed.episode ?? nextNum;
        counters.set(season, Math.max(nextNum, number));

        const siblings = parents.at(-1)?.children ?? show.children ?? [];
        this.register(node, "video");
        const list = bySeason.get(season) ?? [];
        list.push({
          id: node.id,
          season,
          number,
          title: parsed.title || `Episode ${number}`,
          still: node.hasThumbnail ? thumbUrl(node.id) : undefined,
          durationMin: minutes(node),
          video: this.source(node, siblings, true),
        });
        bySeason.set(season, list);
      }

      const seasons: Season[] = [...bySeason.entries()]
        .sort(([a], [b]) => (a === 0 ? 1 : b === 0 ? -1 : a - b)) // specials last
        .map(([number, episodes]) => ({ number, episodes: episodes.sort((a, b) => a.number - b.number) }));

      const firstEp = entries.find(({ node }) => node.id === seasons[0].episodes[0].id)?.node;
      const added = entries.map(({ node }) => node.createdTime ?? "").sort().at(-1);
      titles.push({
        id,
        type: "series",
        title,
        overview: "",
        year,
        genres: [],
        ...this.artwork((show.children ?? []).filter(isImage), firstEp),
        addedAt: added || undefined,
        seasons,
      });
    }
    return titles;
  }
}

export async function loadDriveLibrary(rootFolderId: string): Promise<DriveLibrary> {
  const tree = await walkFolder(rootFolderId);
  const b = new Builder();

  const movieRoots = tree.filter((n) => isFolder(n) && MOVIE_ROOTS.test(n.name.trim()));
  const seriesRoots = tree.filter((n) => isFolder(n) && SERIES_ROOTS.test(n.name.trim()));
  if (!movieRoots.length && !seriesRoots.length) {
    b.warnings.push('No "Movies" or "Series" folder found at the top level, so everything is treated as movies.');
  }

  const loose = tree.filter((n) => !movieRoots.includes(n) && !seriesRoots.includes(n));
  const titles = [
    ...b.movies([...movieRoots.flatMap((r) => r.children ?? []), ...(movieRoots.length || seriesRoots.length ? loose.filter((n) => !isFolder(n)) : loose)]),
    ...b.series(seriesRoots.flatMap((r) => r.children ?? [])),
  ];

  return { titles, files: b.files, warnings: b.warnings, loadedAt: Date.now() };
}
