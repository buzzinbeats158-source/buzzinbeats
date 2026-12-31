import { stagingSubdomains } from "@/lib/staging";
import {Premium} from "@/components/Premium";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicStorageUrl } from "@/lib/storage";
import { requireFeature } from "@/lib/data/features";
import { getCurrentUser } from "@/lib/data/current-user";
import Link from "next/link";
import { createBrand, manageDomain } from "./actions";
import { getBrandOwner, brandProfiles, brandedSubdomainsEnabled } from "@/lib/data/brand-profiles";
import { revalidatePath } from "next/cache";

import Editor from "./Editor";
import { validate, type Brand } from "@/lib/brand";

async function load(id: string, user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>) {
  const row = (await brandProfiles(user.id)).find(profile => profile.id === id);
  if (!row) throw Error("Brand unavailable");
  return { ...row.brand, uid: user.id, accountPhoto: publicStorageUrl(user.profile_photo_path) };
}

async function save(id: string, input: Brand, images: FormData) {
  "use server";
  await requireFeature("branding");
  try {
    const user = await getBrandOwner();
    const brand = validate(input);
    const previous = await load(id, user);
    if (!brand.name?.trim() || brand.name.length > 150)
      return { error: "Enter a brand name up to 150 characters." };
    if (previous.revision !== brand.revision)
      return { error: "Profile changed elsewhere. Reload before saving." };

    for (const key of ["logo", "cover", "favicon"] as const) {
      const file = images.get(key);
      if (!file) {
        if (
          brand[key] &&
          brand[key] !== previous[key] &&
          !(key === "logo" && brand[key] === previous.accountPhoto)
        )
          throw Error("Use the image picker");
        continue;
      }
      if (
        !(file instanceof File) ||
        file.type !== "image/webp" ||
        file.size > 800000
      )
        throw Error("Invalid image");
      const width = key === "cover" ? 1200 : key === "favicon" ? 96 : 480;
      const bytes = Buffer.from(await file.arrayBuffer());
      if (bytes.toString("ascii", 8, 12) !== "WEBP")
        throw Error("Invalid file");
      const content = await resizeToWebp(
        bytes,
        width,
        key === "cover" ? 400 : width,
      );
      const path =
        "uploads/users/" +
        previous.uid +
        "/branding/" +
        crypto.randomUUID() +
        ".webp";
      brand[key] = publicStorageUrl(
        await uploadPublicObject(path, content, "image/webp"),
      )!;
    }
    const { data } = await createAdminClient().from("brand_profiles")
      .update({ branding: { ...brand, photo: previous.photo, services: previous.services, revision: undefined, username: undefined, uid: undefined, accountPhoto: undefined, legacy: undefined }, updated_at: new Date().toISOString() })
      .eq("id", id).eq("user_id", user.id).eq("status", "active")
      .eq("updated_at", previous.revision).select("id").maybeSingle().throwOnError();
    if (!data) return { error: "Brand changed elsewhere. Reload before saving." };
    revalidatePath("/dashboard/brands-domains");
    return { brand: await load(id, user) };
  } catch {
    return { error: "Could not save. Check your profile details." };
  }
}
import BrandUrl from "./BrandUrl";
import { price, purchase, subdomainPurchaseAllowed } from "@/lib/brand-url";
import { createAdminClient } from "@/lib/supabase/admin";

