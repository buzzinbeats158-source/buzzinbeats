import DomainCheckout from "./DomainCheckout";
import { annualPrice } from "@/components/DomainPrice";
import { createAdminClient } from "@/lib/supabase/admin";
import { getBrandOwner } from "@/lib/data/brand-profiles";
import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { DomainForm } from "@/app/dashboard/brands-domains/Controls";
import type { domainInventory } from "@/lib/data/domain-inventory";

type Slot = Awaited<ReturnType<typeof domainInventory>>["slots"][number];
async function activate(form: FormData) {
  "use server";
  const user = await getBrandOwner();
  const id = Number(form.get("slot"));
  const draft = String(form.get("draft") || "");
  const { error } = await createAdminClient().rpc("change_slot_homepage", {
    owner_id: user.id,
    slot_id: id,
    expected_home: form.get("previous") || null,
    destination: form.get("page") || null,
    confirmed: form.has("confirm"),
  });
  revalidatePath("/dashboard", "layout");
  redirect(
    "/dashboard/domains/purchase_" +
      id +
      "?tab=pages&domain=" +
      (error ? "error" : "saved") +
      (draft ? "&draft=" + encodeURIComponent(draft) : ""),
  );
}

export default async function Domains({
  uid,
  message,
  slot,
  panel,
  brands = [],
  draft,
  selected,
}: {
  uid: number;
  message?: string;
  slot?: Slot;
  panel?: string;
  brands?: { id: string; name: string }[];
  draft?: string;
  selected?: string;
}) {
  if (!slot) {
    const price = await annualPrice();
    return (
      <section className="space-y-3 pt-4">
        <p>
          One homepage per address · ₹{price} per year. Enter up to 20 names
          separated by commas.
        </p>
        {message === "saved" && <p role="status">Payment verified.</p>}
        <DomainCheckout price={price} />
      </section>
    );
  }
  const { data: pages } = await createAdminClient()
    .from("pages")
    .select("id,title,is_published,brand_id,workspace")
    .eq("user_id", uid)
    .is("deleted_at", null)
    .throwOnError();
  const home = pages.find((p) => p.id === slot.page_id);
  const active =
    slot.payment_status === "paid" &&
    slot.verified_at &&
    Date.parse(slot.expires_at) > new Date().getTime();
  const button = "rounded-lg bg-primary px-4 py-2 font-semibold";
  return (
    <section className="space-y-4">
      <p>
        Homepage ·{" "}
        {home?.title || (slot.page_id ? "Unavailable page" : "Unassigned")}{" "}
        {home && !home.is_published && " (draft)"}
      </p>
      {panel === "Renewal" ? (
        <p>
          {slot.currency} {Number(slot.amount_minor) / 100} ·{" "}
          {slot.payment_status} · Valid until {slot.expires_at.slice(0, 10)}
        </p>
      ) : panel === "Overview" ? (
        <DomainForm hostname={"slot:" + slot.id}>
          <input type="hidden" name="source" value={slot.brand_id || ""} />
          <input type="hidden" name="expectedHome" value={slot.page_id || ""} />
          <select
            name="targetBrand"
            aria-label="Target brand"
            defaultValue={selected || ""}
          >
            <option value="">Select brand</option>
            {brands
              .filter((b) => b.id !== slot.brand_id)
              .map((b) => (
                <option key={b.id} value={b.id}>
                  {b.name}
                </option>
              ))}
          </select>
          <label>
            <input type="checkbox" name="reviewed" required /> Keep the existing
            homepage. Clear it first if it belongs to another brand.
          </label>
          <button className={button} name="operation" value="transfer">
            Connect Brand
          </button>
          {slot.brand_id && (
            <button name="operation" value="unassign">
              Unassign Domain
            </button>
          )}
        </DomainForm>
      ) : active ? (
        <form action={activate} className="flex flex-wrap items-center gap-3">
          <input type="hidden" name="slot" value={slot.id} />
          <input type="hidden" name="previous" value={slot.page_id || ""} />
          <input type="hidden" name="draft" value={draft || ""} />
          <select
            aria-label={slot.hostname}
            name="page"
            defaultValue={slot.page_id ?? ""}
          >
            <option value="">Unassigned</option>
            {pages
              .filter(
                (p) =>
                  !slot.brand_id ||
                  p.brand_id === slot.brand_id ||
                  p.id === slot.page_id,
              )
              .map((p) => (
                <option key={p.id} value={p.id}>
                  {p.title}
                  {p.is_published ? "" : " (draft)"}
                </option>
              ))}
          </select>
          <label>
            <input type="checkbox" name="confirm" required /> Confirm changing
            the destination of {slot.hostname}
          </label>
          <button className={button}>Save homepage</button>
          {message && (
            <p role="status">
              {message === "saved"
                ? "Saved successfully."
                : "Review the homepage and try again."}
            </p>
          )}
        </form>
      ) : (
        <p>Homepage changes require an active, verified purchase.</p>
      )}
    </section>
  );
}
