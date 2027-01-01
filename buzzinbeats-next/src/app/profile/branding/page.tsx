import { redirect } from "next/navigation";

export default async function LegacyBrandingPage({ searchParams }: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(await searchParams)) {
    for (const item of Array.isArray(value) ? value : [value]) {
      if (item !== undefined) query.append(key, item);
    }
  }
  const brand=query.get("brand");
  if(query.get("tab")==="branding")query.set("tab","profile");
  const target=brand&&/^[0-9a-f-]{36}$/i.test(brand)?"/dashboard/brands/"+brand:
    query.get("tab")==="domains"?"/dashboard/domains":"/dashboard/brands";
  redirect(target + (query.size ? "?" + query.toString() : ""));
}
