import Browse from "@/components/Browse";
import { getCatalog, pickFeatured, sortNewest } from "@/lib/catalog";

export const metadata = { title: "Movies" };

export default async function MoviesPage() {
  const movies = sortNewest((await getCatalog()).filter((t) => t.type === "movie"));
  return <Browse featured={pickFeatured(movies)} grid={movies} heading="All Movies" filter="movie" />;
}
