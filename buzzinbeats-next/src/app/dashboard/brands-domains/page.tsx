import Dashboard from "./Dashboard";
import { redirect } from "next/navigation";
export default async function Page({
  searchParams,
}: {
  searchParams: Promise<Record<string, string>>;
}) {
  const query = await searchParams;
  if (query.brand)
    redirect(
      "/dashboard/brands-domains/" +
        encodeURIComponent(query.brand) +
        "?tab=branding",
    );
  return <Dashboard query={query} />;
}
