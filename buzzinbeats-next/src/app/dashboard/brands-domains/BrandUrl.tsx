"use client";
import {
  FiCheckCircle,
  FiGlobe,
  FiLayers,
  FiLink,
  FiSearch,
  FiCalendar,
  FiCreditCard,
  FiZap,
} from "react-icons/fi";
import { useId, useRef, useState } from "react";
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
const field =
  "mt-2 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 font-medium outline-orange-600";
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
  const prices = testMode ? purchaseTerms.map(() => 1) : purchaseTerms;
  const renewalPrices = testMode ? renewalTerms.map(() => 1) : renewalTerms;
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
  const inputId = useId();
  const [available, setAvailable] = useState<string | null>(null);
  const address = renewal || label || "your-brand";
  const money = (fee: number) =>
    testMode ? "Free" : "₹" + (fee / 100).toLocaleString("en-IN");
  function savings(term: number, fee: number) {
    const base = (rates[0] ?? 0) * term;
    return !testMode && base > fee && fee > 0
      ? Math.round((100 * (base - fee)) / base)
      : 0;
  }
  const discount = savings(years, total);
  async function run(action: () => Promise<void>) {
    setAvailable(null);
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
    if (!testMode && !renew) return;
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
    <section className="space-y-5 px-4 pb-6 text-sm text-slate-950 sm:px-6">
      {!renew && (
        <>
          <div className="grid grid-cols-2 rounded-2xl border border-orange-100 bg-slate-50 text-center text-xs font-bold shadow-sm sm:text-lg">
            <div className="flex items-center justify-center gap-2 rounded-xl bg-orange-100 p-3 text-orange-900 ring-1 ring-primary">
              <FiLayers className="shrink-0" />
              Premium Subdomain
            </div>
            <button
              type="button"
              disabled
              title="Custom domains are unavailable in this checkout"
              className="flex cursor-not-allowed items-center justify-center gap-1.5 p-2 text-slate-600"
            >
              <FiGlobe className="shrink-0" />
              Custom Domain{" "}
              <span className="rounded-full bg-emerald-700 px-2 py-0.5 text-xs text-white">
                Pro
              </span>
            </button>
          </div>
          <div className="grid grid-cols-2 gap-y-2 rounded-xl bg-orange-50 py-3 text-xs font-medium sm:flex sm:justify-evenly sm:divide-x sm:divide-orange-200 sm:text-sm">
            {[
              "Quick setup",
              "Brand your links",
              "Secure (SSL)",
              "Flexible validity",
            ].map((t) => (
              <span key={t} className="flex items-center gap-2 px-3">
                <FiCheckCircle className="shrink-0 text-orange-700" />
                {t}
              </span>
            ))}
          </div>
        </>
      )}
      {rates.some(Boolean) ||
      (renewalPrices.some(Boolean) && names.length > 0) ? (
        <form
          className="grid gap-4 sm:grid-cols-3 [&>label]:min-w-0 [&>label]:font-bold"
          onSubmit={(e) => {
            e.preventDefault();
            if (testMode || renew) void run(pay);
          }}
        >
          {renew && !testMode && (
            <Script
              src="https://checkout.razorpay.com/v1/checkout.js"
              onReady={() => setReady(true)}
              onError={() => setMessage("Checkout unavailable. Please reload.")}
            />
          )}
          {names.length > 0 && (
            <label className="sm:col-span-3">
              Domain purchase
              <select
                className={field}
                value={renewal}
                onChange={(event) => {
                  setAvailable(null);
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
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor={inputId} className="font-bold">
                Subdomain <span className="font-normal">(your brand name)</span>{" "}
                <span className="text-red-700">*</span>
              </label>
              <div className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-primary bg-white p-1 pl-3 focus-within:ring-2 focus-within:ring-orange-300">
                <FiLink className="shrink-0" />
                <input
                  id={inputId}
                  required
                  className="min-w-0 flex-1 text-base outline-none"
                  value={label}
                  disabled={busy}
                  onChange={(e) => {
                    setLabel(e.target.value);
                    setAvailable(null);
                    setMessage("");
                  }}
                  pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,61}[A-Za-z0-9]"
                  placeholder="your-brand"
                />
                <button
                  type="button"
                  className="flex items-center gap-1 rounded-lg border border-orange-200 bg-orange-100 px-2 py-2 text-xs font-bold text-orange-900 hover:bg-orange-200 disabled:opacity-60 sm:text-sm"
                  disabled={busy || !label}
                  onClick={() =>
                    void run(async () => {
                      setAvailable((await domainAvailable(label)) ? label : "");
                    })
                  }
                >
                  <FiSearch />
                  Check availability
                </button>
              </div>
              {available !== null && (
                <p
                  role="status"
                  className={
                    "mt-2 rounded-lg px-3 py-2 wrap-anywhere " +
                    (available
                      ? "bg-emerald-50 text-emerald-900"
                      : "bg-red-50 text-red-800")
                  }
                >
                  <b>{label}.15bzz.com</b> is{" "}
                  {available ? "available" : "unavailable"}
                </p>
              )}
            </div>
          )}
          {!renewal && prices.some(Boolean) && (
            <>
              <label>
                Brand <span className="text-red-700">*</span>
                <select
                  value={brandId}
                  onChange={(event) => {
                    setPrimary(false);
                    setBrandId(event.target.value);
                  }}
                  className={field}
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
                    className={field}
                    value={brandName}
                    onChange={(event) => setBrandName(event.target.value)}
                    required
                    maxLength={150}
                  />
                </label>
              )}
            </>
          )}

          {!renewal && existing && (
            <label className="sm:col-span-3">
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
          <div className="grid min-w-0 gap-5 sm:col-span-3 sm:grid-cols-2">
            <fieldset className="min-w-0">
              <legend className="mb-2 font-bold">
                Validity (Tenure) <span className="text-red-700">*</span>
              </legend>
              <details
                open
                className="rounded-xl border border-orange-200 bg-white shadow-md"
              >
                <summary className="cursor-pointer rounded-xl px-3 py-3 font-semibold text-orange-900 ring-1 ring-primary">
                  <FiCalendar className="mx-2 inline" />
                  {years
                    ? years + (years === 1 ? " year" : " years")
                    : "Unavailable"}
                </summary>
                <div className="max-h-80 overflow-y-auto p-1.5">
                  {rates.map((fee, i) =>
                    fee ? (
                      <label
                        key={i}
                        className="flex cursor-pointer items-center gap-2 rounded-lg px-3 py-1.5 font-medium hover:bg-orange-50 has-checked:bg-primary has-checked:text-black has-focus-visible:ring-2"
                      >
                        <input
                          type="radio"
                          name="term"
                          className="sr-only"
                          checked={years === i + 1}
                          onChange={() => setYears(i + 1)}
                        />
                        {i + 1} {i ? "years" : "year"} – {money(fee)}
                        {savings(i + 1, fee) > 0 && (
                          <span className="rounded-full bg-green-100 px-2 text-xs font-bold text-green-900">
                            Save {savings(i + 1, fee)}%
                          </span>
                        )}
                      </label>
                    ) : null,
                  )}
                </div>
              </details>
            </fieldset>
            <div className="min-w-0 space-y-4 sm:pt-5">
              <p className="flex items-center gap-3 rounded-2xl bg-orange-50 p-3">
                <FiZap
                  className="shrink-0 fill-amber-400 text-amber-500"
                  size={22}
                />
                Choose how long to keep your address. Renew manually before it
                expires.
              </p>
              <div
                aria-live="polite"
                className="rounded-2xl border border-orange-200 bg-orange-50 p-4"
              >
                <FiGlobe className="mr-2 inline text-orange-800" />
                Your subdomain
                <p className="mt-1 border-b border-orange-200 pb-3 text-2xl font-extrabold wrap-anywhere">
                  <span className="text-orange-700">{address}</span>.15bzz.com
                </p>
                <p className="my-3">
                  <FiCalendar className="mr-2 inline text-orange-800" />
                  Validity{" "}
                  <b>
                    {years
                      ? years + (years === 1 ? " year" : " years")
                      : "Unavailable"}
                  </b>
                </p>
                <div className="flex flex-wrap items-center gap-2 font-bold">
                  Total{" "}
                  <strong className="text-xl">
                    {total ? money(total) : "—"}
                  </strong>
                  {discount > 0 && (
                    <>
                      <del className="font-normal text-slate-500">
                        {money((rates[0] ?? 0) * years)}
                      </del>
                      <span className="rounded-full bg-green-100 px-2 py-1 text-xs text-green-900">
                        Save {discount}%
                      </span>
                    </>
                  )}
                </div>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  className="rounded-xl border border-slate-300 px-3 font-bold shadow-sm hover:bg-slate-50"
                  onClick={(e) => e.currentTarget.closest("dialog")?.close()}
                >
                  Cancel
                </button>
                <button
                  className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-xl bg-primary px-2 py-2 font-bold text-black shadow-sm enabled:hover:bg-primary-dark disabled:cursor-not-allowed disabled:bg-orange-200 disabled:text-orange-900"
                  disabled={
                    busy ||
                    (!renewal &&
                      (duplicate || (!brandId && !brandName.trim()))) ||
                    (!testMode && (!renew || !ready)) ||
                    total <= 0 ||
                    total > 2147483647
                  }
                >
                  <FiCreditCard className="shrink-0" />
                  {testMode
                    ? renewal
                      ? "Renew test subdomain"
                      : "Activate test subdomain"
                    : "Proceed to Make Payment"}
                </button>
              </div>
              <p className="text-center text-xs text-slate-600">
                {testMode
                  ? "Free staging test. No payment required."
                  : renew
                    ? "Activation starts after successful payment."
                    : "Payments are not available yet."}{" "}
                Existing addresses stay unchanged.
              </p>
            </div>
          </div>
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
              className={field}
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
