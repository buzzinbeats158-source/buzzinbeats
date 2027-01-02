import BrandNav from "./BrandNav";
import { getActiveRazorpayKeyId } from "@/lib/payment-gateway";
import { mkdir, writeFile } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { stagingSubdomains } from "@/lib/staging";
import { Action as PremiumAction } from "@/components/PremiumActions";
import { eligiblePremiumHost } from "@/lib/premium/public-destination";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicStorageUrl } from "@/lib/storage";
import { requireFeature } from "@/lib/data/features";
import { getCurrentUser } from "@/lib/data/current-user";
import Link from "next/link";

import CardList from "./CardList";
import Brands from "./Brands";
const orange =
  "inline-flex items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-orange-600 to-orange-500 px-4 py-2.5 font-bold text-white shadow-sm hover:brightness-95";
const outline =
  "inline-flex items-center justify-center gap-2 rounded-xl border border-slate-200 bg-white px-3 py-2 font-bold shadow-sm hover:border-orange-400 dark:bg-slate-900";
const hero =
  "flex flex-wrap items-center gap-4 rounded-xl bg-[radial-gradient(ellipse_at_bottom_right,#ff812b,transparent_28%),linear-gradient(110deg,#fff,#fff5ef_60%,#ffcca0)] text-sm text-slate-950";
const sections = [
  ["overview", "Overview", FiGrid],
  ["assignment", "Assignment", FiLayers],
  ["pages", "Pages & Routing", FiLink],
  ["billing", "Renewal & Billing", FiCreditCard],
  ["dns", "DNS & Connection", FiServer],
  ["settings", "Settings", FiSettings],
  ["activity", "Activity & Logs", FiClock],
] as const;
import {
  FiGlobe,
  FiGrid,
  FiLayers,
  FiLink,
  FiCreditCard,
  FiServer,
  FiSettings,
  FiClock,
  FiPlus,
} from "react-icons/fi";
import {
  getBrandOwner,
  brandProfiles,
  brandedSubdomainsEnabled,
} from "@/lib/data/brand-profiles";
import { revalidatePath } from "next/cache";


import Editor from "./Editor";
import { validate, type Brand } from "@/lib/brand";
import { adminDefaultTemplate } from "@/lib/data/templates";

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
      const localStorageFallback =
        process.env.NODE_ENV === "development" &&
        process.env.NEXT_PUBLIC_BB_STAGING === "yes" &&
        (!process.env.STAGING_R2_ACCESS_KEY_ID ||
          !process.env.STAGING_R2_SECRET_ACCESS_KEY ||
          !process.env.STAGING_R2_ENDPOINT ||
          !process.env.STAGING_R2_PUBLIC_BUCKET);
      if (localStorageFallback) {
        const localPath = path.replace(/^uploads\//, "");
        const file = resolve(
          process.cwd(),
          ".next",
          "local-brand-assets",
          localPath,
        );
        await mkdir(dirname(file), { recursive: true });
        await writeFile(file, content);
        brand[key] = "/api/local-brand-assets/" + localPath;
      } else {
        brand[key] = publicStorageUrl(
          await uploadPublicObject(path, content, "image/webp"),
        )!;
      }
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
    revalidatePath("/dashboard/brands", "layout");
    revalidatePath("/dashboard/domains", "layout");
    return { brand: await load(id, user) };
  } catch (e) {
    if (typeof e === "object" && e && "code" in e && e.code === "23505")
      return {
        error:
          "A brand with this name already exists. Please choose a different name.",
      };
    console.error("Brand profile save failed", e);
    if (
      e instanceof Error &&
      e.message === "Staging storage has not been configured"
    )
      return { error: "Image storage is not configured for this environment." };
    return { error: "Could not save your brand changes. Try again." };
  }
}
import BrandUrl from "./BrandUrl";
import {
  brandPrices,
  price,
  purchase,
  subdomainPurchaseAllowed,
} from "@/lib/brand-url";
import { createAdminClient } from "@/lib/supabase/admin";

import { dashboardRows } from "@/lib/data/dashboard-rows";
import {
  CopyUrl,
  DomainForm,
  Modal,
  Identity,
  ReceiptButton,
} from "./Controls";
import { notFound } from "next/navigation";
import { brandDomainOptions } from "@/lib/data/brand-profiles";
import {
  brandedHostname,
  publicPageUrl,
  paidSubdomainUrl,
} from "@/lib/public-page-url";
import { rights, target } from "@/lib/premium/service";
import AssignSelection from "@/components/AssignSelection";
const root = "/dashboard/brands";
const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const button =
  "rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold hover:border-primary";
