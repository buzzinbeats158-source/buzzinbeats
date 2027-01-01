import { permanentQrUrl } from "@/lib/public-page-url";
import { AddressAssignmentForm } from "@/components/BrandAssignment";
import { brandProfiles, brandDomainOptions, getBrandOwner, validatedBrandDomain, preferredBrandUrl } from "@/lib/data/brand-profiles";
import { createAdminClient } from "@/lib/supabase/admin";
import { account, activeHosts } from "@/lib/premium/service";
import { revalidatePath } from "next/cache";

async function change(id: number, form: FormData) {
  "use server";
  const ctx = await account(),
    host = String(form.get("host") || "");
  if (
    host &&
    host !== "standard" &&
    !activeHosts(ctx).some((d) => d.host === host)
  )
    throw Error("Domain unavailable");
  const db = createAdminClient();
  await db
    .from("pages")
    .select("id")
    .eq("user_id", ctx.uid)
    .eq("id", id)
    .is("deleted_at", null)
    .single()
    .throwOnError();
  if (host)
    await db
      .from("page_domain_choices")
      .upsert({ page_id: id, host })
      .throwOnError();
  else
    await db
      .from("page_domain_choices")
      .delete()
      .eq("page_id", id)
      .throwOnError();
  revalidatePath("/dashboard/pages/" + id);
}
async function saveAssignment(id: number, _: string, form: FormData) {
  "use server";
  try {
    const user = await getBrandOwner();
    const choice = String(form.get("brandDomain") || "");
    const brandId = String(form.get("brand") || "");
    if(!brandId)return "Choose an active brand.";
    if(choice==="keep"){
      await createAdminClient().rpc("manage_identity",{owner_id:user.id,operation:"assign",ids:[id],destination:brandId||null}).throwOnError();
      revalidatePath("/dashboard","layout");
      return "Brand saved. Address retained.";
    }
    const domain = await validatedBrandDomain(user.id, brandId, choice);
    const path = String(form.get("brandedPath") || "").trim();
    if (path && (!domain || choice === "primary")) return "Choose a specific domain to set a custom path.";
    const { error } = await createAdminClient().rpc("assign_brand_pages", {
      owner_id: user.id, ids: [id], selected_brand: brandId || null, domain,
      follow_primary: choice === "primary", branded_path: path || null,
    });
    if (error?.code === "23505" || error?.code === "23514")
      return error.message + ". Enter a different branded path or choose another domain.";
    if (error) return "Could not save. Check that the brand and domain are available.";
    revalidatePath("/dashboard/pages/" + id);
    revalidatePath("/dashboard","layout");
    return "Assignment saved.";
  } catch {
    return "Could not save. Check that the brand and domain are available.";
  }
}

export async function publishingDomain(
  id: number,
  standard: string,
  slug: string,
) {
  const ctx = await account();
  const db = createAdminClient();
  const [profiles, domains, { data: page }, { data: assignment }] = await Promise.all([
    brandProfiles(ctx.uid),
    brandDomainOptions(ctx.uid),
    db.from("pages").select("id,brand_id,user_id,follows_brand_primary,public_origin,public_username,slug").eq("id", id).eq("user_id", ctx.uid).single().throwOnError(),
    db.from("brand_page_addresses").select("domain_name,path").eq("page_id", id).eq("user_id", ctx.uid).maybeSingle(),
  ]);
  const brandedUrl = page && await preferredBrandUrl(page);
  const hosts = process.env.DOMAIN_ROUTING === "on" ? activeHosts(ctx) : [];
  const { data } = await createAdminClient()
    .from("page_domain_choices")
    .select("host,brand_managed,branded_path")
    .eq("page_id", id)
    .maybeSingle();
  const host = hosts.find((d) =>
    data?.brand_managed ? d.host===data.host
      : data ? d.host === data.host : d.preferred,
  )?.host;
  const url = brandedUrl ?? (host
    ? "https://" + host + "/" + encodeURIComponent(data?.branded_path ?? slug)
    : standard);
  return {
    url,
    selector: <section className="space-y-3 rounded-xl border p-4">
      <h2 className="font-bold">Address &amp; Branding</h2>
      <p className="break-all text-sm">Current public URL <a href={url} className="underline">{url}</a></p>
      {page && <p className="break-all text-sm">Permanent QR destination <a href={permanentQrUrl(page)} className="underline">{permanentQrUrl(page)}</a></p>}
      <p className="break-all text-sm">Original permanent URL <a href={standard} className="underline">{standard}</a></p>
      <AddressAssignmentForm save={saveAssignment.bind(null, id)}
        brands={profiles.map(({ id, brand }) => ({ id, name: brand.name ?? "Brand" }))}
        domains={domains} brandId={page?.brand_id}
        domain="keep"
        path={assignment?.path ?? data?.branded_path} slug={slug} />
      {!page?.brand_id && (hosts.some(domain => !domain.brand_id) || data && !data.brand_managed) && (
        <form
          action={change.bind(null, id)}
          className="my-2 flex flex-wrap items-center gap-2 text-sm"
        >
          <label>
            Public address{" "}
            <select
              className="max-w-full rounded-lg border p-2"
              name="host"
              defaultValue={data?.host || ""}
            >
              <option value="">Follow primary address</option>
              <option value="standard">Standard domain</option>
              {data && data.host !== "standard" && !host && (
                <option disabled value={data.host}>
                  {data.host} · unavailable
                </option>
              )}
              {hosts.filter(domain => !domain.brand_id).map((d) => (
                <option key={d.host}>{d.host}</option>
              ))}
            </select>
          </label>
          <button className="font-bold text-primary">Save address</button>
        </form>
      )}
    </section>,
  };
}