export default async function Page({ searchParams }: { searchParams: Promise<{ brand?: string }> }) {
  const timestamp = new Date().getTime();
  const user = await getBrandOwner();
  const { brand: selected } = await searchParams;
  const db = createAdminClient();
  const [profiles, purchases, prices, renewalPrices, { data: pages }, { data: assignments }, { data: mappings }, canPurchase, { data: premiumDomains }, { data: premiumPaths }] = await Promise.all([
    brandProfiles(user.id),
    purchase(user.id),
    price(),
    price(true),
    db.from("pages").select("id,title,slug,brand_id,is_published,status").eq("user_id", user.id).is("deleted_at", null).throwOnError(),
    db.from("brand_page_addresses").select("page_id,domain_name").eq("user_id", user.id).throwOnError(),
    db.from("brand_domain_paths").select("domain_name,path,page_id").eq("user_id", user.id).throwOnError(),
    subdomainPurchaseAllowed(user.id),
    db.from("creator_domains").select("host,state,brand_id,brand_primary,homepage_id").eq("user_id", user.id).throwOnError(),
    db.from("creator_domain_paths").select("host,path,page_id").eq("user_id", user.id).throwOnError(),
  ]);
  const current = profiles.find(profile => profile.id === selected);
  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h1 className="text-2xl font-extrabold">Brands &amp; Domains</h1>
        <a href="#domains" className="font-bold text-primary">Get New Domain</a>
      </div>
      <form action={createBrand} className="flex flex-wrap items-end gap-3">
        <label className="text-sm font-semibold">Brand name
          <input name="name" required maxLength={150} className="block rounded-lg border p-2" />
        </label>
        <button className="rounded-lg bg-primary px-4 py-2 font-bold text-white">Create Brand</button>
      </form>
      <div className="grid gap-4 sm:grid-cols-2">
        {profiles.map(({ id, brand }) => {
          const domains = purchases.names.filter(domain => domain.brand_id === id);
          const premium = premiumDomains?.filter(domain => domain.brand_id === id) ?? [];
          return (
            <article key={id} className="space-y-3 rounded-2xl border bg-white p-5 shadow-sm">
              <div className="flex items-center gap-3">
                {brand.logo && <div aria-hidden className="size-12 rounded-lg bg-contain bg-center bg-no-repeat" style={{ backgroundImage: `url("${encodeURI(brand.logo)}")` }} />}
                <div><h2 className="font-bold">{brand.name}</h2><p className="text-sm">{brand.category}</p></div>
              </div>
              <ul className="space-y-1 text-sm">
                {domains.map(domain => {
                  const assigned = pages?.filter(page => assignments?.some(row => row.domain_name === domain.name && row.page_id === page.id)) ?? [];
                  const paths = mappings?.filter(row => row.domain_name === domain.name) ?? [];
                  const active = !domain.disconnected_at && Date.parse(domain.expires_at) > timestamp;
                  return <li key={domain.name}>
                    <details id={`domain-${domain.name}`} className="rounded-lg border p-2">
                      <summary className="cursor-pointer">{domain.is_primary ? "Primary · " : ""}{domain.name}.15bzz.com · {domain.disconnected_at ? "Disconnected" : active ? "Active" : "Expired"} · {domain.expires_at.slice(0, 10)}</summary>
                      <form action={manageDomain} className="my-2 flex flex-wrap gap-2">
                        <input type="hidden" name="label" value={domain.name} />
                        {active && !domain.is_primary && <button name="operation" value="primary" className="underline">Set as primary</button>}
                        <button name="operation" value={domain.disconnected_at ? "reconnect" : "disconnect"} className="underline">{domain.disconnected_at ? "Reconnect" : "Disconnect"}</button>
                        <a href="#domains" className="underline">Renew</a>
                      </form>
                      <form action={manageDomain} className="my-2 flex flex-wrap gap-2">
                        <input type="hidden" name="label" value={domain.name} />
                        <select name="homepage" aria-label="Homepage" className="rounded border p-1">
                          <option value="">Use original root assignment</option>
                          {assigned.filter(page => page.is_published && page.status === "active").map(page =>
                            <option key={page.id} value={page.id}>{page.title}</option>)}
                        </select>
                        <button name="operation" value="homepage" className="underline">Save homepage</button>
                      </form>
                      <details>
                        <summary className="cursor-pointer">Change brand association</summary>
                        <p className="my-2">Assigned pages keep their brand and fall back to their original addresses. Existing paths remain reserved for their original pages.</p>
                        <ul className="my-2">
                          {paths.map(path => <li key={path.path}>/{path.path} · {pages?.find(page => page.id === path.page_id)?.title ?? "Reserved"}</li>)}
                        </ul>
                        <form action={manageDomain} className="flex flex-wrap gap-2">
                          <input type="hidden" name="label" value={domain.name} />
                          <select name="targetBrand" aria-label="New brand" required className="rounded border p-1">
                            <option value="">Select brand</option>
                            {profiles.filter(profile => profile.id !== id).map(profile =>
                              <option key={profile.id} value={profile.id}>{profile.brand.name}</option>)}
                          </select>
                          <button name="operation" value="transfer" className="underline">Confirm change</button>
                        </form>
                      </details>
                    </details>
                  </li>;
                })}
                {premium.map(domain => <li key={domain.host}>
                  <details className="rounded-lg border p-2">
                    <summary className="cursor-pointer">{domain.brand_primary ? "Primary · " : ""}{domain.host} · {domain.state}</summary>
                    <form action={manageDomain} className="my-2 flex flex-wrap gap-2">
                      <input type="hidden" name="label" value={domain.host} />
                      {domain.state === "Connected" && !domain.brand_primary && <button name="operation" value="primary" className="underline">Set as primary</button>}
                    </form>
                    <form action={manageDomain} className="my-2 flex flex-wrap gap-2">
                      <input type="hidden" name="label" value={domain.host} />
                      <select name="homepage" aria-label="Homepage" defaultValue={domain.homepage_id ?? ""} className="rounded border p-1">
                        <option value="">No homepage</option>
                        {pages?.filter(page => page.brand_id === id && page.is_published && page.status === "active" &&
                          premiumPaths?.some(path => path.host === domain.host && path.page_id === page.id)).map(page =>
                            <option key={page.id} value={page.id}>{page.title}</option>)}
                      </select>
                      <button name="operation" value="homepage" className="underline">Save homepage</button>
                    </form>
                    <details>
                      <summary className="cursor-pointer">Change brand association</summary>
                      <p>Existing paths remain reserved. Pages assigned to this domain keep their brand.</p>
                      <ul>{premiumPaths?.filter(path => path.host === domain.host).map(path =>
                        <li key={path.path}>/{path.path} · {pages?.find(page => page.id === path.page_id)?.title ?? "Reserved"}</li>)}</ul>
                      <form action={manageDomain} className="my-2 flex flex-wrap gap-2">
                        <input type="hidden" name="label" value={domain.host} />
                        <select name="targetBrand" aria-label="New brand" required className="rounded border p-1">
                          <option value="">Select brand</option>
                          {profiles.filter(profile => profile.id !== id).map(profile =>
                            <option key={profile.id} value={profile.id}>{profile.brand.name}</option>)}
                        </select>
                        <button name="operation" value="transfer" className="underline">Confirm change</button>
                      </form>
                    </details>
                  </details>
                </li>)}
              </ul>
              <p className="text-sm">{pages?.filter(page => page.brand_id === id).length ?? 0} connected pages</p>
              <div className="flex flex-wrap gap-3 text-sm font-semibold text-primary">
                <Link href={`/dashboard/brands-domains?brand=${id}#editor`}>Edit Branding</Link>
                <a href={domains.length ? `#domain-${domains[0].name}` : "#domains"}>Manage Domains</a>
                <Link href={`/dashboard/pages?brand=${id}`}>View Pages</Link>
              </div>
            </article>
          );
        })}
      </div>
      {current && <div id="editor"><Editor key={current.id} initial={await load(current.id, user)} save={save.bind(null, current.id)} /></div>}
      <div id="domains"><BrandUrl testMode={stagingSubdomains} now={timestamp} {...purchases}
        prices={brandedSubdomainsEnabled() && canPurchase ? prices : []}
        renewalPrices={brandedSubdomainsEnabled() ? renewalPrices : []}
        brands={profiles.map(({ id, brand }) => ({ id, name: brand.name || "Brand" }))} />
        {premiumDomains?.some(domain => !domain.brand_id) && profiles.length > 0 && <div className="space-y-2 rounded-xl border bg-white p-4">
          {premiumDomains.filter(domain => !domain.brand_id).map(domain => <form key={domain.host} action={manageDomain} className="flex flex-wrap items-center gap-2">
            <input name="label" type="hidden" value={domain.host} />
            <strong>{domain.host}</strong>
            <span>{domain.state}</span>
            <select name="targetBrand" aria-label={`Brand for ${domain.host}`} required className="rounded border p-1">
              <option value="">Select brand</option>
              {profiles.map(profile => <option key={profile.id} value={profile.id}>{profile.brand.name}</option>)}
            </select>
            <button name="operation" value="transfer" className="underline">Connect to brand</button>
          </form>)}
        </div>}
        {!stagingSubdomains && <Premium branding />}
      </div>
    </div>
  );
}