export default async function Dashboard({
  section = "brands",
  domainId,
  selected,
  query,
}: {
  section?: "brands" | "domains";
  domainId?: string;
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
    { data: paidHomepages },
    pricing,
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
      .select(
        "management_id,host,state,brand_id,brand_primary,homepage_id,original_root,code,challenge,activated_at,premium_addons(*)",
      )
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
    db
      .from("brand_domain_homepages")
      .select("domain_name,page_id")
      .eq("user_id", user.id)
      .throwOnError(),
    brandPrices(),
  ]);
  const paidCheckout = !!(await getActiveRazorpayKeyId());
  const current = profiles.find((profile) => profile.id === selected);
  if (selected && !current) notFound();
  const title = section === "domains" ? "My Domains" : current ? "My Brand" : "My Brands";
  const tabs = ["Branding", "Domains", "Pages"];
  const tab = current
    ? (tabs.find((item) => item.toLowerCase() === query.tab) ?? "Branding")
    : title;
  const names = profiles.map((p) => ({
    id: p.id,
    name: p.brand.name || "Brand",
    logo: p.brand.logo || p.brand.photo,
    tagline: p.brand.tagline?.trim(),
  }));
  const all = pages ?? [];
  const domains = [
    ...purchases.names.map((d) => ({
      id: "premium_" + d.management_id,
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
      homepage: paidHomepages?.find(
        (homepage) => homepage.domain_name === d.name,
      )?.page_id,
      paid: true as const,
      paths: mappings?.filter((m) => m.domain_name === d.name) || [],
      connected:
        assignments
          ?.filter((a) => a.domain_name === d.name)
          .map((a) => a.page_id) || [],
    })),
    ...(await Promise.all(
      (premiumDomains || [])
        .filter((d) => d.host.endsWith(".15bzz.com"))
        .map(async (d) => {
          const entitlement = access.find((r) => r.code === d.code);
          const addon = Array.isArray(d.premium_addons)
            ? d.premium_addons[0]
            : d.premium_addons;
          const usable =
            d.state === "Connected" &&
            addon &&
            (eligible.some((domain) => domain.name === d.host) ||
              (await eligiblePremiumHost(user.id, d.host, addon)));
          return {
            id: "creator_" + d.management_id,
            key: d.host,
            brand: d.brand_id,
            primary: d.brand_primary,
            expiry: entitlement?.paid_until || entitlement?.granted_until,
            activated: d.activated_at,
            status: usable
              ? "Active"
              : d.state === "Disconnected"
                ? "Disconnected"
                : entitlement &&
                    !entitlement.usable &&
                    (entitlement.paid_until || entitlement.granted_until)
                  ? "Expired"
                  : "Connection Verification Required",
            type: d.code === "custom" ? "Custom domain" : "Premium address",
            homepage: d.homepage_id,
            rootOverridden: Boolean(d.original_root),
            paid: false as const,
            code: d.code,
            connection: d.state,
            challenge: d.challenge,
            entitled: Boolean(entitlement?.usable),
            paths: premiumPaths?.filter((m) => m.host === d.host) || [],
            connected:
              choices?.filter((c) => c.host === d.host).map((c) => c.page_id) ||
              [],
          };
        }),
    )),
  ];
  const detail = domains.find((domain) => domain.id === domainId);
  const panel =
    sections.find(([key]) => key === query.panel)?.[0] ?? "overview";
  if (domainId && !detail) notFound();
  const scoped = detail
    ? [detail]
    : domains.filter((d) => !selected || d.brand === selected);
  const connected = all.filter((p) =>
    selected ? p.brand_id === selected : p.brand_id,
  );
  const active = scoped.filter((d) => d.status === "Active");
  function summary(profile: (typeof profiles)[number], actionOnly = false) {
    const { id, brand, isDefault } = profile;
    const item = { id, name: brand.name || "Brand" };
    const linked = all.filter((p) => p.brand_id === id);
    const owned = domains.filter((d) => d.brand === id);
    const logo = brand.logo || brand.photo;
    const alternatives = names
      .filter((n) => n.id !== id)
      .map((n) => (
        <option value={n.id} key={n.id}>
          {n.name}
        </option>
      ));
    const href = root + "/" + id;
    const actions = (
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
                (current ? " absolute left-1/2 -translate-x-1/2 z-10" : " absolute right-0 z-10") + " grid w-56 gap-4 text-sm font-semibold"
              }
            >
              {current && <div id="branding-switch" />}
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
              {(!isDefault || alternatives.length > 0) && (
                <Modal
                  title="Delete Brand"
                  style="text-left text-red-600 dark:text-red-400"
                >
                  <Identity operation="archive" names={names} item={item}>
                    <strong>
                      {item.name} ·{" "}
                      {isDefault ? "Default brand" : "Not default"} ·{" "}
                      {linked.length} pages · {owned.length} domains
                    </strong>
                    <p>
                      The profile will be archived. Pages use their new brand or
                      lose brand-specific content. Public addresses, QR codes,
                      domain ownership and billing remain intact.
                    </p>
                    {isDefault && (
                      <label>
                        Replacement default{" "}
                        <select required name="replacement">
                          <option value="">Select a brand</option>
                          {alternatives}
                        </select>
                      </label>
                    )}
                    {!!linked.length && (
                      <ul className="max-h-24 overflow-auto">
                        {linked.map((page) => (
                          <li key={page.id}>{page.title}</li>
                        ))}
                      </ul>
                    )}
                    {!!owned.length && (
                      <ul className="max-h-24 overflow-auto">
                        {owned.map((domain) => (
                          <li className="wrap-anywhere" key={domain.key}>
                            {brandedHostname(domain.key)}
                          </li>
                        ))}
                      </ul>
                    )}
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
              )}
            </div>
          </details>
    );
    if (current || actionOnly) return actions;
    return (
      <article key={id} className={card + " grid content-between gap-5"}>
        <div className="flex items-start gap-3">
          <span
            className="grid size-12 shrink-0 place-items-center rounded-xl bg-orange-100 bg-contain bg-center bg-no-repeat font-bold text-orange-900"
            style={
              logo ? { backgroundImage: 'url("' + encodeURI(logo) + '")' } : {}
            }
          >
            {!logo &&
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
          {actions}
        </div>
        <p className="text-sm">
          {linked.filter((p) => p.workspace === "links").length} Landing Pages ·{" "}
          {linked.filter((p) => p.workspace === "direct").length} Direct Links
        </p>
        <Link className={button + " text-center"} href={href}>
          Manage Brand
        </Link>
      </article>
    );
  }
  const filtered = scoped.filter(
    (d) =>
      detail ||
      !query.filter ||
      query.filter === "All domains" ||
      query.filter === d.status ||
      (query.filter === "Expired" &&
        d.expiry &&
        Date.parse(d.expiry) <= timestamp) ||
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
      purchaseCheckout={paidCheckout && !pricing.purchasePaused}
      renewalCheckout={paidCheckout && !pricing.renewalPaused}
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
    <div
      className={
        "mx-auto space-y-4 text-slate-950 dark:text-white " +
        (section === "domains" ? "max-w-[1320px]" : "max-w-6xl")
      }
    >
      {detail ? (
        <header className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 font-bold">
            <Link href="/dashboard/domains">
              <span className="text-orange-600">← My Domains</span> › Manage
              Domain
            </Link>
            <Link className={outline} href={"?panel=pages"}>
              View Connected Pages ↗
            </Link>
          </div>
          <div className={hero + " p-5"}>
            <FiGlobe className="size-12 rounded-full bg-orange-100 p-2 text-orange-600" />
            <div className="min-w-0">
              <h1 className="text-2xl font-extrabold wrap-anywhere">
                {brandedHostname(detail.key)}{" "}
                <span className="rounded-full bg-white px-3 py-1 text-sm">
                  {detail.status}
                </span>
              </h1>
              {detail.type} · Expires {detail.expiry?.slice(0, 10) || "—"}{" "}
              {detail.expiry &&
                " · " +
                  Math.max(
                    0,
                    Math.ceil(
                      (Date.parse(detail.expiry) - timestamp) / 86400000,
                    ),
                  ) +
                  " days remaining"}
            </div>
          </div>
        </header>
      ) : (
        <header
          className={
            section === "domains"
              ? hero + " justify-between p-4"
              : "flex flex-wrap items-center justify-between gap-4"
          }
        >
          {current ? (
            <div className="flex items-center gap-2">
              <nav>
              <Link className="font-semibold text-primary" href={root}>
                {title}
              </Link>{" "}
              / {current.brand.name}
              </nav>
              {summary(current)}
            </div>
          ) : (
            <div>
              <h1 className="text-2xl font-extrabold">{title}</h1>
              {section === "domains" && (
                <p className="text-sm">
                  Manage your custom and subdomains, assignments, renewals and
                  connections.
                </p>
              )}
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {(section === "domains" || current) && (
              <>
                {!current && (
                  <Link className={outline} href="?filter=Unassigned">
                    Connect Existing Domain
                  </Link>
                )}
                <Modal style={current ? button : orange} title="Get New Domain">
                  {purchaseForm()}
                </Modal>
              </>
            )}
            {tab === "My Brands" && (
              <Modal
                style="rounded-xl bg-primary px-4 py-2.5 text-sm font-bold text-black"
                title="Create Brand"
              >
                <Identity names={names} operation="create" />
              </Modal>
            )}
          </div>
        </header>
      )}
      {!current && !detail && (
        <dl
          className={
            "grid grid-cols-1 gap-2 " +
            (section === "brands" ? "sm:grid-cols-2" : "sm:grid-cols-3")
          }
        >
          {[
            ...(!current && section === "brands"
              ? [{ label: "Total brands", count: profiles.length }]
              : []),
            ...(section === "domains"
              ? [
                  { label: "Total Domains", count: domains.length },
                  { label: "Active Domains", count: active.length },
                ]
              : []),
            ...(!current && section === "brands"
              ? [{ label: "Connected pages", count: connected.length }]
              : []),
            ...(section === "domains"
              ? [
                  {
                    label: "Expiring Soon",
                    count: active.filter(
                      (d) =>
                        d.expiry &&
                        Date.parse(d.expiry) - timestamp <= 2592000000,
                    ).length,
                  },
                ]
              : []),
          ].map(({ label, count }) => (
            <div
              className={card + " flex items-center justify-between gap-2 py-3"}
              key={label}
            >
              <dt className="text-sm">{label}</dt>
              <dd className="text-xl font-bold">{count}</dd>
            </div>
          ))}
        </dl>
      )}



      {tab === "My Brands" && (
        <Brands
          initialSearch={query.q}
          initialSort={query.sort}
          create={
            <Modal title="Create Brand" style="bb-create" trigger={<><FiPlus />Create Brand</>}>
              <Identity names={names} operation="create" />
            </Modal>
          }
          entries={profiles.map((profile) => {
            const linked = all.filter((page) => page.brand_id === profile.id);
            const published = linked.find((page) => page.is_published && page.workspace === "links")
              ?? linked.find((page) => page.is_published);
            return {
              ...profile,
              counts: [
                linked.filter((page) => page.workspace === "links").length,
                linked.filter((page) => page.workspace === "direct").length,
                domains.filter((domain) => domain.brand === profile.id).length,
              ],
              address: published ? publicPageUrl(published) : "",
              menu: summary(profile, true),
            };
          })}
        />
      )}
      {current && tab === "Branding" && (
        <Editor
          key={current.id}
          previewTemplate={await adminDefaultTemplate()}
          otherNames={names
            .filter((n) => n.id !== current.id)
            .map((n) => n.name)}
          initial={await load(current.id, user)}
          save={save.bind(null, current.id)}
          active={["contact","social","appearance","visibility"].includes(query.tab) ? query.tab : "profile"}

        />
      )}
      {tab === "Pages" && (
        <div className="@container grid gap-4">
          <BrandNav active="pages" />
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
                  ? paidSubdomainUrl(host, paid.path)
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
          <Link className={outline} href="?tab=visibility">Previous</Link>
        </div>
      )}
      {(tab === "Domains" || tab === "My Domains") && (
        <>
          {!detail && (
            <nav className="flex overflow-x-auto border-b border-slate-100 pb-1 text-sm font-bold whitespace-nowrap">
              {[
                "All domains",
                "Active",
                "Expiring soon",
                "Expired",
                "Disconnected",
                "Pending Activation",
                "Unassigned",
              ].map((f) => (
                <Link
                  key={f}
                  className={
                    (query.filter || "All domains") === f
                      ? orange
                      : "px-5 py-2 hover:text-orange-700"
                  }
                  href={"?tab=domains&filter=" + encodeURIComponent(f)}
                >
                  {f}
                </Link>
              ))}
            </nav>
          )}{" "}
          {current && (
            <Link
              className="inline-block font-semibold text-primary"
              href="/dashboard/domains?filter=Unassigned"
            >
              Assign an existing domain
            </Link>
          )}
          <CardList
            brands={names}
            initialSort={query.sort}
            key={query.filter}
            kind="domains"
            detail={!!detail}
            initialSearch={detail ? "" : query.q}
            empty="No domains in this view."
            cards={[
              ...filtered.map((d) => {
                const hostname = brandedHostname(d.key);
                const active = d.status === "Active";
                const remaining = d.expiry
                  ? Math.max(
                      0,
                      Math.ceil((Date.parse(d.expiry) - timestamp) / 86400000),
                    )
                  : null;
                const state =
                  active && remaining !== null && remaining <= 30
                    ? "Expiring Soon"
                    : d.status;
                const url = active
                  ? d.paid
                    ? paidSubdomainUrl(d.key, "")
                    : "https://" + hostname
                  : null;
                const brand = names.find((name) => name.id === d.brand)?.name;
                const logs = purchases.orders.filter(
                  (order) => order.label === d.key,
                );
                const reserved = d.paths.filter((path) =>
                  d.paid
                    ? !assignments?.some(
                        (address) =>
                          address.domain_name === d.key &&
                          address.page_id === path.page_id &&
                          address.path === path.path,
                      )
                    : !choices?.some(
                        (address) =>
                          address.host === d.key &&
                          address.page_id === path.page_id &&
                          (address.branded_path ||
                            all.find((page) => page.id === path.page_id)
                              ?.slug) === path.path,
                      ),
                );
                const assigned = all.filter((page) =>
                  d.connected.includes(page.id),
                );
                const canRenew =
                  d.paid &&
                  (stagingSubdomains ||
                    renewalPrices.some(Boolean) ||
                    logs.some((order) => order.paid));

                const href = "/dashboard/domains/" + d.id;
                return {
                  label: hostname,
                  brand: d.brand ?? "",
                  pages: assigned.length,
                  card: (
                    <article
                      key={d.key}
                      className={
                        detail
                          ? "min-w-0 space-y-4 text-sm"
                          : card +
                            " min-w-0 space-y-3 text-sm hover:border-orange-300"
                      }
                    >
                      <header className="flex items-center gap-2">
                        <FiGlobe
                          className="size-10 shrink-0 rounded-full bg-orange-100 p-2 text-orange-600"
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <h2 className="text-base font-bold wrap-anywhere">
                            {detail ? (
                              hostname
                            ) : (
                              <Link href={"/dashboard/domains/" + d.id}>
                                {hostname}
                              </Link>
                            )}
                          </h2>
                          <p className="text-xs">{d.type}</p>
                        </div>
                        <strong
                          className={
                            "rounded-full px-2 py-1 text-xs " +
                            (active
                              ? "bg-green-100 text-green-800"
                              : "bg-orange-100 text-orange-900")
                          }
                        >
                          {state}
                        </strong>

                        {url && (
                          <details className="relative">
                            <summary
                              aria-label={`Actions for ${hostname}`}
                              className="cursor-pointer list-none px-2"
                            >
                              •••
                            </summary>
                            <div
                              className={
                                card + " absolute right-0 z-10 grid w-40 gap-2"
                              }
                            >
                              <CopyUrl url={url} />
                              <a href={url} target="_blank" rel="noreferrer">
                                Open Domain
                              </a>
                            </div>
                          </details>
                        )}
                      </header>
                      {!detail && (
                        <>
                          <dl className="domain-facts grid grid-cols-2 gap-3 border-y border-slate-100 py-3 wrap-anywhere">
                            <div>
                              <dt className="text-slate-500">Assigned brand</dt>
                              <dd>{brand || "Unassigned"}</dd>
                            </div>
                            <div>
                              <dt className="text-slate-500">Role</dt>
                              <dd>
                                {brand
                                  ? d.primary
                                    ? "Primary"
                                    : "Secondary"
                                  : "—"}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-slate-500">
                                Connected pages
                              </dt>
                              <dd>{assigned.length}</dd>
                            </div>
                            <div>
                              <dt className="text-slate-500">Expiry</dt>
                              <dd>{d.expiry?.slice(0, 10) || "—"}</dd>
                            </div>
                            <div>
                              <dt className="text-slate-500">Renewal</dt>
                              <dd>{d.paid ? "Manual" : "Subscription"}</dd>
                            </div>
                            {remaining !== null && (
                              <div>
                                <dt className="text-slate-500">
                                  Remaining validity
                                </dt>
                                <dd>{remaining} days</dd>
                              </div>
                            )}
                          </dl>
                        </>
                      )}
                      {!detail ? (
                        <div className="grid grid-cols-2 gap-2 text-center text-xs font-bold">
                          <Link className={orange} href={href}>
                            <FiSettings /> Manage Domain
                          </Link>
                          {canRenew ? (
                            <Modal style={outline} title="Renew Domain">
                              {purchaseForm(d.key)}
                            </Modal>
                          ) : (
                            <Link
                              className={outline}
                              href={href + "?panel=settings"}
                            >
                              Connection
                            </Link>
                          )}
                        </div>
                      ) : (
                        <>
                          <nav
                            aria-label="Domain management"
                            className="flex overflow-x-auto rounded-xl border border-slate-200 bg-white shadow-sm dark:bg-slate-900"
                          >
                            {sections.map(([key, label, Icon]) => (
                              <Link
                                key={key}
                                aria-current={
                                  panel === key ? "page" : undefined
                                }
                                href={href + "?panel=" + key}
                                className={
                                  (panel === key
                                    ? orange
                                    : "flex items-center justify-center gap-2 hover:text-orange-600") +
                                  " flex-1 whitespace-nowrap px-4 py-3 font-bold"
                                }
                              >
                                <Icon />
                                {label}
                              </Link>
                            ))}
                          </nav>
                          {panel === "overview" && (
                            <div className="grid gap-4 lg:grid-cols-[1.32fr_1fr]">
                              <section className={card}>
                                <h2 className="text-lg font-extrabold">
                                  Domain Overview
                                </h2>
                                <p className="mb-4 border-b border-slate-100 pb-2 text-xs">
                                  Key details and status of your domain.
                                </p>
                                <dl className="grid grid-cols-2 gap-4 sm:grid-cols-3 wrap-anywhere">
                                  {[
                                    ["Domain", hostname],
                                    ["Status", state],
                                    ["Type", d.type],
                                    ["Assigned Brand", brand || "Unassigned"],
                                    ["Connected Pages", assigned.length],
                                    [
                                      "Expiry Date",
                                      d.expiry?.slice(0, 10) || "—",
                                    ],
                                    [
                                      "Renewal Mode",
                                      d.paid ? "Manual" : "Subscription",
                                    ],
                                    [
                                      "Remaining Validity",
                                      remaining === null
                                        ? "—"
                                        : remaining + " days",
                                    ],
                                  ].map(([label, value]) => (
                                    <div key={label}>
                                      <dt className="text-xs text-slate-500">
                                        {label}
                                      </dt>
                                      <dd className="font-bold">{value}</dd>
                                    </div>
                                  ))}
                                </dl>
                              </section>
                              <section className={card}>
                                <h2 className="text-lg font-extrabold">
                                  Quick Actions
                                </h2>
                                <p className="mb-4 text-xs">
                                  Common actions for this domain.
                                </p>
                                <div className="grid gap-2 sm:grid-cols-2">
                                  {[
                                    ["assignment", "Assign / Change Brand"],
                                    ["pages", "Manage Pages"],
                                    ...(canRenew
                                      ? [["billing", "Renew Domain"]]
                                      : []),
                                    [
                                      "settings",
                                      active
                                        ? "Disconnect Domain"
                                        : "Connection Settings",
                                    ],
                                  ].map(([key, label]) => (
                                    <Link
                                      className={outline + " min-h-16"}
                                      key={key}
                                      href={href + "?panel=" + key}
                                    >
                                      {label}
                                    </Link>
                                  ))}
                                </div>
                              </section>
                            </div>
                          )}
                          {panel === "dns" && (
                            <section className={card}>
                              <h2 className="font-bold">
                                DNS &amp; Connection
                              </h2>
                              <p>
                                {hostname} · {state}
                              </p>
                              {!d.paid && d.code === "custom" && (
                                <p>
                                  A · {hostname} → {target}
                                </p>
                              )}
                              <Link
                                className="text-orange-700"
                                href={href + "?panel=settings"}
                              >
                                Manage connection
                              </Link>
                            </section>
                          )}
                          {panel === "activity" && (
                            <section className={card}>
                              <h2 className="font-bold">Order activity</h2>
                              {!logs.length && <p>No orders recorded.</p>}
                              {logs.map((order) => (
                                <p
                                  key={order.order_id}
                                  className="border-t py-3 wrap-anywhere"
                                >
                                  {order.created_at.slice(0, 10)} ·{" "}
                                  {order.renewal ? "Renewal" : "Purchase"} ·{" "}
                                  {order.order_id} ·{" "}
                                  {order.refunded
                                    ? "Refunded"
                                    : order.paid
                                      ? "Paid"
                                      : "Pending"}
                                </p>
                              ))}
                            </section>
                          )}
                          {panel === "assignment" && (
                            <section className={card + " space-y-3"}>
                              <h2 className="text-lg font-bold">
                                Brand Assignment
                              </h2>
                              <DomainForm hostname={d.key}>
                                <select
                                  name="targetBrand"
                                  aria-label="Target brand"
                                  defaultValue=""
                                >
                                  <option value="">Select brand</option>
                                  {names
                                    .filter((name) => name.id !== d.brand)
                                    .map((name) => (
                                      <option key={name.id} value={name.id}>
                                        {name.name}
                                      </option>
                                    ))}
                                </select>
                                <button
                                  className={button}
                                  name="operation"
                                  value="transfer"
                                >
                                  {brand ? "Change brand" : "Assign brand"}
                                </button>
                                {active && brand && !d.primary && (
                                  <button
                                    className={button}
                                    name="operation"
                                    value="primary"
                                  >
                                    Set as Primary Domain
                                  </button>
                                )}
                                {brand && (
                                  <button
                                    className={button}
                                    name="operation"
                                    value="unassign"
                                  >
                                    Unassign Domain
                                  </button>
                                )}
                              </DomainForm>
                            </section>
                          )}{" "}
                          {panel === "pages" && (
                            <section className={card + " space-y-3"}>
                              <h2 className="text-lg font-bold">
                                Homepage &amp; Routing
                              </h2>
                              <DomainForm hostname={d.key}>
                                {d.homepage && (
                                  <p className="basis-full">
                                    Current homepage ·{" "}
                                    {all.find((page) => page.id === d.homepage)
                                      ?.title || "Unavailable page"}
                                  </p>
                                )}
                                <select
                                  className="max-w-full"
                                  aria-label="Homepage"
                                  name="homepage"
                                  defaultValue={
                                    d.paid || d.rootOverridden
                                      ? d.homepage || ""
                                      : ""
                                  }
                                >
                                  <option value="">
                                    Use original root assignment
                                  </option>
                                  {d.homepage &&
                                    !assigned.some(
                                      (page) =>
                                        page.id === d.homepage &&
                                        page.is_published &&
                                        page.status === "active" &&
                                        page.brand_id === d.brand,
                                    ) && (
                                      <option value={d.homepage} disabled>
                                        Saved homepage unavailable
                                      </option>
                                    )}
                                  {assigned
                                    .filter(
                                      (page) =>
                                        page.is_published &&
                                        page.status === "active" &&
                                        page.brand_id === d.brand,
                                    )
                                    .map((page) => (
                                      <option key={page.id} value={page.id}>
                                        {page.title} ·{" "}
                                        {page.workspace === "direct"
                                          ? "Direct Link"
                                          : "Landing Page"}
                                      </option>
                                    ))}
                                </select>
                                <button
                                  className={button}
                                  name="operation"
                                  value="homepage"
                                >
                                  Save homepage
                                </button>
                                {url && (
                                  <a
                                    className="underline"
                                    href={url}
                                    target="_blank"
                                    rel="noreferrer"
                                  >
                                    Open Homepage
                                  </a>
                                )}
                              </DomainForm>
                            </section>
                          )}{" "}
                          {panel === "pages" && (
                            <section className={card + " space-y-3"}>
                              <h2 className="text-lg font-bold">
                                Connected Pages
                              </h2>
                              {!assigned.length && (
                                <p>No pages currently use this domain.</p>
                              )}
                              {assigned.map((page) => {
                                const path = d.paid
                                  ? assignments?.find(
                                      (item) => item.page_id === page.id,
                                    )?.path
                                  : choices?.find(
                                      (item) => item.page_id === page.id,
                                    )?.branded_path;
                                const address = d.paid
                                  ? paidSubdomainUrl(d.key, path ?? page.slug)
                                  : `https://${hostname}/${encodeURIComponent(path ?? page.slug)}`;
                                return (
                                  <div
                                    className="space-y-1 border-b py-2 wrap-anywhere"
                                    key={page.id}
                                  >
                                    <p className="font-bold">{page.title}</p>
                                    <p>
                                      {page.workspace === "direct"
                                        ? "Direct Link"
                                        : "Landing Page"}{" "}
                                      ·{" "}
                                      {page.is_published
                                        ? page.status
                                        : "Draft"}
                                    </p>
                                    <p>{address}</p>
                                    <div className="flex flex-wrap gap-3">
                                      {active &&
                                        page.is_published &&
                                        page.status === "active" && (
                                          <>
                                            <CopyUrl url={address} />
                                            <a
                                              className="underline"
                                              href={address}
                                              target="_blank"
                                              rel="noreferrer"
                                            >
                                              Open page
                                            </a>
                                          </>
                                        )}
                                      <Link
                                        className="underline"
                                        href={"/dashboard/pages/" + page.id}
                                      >
                                        Manage assignment
                                      </Link>
                                    </div>
                                  </div>
                                );
                              })}
                              <AssignSelection
                                items={all.map((page) => ({
                                  id: page.id,
                                  title: page.title,
                                }))}
                                brands={names}
                                domains={eligible}
                                brandId={d.brand || undefined}
                                domain={d.key}
                              />
                              {!!reserved.length && (
                                <details>
                                  <summary className="cursor-pointer">
                                    Historical reserved paths ({reserved.length}
                                    )
                                  </summary>
                                  {reserved.map((path) => (
                                    <p
                                      className="wrap-anywhere"
                                      key={path.path}
                                    >
                                      /{path.path} ·{" "}
                                      {all.find(
                                        (page) => page.id === path.page_id,
                                      )?.title || "Reserved"}
                                    </p>
                                  ))}
                                </details>
                              )}
                            </section>
                          )}{" "}
                          {panel === "billing" && (
                            <section className={card + " space-y-3"}>
                              <h2 className="text-lg font-bold">
                                Renewal &amp; Billing
                              </h2>
                              <p>
                                {remaining === null
                                  ? "Expiry unavailable"
                                  : `${remaining} days remaining`}{" "}
                                ·{" "}
                                {d.paid
                                  ? "Manual renewal"
                                  : "Subscription entitlement"}
                              </p>
                              {canRenew && (
                                <Modal title="Renew Domain">
                                  {purchaseForm(d.key)}
                                </Modal>
                              )}
                              {d.paid && (
                                <p>
                                  {purchases.orders.reduce(
                                    (total, order) =>
                                      total +
                                      (order.paid
                                        ? order.quantity - order.used
                                        : 0),
                                    0,
                                  )}{" "}
                                  verified paid credits available
                                </p>
                              )}
                              {logs.map((order) => (
                                <div
                                  className="border-t py-2 wrap-anywhere"
                                  key={order.order_id}
                                >
                                  <p>
                                    {order.created_at.slice(0, 10)} · ₹
                                    {(order.paise / 100).toLocaleString(
                                      "en-IN",
                                    )}{" "}
                                    · {order.years} year(s)
                                  </p>
                                  <p>
                                    {order.order_id} ·{" "}
                                    {order.refunded
                                      ? "Refund recorded"
                                      : order.paid
                                        ? "Verified"
                                        : "Pending payment"}{" "}
                                    ·{" "}
                                    {order.activated_at
                                      ? "Activated"
                                      : order.activationPending
                                        ? "Pending activation"
                                        : "Credit"}
                                  </p>
                                  {(order.paid || order.refunded) && (
                                    <ReceiptButton order={order.order_id} />
                                  )}
                                </div>
                              ))}
                            </section>
                          )}
                          {panel === "settings" && (
                            <section className={card + " space-y-4"}>
                              <h2 className="text-lg font-bold">Settings</h2>
                              <p>Connection status · {state}</p>
                              {!d.paid && (
                                <>
                                  {d.code === "custom" &&
                                    target &&
                                    d.connection !== "Disconnected" && (
                                      <p className="wrap-anywhere">
                                        A · {hostname} → {target}
                                        <br />
                                        TXT · _buzzinbeats.{hostname} →{" "}
                                        {d.challenge}
                                      </p>
                                    )}
                                  {d.entitled &&
                                    d.connection === "Disconnected" && (
                                      <PremiumAction
                                        code={d.code}
                                        action="connect"
                                        host={hostname}
                                        label="Reconnect Domain"
                                      />
                                    )}
                                  {d.entitled &&
                                    !["Disconnected", "Suspended"].includes(
                                      d.connection,
                                    ) &&
                                    (d.code === "custom" || !active) && (
                                      <PremiumAction
                                        code={d.code}
                                        action="verify"
                                        host={hostname}
                                        label="Verify Connection"
                                      />
                                    )}
                                  {!["Disconnected", "Suspended"].includes(
                                    d.connection,
                                  ) && (
                                    <>
                                      <p>
                                        {assigned.length} assigned pages ·{" "}
                                        {reserved.length} historical
                                        reservations. Direct branded links may
                                        stop opening until routing is restored.
                                      </p>
                                      <PremiumAction
                                        code={d.code}
                                        action="disconnect"
                                        host={hostname}
                                        label="Disconnect Domain"
                                      />
                                    </>
                                  )}
                                </>
                              )}
                              {d.paid && d.status !== "Disconnected" && (
                                <DomainForm hostname={d.key}>
                                  <p className="basis-full">
                                    {assigned.length} assigned pages ·{" "}
                                    {reserved.length} historical reservations.
                                    Direct branded links, including printed QR
                                    codes that encode this hostname, may stop
                                    opening until routing is restored.
                                  </p>
                                  <label>
                                    <input
                                      type="checkbox"
                                      name="confirmDisconnect"
                                      required
                                    />{" "}
                                    Confirm disconnection
                                  </label>
                                  <button
                                    className={button + " text-red-700"}
                                    name="operation"
                                    value="disconnect"
                                  >
                                    Disconnect Domain
                                  </button>
                                </DomainForm>
                              )}
                            </section>
                          )}
                        </>
                      )}
                    </article>
                  ),
                };
              }),
              ...(!current &&
              !detail &&
              (!query.filter ||
                ["All domains", "Pending Activation"].includes(query.filter))
                ? purchases.orders
                    .filter(
                      (order) =>
                        order.label &&
                        !order.renewal &&
                        !order.refunded &&
                        (order.activationPending || !order.paid) &&
                        (query.filter !== "Pending Activation" || order.paid),
                    )
                    .map((order) => ({
                      label: brandedHostname(order.label!),
                      card: (
                        <article
                          className={card + " space-y-2 wrap-anywhere"}
                          key={order.order_id}
                        >
                          <h2 className="font-bold">
                            {brandedHostname(order.label!)}
                          </h2>
                          <p>
                            {order.paid
                              ? "Pending Activation"
                              : "Pending Payment"}
                          </p>
                          <Modal title="Get New Domain" style={button}>
                            {purchaseForm()}
                          </Modal>
                        </article>
                      ),
                    }))
                : []),
            ]}
          />
        </>
      )}
    </div>
  );
}
