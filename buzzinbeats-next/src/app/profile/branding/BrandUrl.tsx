"use client";
import { useState } from "react";
import Script from "next/script";
import { checkout, checkPayment, claim } from "./actions";

type Props = {
  now: number;
  prices: { annual: number | null; biennial: number | null };
  orders: {
    order_id: string;
    quantity: number;
    used: number;
    years: number;
    paid: boolean;
    paise: number;
  }[];
  names: { name: string; expires_at: string }[];
  pages: { id: number; title: string; slug: string }[];
};
const button =
  "rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50";
const field = "rounded-lg border bg-white p-2";
export default function BrandUrl({ prices, orders, names, pages, now }: Props) {
  const [years, setYears] = useState(prices.annual ? 1 : 2);
  const [quantity, setQuantity] = useState("1");
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const credits = orders.filter((o) => o.paid && o.used < o.quantity);
  const [selected, setSelected] = useState(credits[0]?.order_id ?? "");
  const credit = credits.find((o) => o.order_id === selected);
  const unit = years === 1 ? prices.annual : prices.biennial;
  const total = (unit ?? 0) * Number(quantity);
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
    if (await checkPayment(id)) location.reload();
    else
      setMessage("Payment pending. If charged, wait a minute and check again.");
  }
  async function pay() {
    const order = await checkout(years, Number(quantity), total);
    new window.Razorpay({
      ...order,
      currency: "INR",
      name: "BuzzinBeats",
      description: quantity + " subdomain(s) · " + years + " year(s) each",
      handler: () => void run(() => verify(order.order_id)),
      modal: { ondismiss: () => location.reload() },
    }).open();
  }
  function apply(label: string, page: number | null) {
    if (
      !credit ||
      !confirm(
        (page === null ? "Renew " : "Permanently link ") +
          label +
          ".15bzz.com" +
          (page === null
            ? ""
            : " to /" + pages.find((p) => Number(p.id) === page)?.slug) +
          " using one " +
          credit.years +
          "-year credit?",
      )
    )
      return;
    void run(async () => {
      const error = await claim(credit.order_id, label, page);
      if (error) setMessage(error);
      else location.reload();
    });
  }
  return (
    <section className="mb-6 space-y-4 rounded-2xl border border-indigo-100 bg-white p-5 text-sm text-slate-800 shadow-sm">
      <h2 className="text-lg font-bold">Premium subdomains</h2>
      <p>
        Buy one credit per subdomain. Each term starts when you choose an
        available name and a published page. Both choices are permanent. Renew
        manually to keep the address active.
      </p>
      {unit ? (
        <form
          className="flex flex-wrap items-end gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void run(pay);
          }}
        >
          <Script
            src="https://checkout.razorpay.com/v1/checkout.js"
            onReady={() => setReady(true)}
            onError={() => setMessage("Checkout unavailable. Please reload.")}
          />
          <label>
            Quantity
            <input
              className={field + " block w-24"}
              type="number"
              min="1"
              required
              value={quantity}
              onChange={(e) => setQuantity(e.target.value)}
            />
          </label>
          <label>
            Term per subdomain
            <select
              className={field + " block"}
              value={years}
              onChange={(e) => setYears(Number(e.target.value))}
            >
              {prices.annual && (
                <option value="1">1 year · ₹{prices.annual / 100} each</option>
              )}
              {prices.biennial && (
                <option value="2">
                  2 years · ₹{prices.biennial / 100} each
                </option>
              )}
            </select>
          </label>
          <button
            className={button}
            disabled={busy || !ready || total <= 0 || total > 2147483647}
          >
            Pay ₹{total / 100}
          </button>
          {total > 2147483647 && (
            <p>Split this purchase into smaller orders.</p>
          )}
        </form>
      ) : (
        <p>New purchases are currently unavailable.</p>
      )}
      {orders
        .filter((o) => !o.paid)
        .map((o) => (
          <div key={o.order_id}>
            Pending · {o.quantity} × {o.years} year(s) · ₹{o.paise / 100}{" "}
            <button
              className="underline"
              disabled={busy}
              onClick={() => void run(() => verify(o.order_id))}
            >
              Check payment
            </button>
          </div>
        ))}
      {credit && (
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
          {pages.length ? (
            <form
              className="flex flex-wrap gap-2"
              onSubmit={(e) => {
                e.preventDefault();
                const f = new FormData(e.currentTarget);
                apply(
                  String(f.get("label")).toLowerCase(),
                  Number(f.get("page")),
                );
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
              <select aria-label="Published page" className={field} name="page">
                {pages.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.title} /{p.slug}
                  </option>
                ))}
              </select>
              <button className={button} disabled={busy}>
                Activate
              </button>
            </form>
          ) : (
            <p>Publish a page to activate a new name.</p>
          )}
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
            href={"https://" + n.name + ".15bzz.com"}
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
