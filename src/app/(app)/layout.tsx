import AppProvider from "@/components/AppProvider";
import { getCatalog } from "@/lib/catalog";

// The library comes from Drive, so render per request (the catalog itself is cached for 5 minutes).
export const dynamic = "force-dynamic";

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  const titles = await getCatalog();
  return <AppProvider titles={titles}>{children}</AppProvider>;
}
