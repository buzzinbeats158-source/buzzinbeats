import { redirect } from "next/navigation";
export default async function Legacy({
  searchParams,
  params,
}: {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
  params: Promise<{ brandId?: string }>;
}) {
  const q = new URLSearchParams();
  for (const [k, v] of Object.entries(await searchParams))
    for (const value of Array.isArray(v) ? v : [v])
      if (value !== undefined) q.append(k, value);
  const id = (await params)?.brandId || q.get("brand");
  const domains = q.get("tab") === "domains" && !(await params)?.brandId;
  if (q.get("tab") === "branding") q.set("tab", "profile");
  const path = domains
    ? "/dashboard/domains"
    : "/dashboard/brands" + (id && /^[a-f0-9-]{36}$/i.test(id) ? "/" + id : "");
  redirect(path + (q.size ? "?" + q : ""));
}
