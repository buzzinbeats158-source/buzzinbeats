"use client";
import Script from "next/script";
import { useState } from "react";
export function UrlTools({ url }: { url: string }) {
  const [copied, set] = useState(false);
  return (
    <div className="flex gap-4 text-sm font-semibold text-primary">
      <button
        onClick={async () => {
          await navigator.clipboard.writeText(url);
          set(true);
        }}
      >
        {copied ? "Copied" : "Copy URL"}
      </button>
      <a href={url} target="_blank" rel="noopener noreferrer">
        Visit Page ↗
      </a>
    </div>
  );
}
export function Action({
  action,
  code,
  host,
  label,
}: {
  action: string;
  code: string;
  host?: string;
  label: string;
}) {
  const [busy, set] = useState(false),
    [message, info] = useState("");
  return (
    <form
      className="grid gap-2"
      onSubmit={async (e) => {
        e.preventDefault();
        if (
          action === "disconnect" &&
          !confirm(
            "Stop serving this address? Your pages will remain on the standard domain.",
          )
        )
          return;
        set(true);
        info(action === "verify" ? "Verification pending" : "");
        try {
          const res = await fetch("/api/premium", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              action,
              code,
              host: host || new FormData(e.currentTarget).get("host") || "",
            }),
          });
          const data = await res.json();
          if (!res.ok) {
            info(data.message);
            return;
          }
          if (action === "buy") {
            new window.Razorpay({
              ...data,
              name: "BuzzinBeats",
              handler: async ({razorpay_payment_id}) => {
                try {
                  const response = await fetch("/api/premium", {
                    method:"POST", headers:{"Content-Type":"application/json"},
                    body:JSON.stringify({action:"confirm",code,paymentId:razorpay_payment_id})
                  });
                  if (response.ok) return location.reload();
                } catch {}
                info("Payment pending verification. Refresh to check status.");
              },
              modal: { ondismiss: () => location.reload() },
            }).open();
          } else location.reload();
        } catch {
          info("Unable to finish. Please retry.");
        } finally {
          set(false);
        }
      }}
    >
      {action === "buy" && (
        <Script src="https://checkout.razorpay.com/v1/checkout.js" />
      )}
      {action === "connect" && code === "custom" && !host && (
        <input
          aria-label="Domain name"
          name="host"
          placeholder="links.mybrand.com"
          required
          maxLength={253}
          className="min-w-0 rounded-lg border p-2"
        />
      )}
      <button
        disabled={busy}
        className="rounded-lg border border-primary/20 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/5 disabled:opacity-50"
      >
        {busy ? "Please wait…" : label}
      </button>
      {message && <p role="status">{message}</p>}
    </form>
  );
}
