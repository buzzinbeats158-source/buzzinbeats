"use client";
import { useState } from "react";
import Script from "next/script";
import { checkout, checkPayment, claim } from "./actions";

export default function BrandUrl({
  name,
  paid,
  amount,
  pages,
}: {
  name: string | null;
  paid: boolean;
  amount: number | null;
  pages: { id: number; slug: string; title: string }[];
}) {
  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [message, setMessage] = useState("");
  const [value, setValue] = useState("");
  const [page, setPage] = useState(String(pages[0]?.id ?? ""));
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
  async function verify() {
    if (await checkPayment()) location.reload();
    else
      setMessage(
        "Payment not confirmed yet. If charged, wait a minute and check again.",
      );
  }
  async function pay() {
    const order = await checkout(amount!);
    if (!order) return location.reload();
    new window.Razorpay({
      ...order,
      currency: "INR",
      name: "BuzzinBeats",
      description: "One permanent brand URL",
      handler: () => void run(verify),
    }).open();
  }
  const url = "https://15bzz.com/" + (name || value);
  return (
    <section className="mb-6 space-y-3 rounded-2xl border border-indigo-100 bg-white p-5 text-sm text-slate-800 shadow-sm">
      <h2 className="text-lg font-bold">Premium brand URL</h2>
      {name ? (
        <>
          <a
            href={url}
            className="break-all font-semibold text-indigo-700 underline"
          >
            {url}
          </a>
          <p>Your permanent address is set.</p>
        </>
      ) : (
        <>
          <p>
            Choose one available name for one published page after payment. Both
            choices are permanent. Your existing page links keep working.
          </p>
          {!pages.length ? (
            <p>Publish an active page first.</p>
          ) : paid ? (
            <form
              className="grid max-w-lg gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                if (
                  confirm(
                    "Permanently link " +
                      url +
                      " to " +
                      pages.find((p) => String(p.id) === page)?.slug +
                      "? You cannot change this later.",
                  )
                )
                  void run(async () => {
                    const error = await claim(value, Number(page));
                    if (error) setMessage(error);
                    else location.reload();
                  });
              }}
            >
              <label>
                Published page
                <select
                  className="block w-full rounded-lg border p-2"
                  value={page}
                  onChange={(e) => setPage(e.target.value)}
                >
                  {pages.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.title} /{p.slug}
                    </option>
                  ))}
                </select>
              </label>
              <label className="flex rounded-lg border p-2">
                15bzz.com/
                <input
                  className="min-w-0 flex-1"
                  aria-label="Brand name"
                  placeholder="your-brand"
                  required
                  pattern="[a-z0-9][a-z0-9\-]{1,38}[a-z0-9]"
                  maxLength={40}
                  value={value}
                  onChange={(e) => setValue(e.target.value.toLowerCase())}
                />
              </label>
              <p>Use 3–40 letters, numbers or interior hyphens.</p>
              <button
                disabled={busy}
                className="rounded-lg bg-indigo-700 p-3 font-semibold text-white"
              >
                Confirm permanent URL
              </button>
            </form>
          ) : amount ? (
            <>
              <Script
                src="https://checkout.razorpay.com/v1/checkout.js"
                onReady={() => setReady(true)}
                onError={() =>
                  setMessage("Checkout unavailable. Please reload.")
                }
              />
              <p>15bzz.com/your-brand</p>
              <button
                disabled={busy || !ready}
                className="mr-4 rounded-lg bg-indigo-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
                onClick={() => void run(pay)}
              >
                Pay ₹{amount / 100} once
              </button>
              <button
                disabled={busy}
                className="underline"
                onClick={() => void run(verify)}
              >
                Check payment
              </button>
            </>
          ) : (
            <p>New purchases are currently unavailable.</p>
          )}
        </>
      )}
      <p role="status">{message}</p>
    </section>
  );
}
