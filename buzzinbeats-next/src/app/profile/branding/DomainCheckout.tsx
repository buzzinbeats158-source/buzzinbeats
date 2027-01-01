"use client";
import { useRouter } from "next/navigation";
import Script from "next/script";
import { useState } from "react";
import { start, confirmPayment } from "./purchase";

export default function DomainCheckout({ price }: { price: number }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  return (
    <>
      <Script src="https://checkout.razorpay.com/v1/checkout.js" />
      <form
        className="flex flex-wrap gap-2"
        onSubmit={async (event) => {
          event.preventDefault();
          setBusy(true);
          setMessage("");
          try {
            if (!window.Razorpay) throw Error();
            const result = await start(
              String(new FormData(event.currentTarget).get("names")),
              price,
            );
            if (typeof result === "string") {
              setMessage(result);
              setBusy(false);
              return;
            }
            new window.Razorpay({
              ...result,
              name: "BuzzinBeats",
              modal: { ondismiss: () => setBusy(false) },
              handler: async (response) => {
                setMessage("Checking payment…");
                try {
                  if (
                    await confirmPayment(
                      result.order_id,
                      response.razorpay_payment_id,
                    )
                  ) {
                    router.replace("/dashboard/domains?domain=saved");
                    router.refresh();
                    return;
                  }
                } catch {}
                setMessage(
                  "Payment pending verification. Keep your payment reference and refresh before retrying.",
                );
                setBusy(false);
              },
            }).open();
          } catch {
            setBusy(false);
            setMessage("Checkout unavailable. Please try again later.");
          }
        }}
      >
        <input
          required
          aria-label="Domain names"
          className="flex-1 rounded-lg border p-2"
          name="names"
          placeholder="myshop, myevents"
        />
        <button
          disabled={busy}
          className="rounded-lg bg-violet-700 px-4 py-2 font-semibold text-white disabled:opacity-50"
        >
          Pay and reserve for one year
        </button>
      </form>
      <p role="status">{message}</p>
    </>
  );
}
