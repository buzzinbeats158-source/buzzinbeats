import { account, activeHosts, origin, target } from "@/lib/premium/service";
import { Action, UrlTools } from "./PremiumActions";
import { createAdminClient } from "@/lib/supabase/admin";
export function Tabs({ tab }: { tab?: string }) {
  return (
    <nav className="mb-6 flex flex-wrap gap-1 border-b border-slate-200">
      {["Subscriptions", "Premium Add-ons", "Credits"].map((label, i) => {
        const key = ["plans", "addons", "credits"][i],
          active = key === (tab || "plans");
        return (
          <a
            key={key}
            href={"?tab=" + key}
            aria-current={active ? "page" : undefined}
            className={
              "border-b-2 px-3 py-3 text-sm font-bold " +
              (active
                ? "border-primary text-primary"
                : "border-transparent text-slate-500")
            }
          >
            {label}
          </a>
        );
      })}
    </nav>
  );
}
export function Credits() {
  return (
    <div className="rounded-2xl border bg-white p-8 text-center">
      <h2 className="text-lg font-bold">Credits</h2>
      <p>Coming Soon</p>
    </div>
  );
}
export async function Included({ plan }: { plan: string }) {
  const { data } = await createAdminClient()
    .from("premium_addons")
    .select("name")
    .contains("included", [plan])
    .eq("enabled", true)
    .eq("visible", true);
  return data?.length ? (
    <p className="mt-2 text-sm">
      Includes {data.map((a) => a.name).join(", ")}
    </p>
  ) : null;
}
const date = (s: string) => new Date(s).toLocaleDateString("en-GB");
const card =
  "flex min-w-0 flex-col gap-3 rounded-2xl border border-slate-200 bg-white p-5 text-sm text-slate-600";
const badge =
  "self-start rounded-full bg-violet-50 px-3 py-1 text-xs font-bold text-violet-800";
