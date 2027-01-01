import Dashboard from "../../brands-domains/Dashboard";
export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<Record<string, string>>;
  params: Promise<{ brandId: string }>;
}) {
  return (
    <Dashboard
      section="brands"
      selected={(await params).brandId}
      query={await searchParams}
    />
  );
}
