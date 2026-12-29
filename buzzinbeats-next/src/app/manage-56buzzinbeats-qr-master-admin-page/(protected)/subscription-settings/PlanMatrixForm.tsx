"use client";

import { features, keys, type Feature, type Flags } from "@/lib/features";
import { Children, createContext, useContext, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { updateSubscriptionSettingsAction, type PlanMatrixRow } from "@/lib/data/subscription-settings";

const Locked = createContext(false);

function AccessSwitch({ label, checked, disabled, toggle }: {
  label: string; checked: boolean; disabled: boolean; toggle: () => void;
}) {
  return <button type="button" role="switch" aria-label={label} aria-checked={checked && !disabled}
    disabled={disabled} onClick={toggle}
    className="inline-flex items-center gap-2 font-semibold text-slate-700 disabled:opacity-40">
    <span className={`flex w-10 rounded-full p-1 ${checked && !disabled ? "justify-end bg-primary" : "justify-start bg-slate-400"}`}>
      <span className="size-4 rounded-full bg-white shadow-sm" />
    </span>
    {checked && !disabled ? "On" : "Off"}
  </button>;
}

function BoolCell({ label, value, onChange }: {
  label: string;
  value: boolean;
  onChange: (v: boolean) => void;
}) {
  return <td className="p-3">
    <AccessSwitch label={label} checked={value} disabled={useContext(Locked)} toggle={() => onChange(!value)} />
  </td>;
}

function PlanSetting({ children }: { children: React.ReactNode }) {
  return <>
    <td className="px-3 text-slate-400" aria-label="Plan only">—</td>
    <th scope="row" className="px-3 py-2 text-left font-semibold text-slate-800">{children}</th>
  </>;
}

function NumberCell({ value, onChange, prefix }: { value: number | null; onChange: (v: number | null) => void; prefix?: string }) {
  return (
    <td className="border-t border-slate-100 px-3 py-2">
      <div className="relative flex items-center">
        {prefix && <span className="absolute left-3 text-xs text-slate-500">{prefix}</span>}
        <input
          disabled={useContext(Locked)} type="number"
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value === "" ? null : Number(e.target.value))}
          className={`h-9 w-full rounded-lg border border-slate-200 pr-2 text-sm ${prefix ? "pl-7" : "pl-3"}`}
        />
      </div>
    </td>
  );
}

function SelectCell({ value, onChange, options }: { value: string; onChange: (v: string) => void; options: { value: string; label: string }[] }) {
  return (
    <td className="border-t border-slate-100 px-3 py-2">
      <select disabled={useContext(Locked)} value={value} onChange={(e) => onChange(e.target.value)} className="h-9 w-full rounded-lg border border-slate-200 px-3 text-sm">
        {options.map((o) => (
          <option key={o.value} value={o.value}>
            {o.label}
          </option>
        ))}
      </select>
    </td>
  );
}

function Section({ label, colSpan, children }: { label: string; colSpan: number; children: React.ReactNode }) {
  const [open, setOpen] = useState(false);
  if (Children.count(children) <= 2) {
    return <tbody>
      <tr><th colSpan={colSpan} className="border-t border-slate-200 bg-slate-50 px-4 py-3 text-left font-bold text-slate-800">{label}</th></tr>
      {children}
    </tbody>;
  }
  return <>
    <tbody id={label === "Public landing pages & templates" ? "landing-pages" : undefined}>
    <tr><th colSpan={colSpan} className="border-t border-slate-200 bg-slate-50 text-left">
      <button type="button" aria-expanded={open} onClick={() => setOpen(!open)}
        className="flex w-full items-center justify-between px-4 py-3 font-bold text-slate-800 hover:bg-slate-100">
        <span className="sticky left-4 flex items-center gap-2"><span aria-hidden="true" className="material-symbols-outlined text-primary">{open ? "expand_more" : "chevron_right"}</span>{label}</span>
      </button>
    </th></tr>
  </tbody>
  <tbody hidden={!open}>{children}</tbody>
  </>;
}

function PageLimit({ value, change }: { value: number; change: (n: number) => void }) {
  const locked = useContext(Locked);
  const choices = [1, 2, 3, 5, 10, 15, 25, 50, 100];
  const [custom, setCustom] = useState(!choices.includes(value));
  return <td className="px-3 py-2">
    <select disabled={locked} aria-label="Active landing pages" className="h-9 w-full rounded-lg border border-slate-200 px-2"
      value={custom ? "custom" : value} onChange={event => {
        const next = event.target.value;
        setCustom(next === "custom");
        if (next !== "custom") change(Number(next));
      }}>
      {choices.map(n => <option key={n} value={n}>{n}</option>)}
      <option value="custom">Custom</option>
    </select>
    {custom && <input disabled={locked} aria-label="Custom landing page limit" type="number" min={1} step={1}
      className="mt-2 w-full rounded-lg border border-slate-200 p-2" value={value || ""}
      onChange={event => change(Number(event.target.value))} />}
  </td>;
}

