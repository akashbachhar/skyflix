import { DEMO_TITLES } from "./demo-data";
import { loadDriveLibrary, type DriveLibrary, type LibraryFile } from "./library/drive-catalog";
import type { CatalogRow, Title } from "./types";
import { warmStills } from "./media/frame";
import { remember, shared } from "./shared-cache";

const CACHE_MS = 5 * 60_000;
let library: { at: number; promise: Promise<DriveLibrary> } | null = null;

export const driveEnabled = () => !!process.env.GOOGLE_DRIVE_FOLDER_ID;

/** The Drive library, cached for a few minutes so browsing stays fast. */
export function getDriveLibrary(force = false): Promise<DriveLibrary> {
  const folder = process.env.GOOGLE_DRIVE_FOLDER_ID;
  if (!folder) return Promise.reject(new Error("GOOGLE_DRIVE_FOLDER_ID is not set."));
  if (force || !library || Date.now() - library.at > CACHE_MS) {
    // shared by all server instances, so a fresh one doesn't rescan Drive
    const key = `library:v1:${folder}`;
    const promise = force
      ? loadDriveLibrary(folder).then(async (lib) => (await remember(key, CACHE_MS / 1000, lib), lib))
      : shared(key, CACHE_MS / 1000, () => loadDriveLibrary(folder));
    library = { at: Date.now(), promise };
    // make the thumbnails now, so cards and episode lists have them when they ask
    promise.then((lib) => warmStills([...lib.files.values()].filter((f) => f.kind === "video").map((f) => f.id))).catch(() => {});
    promise.catch(() => {
      if (library?.promise === promise) library = null; // retry on the next request
    });
  }
  return library.promise;
}

/** A Drive file the app is allowed to serve, or undefined. */
export async function getLibraryFile(id: string): Promise<LibraryFile | undefined> {
  if (!driveEnabled()) return undefined;
  return (await getDriveLibrary()).files.get(id);
}

/**
 * Single entry point for the library: Google Drive when GOOGLE_DRIVE_FOLDER_ID
 * is set, otherwise the demo titles.
 */
export async function getCatalog(): Promise<Title[]> {
  if (!driveEnabled()) return DEMO_TITLES;
  return (await getDriveLibrary()).titles;
}

export async function getTitle(id: string): Promise<Title | undefined> {
  const titles = await getCatalog();
  return titles.find((t) => t.id === id);
}

/** Picks the billboard title, rotating daily through featured titles. */
export function pickFeatured(titles: Title[]): Title | undefined {
  const pool = titles.filter((t) => t.featured);
  const list = pool.length ? pool : titles;
  if (!list.length) return undefined;
  const day = Math.floor(Date.now() / 86_400_000);
  return list[day % list.length];
}

const byNewest = (a: Title, b: Title) =>
  (b.addedAt ?? "").localeCompare(a.addedAt ?? "") || (b.year ?? 0) - (a.year ?? 0);

/** Newest first. */
export const sortNewest = (titles: Title[]) => [...titles].sort(byNewest);

/** Home page rows: one for movies, one for series. */
export function buildRows(titles: Title[]): CatalogRow[] {
  const rows: CatalogRow[] = [
    { id: "movies", name: "Movies", items: sortNewest(titles.filter((t) => t.type === "movie")) },
    { id: "series", name: "Series", items: sortNewest(titles.filter((t) => t.type === "series")) },
  ];
  return rows.filter((r) => r.items.length);
}
