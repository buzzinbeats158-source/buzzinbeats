import Dashboard from "../brands-domains/Dashboard";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  return <Dashboard section="domains" query={await searchParams} />;
}
