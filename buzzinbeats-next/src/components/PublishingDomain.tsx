import { permanentQrUrl } from "@/lib/public-page-url";
import { AddressAssignmentForm } from "@/components/BrandAssignment";
import { brandProfiles, brandDomainOptions, getBrandOwner, validatedBrandDomain, preferredBrandUrl } from "@/lib/data/brand-profiles";
import { createAdminClient } from "@/lib/supabase/admin";
import { account } from "@/lib/premium/service";
import { revalidatePath } from "next/cache";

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
  const { data } = await createAdminClient()
    .from("page_domain_choices")
    .select("host,brand_managed,branded_path")
    .eq("page_id", id)
    .maybeSingle();
  const url = brandedUrl ?? standard;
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
    </section>,
  };
}
