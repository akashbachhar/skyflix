import Browse from "@/components/Browse";
import { getCatalog, pickFeatured, sortNewest } from "@/lib/catalog";

export const metadata = { title: "Series" };

export default async function SeriesPage() {
  const series = sortNewest((await getCatalog()).filter((t) => t.type === "series"));
  return <Browse featured={pickFeatured(series)} grid={series} heading="All Series" filter="series" />;
}
