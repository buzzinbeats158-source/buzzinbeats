"use client";
import { useState } from "react";
import BrandAssignment, {
  type AssignmentBrand,
  type AssignmentDomain,
} from "./BrandAssignment";
export default function AssignSelection({
  items,
  brands,
  domains,
  brandId,
}: {
  items: { id: number; title: string }[];
  brands: AssignmentBrand[];
  domains: AssignmentDomain[];
  brandId?: string;
}) {
  const [expectedDomain, expect] = useState<string>();
  const [ids, set] = useState<number[]>([]);
  const [review, show] =
    useState<{ title: string; url: string; conflict: boolean }[]>();
  const [busy, wait] = useState(false),
    [message, say] = useState("");
  if (!items.length) return null;
  return (
    <details className="rounded-xl border p-4 text-sm">
      <summary className="cursor-pointer font-bold">
        {brandId ? "Assign Existing Pages" : "Assign Brand / Change Brand"}
      </summary>
      <form
        className="mt-4 grid gap-3"
        onChange={() => {
          show(undefined);
          say("");
        }}
        onSubmit={async (e) => {
          e.preventDefault();
          const f = new FormData(e.currentTarget);
          wait(true);
          try {
            const response = await fetch("/api/pages", {
              method: "PATCH",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                ids,
                expectedDomain,
                brand: f.get("brand"),
                domain: f.get("brandDomain"),
                preview: !review,
              }),
            });
            const result = await response.json();
            if (!response.ok) throw Error(result.error);
            if (review) {
              alert(ids.length + " pages updated.");
              location.reload();
            } else {
              expect(result.expectedDomain);
              show(result.pages);
            }
          } catch (err) {
            say(
              err instanceof Error
                ? err.message
                : "Could not confirm changes. Reload to verify.",
            );
          } finally {
            wait(false);
          }
        }}
      >
        <fieldset disabled={busy} className="grid gap-3">
          <label>
            <input
              type="checkbox"
              checked={ids.length === items.length}
              onChange={(e) =>
                set(e.target.checked ? items.map((i) => i.id) : [])
              }
            />{" "}
            Select all ({items.length})
          </label>
          <div className="grid max-h-56 gap-2 overflow-auto">
            {items.map((i) => (
              <label key={i.id}>
                <input
                  type="checkbox"
                  checked={ids.includes(i.id)}
                  onChange={(e) =>
                    set(
                      e.target.checked
                        ? [...ids, i.id]
                        : ids.filter((id) => id !== i.id),
                    )
                  }
                />{" "}
                {i.title}
              </label>
            ))}
          </div>
          <BrandAssignment
            brands={brands}
            domains={domains}
            brandId={brandId}
            slug=""
          />
          {review && (
            <div>
              Landing pages will use the selected branding. Permanent links and
              QR codes stay valid.
              {review.map((p, i) => (
                <p key={i} className="break-all">
                  {p.title} · {p.url}{" "}
                  {p.conflict &&
                    "Address conflict. Keep the current address or choose another domain."}
                </p>
              ))}
            </div>
          )}
          <button
            className="justify-self-start rounded-lg bg-primary p-2 font-bold text-black disabled:opacity-50"
            disabled={!ids.length || review?.some((p) => p.conflict)}
          >
            {review ? "Confirm" : "Review"} assignment ({ids.length})
          </button>
        </fieldset>
        <p role="status">{message}</p>
      </form>
    </details>
  );
}
