import Dashboard from "../Dashboard";
export default async function Details({
  params,
  searchParams,
}: {
  params: Promise<{ brandId: string }>;
  searchParams: Promise<Record<string, string>>;
}) {
  return (
    <Dashboard selected={(await params).brandId} query={await searchParams} />
  );
}
