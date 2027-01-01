import Dashboard from "../../brands-domains/Dashboard";
export default async function Page({
  searchParams,
  params,
}: {
  searchParams: Promise<Record<string, string>>;
  params: Promise<{ domainId: string }>;
}) {
  return (
    <Dashboard
      section="domains"
      domainId={(await params).domainId}
      query={await searchParams}
    />
  );
}
