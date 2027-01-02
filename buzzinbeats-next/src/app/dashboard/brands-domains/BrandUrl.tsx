"use client";
import { FiGlobe, FiCalendar, FiCreditCard } from "react-icons/fi";
import { useId, useRef, useState } from "react";
import { paidSubdomainUrl } from "@/lib/public-page-url";
import Script from "next/script";
import { useRouter } from "next/navigation";
import {
  checkout,
  checkPayment,
  claim,
  domainAvailable,
  activateOrder,
  resumeOrder,
} from "./actions";

type Props = {
  recovery?: string;
  initial?: string;
  mode?: "buy" | "create";
  renew?: string;
  now: number;
  purchaseCheckout: boolean;
  renewalCheckout: boolean;
  prices: (number | null)[];
  renewalPrices: (number | null)[];
  orders: {
    order_id: string;
    quantity: number;
    used: number;
    years: number;
    paid: boolean;
    refunded: boolean;
    renewal: boolean;
    paise: number;
    label: string | null;
    activationPending: boolean;
  }[];
  names: { name: string; expires_at: string }[];
  brands: { id: string; name: string; primary?: string; logo?: string; tagline?: string }[];
};
const button =
  "rounded-lg bg-orange-700 px-4 py-2 font-semibold text-white disabled:opacity-50";
const field =
  "mt-2 block min-h-11 w-full min-w-0 rounded-xl border border-slate-300 bg-white px-3 font-medium outline-orange-600";
