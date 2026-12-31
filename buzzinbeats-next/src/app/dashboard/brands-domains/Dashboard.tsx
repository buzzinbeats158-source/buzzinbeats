import { stagingSubdomains } from "@/lib/staging";
import { Premium } from "@/components/Premium";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicStorageUrl } from "@/lib/storage";
import { requireFeature } from "@/lib/data/features";
import { getCurrentUser } from "@/lib/data/current-user";
import Link from "next/link";
import { manageDomain } from "./actions";
import {
  getBrandOwner,
  brandProfiles,
  brandedSubdomainsEnabled,
} from "@/lib/data/brand-profiles";
import { revalidatePath } from "next/cache";

import Editor from "./Editor";
import { validate, type Brand } from "@/lib/brand";

async function load(
  id: string,
  user: NonNullable<Awaited<ReturnType<typeof getCurrentUser>>>,
) {
  const row = (await brandProfiles(user.id)).find(
    (profile) => profile.id === id,
  );
  if (!row) throw Error("Brand unavailable");
  return {
    ...row.brand,
    uid: user.id,
    accountPhoto: publicStorageUrl(user.profile_photo_path),
  };
}

async function save(id: string, input: Brand, images: FormData) {
  "use server";
  await requireFeature("branding");
  try {
    const user = await getBrandOwner();
    const brand = validate(input);
    const previous = await load(id, user);
    brand.name = brand.name?.trim();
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
    const { data } = await createAdminClient()
      .from("brand_profiles")
      .update({
        branding: {
          ...brand,
          photo: previous.photo,
          services: previous.services,
          revision: undefined,
          username: undefined,
          uid: undefined,
          accountPhoto: undefined,
          legacy: undefined,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", id)
      .eq("user_id", user.id)
      .eq("status", "active")
      .eq("updated_at", previous.revision)
      .select("id")
      .maybeSingle()
      .throwOnError();
    if (!data)
      return { error: "Brand changed elsewhere. Reload before saving." };
    revalidatePath("/dashboard/brands-domains", "layout");
    return { brand: await load(id, user) };
  } catch (e) {
    if (typeof e === "object" && e && "code" in e && e.code === "23505")
      return {
        error:
          "A brand with this name already exists. Please choose a different name.",
      };
    return { error: "Could not save. Check your profile details." };
  }
}
import BrandUrl from "./BrandUrl";
import { price, purchase, subdomainPurchaseAllowed } from "@/lib/brand-url";
import { createAdminClient } from "@/lib/supabase/admin";

import { dashboardRows } from "@/lib/data/dashboard-rows";
import { Modal, Identity } from "./Controls";
import { notFound } from "next/navigation";
import { brandDomainOptions } from "@/lib/data/brand-profiles";
import {
  brandedHostname,
  publicPageUrl,
  paidSubdomainUrl,
} from "@/lib/public-page-url";
import { rights } from "@/lib/premium/service";
import AssignSelection from "@/components/AssignSelection";
const root = "/dashboard/brands-domains";
const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const button =
  "rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold hover:border-primary";
export default async function Dashboard({
  selected,
  query,
}: {
  selected?: string;
  query: Record<string, string>;
}) {
  const timestamp = new Date().getTime();
  const user = await getBrandOwner();

  const db = createAdminClient();
  const [
    profiles,
    purchases,
    prices,
    renewalPrices,
    pages,
    assignments,
    mappings,
    canPurchase,
    { data: premiumDomains },
    premiumPaths,
    eligible,
    access,
    choices,
  ] = await Promise.all([
    brandProfiles(user.id),
    purchase(user.id),
    price(),
    price(true),
    dashboardRows((from, to) =>
      db
        .from("pages")
        .select(
          "id,title,slug,brand_id,is_published,status,workspace,created_at,public_origin,public_username",
          { count: "exact" },
        )
        .eq("user_id", user.id)
        .in("workspace", ["links", "direct"])
        .is("deleted_at", null)
        .order("id")
        .range(from, to),
    ),
    dashboardRows((from, to) =>
      db
        .from("brand_page_addresses")
        .select("page_id,domain_name,path", { count: "exact" })
        .eq("user_id", user.id)
        .order("page_id")
        .range(from, to),
    ),
    dashboardRows((from, to) =>
      db
        .from("brand_domain_paths")
        .select("domain_name,path,page_id", { count: "exact" })
        .eq("user_id", user.id)
        .order("domain_name")
        .order("path")
        .range(from, to),
    ),
    subdomainPurchaseAllowed(user.id),
    db
      .from("creator_domains")
      .select("host,state,brand_id,brand_primary,homepage_id,code,activated_at")
      .eq("user_id", user.id)
      .throwOnError(),
    dashboardRows((from, to) =>
      db
        .from("creator_domain_paths")
        .select("host,path,page_id", { count: "exact" })
        .eq("user_id", user.id)
        .order("host")
        .order("path")
        .range(from, to),
    ),
    brandDomainOptions(user.id),
    rights(user.id),
    dashboardRows((from, to) =>
      db
        .from("page_domain_choices")
        .select("page_id,host,branded_path,pages!inner(user_id)", {
          count: "exact",
        })
        .eq("pages.user_id", user.id)
        .order("page_id")
        .range(from, to),
    ),
  ]);
  const current = profiles.find((profile) => profile.id === selected);
  if (selected && !current) notFound();
  const base = current ? root + "/" + selected : root;
  const tabs = current
    ? ["Overview", "Branding", "Domains", "Pages"]
    : ["My Brands", "My Domains"];
  const tab =
    tabs.find((t) => t.toLowerCase().replace("my ", "") === query.tab) ||
    tabs[0];
  const names = profiles.map((p) => ({
    id: p.id,
    name: p.brand.name || "Brand",
  }));
  const all = pages ?? [];
  const domains = [
    ...purchases.names.map((d) => ({
      key: d.name,
      brand: d.brand_id,
      primary: d.is_primary,
      expiry: d.expires_at,
      activated: null,
      status: d.disconnected_at
        ? "Disconnected"
        : Date.parse(d.expires_at) > timestamp
          ? "Active"
          : "Expired",
      type: "Premium subdomain",
      homepage: null,
      paid: true,
      paths: mappings?.filter((m) => m.domain_name === d.name) || [],
      connected:
        assignments
          ?.filter((a) => a.domain_name === d.name)
          .map((a) => a.page_id) || [],
    })),
    ...(premiumDomains || []).map((d) => {
      const entitlement = access.find((r) => r.code === d.code);
      return {
        key: d.host,
        brand: d.brand_id,
        primary: d.brand_primary,
        expiry: entitlement?.paid_until || entitlement?.granted_until,
        activated: d.activated_at,
        status:
          d.state === "Connected" && eligible.some((e) => e.name === d.host)
            ? "Active"
            : d.state,
        type: d.code === "custom" ? "Custom domain" : "Premium address",
        homepage: d.homepage_id,
        paid: false,
        paths: premiumPaths?.filter((m) => m.host === d.host) || [],
        connected:
          choices?.filter((c) => c.host === d.host).map((c) => c.page_id) || [],
      };
    }),
  ];
  const scoped = domains.filter((d) => !selected || d.brand === selected);
  const connected = all.filter((p) =>
    selected ? p.brand_id === selected : p.brand_id,
  );
  const active = scoped.filter((d) => d.status === "Active");
  function summary(profile: (typeof profiles)[number]) {
    const { id, brand, isDefault } = profile;
    const item = { id, name: brand.name || "Brand" };
    const linked = all.filter((p) => p.brand_id === id);
    const owned = domains.filter((d) => d.brand === id);
    const primary = owned.find((d) => d.primary && d.status === "Active");
    const alternatives = names
      .filter((n) => n.id !== id)
      .map((n) => (
        <option value={n.id} key={n.id}>
          {n.name}
        </option>
      ));
    const href = root + "/" + id;
    return (
      <article key={id} className={card + " grid content-between gap-5"}>
        <div className="flex items-start gap-3">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-xl bg-orange-100 bg-contain bg-center bg-no-repeat font-bold text-orange-900"
            style={
              brand.logo
                ? { backgroundImage: 'url("' + encodeURI(brand.logo) + '")' }
                : {}
            }
          >
            {!brand.logo &&
              item.name
                .split(/\s+/)
                .slice(0, 2)
                .map((w) => w[0])
                .join("")
                .toUpperCase()}
          </span>
          <div className="min-w-0 flex-1">
            <h2 className="break-words text-lg font-bold">{item.name}</h2>
            {isDefault && (
              <span className="rounded-full bg-orange-100 px-2 py-1 text-xs font-semibold text-orange-900">
                Default
              </span>
            )}
          </div>
          <details className="relative">
            <summary
              aria-label={"Manage " + item.name}
              className="cursor-pointer list-none rounded-lg px-2 py-1 hover:bg-orange-100 dark:hover:bg-slate-700"
            >
              •••
            </summary>
            <div
              className={
                card +
                " absolute right-0 z-10 grid w-56 gap-4 text-sm font-semibold"
              }
            >
              <Link href={href + "?tab=branding"}>Edit Branding</Link>
              <Link href={href + "?tab=domains"}>Manage Domains</Link>
              <Link href={href + "?tab=pages"}>View Connected Pages</Link>
              <Modal title="Rename Brand">
                <Identity operation="rename" names={names} item={item} />
              </Modal>
              {!isDefault && (
                <Modal title="Set as Default Brand">
                  <Identity operation="default" names={names} item={item}>
                    Use {item.name} for new pages unless another preference is
                    saved?
                  </Identity>
                </Modal>
              )}
              <Modal title="Delete Brand" style="text-left text-red-600 dark:text-red-400">
                <Identity operation="archive" names={names} item={item}>
                  <strong>
                    {item.name} · {isDefault ? "Default brand" : "Not default"}{" "}
                    · {linked.length} pages · {owned.length} domains
                  </strong>
                  <p>
                    The profile will be archived. Pages use their new brand or
                    lose brand-specific content. Public addresses, QR codes,
                    domain ownership and billing remain intact.
                  </p>
                  {!!linked.length && (
                    <label>
                      Pages{" "}
                      <select name="pages">
                        <option value="">Keep without a brand</option>
                        {alternatives}
                      </select>
                    </label>
                  )}
                  {!!owned.length && (
                    <label>
                      Domains{" "}
                      <select name="domains">
                        <option value="">Keep unassigned</option>
                        {alternatives}
                      </select>
                    </label>
                  )}
                </Identity>
              </Modal>
            </div>
          </details>
        </div>
        <div className="break-all text-sm">
          {primary ? (
            <>
              {brandedHostname(primary.key)} · Active{" "}
              {current &&
                primary.expiry &&
                "· Expires " + primary.expiry.slice(0, 10)}
            </>
          ) : (
            "Standard Buzzing Beat address"
          )}
        </div>
        {(!current || tab === "Overview") && (
          <>
            <p className="text-sm">
              {linked.filter((p) => p.workspace === "links").length} Landing
              Pages · {linked.filter((p) => p.workspace === "direct").length}{" "}
              Direct Links
            </p>
            {current ? (
              <div className="flex flex-wrap gap-3 text-primary">
                <Link href="?tab=branding">Edit Branding</Link>
                <Link href="?tab=domains">Manage Domains</Link>
                <Link href="?tab=pages">View Connected Pages</Link>
              </div>
            ) : (
              <Link className={button + " text-center"} href={href}>
                Manage Brand
              </Link>
            )}
          </>
        )}
      </article>
    );
  }
  const visible = profiles.filter((p) =>
    (p.brand.name || "Brand")
      .toLowerCase()
      .includes(query.q?.trim().toLowerCase() || ""),
  );
  if (query.sort === "name")
    visible.sort((a, b) =>
      (a.brand.name || "").localeCompare(b.brand.name || ""),
    );
  if (query.sort === "recent") visible.reverse();
  const filtered = scoped.filter(
    (d) =>
      !query.filter ||
      query.filter === "All domains" ||
      query.filter === d.status ||
      (query.filter === "Unassigned" && !d.brand) ||
      (query.filter === "Expiring soon" &&
        d.expiry &&
        d.status === "Active" &&
        Date.parse(d.expiry) - timestamp <= 30 * 86400000),
  );
  const purchaseForm = (renew?: string) => (
    <BrandUrl
      initial={selected}
      renew={renew}
      testMode={stagingSubdomains}
      now={timestamp}
      {...purchases}
      prices={brandedSubdomainsEnabled() && canPurchase ? prices : []}
      renewalPrices={brandedSubdomainsEnabled() ? renewalPrices : []}
      brands={names.map((n) => ({
        ...n,
        primary: eligible
          .filter((d) => d.brand_id === n.id && d.is_primary)
          .map((d) => brandedHostname(d.name))[0],
      }))}
    />
  );
  const listed = connected.filter(
    (p) => !query.type || query.type === p.workspace,
  );
  return (
    <div className="mx-auto max-w-6xl space-y-5 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4">
        {current ? (
          <nav>
            <Link className="font-semibold text-primary" href={root}>
              Brands &amp; Domains
            </Link>{" "}
            / {current.brand.name}
          </nav>
        ) : (
          <div>
            <h1 className="text-2xl font-extrabold">Brands &amp; Domains</h1>
            <p className="mt-1 text-sm text-slate-500">
              Manage your brand identities and public addresses.
            </p>
          </div>
        )}
        <div className="flex flex-wrap gap-2">
          <Modal style={button} title="Get New Domain">
            {purchaseForm()}
          </Modal>
          {!current && (
            <Modal
              style="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-black"
              title="Create Brand"
            >
              <Identity names={names} operation="create" />
            </Modal>
          )}
        </div>
      </header>
      {current && summary(current)}
      {(!current || tab === "Overview") && (
        <div className="flex flex-wrap gap-x-6 gap-y-2 text-sm">
          {!current && (
            <span>
              <b>{profiles.length}</b> Total brands
            </span>
          )}
          <span>
            <b>{active.length}</b> Active domains
          </span>
          <span>
            <b>{connected.length}</b> Connected pages
          </span>
        </div>
      )}
      <nav className="flex gap-5 overflow-auto border-b border-slate-200">
        {tabs.map((t) => (
          <Link
            key={t}
            aria-current={tab === t ? "page" : undefined}
            className={
              "shrink-0 border-b-2 py-3 text-sm font-bold " +
              (tab === t ? "border-primary text-primary" : "border-transparent")
            }
            href={base + "?tab=" + t.toLowerCase().replace("my ", "")}
          >
            {t}
          </Link>
        ))}
      </nav>
      {tab === "My Brands" && (
        <>
          {profiles.length > 1 && (
            <form className="flex flex-wrap gap-2 text-sm">
              <input
                name="q"
                aria-label="Search brands"
                className={button}
                defaultValue={query.q}
                placeholder="Search brands"
              />
              <select
                name="sort"
                aria-label="Sort brands"
                defaultValue={query.sort}
                className={button}
              >
                <option>Oldest first</option>
                <option value="recent">Newest first</option>
                <option value="name">Name A–Z</option>
              </select>
              <button className={button}>Apply</button>
            </form>
          )}
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {visible.map(summary)}
          </div>
          {!visible.length && (
            <p>
              {profiles.length
                ? "No matching brands."
                : "Create your first brand. A domain is optional."}
            </p>
          )}
        </>
      )}
      {current && tab === "Overview" && (
        <section className={card}>
          <h2 className="font-bold">
            {current.brand.category} · Branding{" "}
            {current.brand.enabled ? "active" : "inactive"}
          </h2>
          <p>{current.brand.tagline}</p>
          <p>{current.brand.bio}</p>
          {active.map((d) => (
            <p key={d.key}>
              {brandedHostname(d.key)}{" "}
              {d.expiry && "· Expires " + d.expiry.slice(0, 10)}
            </p>
          ))}
        </section>
      )}
      {current && tab === "Branding" && (
        <Editor
          key={current.id}
          otherNames={names
            .filter((n) => n.id !== current.id)
            .map((n) => n.name)}
          initial={await load(current.id, user)}
          save={save.bind(null, current.id)}
        />
      )}
      {tab === "Pages" && (
        <>
          <AssignSelection
            items={all.map((p) => ({ id: p.id, title: p.title }))}
            brands={names}
            domains={eligible}
            brandId={selected}
          />
          <nav className="flex flex-wrap gap-4 text-sm font-semibold">
            <Link href="?tab=pages">All pages</Link>
            <Link href="?tab=pages&type=links">Landing Pages</Link>
            <Link href="?tab=pages&type=direct">Direct Links</Link>
          </nav>
          {!listed.length && <p>No connected pages in this view.</p>}
          {listed.map((p) => {
            const paid = assignments?.find((a) => a.page_id === p.id);
            const custom = choices?.find((c) => c.page_id === p.id);
            const host = paid?.domain_name || custom?.host;
            const url =
              host && eligible.some((d) => d.name === host)
                ? paid
                  ? paidSubdomainUrl(host, paid.path, stagingSubdomains)
                  : "https://" +
                    host +
                    "/" +
                    encodeURIComponent(custom?.branded_path || p.slug)
                : publicPageUrl(p);
            return (
              <article className={card + " text-sm"} key={p.id}>
                <Link
                  className="font-bold text-primary"
                  href={"/dashboard/pages/" + p.id}
                >
                  {p.title} · Manage
                </Link>
                <p>
                  {p.workspace === "direct" ? "Direct Link" : "Landing Page"} ·{" "}
                  {p.is_published ? p.status : "Draft"} ·{" "}
                  {p.created_at.slice(0, 10)}
                </p>
                <a className="break-all underline" href={url}>
                  {url}
                </a>
              </article>
            );
          })}
        </>
      )}
      {(tab === "Domains" || tab === "My Domains") && (
        <>
          <div className="flex flex-wrap gap-3 text-sm">
            {[
              "All domains",
              "Active",
              "Expiring soon",
              "Expired",
              "Unassigned",
            ].map((f) => (
              <Link
                key={f}
                className={
                  (query.filter || "All domains") === f
                    ? "font-bold text-primary"
                    : ""
                }
                href={"?tab=domains&filter=" + encodeURIComponent(f)}
              >
                {f}
              </Link>
            ))}
          </div>
          {current && (
            <Link
              className="inline-block font-semibold text-primary"
              href={root + "?tab=domains&filter=Unassigned"}
            >
              Assign an existing domain
            </Link>
          )}
          {!filtered.length && <p>No domains in this view.</p>}
          {filtered.map((d) => (
            <article key={d.key} className={card + " space-y-2 text-sm"}>
              <h2 className="break-all text-lg font-bold">
                {brandedHostname(d.key)}
              </h2>
              <p>
                {d.type} · {d.status} ·{" "}
                {d.brand
                  ? names.find((n) => n.id === d.brand)?.name +
                    " · " +
                    (d.primary ? "Primary" : "Secondary")
                  : "Unassigned"}{" "}
                · {d.connected.length} pages
              </p>
              <p>
                {d.activated && "Activated " + d.activated.slice(0, 10) + " · "}
                {d.expiry && "Expires " + d.expiry.slice(0, 10)}
              </p>
              <div className="flex flex-wrap gap-4">
                <Modal title="Manage Domain">
                  <p className="mb-4">
                    {brandedHostname(d.key)} · Changing the primary affects
                    future pages only. Existing paths remain reserved.
                  </p>
                  <form className="grid gap-4" action={manageDomain}>
                    <input type="hidden" name="label" value={d.key} />
                    {d.brand && d.status === "Active" && !d.primary && (
                      <button
                        className={button}
                        name="operation"
                        value="primary"
                      >
                        Set as Primary
                      </button>
                    )}
                    {d.paid && (
                      <button
                        className={button}
                        name="operation"
                        value={
                          d.status === "Disconnected"
                            ? "reconnect"
                            : "disconnect"
                        }
                      >
                        {d.status === "Disconnected"
                          ? "Reconnect"
                          : "Disconnect"}
                      </button>
                    )}
                    <label>
                      Homepage{" "}
                      <select name="homepage" defaultValue={d.homepage || ""}>
                        <option value="">Use original root assignment</option>
                        {all
                          .filter(
                            (p) =>
                              p.is_published &&
                              p.status === "active" &&
                              p.brand_id === d.brand &&
                              (d.paid
                                ? d.connected.includes(p.id)
                                : d.paths.some((m) => m.page_id === p.id)),
                          )
                          .map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.title}
                            </option>
                          ))}
                      </select>
                    </label>
                    <button
                      className={button}
                      name="operation"
                      value="homepage"
                    >
                      Save homepage
                    </button>
                    {d.brand && (
                      <button
                        className={button}
                        name="operation"
                        value="unassign"
                      >
                        Unassign Domain
                      </button>
                    )}
                  </form>
                  <form
                    action={manageDomain}
                    className="my-4 flex flex-wrap gap-2"
                  >
                    <input type="hidden" name="label" value={d.key} />
                    <select
                      required
                      aria-label="Target brand"
                      name="targetBrand"
                    >
                      <option value="">Select brand</option>
                      {names
                        .filter((n) => n.id !== d.brand)
                        .map((n) => (
                          <option key={n.id} value={n.id}>
                            {n.name}
                          </option>
                        ))}
                    </select>
                    <button
                      name="operation"
                      className={button}
                      value="transfer"
                    >
                      {d.brand ? "Change Assigned Brand" : "Assign to Brand"}
                    </button>
                  </form>
                  {d.paths.map((m) => (
                    <p key={m.path}>
                      /{m.path} ·{" "}
                      {all.find((p) => p.id === m.page_id)?.title || "Reserved"}
                    </p>
                  ))}
                </Modal>
                {d.paid &&
                (stagingSubdomains || renewalPrices.some(Boolean)) ? (
                  <Modal title="Renew Domain">{purchaseForm(d.key)}</Modal>
                ) : (
                  !d.paid && <a href="#premium">Manage subscription</a>
                )}
              </div>
            </article>
          ))}
          {!stagingSubdomains && (
            <div id="premium">
              <Premium branding />
            </div>
          )}
        </>
      )}
    </div>
  );
}
