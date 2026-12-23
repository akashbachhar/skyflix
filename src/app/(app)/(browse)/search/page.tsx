import SearchView from "@/components/SearchView";

export const metadata = { title: "Search" };

export default async function SearchPage({ searchParams }: PageProps<"/search">) {
  const { q } = await searchParams;
  return <SearchView query={typeof q === "string" ? q : ""} />;
}