export default function BrandUrl({
  mode,
  recovery,
  initial,
  renew,
  prices: purchaseTerms,
  orders,
  names,
  brands,
  now,
  renewalPrices: renewalTerms,
  purchaseCheckout,
  renewalCheckout,
}: Props) {
  const router = useRouter();
  const prices = purchaseTerms;
  const renewalPrices = renewalTerms;
  const renewal = renew || "";
  const renewalRequest = useRef<{ key: string; token: string } | null>(null);
  const [years, setYears] = useState(
    orders.find(o=>recovery&&o.label===recovery&&!o.refunded&&o.activationPending)?.years ?? (renew ? renewalPrices : prices).findIndex(Boolean) + 1,
  );
  const [label, setLabel] = useState(recovery || "");
  const [brandName, setBrandName] = useState("");
  const [brandId, setBrandId] = useState(initial || "later");
  const [makePrimary, setPrimary] = useState(false);
  const selectedBrand = brands.find((b) => b.id === brandId);
  const existing = selectedBrand?.primary;
  const token = useRef("");
  const duplicate =
    !brandId &&
    brands.some(
      (b) => b.name.trim().toLowerCase() === brandName.trim().toLowerCase(),
    );
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const credits = orders.filter(
    (o) => o.paid && !o.renewal && o.used < o.quantity,
  );
  const [selected, setSelected] = useState(credits[0]?.order_id ?? "");
  const credit = credits.find((o) => o.order_id === selected);
  const rates = renewal ? renewalPrices : prices;
  const unit = rates[years - 1];
  const total = unit ?? 0;
  const inputId = useId();
  const [available, setAvailable] = useState<string | null>(null);
  const [checking, setChecking] = useState(false);
  const [pendingId, setPendingId] = useState("");
  const [canResume, setCanResume] = useState(false);
  const [verified, setVerified] = useState(false);
  const [activated, setActivated] = useState(false);
  const [processing, setProcessing] = useState("");
  const checkoutEnabled = renewal ? renewalCheckout : purchaseCheckout;
  const currentExpiry = names.find(
    (domain) => domain.name === renewal,
  )?.expires_at;
  const expiry = new Date(
    Math.max(now, currentExpiry ? Date.parse(currentExpiry) : now),
  );
  const month = expiry.getUTCMonth();
  expiry.setUTCFullYear(expiry.getUTCFullYear() + years);
  if (expiry.getUTCMonth() !== month) expiry.setUTCDate(0);
  const matchingOrder = orders.find(
    (order) =>
      order.label === (renewal || label.trim().toLowerCase()) &&
      order.renewal === Boolean(renewal) &&
      !order.refunded &&
      (!order.paid || order.activationPending),
  );

  const address = renewal || label || "your-brand";
  const money = (fee: number) =>
    "₹" + (fee / 100).toLocaleString("en-IN");
  function savings(term: number, fee: number) {
    const base = (rates[0] ?? 0) * term;
    return base > fee && fee > 0
      ? Math.round((100 * (base - fee)) / base)
      : 0;
  }
  const discount = savings(years, total);
  async function run(action: () => Promise<void>) {
    setBusy(true);
    setMessage("");
    try {
      await action();
    } catch {
      setMessage(
        "Unable to complete this step. Reload and check payment before retrying.",
      );
    } finally {
      setBusy(false);
    }
  }
  async function verify(id: string) {
    setProcessing("Verifying Payment");
    try {
      const result = await checkPayment(id);
      setPendingId(result.id);
      setCanResume(
        !result.paid && !result.refunded && !result.id.startsWith("brand_"),
      );
      setVerified(result.paid);
      setActivated(result.activated);
      if (result.refunded) setMessage("A refund is recorded for this payment.");
      else if (!result.paid)
        setMessage("Payment pending. If charged, wait and check again.");
    } finally {
      setProcessing("");
    }
  }

  async function activate(id: string) {
    setProcessing("Activating Subdomain");
    try {
      const error = await activateOrder(id);
      if (error) setMessage(error);
      else setActivated(true);
    } finally {
      setProcessing("");
    }
  }

  async function pay() {
    if (!checkoutEnabled) return;
    if (!renewal && available !== "available") return;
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
    openCheckout(await checkout(years, total, input));
  }

  function openCheckout(order: Awaited<ReturnType<typeof checkout>>) {
    setPendingId(order.order_id);
    setCanResume(false);
    new window.Razorpay({
      ...order,
      currency: "INR",
      name: "BuzzinBeats",
      description: (renewal || label) + ".15bzz.com · " + years + " year(s)",
      handler: () => void run(() => verify(order.order_id)),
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
      {mode === "create" && credit ? null : !renewal || names.some((domain) => domain.name === renewal) ? (
        <form
          className="grid gap-4 sm:grid-cols-3 [&>label]:min-w-0 [&>label]:font-bold"
          onSubmit={(e) => {
            e.preventDefault();
            if (activated) {
              e.currentTarget.closest("dialog")?.close();
              const draft = new URLSearchParams(location.search).get("draft");
              router.push(
                "/dashboard/domains" +
                  (draft ? "?draft=" + encodeURIComponent(draft) : ""),
              );
              router.refresh();
            } else if (verified || matchingOrder?.paid)
              void run(() => activate(pendingId || matchingOrder!.order_id));
            else if (pendingId || matchingOrder)
              void run(() => verify(pendingId || matchingOrder!.order_id));
            else void run(pay);
          }}
        >
          {checkoutEnabled && (
            <Script
              src="https://checkout.razorpay.com/v1/checkout.js"
              onReady={() => setReady(true)}
              onError={() => setMessage("Checkout unavailable. Please reload.")}
            />
          )}
          {!renewal && (
            <div className="min-w-0 sm:col-span-2">
              <label htmlFor={inputId} className="font-bold">
                Subdomain <span className="font-normal">(your brand name)</span>{" "}
                <span className="text-red-700">*</span>
              </label>
              <div className="mt-2 flex min-h-11 items-center gap-2 rounded-xl border border-primary bg-white p-1 pl-3 focus-within:ring-2 focus-within:ring-orange-300">
                <input
                  id={inputId}
                  required={!pendingId && !matchingOrder && !activated}
                  className="min-w-0 flex-1 text-base outline-none"
                  value={label}
                  disabled={busy}
                  onChange={(e) => {
                    setLabel(e.target.value);
                    setCanResume(false);
                    setPendingId("");
                    setVerified(false);
                    setActivated(false);
                    setAvailable(null);
                    setMessage("");
                  }}
                  pattern="[A-Za-z0-9][A-Za-z0-9\-]{1,61}[A-Za-z0-9]"
                  placeholder="your-brand"
                />
                <span className="shrink-0 text-xs sm:text-sm">.15bzz.com</span>
                <button
                  type="button"
                  className="shrink-0 rounded-lg bg-orange-100 px-2 py-2 text-xs font-bold text-orange-900 disabled:opacity-60"
                  disabled={busy || !label}
                  onClick={() =>
                    void run(async () => {
                      setChecking(true);
                      try {
                        setAvailable(await domainAvailable(label));
                      } finally {
                        setChecking(false);
                      }
                    })
                  }
                >
                  Check Availability
                </button>
              </div>
              <p role="status" style={{ color: checking || !available ? undefined : available === "available" ? "#047857" : "#b42318" }} className="mt-2 font-semibold">
                {checking
                  ? "Checking availability"
                  : available === "available"
                    ? "Available"
                    : available === "invalid"
                      ? "Invalid name"
                      : available === "reserved"
                        ? "Reserved"
                        : available === "unavailable"
                          ? "Unavailable"
                          : ""}
              </p>
            </div>
          )}
          {!renewal && (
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
                    required={!pendingId && !matchingOrder && !activated}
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
          {!renewal && !existing && brandId !== "later" && (
            <p className="sm:col-span-3">
              The first domain becomes the brand’s primary domain.
            </p>
          )}
          {!renewal && duplicate && (
            <p role="alert">
              A brand with this name already exists. Please choose a different
              name.
            </p>
          )}
          <div className="grid min-w-0 gap-5 sm:col-span-3 sm:grid-cols-2">
            <div className="space-y-2">
              <label className="font-bold">
                {renewal ? "Extend validity by" : "Validity"}
                <select
                  aria-label={renewal ? "Extend validity by" : "Validity"}
                  className={field}
                  value={years}
                  onChange={(event) => setYears(Number(event.target.value))}
                >
                  {!years && (
                    <option value={0} disabled>
                      Unavailable
                    </option>
                  )}
                  {Array.from({ length: 10 }, (_, index) => (
                    <option
                      key={index}
                      value={index + 1}
                      disabled={!rates[index]}
                    >
                      {index + 1} {index ? "Years" : "Year"}
                      {rates[index] ? "" : " · Unavailable"}
                    </option>
                  ))}
                </select>
              </label>
              {!renewal && (
                <p>
                  Choose a longer validity period to secure your brand address
                  and avoid frequent renewals.
                </p>
              )}
            </div>
            <div className="min-w-0 space-y-4">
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
                {renewal && currentExpiry ? (
                  <p>
                    Current expiry {currentExpiry.slice(0, 10)} ·{" "}
                    {Math.max(
                      0,
                      Math.ceil((Date.parse(currentExpiry) - now) / 86400000),
                    )}{" "}
                    days remaining
                  </p>
                ) : (
                  <div className="mb-3 flex items-center gap-2">
                    {selectedBrand && (
                      <span
                        className="grid size-10 shrink-0 place-items-center rounded-lg bg-white bg-contain bg-center bg-no-repeat font-bold text-orange-900"
                        style={selectedBrand.logo ? { backgroundImage: `url("${encodeURI(selectedBrand.logo)}")` } : undefined}
                        aria-hidden="true"
                      >
                        {!selectedBrand.logo && selectedBrand.name.charAt(0).toUpperCase()}
                      </span>
                    )}
                    <div className="min-w-0 break-words">
                      <span className="text-xs">Brand</span>
                      <p className="font-bold">{selectedBrand?.name || brandName.trim() || "Assign later"}</p>
                      {selectedBrand?.tagline && <p className="text-xs">{selectedBrand.tagline}</p>}
                    </div>
                  </div>
                )}
                {renewal && !!years && (
                  <p className="mb-3">New expiry · {expiry.toISOString().slice(0, 10)}</p>
                )}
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
                    (!activated &&
                      !pendingId &&
                      !matchingOrder &&
                      ((!renewal &&
                        (available !== "available" ||
                          duplicate ||
                          (!brandId && !brandName.trim()))) ||
                        !checkoutEnabled || !ready ||
                        total <= 0 ||
                        total > 2147483647))
                  }
                >
                  <FiCreditCard className="shrink-0" />
                  {processing ||
                    (activated
                      ? "Manage Domain"
                      : verified || matchingOrder?.paid
                        ? "Activate Subdomain"
                        : pendingId || matchingOrder
                          ? "Check Payment"
                          : "Pay with Razorpay")}
                </button>
              </div>
              {!checkoutEnabled && <p>Checkout is currently unavailable.</p>}
            </div>
          </div>
          {total > 2147483647 && (
            <p>Split this purchase into smaller orders.</p>
          )}
        </form>
      ) : (
        <p>New purchases are currently unavailable.</p>
      )}
      {orders
        .filter(
          (o) =>
            !o.refunded &&
            (!o.paid || o.activationPending) &&
            (!renew || (o.renewal && o.label === renew)),
        )
        .map((o) => (
          <div key={o.order_id}>
            {o.paid ? "Paid · activation pending" : "Payment pending"}
            {o.label && " · " + o.label + ".15bzz.com"} · {o.quantity} ×{" "}
            {o.years} year(s) · ₹{o.paise / 100}{" "}
            <button
              className="underline"
              disabled={busy}
              onClick={() =>
                void run(() =>
                  o.paid ? activate(o.order_id) : verify(o.order_id),
                )
              }
            >
              {o.paid ? "Activate Subdomain" : "Check Payment"}
            </button>
          </div>
        ))}
      {mode !== "buy" && !renew && credit && (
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
                    (await domainAvailable(String(label))) === "available"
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
      {canResume &&
        pendingId &&
        checkoutEnabled &&
        ready &&
        !activated &&
        !verified && (
          <button
            type="button"
            disabled={busy}
            className={button}
            onClick={() =>
              void run(async () => openCheckout(await resumeOrder(pendingId)))
            }
          >
            Resume existing payment
          </button>
        )}
      <p role="status">{message}</p>
      {names
        .filter((name) => name.name === renew)
        .map((n) => (
          <div
            className="flex flex-wrap items-center gap-3 border-t pt-3"
            key={n.name}
          >
            <a
              className="break-all font-semibold text-indigo-700 underline"
              href={paidSubdomainUrl(n.name, "")}
            >
              {n.name}.15bzz.com
            </a>
            <span>
              {Date.parse(n.expires_at) <= now ? "Expired" : "Expires"}{" "}
              {new Date(n.expires_at).toISOString().slice(0, 10)} UTC
            </span>
            {credit ? (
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