const LINK_MONITORING_OPTIONS = [
  { value: "off", label: "Off" },
  { value: "basic", label: "Basic" },
  { value: "advanced", label: "Advanced" },
  { value: "advanced_realtime", label: "Advanced + Real-time" },
];

const SUPPORT_LEVEL_OPTIONS = [
  { value: "standard", label: "Standard" },
  { value: "priority", label: "Priority" },
  { value: "vip", label: "VIP" },
];

export default function PlanMatrixForm({ initialRows, initialFlags, broadcastAvailable }: {
  initialRows: PlanMatrixRow[];
  initialFlags: Flags[];
  broadcastAvailable: boolean;
}) {
  const [flags, setFlags] = useState(initialFlags);
  function blocked(key: Feature, index: number): boolean {
    if (index && !flags[0][key]) return true;
    if (key === "broadcast") return !broadcastAvailable;
    if (key === "amazon") return !enabled("products", index) || !enabled("settings", index);
    return ["create", "products", "digital", "redirects"].includes(key) && !enabled("pages", index);
  }

  function enabled(key: Feature, index: number): boolean {
    return flags[index][key] && !blocked(key, index);
  }

  function access(key: Feature) {
    const [name, description] = features[key];
    function control(index: number) {
      return <AccessSwitch label={(index ? rows[index - 1].name : "Global") + " · " + name}
        checked={flags[index][key]} disabled={blocked(key, index) || isPending}
        toggle={() => setFlags(prev => prev.map((entry, i) => i === index ? { ...entry, [key]: !entry[key] } : entry))} />;
    }
    return <tr key={key} className="border-t border-slate-100">
      <td className="p-3">{control(0)}</td>
      <th scope="row" className="p-3 text-left">
          <div className="font-semibold text-slate-800">{name}
            <p className="text-xs font-normal text-slate-500">{description}</p>
            {key === "broadcast" && <small>{broadcastAvailable ? "Off pauses queued posts." : "Disabled on the server."}</small>}
            {key === "amazon" && <small>Requires Products and Settings.</small>}
          </div>
      </th>
      {rows.map((row, i) => <td key={row.id} className="p-3">{control(i + 1)}</td>)}
    </tr>;
  }

  function cell(index: number, key: Feature, child: React.ReactNode) {
    return <Locked.Provider key={index} value={!enabled(key, index)}>{child}</Locked.Provider>;
  }

  const router = useRouter();
  const [rows, setRows] = useState(initialRows);
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [savedAt, setSavedAt] = useState<Date | null>(null);

  function update(index: number, patch: Partial<PlanMatrixRow>) {
    setRows((prev) => prev.map((r, i) => (i === index ? { ...r, ...patch } : r)));
  }

  function handleSave() {
    setError(null);
    setSavedAt(null);
    if (!window.confirm("Save these settings for all three plans?")) return;
    startTransition(async () => {
      try {
        const changes = flags.map((entry, index) => Object.fromEntries(
          keys.filter(key => entry[key] !== initialFlags[index][key]).map(key => [key, entry[key]])
        ));
        await updateSubscriptionSettingsAction(rows, changes);
        setSavedAt(new Date());
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Failed to save.");
      }
    });
  }

  function handleReset() {
    setFlags(initialFlags);
    setRows(initialRows);
  }

  function option(key: keyof PlanMatrixRow, label: string, parent?: Feature) {
    return <tr>
      <PlanSetting>{label}</PlanSetting>
      {rows.map((row, index) => (
        <Locked.Provider key={row.id} value={!!parent && !enabled(parent, index)}>
          <BoolCell label={row.name + " · " + label} value={Boolean(row[key])}
            onChange={value => update(index, { [key]: value })} />
        </Locked.Provider>
      ))}
    </tr>;
  }

  function limits(labels: Record<string, string>) {
    return Object.entries(labels).map(([key,label])=>
                <tr key={key}><PlanSetting>{label}</PlanSetting>
                  {rows.map((row,i)=><td key={row.id} className="px-3 py-2">
                    <input type="number" min={0} max={key==="commission_bps"?10000:2147483647} placeholder="Inherit" aria-label={row.name+" "+label}
                      className="w-28 rounded-lg border p-2" value={row.workspace_limits[key]??""}
                      onChange={e=>{
                        const limits={...row.workspace_limits};
                        if(e.target.value==="") delete limits[key];
                        else limits[key]=Number(e.target.value);
                        update(i,{workspace_limits:limits});
                      }}/>
                  </td>)}
                </tr>);
  }

  const colSpan = rows.length + 2;

  return (
    <fieldset disabled={isPending} className="min-w-0">
      <div className="mb-4 flex flex-wrap gap-3 items-center justify-between">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Plans &amp; Pricing</h1>
          <p className="text-sm text-slate-500">Global Off disables a feature across all plans. A dash means the setting applies per plan only. Save Changes applies the whole table.</p>
        </div>
        <button
          onClick={handleSave}
          disabled={isPending}
          className="rounded-lg bg-primary px-5 py-2.5 text-sm font-bold text-white hover:bg-primary/90 disabled:opacity-60"
        >
          {isPending ? "Saving…" : "Save Changes"}
        </button>
      </div>

      {error && <div className="mb-4 rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-700">{error}</div>}

      <div className="overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm">
        <div className="max-h-[76dvh] overflow-auto">
          <table className="w-full min-w-[1050px] table-fixed border-separate border-spacing-0 text-sm [&_tbody_td]:border-t [&_tbody_td]:border-slate-100 [&_tbody_th[scope=row]]:border-t [&_tbody_th[scope=row]]:border-slate-100 [&_thead_th]:sticky [&_thead_th]:top-0 [&_thead_th]:z-10 [&_thead_th]:bg-white [&_thead_th]:border-b [&_thead_th]:border-slate-200 [&_:disabled]:cursor-not-allowed [&_input:disabled]:opacity-40 [&_select:disabled]:opacity-40">
            <thead>
              <tr className="bg-slate-50 text-left text-xs font-bold text-slate-500 uppercase">
                <th className="w-28 p-3">Global</th>
                <th className="w-[34%] p-3">Feature or setting</th>
                {rows.map((r, i) => (
                  <th key={r.id} className="min-w-[160px] px-3 py-3">
                    <input
                      aria-label={`Plan ${i + 1} name`} value={r.name}
                      onChange={(e) => update(i, { name: e.target.value })}
                      className="w-full rounded-lg border border-slate-200 bg-white px-2 h-9 text-sm font-bold text-slate-800 normal-case"
                    />
                  </th>
                ))}
              </tr>
            </thead>
              <Section label="Plan settings & pricing" colSpan={colSpan}>
              {option("is_active", "Active plan")}
              {option("is_popular", "Popular badge")}
              <tr>
                <PlanSetting>Monthly Price</PlanSetting>
                {rows.map((r, i) => (
                  <NumberCell key={r.id} value={r.monthly_price} onChange={(v) => update(i, { monthly_price: v ?? 0 })} prefix="₹" />
                ))}
              </tr>
              <tr>
                <PlanSetting>Yearly Price</PlanSetting>
                {rows.map((r, i) => (
                  <NumberCell key={r.id} value={r.yearly_price} onChange={(v) => update(i, { yearly_price: v })} prefix="₹" />
                ))}
              </tr>
              <tr>
                <PlanSetting>Yearly Discount %</PlanSetting>
                {rows.map((r, i) => (
                  <NumberCell key={r.id} value={r.yearly_discount_percent} onChange={(v) => update(i, { yearly_discount_percent: v })} />
                ))}
              </tr>

              </Section>
              <Section label="Broadcast" colSpan={colSpan}>
              {access("broadcast")}
              <tr>
                <PlanSetting>Media library allowance (MB)<p className="mt-1 text-xs font-normal text-slate-400">1,000 MB = 1 GB. Set 0 to disable new uploads.</p></PlanSetting>
                {rows.map((r, i) => (
                  cell(i, "broadcast", <NumberCell key={r.id} value={r.broadcast_storage_mb} onChange={(v) => update(i, { broadcast_storage_mb: v ?? 0 })} />)
                ))}
              </tr>
              </Section>
              <Section label="Public landing pages & templates" colSpan={colSpan}>
              {access("pages")}
              {access("layouts")}
              {access("create")}
              {limits({ showcase: "Showcase pages" })}
              <tr>
                <PlanSetting>Active public pages per account</PlanSetting>
                {rows.map((r, i) => (
                  cell(i, "create", <PageLimit key={r.id} value={r.max_active_pages} change={v => update(i, { max_active_pages: v })} />)
                ))}
              </tr>
              {option("extra_pages_enabled", "Allow extra pages", "create")}
              <tr>
                <PlanSetting>Extra Page Price</PlanSetting>
                {rows.map((r, i) => (
                  cell(i, "create", <NumberCell key={r.id} value={r.extra_page_price} onChange={(v) => update(i, { extra_page_price: v })} prefix="₹" />)
                ))}
              </tr>

              </Section>
              <Section label="Public profile & branding" colSpan={colSpan}>
                {access("branding")}
                {option("profile_on_landing", "Show public profile on landing page", "layouts")}
                {option("branding_removal", "Remove branding", "branding")}
              </Section>
              <Section label="Contacts, social links & tags" colSpan={colSpan}>
                {option("contacts_enabled", "Contacts", undefined)}
                {option("social_media_links", "Social links (icons)")}
                {option("social_media_tags", "Social media tags", "layouts")}
                {option("extra_custom_link", "Extra custom link", "layouts")}
              </Section>
              <Section label="Links & redirects" colSpan={colSpan}>
              {access("redirects")}
              {limits({ direct: "Direct links", external: "External links" })}
              </Section>
              <Section label="AI usage" colSpan={colSpan}>
              {limits({ ai_create: "AI generations per month", ai_edit: "AI edits per month", ai_credits: "AI credits per month" })}
              </Section>
              <Section label="Products & services" colSpan={colSpan}>
              {access("products")}
              {limits({ physical: "Physical products", service: "Services", course: "Courses" })}

              {option("product_reorder_highlight", "Reorder and highlight products", "products")}
              <tr>
                <PlanSetting>Products Per Page</PlanSetting>
                {rows.map((r, i) => (
                  cell(i, "products", <NumberCell key={r.id} value={r.products_per_page} onChange={(v) => update(i, { products_per_page: v ?? 1 })} />)
                ))}
              </tr>
              {option("extra_products_enabled", "Allow extra products", "products")}
              <tr>
                <PlanSetting>Extra Product Price</PlanSetting>
                {rows.map((r, i) => (
                  cell(i, "products", <NumberCell key={r.id} value={r.extra_product_price} onChange={(v) => update(i, { extra_product_price: v })} prefix="₹" />)
                ))}
              </tr>

              </Section>
              <Section label="Digital products & storage" colSpan={colSpan}>
              {access("digital")}
              {limits({ download: "Digital products", storage_mb: "Download storage (MB)" })}
              </Section>
              <Section label="Affiliate products & imports" colSpan={colSpan}>
              {access("amazon")}
              {limits({ affiliate: "Affiliate products" })}
              {option("auto_product_fetch", "Automatic product fetching", "products")}
              {option("bulk_asin_upload", "Bulk ASIN upload", "products")}
              </Section>
              <Section label="Storefronts & commission" colSpan={colSpan}>
              {access("store")}
              {limits({ store: "Storefronts", commission_bps: "Platform commission (basis points)" })}
              </Section>

              <Section label="Analytics" colSpan={colSpan}>
                {access("analytics")}
                </Section>
              <Section label="Account settings" colSpan={colSpan}>
                {access("settings")}
              </Section>
              <Section label="Link health" colSpan={colSpan}>
              {access("health")}
              <tr>
                <PlanSetting>Link Monitoring</PlanSetting>
                {rows.map((r, i) => (
                  cell(i, "health", <SelectCell key={r.id} value={r.link_monitoring_level} onChange={(v) => update(i, { link_monitoring_level: v })} options={LINK_MONITORING_OPTIONS} />)
                ))}
              </tr>
              {Object.entries({maximum:"Maximum monitored products",minutes:"Check interval (minutes)",manual:"Manual checks per day",email:"Email alerts (1 enabled, 0 disabled)",reminder:"Reminder interval (hours, 0 disables)",smart:"Smart Link Recovery (1 enables)",auto:"Allow automatic exact repair (1 enables)",discoveries:"Discoveries per day",api:"Discovery API calls per day",credits:"Credits per discovery"}).map(([key,label])=>
                <tr key={key}><PlanSetting>{label}</PlanSetting>{rows.map((r,i)=>cell(i,"health",<NumberCell key={r.id} value={r.link_rules?.[key]??null} onChange={value=>update(i,{link_rules:{...r.link_rules,[key]:value===null?null:Math.min(["email","smart","auto"].includes(key)?1:1000000,Math.max(0,Math.floor(value)))}})}/>))}</tr>)}
              </Section>
              <Section label="Support" colSpan={colSpan}>
              <tr>
                <PlanSetting>Support Level</PlanSetting>
                {rows.map((r, i) => (
                  <SelectCell key={r.id} value={r.support_level} onChange={(v) => update(i, { support_level: v })} options={SUPPORT_LEVEL_OPTIONS} />
                ))}
              </tr>
            </Section>
          </table>
        </div>
        <div className="flex items-center justify-between border-t border-slate-200 p-4 text-xs text-slate-400">
          <button onClick={handleReset} className="flex items-center gap-1 font-semibold text-slate-500 hover:text-slate-700">
            <span className="material-symbols-outlined text-sm">refresh</span> Reset All Rows
          </button>
          <span>{savedAt ? `Last updated: ${savedAt.toLocaleTimeString()}` : "Not saved yet"}</span>
        </div>
      </div>
    </fieldset>
  );
}
