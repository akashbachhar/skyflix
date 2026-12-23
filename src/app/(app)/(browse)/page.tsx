import Browse from "@/components/Browse";
import { buildRows, getCatalog, pickFeatured } from "@/lib/catalog";

export default async function HomePage() {
  const titles = await getCatalog();
  return <Browse featured={pickFeatured(titles)} rows={buildRows(titles)} />;
}
