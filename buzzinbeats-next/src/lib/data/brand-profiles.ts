import "server-only";
import { stagingSubdomains } from "@/lib/staging";
import { paidSubdomainUrl } from "@/lib/public-page-url";
import { createAdminClient } from "@/lib/supabase/admin";
import { getCurrentUser } from "@/lib/data/current-user";
import { requireFeature } from "@/lib/data/features";
import { publicStorageUrl } from "@/lib/storage";
import type { Brand } from "@/lib/brand";

export async function ensureDefaultBrand(userId:number){
  const {data}=await createAdminClient().rpc("ensure_default_brand",{owner_id:userId}).throwOnError();
  return data as string;
}

export async function brandProfiles(userId: number) {
  const { data } = await createAdminClient().from("brand_profiles")
    .select("id, branding, updated_at,is_default").eq("user_id", userId)
    .eq("status", "active").order("created_at").throwOnError();
  return (data ?? []).map(row => ({ id: row.id as string, isDefault: Boolean(row.is_default), brand: storedBrand(row.branding, row.updated_at) }));
}

function storedBrand(branding: Brand, revision?: string): Brand {
  return {
    ...branding,
    revision,
    logo: publicStorageUrl(branding.logo) ?? "",
    cover: publicStorageUrl(branding.cover) ?? "",
    photo: publicStorageUrl(branding.photo) ?? undefined,
    favicon: publicStorageUrl(branding.favicon) ?? "",
  };
}

export async function assignedBrand(page: { id?:number; brand_id?: string | null; user_id: number; workspace: string }) {
  if (!page.brand_id || page.workspace !== "links") return null;
  if(page.id){
    const {data:legacy}=await createAdminClient().from("legacy_page_branding").select("page_id").eq("page_id",page.id).maybeSingle().throwOnError();
    if(legacy)return null;
  }
  const { data } = await createAdminClient().from("brand_profiles").select("branding")
    .eq("id", page.brand_id).eq("user_id", page.user_id).eq("status", "active").maybeSingle();
  return data ? storedBrand(data.branding) : null;
}

export function brandedSubdomainsEnabled() {
  return stagingSubdomains || (process.env.DOMAIN_ROUTING === "on" && process.env.VERIFIED_WILDCARD === "15bzz.com");
}

export async function preferredBrandUrl(page: { id: number; user_id: number; brand_id?: string | null }) {
  if (!brandedSubdomainsEnabled()) return null;
  const { data } = await createAdminClient().from("brand_page_addresses")
    .select("path,domain_name,brand_urls!inner(brand_id,expires_at,disconnected_at)")
    .eq("page_id", page.id).eq("user_id", page.user_id)

    .is("brand_urls.disconnected_at", null)
    .gt("brand_urls.expires_at", new Date().toISOString()).maybeSingle();
  return data ? paidSubdomainUrl(data.domain_name, data.path, stagingSubdomains) : null;
}

export async function getBrandOwner() {
  await requireFeature("branding");
  const user = await getCurrentUser();
  if (!user || user.is_blocked) throw Error("Sign in required");
  return user;
}


export async function brandDomainOptions(userId: number) {
  if (process.env.DOMAIN_ROUTING !== "on" && !stagingSubdomains) return [];
  const db = createAdminClient();
  const [{ data: subdomains }, { data: premium }] = await Promise.all([
    brandedSubdomainsEnabled() ? db.from("brand_urls").select("name,brand_id,is_primary")
      .eq("user_id", userId).is("disconnected_at", null).gt("expires_at", new Date().toISOString())
      .throwOnError() : { data: [] },
    db.from("creator_domains").select("host,brand_id,brand_primary,premium_addons(*)")
      .eq("user_id", userId).eq("state", "Connected").not("brand_id", "is", null).throwOnError(),
  ]);
  const { eligiblePremiumHost } = await import("@/lib/premium/public-destination");
  const customDomains = await Promise.all((premium ?? []).map(async row => {
    const addon = Array.isArray(row.premium_addons) ? row.premium_addons[0] : row.premium_addons;
    if (!await eligiblePremiumHost(userId, row.host, addon)) return null;
    return { name: row.host as string, brand_id: row.brand_id as string, is_primary: row.brand_primary as boolean };
  }));
  return [...(subdomains ?? []), ...customDomains.filter(row => row !== null)];
}

export async function validatedBrandDomain(userId: number, brandId: string, choice: string) {
  if (!choice) return null;
  if (!brandId) throw Error("Select a brand.");
  const options = (await brandDomainOptions(userId)).filter(item => item.brand_id === brandId);
  if (choice === "primary") return options.find(item => item.is_primary)?.name ?? null;
  if (!options.some(item => item.name === choice)) throw Error("Choose an active domain assigned to this brand.");
  return choice;
}
