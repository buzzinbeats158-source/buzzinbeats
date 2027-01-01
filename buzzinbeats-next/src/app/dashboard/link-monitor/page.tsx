import { redirect } from "next/navigation";
import { linksProductsUrl, type DashboardSearch } from "@/lib/links-products";

export default async function CompatibilityPage({ searchParams }: { searchParams: Promise<DashboardSearch> }) {
  redirect(linksProductsUrl({ ...await searchParams, filter: "attention" }));
}
