import { stagingSubdomains } from "@/lib/staging";
import { Premium } from "@/components/Premium";
import { Action as PremiumAction } from "@/components/PremiumActions";
import { domainInventory } from "@/lib/data/domain-inventory";
import Domains from "../../profile/branding/Domains";
import { resizeToWebp } from "@/lib/image";
import { uploadPublicObject } from "@/lib/storage/r2";
import { publicStorageUrl } from "@/lib/storage";
import { requireFeature } from "@/lib/data/features";
import { getCurrentUser } from "@/lib/data/current-user";
import Link from "next/link";
import CardList from "./CardList";
import { FiGlobe } from "react-icons/fi";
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

    for (const key of ["logo", "photo", "cover", "favicon"] as const) {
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
          configured: true,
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
    revalidatePath("/dashboard", "layout");
    return { brand: await load(id, user), first: !previous.configured };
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
import { createAdminClient } from "@/lib/supabase/admin";

import {
  CopyUrl,
  DomainForm,
  Modal,
  Identity,
  ReceiptButton,
} from "./Controls";
import { notFound } from "next/navigation";
import {
  brandedHostname,
  publicPageUrl,
  paidSubdomainUrl,
} from "@/lib/public-page-url";
import { target } from "@/lib/premium/service";
import AssignSelection from "@/components/AssignSelection";
const root = "/dashboard/brands";
const card =
  "rounded-2xl border border-slate-200 bg-white p-5 shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100";
const button =
  "rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-bold hover:border-primary";
export default async function Dashboard({
  section,
  domainId,
  selected,
  query,
}: {
  section: "brands" | "domains";
  domainId?: string;
  selected?: string;
  query: Record<string, string>;
}) {
  query = Object.fromEntries(
    Object.entries(query).map(([k, v]) => [k, Array.isArray(v) ? v[0] : v]),
  );
  const timestamp = new Date().getTime();
  const user = await getBrandOwner();
  const {
    profiles,
    purchases,
    prices,
    renewalPrices,
    assignments,
    canPurchase,
    eligible,
    choices,
    pricing,
    all,
    domains,
    slots,
  } = await domainInventory(user, timestamp);
  const current = profiles.find((profile) => profile.id === selected);
  if (selected && !current) notFound();
  const base = current ? root + "/" + selected : root;

  const detail = domains.find((d) => d.id === domainId);
  if (domainId && !detail) notFound();
  const draft = /^[0-9a-f-]{36}$/.test(query.draft) ? query.draft : "";
  const context = draft ? "&draft=" + draft : "";
  const tabs = ["Profile", "Appearance", "Domains", "Pages"];
  const tab = current
    ? tabs.find((t) => t.toLowerCase() === query.tab) || "Profile"
    : section === "domains"
      ? "My Domains"
      : "My Brands";
  const domainTabs = ["Overview", "Pages & Routing", "Renewal", "Settings"];
  const panel =
    domainTabs.find((t) => t.split(" ")[0].toLowerCase() === query.tab) ||
    "Overview";
  const names = profiles.map((p) => ({
    id: p.id,
    name: p.brand.name || "Brand",
  }));

  const scoped = detail
    ? [detail]
    : selected
      ? domains.filter((d) => d.brand === selected || !d.brand)
      : domains;
  const connected = all.filter((p) =>
    selected ? p.brand_id === selected : p.brand_id,
  );
  function summary(profile: (typeof profiles)[number]) {
    const { id, brand, isDefault } = profile;
    const item = { id, name: brand.name || "Brand" };
    const linked = all.filter((p) => p.brand_id === id);
    const owned = domains.filter((d) => d.brand === id);
    const primary = owned.find((d) => d.primary && d.status === "Active");
    const logo = brand.logo || brand.photo;
    const href = root + "/" + id;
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
              <Link href={href + "?tab=profile"}>Edit Branding</Link>
              <Link href={href + "?tab=domains"}>Manage Domains</Link>
              <Link href={href + "?tab=pages"}>View Connected Pages</Link>
              <Modal title="Rename Brand">
                <Identity operation="rename" names={names} item={item} />
              </Modal>
              {!isDefault && (
                <Modal title="Set as Default Brand">
                  <Identity operation="default" names={names} item={item}>
                    Use {item.name} for new pages?
                  </Identity>
                </Modal>
              )}
              {!isDefault && !linked.length && !owned.length && (
                <Modal
                  title="Archive Brand"
                  style="text-left text-red-600 dark:text-red-400"
                >
                  <Identity operation="archive" names={names} item={item}>
                    <p>
                      Archive {item.name}? This will hide the unused brand from
                      your dashboard.
                    </p>
                  </Identity>
                </Modal>
              )}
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
            "Free BuzzinBeats address"
          )}
        </div>

        {!current && (
          <>
            <p className="text-sm">
              {linked.filter((p) => p.workspace === "links").length} Landing
              Pages · {linked.filter((p) => p.workspace === "direct").length}{" "}
              Direct Links · {owned.length} connected domains
            </p>
            <div className="flex flex-wrap gap-2">
              <Link
                className={button}
                href={href + (draft ? "?draft=" + draft : "")}
              >
                Manage Brand
              </Link>
              <Link className={button} href={href + "?tab=domains" + context}>
                Connect Domain
              </Link>
            </div>
          </>
        )}
      </article>
    );
  }
  const filtered = scoped.filter(
    (d) =>
      detail ||
      ((!query.assigned || query.assigned === d.brand) &&
        (!query.kind || d.type === query.kind) &&
        (!query.filter ||
          query.filter === "All domains" ||
          query.filter === d.status ||
          (query.filter === "Pending Activation" &&
            d.status === "Connection Verification Required") ||
          (query.filter === "Expired" &&
            d.expiry &&
            Date.parse(d.expiry) <= timestamp) ||
          (query.filter === "Unassigned" && !d.brand) ||
          (query.filter === "Expiring soon" &&
            d.expiry &&
            d.status === "Active" &&
            Date.parse(d.expiry) - timestamp <= 30 * 86400000))),
  );
  const purchaseForm = (renew?: string, recovery?: string) => (
    <BrandUrl
      initial={selected || names.find((n) => n.id === query.brand)?.id}
      renew={renew}
      recovery={recovery}
      testMode={stagingSubdomains && process.env.BRAND_PAID_CHECKOUT === "off"}
      purchaseCheckout={
        process.env.BRAND_PAID_CHECKOUT !== "off" && !pricing.purchasePaused
      }
      renewalCheckout={
        process.env.BRAND_PAID_CHECKOUT !== "off" && !pricing.renewalPaused
      }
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
    (p) =>
      (!query.type || query.type === p.workspace) &&
      (!query.q || p.title.toLowerCase().includes(query.q.toLowerCase())) &&
      (!query.host ||
        (domains.find((d) => d.connected.includes(p.id))?.key || "free") ===
          query.host),
  );
  return (
    <div className="mx-auto max-w-6xl space-y-5 text-slate-900">
      <header className="flex flex-wrap items-center justify-between gap-4">
        {draft && (
          <Link
            className="w-full font-bold text-primary"
            href={"/dashboard/pages/create?draft=" + draft}
          >
            ← Return to Page Creation
          </Link>
        )}
        <div>
          {(current || detail) && (
            <Link
              className="text-primary"
              href={
                (current ? root : "/dashboard/domains") +
                (draft ? "?draft=" + draft : "")
              }
            >
              {current ? "My Brands" : "My Domains"}
            </Link>
          )}
          <h1 className="text-2xl font-extrabold">
            {current?.brand.name ||
              (detail ? brandedHostname(detail.key) : tab)}
          </h1>
        </div>
        <div className="flex gap-2">
          {(tab === "Domains" || (section === "domains" && !detail)) && (
            <Modal
              autoOpen={query.acquire === "1"}
              style="rounded-xl bg-primary px-4 py-2 font-bold"
              title="Get New Domain"
            >
              {purchaseForm()}
            </Modal>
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

      {current && (
        <>
          <nav className="flex gap-5 overflow-auto border-b border-slate-200">
            {tabs.map((t) => (
              <Link
                key={t}
                aria-current={tab === t ? "page" : undefined}
                className={
                  "shrink-0 border-b-2 py-3 text-sm font-bold " +
                  (tab === t
                    ? "border-primary text-primary"
                    : "border-transparent")
                }
                href={
                  base + "?tab=" + t.toLowerCase().replace("my ", "") + context
                }
              >
                {t}
              </Link>
            ))}
          </nav>
        </>
      )}
      {tab === "My Brands" && (
        <CardList
          kind="brands"
          initialSearch={detail ? "" : query.q}
          initialSort={query.sort}
          empty="Create your first brand. A domain is optional."
          cards={profiles.map((profile) => ({
            label: profile.brand.name || "Brand",
            pages: all.filter((page) => page.brand_id === profile.id).length,
            card: summary(profile),
          }))}
        />
      )}

      {current && (tab === "Profile" || tab === "Appearance") && (
        <Editor
          appearance={tab === "Appearance"}
          brandId={current.id}
          draft={draft}
          key={current.id+tab}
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

          <form className="flex flex-wrap gap-3">
            {draft && <input type="hidden" name="draft" value={draft} />}
            <input type="hidden" name="tab" value="pages" />
            <input
              name="q"
              type="search"
              placeholder="Search pages"
              defaultValue={query.q}
            />
            <select
              name="type"
              aria-label="Page type"
              defaultValue={query.type}
            >
              <option value="">All types</option>
              <option value="direct">Direct Links</option>
              <option value="links">Landing Pages</option>
            </select>
            <select name="host" aria-label="Domain" defaultValue={query.host}>
              <option value="">All addresses</option>
              <option value="free">Free address</option>
              {domains
                .filter((d) => d.brand === selected)
                .map((d) => (
                  <option key={d.id} value={d.key}>
                    {brandedHostname(d.key)}
                  </option>
                ))}
            </select>
            <button className={button}>Filter</button>
          </form>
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
                  {p.title} · Edit Page
                </Link>
                <p>
                  {p.workspace === "direct" ? "Direct Link" : "Landing Page"} ·{" "}
                  {p.is_published ? p.status : "Draft"} ·{" "}
                  {p.created_at.slice(0, 10)}
                </p>
                <a className="break-all underline" href={url}>
                  {url}
                </a>
                <AssignSelection
                  items={[{ id: p.id, title: p.title }]}
                  brands={names}
                  domains={eligible}
                  brandId={selected}
                />
              </article>
            );
          })}
        </>
      )}
      {(tab === "Domains" || tab === "My Domains") && (
        <>
          {!detail && (
            <details className={card}>
              <summary className="cursor-pointer font-bold">Filters</summary>
              <form className="mt-3 flex flex-wrap gap-3">
                {draft && <input type="hidden" name="draft" value={draft} />}
                {current && <input type="hidden" name="tab" value="domains" />}
                <select
                  name="filter"
                  aria-label="Status"
                  defaultValue={query.filter}
                >
                  {[
                    "All domains",
                    "Active",
                    "Expiring soon",
                    "Expired",
                    "Disconnected",
                    "Pending Activation",
                    "Unassigned",
                  ].map((f) => (
                    <option key={f}>{f}</option>
                  ))}
                </select>
                <select
                  name="assigned"
                  aria-label="Assigned brand"
                  defaultValue={query.assigned}
                >
                  <option value="">All brands</option>
                  {names.map((n) => (
                    <option key={n.id} value={n.id}>
                      {n.name}
                    </option>
                  ))}
                </select>
                <select
                  name="kind"
                  aria-label="Domain type"
                  defaultValue={query.kind}
                >
                  <option value="">All types</option>
                  {Array.from(new Set(domains.map((d) => d.type))).map((t) => (
                    <option key={t}>{t}</option>
                  ))}
                </select>
                <button className={button}>Apply</button>
              </form>
            </details>
          )}
          {current && (
            <p>
              Connected and unassigned domains ·{" "}
              <Link
                className="text-primary"
                href={"/dashboard/domains?brand=" + selected + context}
              >
                Review all domains
              </Link>
            </p>
          )}
          <CardList
            detail={!!detail}
            key={query.filter}
            kind="domains"
            initialSearch={detail ? "" : query.q}
            empty="No domains in this view. You can always publish with your free BuzzinBeats address."
            cards={[
              ...filtered.map((d) => {
                const hostname = brandedHostname(d.key);
                const effectiveHome=d.homepage??d.originalHome;
                const slot = slots.find((row) => "purchase_" + row.id === d.id);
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
                  ? slot
                    ? "https://" + hostname
                    : d.paid
                      ? paidSubdomainUrl(d.key, "", stagingSubdomains)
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
                  !slot &&
                  d.paid &&
                  (stagingSubdomains ||
                    renewalPrices.some(Boolean) ||
                    logs.some((order) => order.paid));
                return {
                  label: hostname,
                  card: (
                    <article
                      key={d.id}
                      className={card + " min-w-0 space-y-4 text-sm"}
                    >
                      <header className="flex items-start gap-3">
                        <FiGlobe
                          className="mt-1 size-5 shrink-0 text-primary"
                          aria-hidden
                        />
                        <div className="min-w-0 flex-1">
                          <h2 className="text-base font-bold wrap-anywhere">
                            {hostname}
                          </h2>
                          <p>
                            {d.type} · <strong>{state}</strong>
                          </p>
                        </div>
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
                      <dl className="grid grid-cols-2 gap-2 wrap-anywhere">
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
                          <dt className="text-slate-500">Connected pages</dt>
                          <dd>{d.connected.length}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Expiry</dt>
                          <dd>{d.expiry?.slice(0, 10) || "—"}</dd>
                        </div>
                        <div>
                          <dt className="text-slate-500">Renewal</dt>
                          <dd>
                            {slot
                              ? "Annual"
                              : d.paid
                                ? "Manual"
                                : "Subscription"}
                          </dd>
                        </div>
                        {detail&&<div><dt className="text-slate-500">Activated</dt><dd>{d.activated?.slice(0,10)||"—"}</dd></div>}
                        {remaining !== null && (
                          <div>
                            <dt className="text-slate-500">
                              Remaining validity
                            </dt>
                            <dd>{remaining} days</dd>
                          </div>
                        )}
                      </dl>
                      <div className="flex flex-wrap items-center gap-3">
                        {!detail ? (
                          <>
                            <Link
                              className={button}
                              href={
                                "/dashboard/domains/" +
                                d.id +
                                "?tab=overview" +
                                context
                              }
                            >
                              Manage Domain
                            </Link>
                            <Link
                              className="font-bold text-primary"
                              href={
                                "/dashboard/domains/" +
                                d.id +
                                "?tab=overview&brand=" +
                                encodeURIComponent(
                                  selected || query.brand || "",
                                ) +
                                context +
                                "#assignment"
                              }
                            >
                              {brand ? "Change Brand" : "Connect Brand"}
                            </Link>
                          </>
                        ) : (
                          <div className="w-full space-y-4">
                            <nav className="flex gap-5 overflow-auto border-b">
                              {domainTabs.map((t) => (
                                <Link
                                  key={t}
                                  aria-current={
                                    panel === t ? "page" : undefined
                                  }
                                  className={
                                    "shrink-0 py-3 font-bold " +
                                    (t === panel
                                      ? "border-b-2 border-primary"
                                      : "")
                                  }
                                  href={
                                    "?tab=" +
                                    t.split(" ")[0].toLowerCase() +
                                    context
                                  }
                                >
                                  {t}
                                </Link>
                              ))}
                            </nav>
                            {slot ? (
                              <Domains
                                uid={user.id}
                                slot={slot}
                                panel={panel}
                                brands={names}
                                message={query.domain}
                                draft={draft}
                                selected={query.brand}
                              />
                            ) : (
                              <>
                                {(panel === "Overview" ||
                                  panel === "Settings") && (
                                  <section className="space-y-1 rounded-xl bg-orange-50 p-4 text-slate-900">
                                    <strong>Assignment impact</strong>
                                    <p>
                                      Homepage ·{" "}
                                      {all.find((p) => p.id === effectiveHome)
                                        ?.title ||
                                        effectiveHome ||
                                        "Original root"}{" "}
                                      ·{" "}
                                      {
                                        assigned.filter(
                                          (p) => p.follows_brand_primary,
                                        ).length
                                      }{" "}
                                      primary followers
                                    </p>
                                    {assigned.map((p) => (
                                      <p key={p.id}>
                                        {p.title} · https://{hostname}/
                                        {assignments.find(
                                          (a) => a.page_id === p.id,
                                        )?.path ||
                                          choices.find(
                                            (c) => c.page_id === p.id,
                                          )?.branded_path ||
                                          p.slug}
                                      </p>
                                    ))}
                                    <details>
                                      <summary>
                                        {reserved.length} historical paths stay
                                        reserved
                                      </summary>
                                      {reserved.map((r) => (
                                        <p key={r.path}>
                                          /{r.path} → page {r.page_id}
                                        </p>
                                      ))}
                                    </details>
                                  </section>
                                )}
                                {panel === "Overview" && (
                                  <div id="assignment" className="space-y-4">
                                    <Modal title="Create New Brand">
                                      <Identity
                                        names={names}
                                        operation="create"
                                      >
                                        <input type="hidden" name="domainId" value={d.id}/>
                                        <input type="hidden" name="draft" value={draft}/>
                                      </Identity>
                                    </Modal>
                                    <details
                                      open
                                      className="rounded-xl border p-3"
                                    >
                                      <summary className="mb-2 cursor-pointer font-bold">
                                        Brand Assignment
                                      </summary>
                                      <DomainForm hostname={d.key}>
                                        <input
                                          type="hidden"
                                          name="source"
                                          value={d.brand || ""}
                                        />
                                        <input
                                          type="hidden"
                                          name="expectedPages"
                                          value={assigned
                                            .map((p) => p.id)
                                            .join(",")}
                                        />
                                        <input
                                          type="hidden"
                                          name="expectedHome"
                                          value={effectiveHome || ""}
                                        />
                                        {assigned.length > 0 && (
                                          <select
                                            name="policy"
                                            aria-label="Affected pages"
                                          >
                                            <option value="">
                                              Choose what happens to pages
                                            </option>
                                            <option value="move">
                                              Move pages to the selected brand
                                              and use its appearance
                                            </option>
                                            <option value="free">
                                              Keep their brand and use free
                                              addresses
                                            </option>
                                          </select>
                                        )}
                                        <label>
                                          <input
                                            type="checkbox"
                                            name="reviewed"
                                          />{" "}
                                          I reviewed the impact and approve this
                                          change
                                        </label>
                                        <select
                                          name="targetBrand"
                                          aria-label="Target brand"
                                          defaultValue={query.brand || ""}
                                        >
                                          <option value="">Select brand</option>
                                          {names
                                            .filter(
                                              (name) => name.id !== d.brand,
                                            )
                                            .map((name) => (
                                              <option
                                                key={name.id}
                                                value={name.id}
                                              >
                                                {name.name}
                                              </option>
                                            ))}
                                        </select>
                                        <button
                                          className={button}
                                          name="operation"
                                          value="transfer"
                                        >
                                          {brand
                                            ? "Change brand"
                                            : "Assign brand"}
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
                                    </details>
                                  </div>
                                )}
                                {panel === "Pages & Routing" && (
                                  <>
                                    <details
                                      open
                                      className="rounded-xl border p-3"
                                    >
                                      <summary className="mb-2 cursor-pointer font-bold">
                                        Homepage &amp; Routing
                                      </summary>
                                      <DomainForm hostname={d.key}>
                                        {d.homepage && (
                                          <p className="basis-full">
                                            Current homepage ·{" "}
                                            {all.find(
                                              (page) => page.id === d.homepage,
                                            )?.title || "Unavailable page"}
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
                                              <option
                                                value={d.homepage}
                                                disabled
                                              >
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
                                              <option
                                                key={page.id}
                                                value={page.id}
                                              >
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
                                    </details>
                                    <details
                                      open
                                      className="space-y-2 rounded-xl border p-3"
                                    >
                                      <summary className="cursor-pointer font-bold">
                                        Connected Pages
                                      </summary>
                                      {!assigned.length && (
                                        <p>
                                          No pages currently use this domain.
                                        </p>
                                      )}
                                      {assigned.map((page) => {
                                        const path = d.paid
                                          ? assignments?.find(
                                              (item) =>
                                                item.page_id === page.id,
                                            )?.path
                                          : choices?.find(
                                              (item) =>
                                                item.page_id === page.id,
                                            )?.branded_path;
                                        const address = d.paid
                                          ? paidSubdomainUrl(
                                              d.key,
                                              path ?? page.slug,
                                              stagingSubdomains,
                                            )
                                          : `https://${hostname}/${encodeURIComponent(path ?? page.slug)}`;
                                        return (
                                          <div
                                            className="space-y-1 border-b py-2 wrap-anywhere"
                                            key={page.id}
                                          >
                                            <p className="font-bold">
                                              {page.title}
                                            </p>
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
                                                href={
                                                  "/dashboard/pages/" + page.id
                                                }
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
                                            Historical reserved paths (
                                            {reserved.length})
                                          </summary>
                                          {reserved.map((path) => (
                                            <p
                                              className="wrap-anywhere"
                                              key={path.path}
                                            >
                                              /{path.path} ·{" "}
                                              {all.find(
                                                (page) =>
                                                  page.id === path.page_id,
                                              )?.title || "Reserved"}
                                            </p>
                                          ))}
                                        </details>
                                      )}
                                    </details>
                                  </>
                                )}
                                {panel === "Renewal" && (
                                  <details
                                    open
                                    className="space-y-2 rounded-xl border p-3"
                                  >
                                    <summary className="cursor-pointer font-bold">
                                      Validity &amp; Renewal
                                    </summary>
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
                                          <ReceiptButton
                                            order={order.order_id}
                                          />
                                        )}
                                      </div>
                                    ))}
                                  </details>
                                )}
                                {panel === "Settings" && (
                                  <details
                                    open
                                    className="space-y-2 rounded-xl border p-3"
                                  >
                                    <summary className="cursor-pointer font-bold">
                                      Advanced Settings
                                    </summary>
                                    <p>Connection status · {state}</p>
                                    {!d.paid && (
                                      <>
                                        {d.code === "custom" &&
                                          target &&
                                          d.connection !== "Disconnected" && (
                                            <p className="wrap-anywhere">
                                              A · {hostname} → {target}
                                              <br />
                                              TXT · _buzzinbeats.{
                                                hostname
                                              } → {d.challenge}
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
                                          ![
                                            "Disconnected",
                                            "Suspended",
                                          ].includes(d.connection) &&
                                          (d.code === "custom" || !active) && (
                                            <PremiumAction
                                              code={d.code}
                                              action="verify"
                                              host={hostname}
                                              label="Verify Connection"
                                            />
                                          )}
                                        {![
                                          "Disconnected",
                                          "Suspended",
                                        ].includes(d.connection) && (
                                          <>
                                            <p>
                                              {assigned.length} assigned pages ·{" "}
                                              {reserved.length} historical
                                              reservations. Direct branded links
                                              may stop opening until routing is
                                              restored.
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
                                          {reserved.length} historical
                                          reservations. Direct branded links,
                                          including printed QR codes that encode
                                          this hostname, may stop opening until
                                          routing is restored.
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
                                  </details>
                                )}
                              </>
                            )}
                          </div>
                        )}
                        {!detail && canRenew && (
                          <Modal title="Renew Domain">
                            {purchaseForm(d.key)}
                          </Modal>
                        )}
                        {d.paid &&
                          d.status === "Disconnected" &&
                          !!remaining && (
                            <DomainForm hostname={d.key}>
                              <button
                                className={button}
                                name="operation"
                                value="reconnect"
                              >
                                Reconnect Domain
                              </button>
                            </DomainForm>
                          )}
                      </div>
                    </article>
                  ),
                };
              }),
              ...(!detail &&
              !current &&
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
                          <Modal
                            title={
                              order.paid
                                ? "Activate Subdomain"
                                : "Check Payment"
                            }
                            style={button}
                          >
                            {purchaseForm(undefined, order.label!)}
                          </Modal>
                        </article>
                      ),
                    }))
                : []),
            ]}
          />

          {!detail && !current && (
            <details open={!!query.domain} className={card}>
              <summary className="cursor-pointer font-bold">
                Bulk homepage checkout
              </summary>
              <Domains uid={user.id} message={query.domain} />
            </details>
          )}
          {!detail && !current && !stagingSubdomains && (
            <div id="premium">
              <Premium branding />
            </div>
          )}
        </>
      )}
    </div>
  );
}