export async function Premium({ branding = false }: { branding?: boolean }) {
  const ctx = await account(),
    { domains, items, username, orders } = ctx,
    active = activeHosts(ctx),
    url = origin + "/" + username;
  return (
    <section className="my-6 space-y-4">
      <h2 className="text-xl font-extrabold">
        {branding ? "Domains & Public Address" : "Premium Add-ons"}
      </h2>
      <div className="grid gap-4 [grid-template-columns:repeat(auto-fit,minmax(min(100%,265px),1fr))]">
        {branding && (
          <article className={card}>
            <span className="material-symbols-outlined text-primary">
              public
            </span>
            <h3 className="text-base font-bold text-slate-900">
              Standard domain
            </h3>
            <p className="break-all">
              {new URL(origin).host}/<strong>{username}</strong>
            </p>
            <span className={badge}>Free</span>
            <p>Your first published page, always included.</p>
            <UrlTools url={url} />
            {active.some((d) => d.preferred) ? (
              <Action action="standard" code="short" label="Make primary" />
            ) : (
              <strong>Primary address</strong>
            )}
          </article>
        )}
        {items.filter(({ a }) => a.code !== "custom" && a.code !== "short").map(({ a, r, host, buy, available, pending, renewal, expired }) => {
          const own = domains.filter((d) => d.code === a.code),
            isDomain = ["short", "custom"].includes(a.code);
          if (
            (branding && !isDomain) ||
            (!a.visible && !own.length && !r.usable && !pending)
          )
            return null;
          const end = r.paid_until;
          return (
            <article key={a.code} className={card}>
              <span className="material-symbols-outlined text-primary">
                {a.icon}
              </span>
              <h3 className="text-base font-bold text-slate-900">{a.name}</h3>
              {host && (
                <p className="break-all">
                  <strong>{username.toLowerCase()}</strong>.{a.zone}
                </p>
              )}
              {a.code === "custom" && !own.length && (
                <strong>links.mybrand.com</strong>
              )}
              <span className={badge}>
                {!a.enabled
                  ? "Suspended"
                  : !available
                    ? "Coming Soon"
                    : r.included
                      ? "Included in your plan"
                      : pending?.status === "failed"
                        ? "Payment failed"
                        : pending
                          ? "Payment pending"
                          : expired && !r.usable
                            ? "Expired"
                            : renewal && !expired
                              ? "Expiring soon"
                              : r.usable
                                ? "Active"
                                : r.allowed
                                  ? "Available"
                                  : "Unavailable on your plan"}
              </span>
              {r.included && !available && <p>Included in your plan</p>}
              <p className="font-semibold">
                {new Intl.NumberFormat("en-IN", {
                  style: "currency",
                  currency: a.currency,
                }).format(a.price)}{" "}
                /{" "}
                {a.months === 12
                  ? "year"
                  : a.months === 1
                    ? "month"
                    : a.months + " months"}
                {a.tax > 0 ? " + " + a.tax + "% tax" : ""}
              </p>
              <p>{a.description}</p>
              {a.code === "custom" && (
                <p>
                  The fee covers connection and hosting only. Buy and renew the
                  domain separately with your registrar.
                </p>
              )}
              {end && (
                <p>
                  Paid term {expired ? "ended" : "expires"} {date(end)}.{" "}
                  {a.renewable &&
                    !r.included &&
                    "Manual renewal due " + date(end) + "."}{" "}
                  {expired && r.usable && !r.included && "Grace period active."}
                </p>
              )}
              {r.granted_until && (
                <p>Admin access until {date(r.granted_until)}</p>
              )}
              {buy && (
                <Action
                  code={a.code}
                  action="buy"
                  label={
                    pending
                      ? "Resume payment"
                      : renewal
                        ? "Renew"
                        : "Purchase Add-on"
                  }
                />
              )}
              {own.map((d) => (
                <div key={d.host} className="grid gap-2 border-t pt-3">
                  <strong className="break-all">{d.host}</strong>
                  <p>
                    {d.state}
                    {d.preferred ? " · Primary" : ""}
                  </p>
                  {active.includes(d) && (
                    <>
                      <UrlTools url={"https://" + d.host} />
                      {!d.preferred && (
                        <Action
                          code={a.code}
                          action="primary"
                          host={d.host}
                          label="Make primary"
                        />
                      )}
                    </>
                  )}
                  {d.state !== "Suspended" && (
                    <>
                      {(a.code === "custom" || d.state !== "Connected") &&
                        r.usable && (
                          <>
                            {a.code === "custom" && d.state !== "Connected" && (
                              <div className="break-all text-xs">
                                A · {d.host} → {target}
                                <br />
                                TXT · _buzzinbeats.{d.host} → {d.challenge}
                              </div>
                            )}
                            <Action
                              code={a.code}
                              action="verify"
                              host={d.host}
                              label="Recheck DNS"
                            />
                          </>
                        )}
                      <Action
                        code={a.code}
                        action="disconnect"
                        host={d.host}
                        label="Disconnect"
                      />
                    </>
                  )}
                </div>
              ))}
              {isDomain &&
                available &&
                r.usable &&
                own.length < r.capacity &&
                !(host && own.some((d) => d.host === host)) && (
                  <Action
                    code={a.code}
                    action="connect"
                    label={a.code === "short" ? "Activate" : "Connect domain"}
                  />
                )}
            </article>
          );
        })}
      </div>
      {!branding && !!orders.length && (
        <details>
          <summary>Transaction history</summary>
          {orders.map((o) => (
            <p key={o.id} className="border-b py-3 text-sm">
              {date(o.created_at)} · {o.item} · {o.currency}{" "}
              {(o.amount / 100).toFixed(2)} (tax{" "}
              {(o.tax_amount / 100).toFixed(2)}) · {o.status} ·{" "}
              {o.payment || o.id}{" "}
              {o.status === "paid" && (
                <a
                  className="text-primary"
                  href={"/profile/subscription/invoice/" + o.id}
                >
                  View invoice
                </a>
              )}
            </p>
          ))}
        </details>
      )}
    </section>
  );
}
