import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import {
  ready,
  rights,
  valid,
  target,
  type Addon,
} from "@/lib/premium/service";
import { revalidatePath } from "next/cache";

const flags = {
  enabled: "Active",
  soon: "Coming Soon",
  visible: "Public visibility",
  independent: "Independent purchase",
  renewable: "Manual renewal",
  fallback: "Redirect expired domains to standard address",
  lock_name: "Restrict username changes while connected",
};
const numbers = {
  price: "Price",
  months: "Billing period in months",
  tax: "Tax %",
  position: "Display order",
  grace: "Grace period in days",
  quantity: "Maximum per account",
};
async function save(form: FormData) {
  "use server";
  await requireAdmin();
  const db = createAdminClient();
  const str = (key: string) => String(form.get(key) || "").trim();
  const list = (key: string) =>
    str(key).toLowerCase().split(/[ ,]+/).filter(Boolean);
  const code = str("code"),
    zone = str("zone").toLowerCase() || null;
  if (zone && !valid(zone)) throw Error("Invalid short domain");
  const fields = {
    code,
    name: str("name"),
    description: str("description"),
    icon: str("icon"),
    currency: str("currency"),
    zone,
    reserved: list("reserved"),
    ...Object.fromEntries(Object.keys(flags).map((k) => [k, form.has(k)])),
    ...Object.fromEntries(Object.keys(numbers).map((k) => [k, Number(str(k))])),
    included: form.getAll("included"),
    eligible: form.getAll("eligible"),
    limits: Object.fromEntries(
      Array.from(form.entries())
        .filter(([k, v]) => k.startsWith("limit:") && v !== "")
        .map(([k, v]) => [k.slice(6), Number(v)]),
    ),
  };
  if (form.has("new"))
    await db.from("premium_addons").insert(fields).throwOnError();
  else
    await db
      .from("premium_addons")
      .update(fields)
      .eq("code", code)
      .throwOnError();
  revalidatePath("/", "layout");
}
async function grant(form: FormData) {
  "use server";
  await requireAdmin();
  const db = createAdminClient();
  const user_id = Number(form.get("uid"));
  const code = String(form.get("code"));
  const expires_at = new Date(
    String(form.get("end")) + "T23:59:59Z",
  ).toISOString();
  await db
    .from("premium_grants")
    .upsert({ user_id, code, expires_at })
    .throwOnError();
  revalidatePath("/", "layout");
}
async function moderate(form: FormData) {
  "use server";
  await requireAdmin();
  const db = createAdminClient(),
    host = String(form.get("host"));
  const { data: d } = await db
    .from("creator_domains")
    .select("*")
    .eq("host", host)
    .single()
    .throwOnError();
  const state =
    d.state === "Suspended" ? "DNS configuration required" : "Suspended";
  await db
    .from("creator_domains")
    .update({ state, preferred: false, challenge: crypto.randomUUID() })
    .eq("host", host)
    .eq("state", d.state)
    .throwOnError();
  revalidatePath("/", "layout");
}
export async function PremiumAdmin({
  q = "",
  state = "",
}: {
  q?: string;
  state?: string;
}) {
  await requireAdmin();
  const db = createAdminClient();
  const [{ data: addons }, { data: plans }, { data: rows }] = await Promise.all(
    [
      db.from("premium_addons").select("*").order("position").throwOnError(),
      db.from("subscription_plans").select("slug,name").throwOnError(),
      db
        .from("creator_domains")
        .select("*,users(name,username),creator:user_id")
        .order("host")
        .throwOnError(),
    ],
  );
  const tiers = [
    { slug: "free", name: "Free (no subscription)" },
    ...plans.filter((p) => p.slug !== "free"),
  ];
  const filtered = rows.filter(
    (d) =>
      (!state || state === d.state) &&
      [d.host, d.users?.name, d.users?.username, d.code]
        .join(" ")
        .toLowerCase()
        .includes(q.toLowerCase()),
  );
  const access = await Promise.all(filtered.map((d) => rights(d.user_id)));
  return (
    <section className="space-y-4 text-sm [&_input]:rounded-lg [&_input]:border [&_input]:p-2 [&_select]:rounded-lg [&_select]:border [&_select]:p-2 [&_button]:rounded-lg [&_button]:bg-primary [&_button]:px-4 [&_button]:py-2 [&_button]:font-bold [&_button]:text-white">
      <h1 className="text-xl font-extrabold">Premium Add-ons</h1>
      {[...(addons as Addon[]), null].map((a) => (
        <details
          key={a?.code || "+"}
          className="rounded-2xl border bg-white p-5"
        >
          <summary className="cursor-pointer font-bold">
            {a
              ? a.name +
                " · " +
                (!a.enabled ? "Inactive" : a.soon ? "Coming Soon" : "Active")
              : "+ Create add-on"}
          </summary>
          <form
            action={save}
            className="mt-5 grid gap-4 sm:grid-cols-2 lg:grid-cols-3 [&_label]:grid [&_label]:gap-1"
          >
            {!a && <input type="hidden" name="new" value="1" />}
            <label>
              Identifier
              <input
                required
                name="code"
                pattern="[a-z][a-z0-9_]{1,48}"
                readOnly={!!a}
                defaultValue={a?.code}
              />
            </label>
            <label>
              Name
              <input required name="name" defaultValue={a?.name} />
            </label>
            <label>
              Material icon
              <input
                required
                name="icon"
                defaultValue={a?.icon || "language"}
              />
            </label>
            <label className="col-span-full">
              Description
              <input
                required
                name="description"
                defaultValue={a?.description}
              />
            </label>
            <label>
              Currency
              <select name="currency" defaultValue={a?.currency}>
                {["INR", "USD", "EUR", "GBP"].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {Object.entries(numbers).map(([k, label]) => (
              <label key={k}>
                {label}
                <input
                  type="number"
                  name={k}
                  required
                  step={["price", "tax"].includes(k) ? ".01" : "1"}
                  min={["months", "quantity"].includes(k) ? 1 : 0}
                  defaultValue={
                    a?.[k as keyof typeof numbers] ??
                    (k === "months" ? 12 : k === "quantity" ? 1 : 0)
                  }
                />
              </label>
            ))}
            {Object.entries(flags).map(([k, label]) => (
              <label key={k} className="grid-cols-[auto_1fr] items-center">
                <input
                  type="checkbox"
                  name={k}
                  defaultChecked={a?.[k as keyof typeof flags] ?? true}
                />
                {label}
              </label>
            ))}
            {a?.code === "short" && (
              <>
                <label>
                  Primary short domain
                  <input name="zone" defaultValue={a.zone || ""} />
                </label>
                <label>
                  Reserved usernames
                  <input name="reserved" defaultValue={a.reserved.join(", ")} />
                </label>
              </>
            )}
            {a && ["short", "custom"].includes(a.code) && (
              <p className="col-span-full">
                {a.code === "short" ? "Wildcard" : "Hosting"} ·{" "}
                {ready(a) ? "Configured" : "Unavailable"} · A record{" "}
                {target || "unset"} ·{" "}
                {a.code === "custom" ? "TXT ownership and " : ""}valid HTTPS
                required
              </p>
            )}
            <fieldset className="col-span-full">
              <legend className="font-bold">Subscription rules</legend>
              <p>
                Leave eligibility unchecked for all plans. Blank limits use the
                account maximum.
              </p>
              {tiers.map((p) => (
                <div
                  className="mt-2 flex flex-wrap items-center gap-3"
                  key={p.slug}
                >
                  <strong>{p.name}</strong>
                  {["eligible", "included"].map((k) => (
                    <label className="grid-cols-[auto_1fr]" key={k}>
                      <input
                        name={k}
                        type="checkbox"
                        value={p.slug}
                        defaultChecked={a?.[
                          k as "eligible" | "included"
                        ].includes(p.slug)}
                      />
                      {k}
                    </label>
                  ))}
                  <label className="grid-cols-[auto_1fr] items-center">
                    Limit
                    <input
                      className="w-20"
                      type="number"
                      min={0}
                      max={100}
                      name={"limit:" + p.slug}
                      defaultValue={a?.limits[p.slug]}
                    />
                  </label>
                </div>
              ))}
            </fieldset>
            <button>Save add-on</button>
          </form>
        </details>
      ))}
      <details className="rounded-2xl border bg-white p-5">
        <summary className="font-bold">Administrative access</summary>
        <form action={grant} className="mt-4 flex flex-wrap items-end gap-3">
          <label>
            Account ID <input required type="number" name="uid" min="1" />
          </label>
          <label>
            Add-on{" "}
            <select name="code">
              {addons.map((a) => (
                <option key={a.code} value={a.code}>
                  {a.name}
                </option>
              ))}
            </select>
          </label>
          <label>
            Valid through (UTC) <input required type="date" name="end" />
          </label>
          <button>Set access</button>
        </form>
        <p className="mt-2">
          Use a past date to revoke the grant. Purchased terms stay intact.
        </p>
      </details>
      <h2 className="text-lg font-bold">Creator domains</h2>
      <form className="flex flex-wrap gap-2">
        <input type="hidden" name="tab" value="addons" />
        <input
          name="q"
          placeholder="Creator, domain or type"
          defaultValue={q}
        />
        <select name="state" defaultValue={state}>
          <option value="">All statuses</option>
          {Array.from(new Set(rows.map((d) => String(d.state)))).map((s) => (
            <option key={s}>{s}</option>
          ))}
        </select>
        <button>Search</button>
      </form>
      <div className="overflow-auto">
        <table className="w-full whitespace-nowrap text-left [&_td]:p-3 [&_th]:p-3">
          <thead>
            <tr>
              {[
                "Creator",
                "Username",
                "Domain",
                "Type",
                "Access",
                "Verification",
                "SSL",
                "Activated",
                "Paid until",
                "Actions",
              ].map((h) => (
                <th key={h}>{h}</th>
              ))}
            </tr>
          </thead>
          <tbody>
            {filtered.map((d, i) => {
              const r = access[i].find((x) => x.code === d.code);
              return (
                <tr key={d.host}>
                  <td>{d.users?.name}</td>
                  <td>{d.users?.username}</td>
                  <td>
                    <details>
                      <summary>{d.host}</summary>Account {d.user_id} ·{" "}
                      {d.preferred ? "Primary" : "Secondary"} · {r?.plan}
                    </details>
                  </td>
                  <td>{d.code}</td>
                  <td>
                    {r?.included
                      ? "Subscription"
                      : r?.usable
                        ? "Purchase / grant"
                        : "Expired"}
                  </td>
                  <td>{d.state}</td>
                  <td>
                    {d.state === "Connected" ? "Verified" : "Unconfirmed"}
                  </td>
                  <td>{d.activated_at?.slice(0, 10)}</td>
                  <td>{r?.paid_until?.slice(0, 10)}</td>
                  <td>
                    {d.state !== "Disconnected" && (
                      <form action={moderate}>
                        <input type="hidden" name="host" value={d.host} />
                        <button>
                          {d.state === "Suspended"
                            ? "Require recheck"
                            : "Suspend"}
                        </button>
                      </form>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
    </section>
  );
}
