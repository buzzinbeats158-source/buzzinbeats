import { revalidatePath } from "next/cache";
import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";

const KEY = "custom_domain_addon_config";
const PATH = "/manage-56buzzinbeats-qr-master-admin-page/custom-domains";

export type CountryPrice = { country: string; currency: string; amount_minor: number; max_active: number };
export type CustomDomainConfig = { enabled: boolean; test_hostname: string; https_test_passed: boolean; countries: CountryPrice[] };
export const EMPTY_CUSTOM_DOMAIN_CONFIG: CustomDomainConfig = { enabled: false, test_hostname: "", https_test_passed: false, countries: [] };

export async function saveCustomDomainConfig(formData: FormData) {
  "use server";
  await requireAdmin();
  const countries: CountryPrice[] = [];
  const seen = new Set<string>();
  const lines = String(formData.get("countries") ?? "").split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  for (const line of lines) {
    const [country, currency, amountText, limitText, ...extra] = line.split(",").map(value => value.trim());
    const amount_minor = Number(amountText), max_active = Number(limitText);
    if (extra.length || !/^[A-Z]{2}$/.test(country ?? "") || !/^[A-Z]{3}$/.test(currency ?? "") ||
        !Number.isSafeInteger(amount_minor) || amount_minor < 1 || !Number.isSafeInteger(max_active) || max_active < 1 || seen.has(country)) {
      throw new Error("Use one valid row per country: ISO2, currency ISO3, price in minor units, active purchase limit.");
    }
    seen.add(country);
    countries.push({ country, currency, amount_minor, max_active });
  }
  const test_hostname = String(formData.get("test_hostname") ?? "").trim().toLowerCase();
  if (test_hostname && !/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?\.15bzz\.com$/.test(test_hostname)) throw new Error("Test host must be a subdomain of 15bzz.com.");
  const https_test_passed = formData.get("https_test_passed") === "on";
  // Checkout and payment verification are not wired yet, so keep sales shut
  // even if an administrator submits an enabled value from a stale form.
  const config: CustomDomainConfig = { enabled: false, countries, test_hostname, https_test_passed };
  const { error } = await createAdminClient().from("system_settings").upsert({ key: KEY, value: JSON.stringify(config) }, { onConflict: "key" });
  if (error) throw new Error("Could not save custom domain settings.");
  revalidatePath(PATH);
}
