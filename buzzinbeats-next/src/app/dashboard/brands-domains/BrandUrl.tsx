"use client";
import { useRef, useState } from "react";
import { paidSubdomainUrl } from "@/lib/public-page-url";
import Script from "next/script";
import {
  checkout,
  checkPayment,
  claim,
  domainAvailable,
  activateTestDomain,
} from "./actions";

type Props = {
  initial?: string;
  renew?: string;
  now: number;
  testMode: boolean;
  prices: (number | null)[];
  renewalPrices: (number | null)[];
  orders: {
    order_id: string;
    quantity: number;
    used: number;
    years: number;
    paid: boolean;
    paise: number;
    label: string | null;
    activationPending: boolean;
  }[];
  names: { name: string; expires_at: string }[];
  brands: { id: string; name: string; primary?: string }[];
};
const button =
  "rounded-lg bg-orange-700 px-4 py-2 font-semibold text-white disabled:opacity-50";
const field = "rounded-lg border bg-white p-2";
export default function BrandUrl({
  initial,
  renew,
  prices: purchaseTerms,
  orders,
  names,
  brands,
  now,
  renewalPrices: renewalTerms,
  testMode,
}: Props) {
  const prices=testMode?purchaseTerms.map(()=>1):purchaseTerms;
  const renewalPrices=testMode?renewalTerms.map(()=>1):renewalTerms;
  const [renewal, setRenewal] = useState(renew || "");
  const renewalRequest = useRef<{ key: string; token: string } | null>(null);
  const [years, setYears] = useState(
    (renew ? renewalPrices : prices).findIndex(Boolean) + 1,
  );
  const [label, setLabel] = useState("");
  const [brandName, setBrandName] = useState("");
  const [brandId, setBrandId] = useState(initial || "later");
  const [makePrimary, setPrimary] = useState(false);
  const existing = brands.find((b) => b.id === brandId)?.primary;
  const token = useRef("");
  const duplicate =
    !brandId &&
    brands.some(
      (b) => b.name.trim().toLowerCase() === brandName.trim().toLowerCase(),
    );
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const credits = orders.filter((o) => o.paid && o.used < o.quantity);
  const [selected, setSelected] = useState(credits[0]?.order_id ?? "");
  const credit = credits.find((o) => o.order_id === selected);
  const rates = renewal ? renewalPrices : prices;
  const unit = rates[years - 1];
  const total = unit ?? 0;
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage(
        testMode
          ? "Unable to complete test activation."
          : "Unable to complete this step. Reload and check payment before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function verify(id: string) {
    const result = await checkPayment(id);
    if (result.activated) location.reload();
    else
      setMessage(
        result.paid
          ? "Payment verified. Activation did not finish. Reload to retry or use the paid credit for another name."
          : "Payment pending. If charged, wait a minute and check again.",
      );
  }
  async function pay() {
    if (!renewal && !(await domainAvailable(label))) {
      setMessage("Name unavailable.");
      return;
    }
    if (!token.current) token.current = crypto.randomUUID();
    const input = renewal
      ? {
          requestId: token.current,
          label: renewal,
          brandId: "",
          brandName: "",
          renewal: true,
        }
      : {
          requestId: token.current,
          label,
          brandId: brandId === "later" ? "" : brandId,
          brandName: brandId ? "" : brandName.trim(),
          makePrimary: !!existing && makePrimary,
        };
    if (testMode) {
      const error = await activateTestDomain(years, input);
      if (error) setMessage(error);
      else location.reload();
      return;
    }
    const order = await checkout(years, total, input);
    new window.Razorpay({
      ...order,
      currency: "INR",
      name: "BuzzinBeats",
      description: (renewal || label) + ".15bzz.com · " + years + " year(s)",
      handler: () => void run(() => verify(order.order_id)),
      modal: { ondismiss: () => location.reload() },
    }).open();
  }
  function apply(label: string, brand: { id: string; name: string } | null) {
    if (
      !credit ||
      !confirm(
        `${brand ? "Activate" : "Renew"} ${label}.15bzz.com using one ${credit.years}-year credit?`,
      )
    )
      return;
    const key = credit.order_id + ":" + label;
    if (!brand && renewalRequest.current?.key !== key)
      renewalRequest.current = { key, token: crypto.randomUUID() };
    void run(async () => {
      const error = await claim(
        credit.order_id,
        label,
        brand,
        renewalRequest.current?.token,
      );
      if (error) setMessage(error);
      else location.reload();
    });
  }
  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-indigo-100 bg-white p-5 text-sm text-slate-800 shadow-sm">
      <h2 className="text-lg font-bold">Premium subdomains</h2>
      <p>
        {testMode
          ? "Activate or renew a test subdomain for free on staging."
          : "Buy one credit per subdomain. Each term starts at activation."}
      </p>
      {rates.some(Boolean) ||
      (renewalPrices.some(Boolean) && names.length > 0) ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(pay);
          }}
        >
          {!testMode && (
            <Script
              src="https://checkout.razorpay.com/v1/checkout.js"
              onReady={() => setReady(true)}
              onError={() => setMessage("Checkout unavailable. Please reload.")}
            />
          )}
          {names.length > 0 && (
            <label>
              Domain purchase
              <select
                className={field + " block"}
                value={renewal}
                onChange={(event) => {
                  setRenewal(event.target.value);
                  setYears(
                    (event.target.value ? renewalPrices : prices).findIndex(
                      Boolean,
                    ) + 1,
                  );
                }}
              >
                <option value="">Get new subdomain</option>
                {names.map((domain) => (
                  <option key={domain.name} value={domain.name}>
                    Renew {domain.name}.15bzz.com
                  </option>
                ))}
              </select>
            </label>
          )}
          {!renewal && prices.some(Boolean) && (
            <>
              {" "}
              <label>
                Subdomain
                <input
                  required
                  className={field + " block"}
                  value={label}
                  onChange={(event) => setLabel(event.target.value)}
                  pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,61}[A-Za-z0-9]"
                  placeholder="your-brand"
                />
              </label>
              <button
                type="button"
                className="underline"
                disabled={busy || !label}
                onClick={() =>
                  void run(async () =>
                    setMessage(
                      (await domainAvailable(label))
                        ? "Name available."
                        : "Name unavailable.",
                    ),
                  )
                }
              >
                Check availability
              </button>
            </>
          )}
          {!renewal && prices.some(Boolean) && (
            <>
              <label>
                Brand
                <select
                  value={brandId}
                  onChange={(event) => {
                    setPrimary(false);
                    setBrandId(event.target.value);
                  }}
                  className={field + " block"}
                >
                  {brands.map((brand) => (
                    <option key={brand.id} value={brand.id}>
                      {brand.name}
                    </option>
                  ))}
                  <option value="later">Assign later</option>
                  <option value="">Create New Brand</option>
                </select>
              </label>
              {!brandId && (
                <label>
                  New brand name
                  <input
                    className={field + " block"}
                    value={brandName}
                    onChange={(event) => setBrandName(event.target.value)}
                    required
                    maxLength={150}
                  />
                </label>
              )}
            </>
          )}
          <label>
            Term per subdomain
            <select
              className={field + " block"}
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
            >
              {rates.map((fee, index) =>
                fee === null ? null : (
                  <option key={index} value={index + 1}>
                    {index + 1} {index === 0 ? "year" : "years"}{" "}
                    {!testMode && ` · ₹${fee / 100} each`}
                  </option>
                ),
              )}
            </select>
          </label>
          {!renewal && existing && (
            <label className="w-full">
              Primary domain for future pages
              <select
                className={field}
                value={makePrimary ? "new" : "keep"}
                onChange={(e) => setPrimary(e.target.value === "new")}
              >
                <option value="keep">Keep {existing}</option>
                <option value="new">Make new domain primary</option>
              </select>
            </label>
          )}
          {!renewal && duplicate && (
            <p role="alert">
              A brand with this name already exists. Please choose a different
              name.
            </p>
          )}
          <p className="w-full">
            {renewal || label || "your-brand"}.15bzz.com · {years} year(s) ·{" "}
            {testMode ? "Free staging test" : "₹" + total / 100} · Renew
            manually. Existing addresses stay unchanged.
          </p>
          <button
            className={button}
            disabled={
              busy ||
              (!renewal && (duplicate || (!brandId && !brandName.trim()))) ||
              (!testMode && !ready) ||
              total <= 0 ||
              total > 2147483647
            }
          >
            {testMode
              ? renewal
                ? "Renew test subdomain"
                : "Activate test subdomain"
              : `Pay ₹${total / 100}`}
          </button>
          {total > 2147483647 && (
            <p>Split this purchase into smaller orders.</p>
          )}
        </form>
      ) : (
        <p>New purchases are currently unavailable.</p>
      )}
      {!testMode &&
        orders
          .filter((o) => !o.paid || o.activationPending)
          .map((o) => (
            <div key={o.order_id}>
              {o.paid ? "Paid · activation pending" : "Payment pending"}
              {o.label && " · " + o.label + ".15bzz.com"} · {o.quantity} ×{" "}
              {o.years} year(s) · ₹{o.paise / 100}{" "}
              <button
                className="underline"
                disabled={busy}
                onClick={() => void run(() => verify(o.order_id))}
              >
                {o.paid ? "Retry activation" : "Check payment"}
              </button>
            </div>
          ))}
      {!testMode && credit && (
        <>
          <label className="block">
            Use a credit to activate or renew
            <select
              className={field + " block"}
              value={selected}
              onChange={(e) => setSelected(e.target.value)}
            >
              {credits.map((o) => (
                <option key={o.order_id} value={o.order_id}>
                  {o.years} year(s) · {o.quantity - o.used} remaining
                </option>
              ))}
            </select>
          </label>

          <form
            className="flex flex-wrap gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              const f = new FormData(e.currentTarget);
              apply(String(f.get("label")).toLowerCase(), {
                id: brandId === "later" ? "" : brandId,
                name: String(f.get("brandName") || ""),
              });
            }}
          >
            <label className={field}>
              <input
                required
                aria-label="Subdomain"
                name="label"
                placeholder="your-brand"
                pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,61}[A-Za-z0-9]"
                title="3–63 letters or digits with optional interior hyphens"
              />
              .15bzz.com
            </label>
            <button
              type="button"
              className="underline"
              disabled={busy}
              onClick={(event) => {
                const label = new FormData(event.currentTarget.form!).get(
                  "label",
                );
                void run(async () =>
                  setMessage(
                    (await domainAvailable(String(label)))
                      ? "Name available."
                      : "Name unavailable.",
                  ),
                );
              }}
            >
              Check availability
            </button>
            <select
              aria-label="Brand"
              className={field}
              value={brandId}
              onChange={(event) => {
                setPrimary(false);
                setBrandId(event.target.value);
              }}
            >
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {brand.name}
                </option>
              ))}
              <option value="later">Assign later</option>
              <option value="">Create New Brand</option>
            </select>
            {!brandId && (
              <input
                name="brandName"
                aria-label="New brand name"
                placeholder="Brand name"
                required
                maxLength={150}
                className={field}
              />
            )}
            <button className={button} disabled={busy}>
              Activate
            </button>
          </form>
        </>
      )}
      <p role="status">{message}</p>
      {names.map((n) => (
        <div
          className="flex flex-wrap items-center gap-3 border-t pt-3"
          key={n.name}
        >
          <a
            className="break-all font-semibold text-indigo-700 underline"
            href={paidSubdomainUrl(n.name, "", testMode)}
          >
            {n.name}.15bzz.com
          </a>
          <span>
            {Date.parse(n.expires_at) <= now ? "Expired" : "Expires"}{" "}
            {new Date(n.expires_at).toISOString().slice(0, 10)} UTC
          </span>
          {testMode ? null : credit ? (
            <button
              className={button}
              disabled={busy}
              onClick={() => apply(n.name, null)}
            >
              Renew for {credit.years} year(s)
            </button>
          ) : (
            <span>Buy a credit to renew</span>
          )}
        </div>
      ))}
    </section>
  );
}
