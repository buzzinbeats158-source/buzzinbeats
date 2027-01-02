import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { revalidatePath } from "next/cache";
import { labels } from "@/lib/data/modules";

async function updateSettingsAction(formData: FormData) {
  "use server";
  await requireAdmin();
  const supabase = createAdminClient();

  const entries = [];
  if (formData.has("module_links_mode")) {
    for (const moduleName of ["links","store"]) {
      const key = "module_" + moduleName;
      const mode = String(formData.get(key+"_mode"));
      const ids = String(formData.get(key+"_testers") ?? "").split(/[\s,]+/).filter(Boolean);
      if (!Object.hasOwn(labels,mode) || ids.some(id => !/^[1-9]\d*$/.test(id))) {
        throw Error("Choose a valid mode and enter numeric user IDs.");
      }
      entries.push({key:key+"_mode",value:mode},{key:key+"_testers",value:[...new Set(ids)].join(",")});
    }
  } else {
    for (const key of ["amazon_access_key","amazon_secret_key","amazon_region","amazon_host"]) {
      entries.push({key,value:String(formData.get(key) || "") || null});
    }
  }
  const {error} = await supabase.from("system_settings").upsert(entries,{onConflict:"key"});
  if (error) throw Error("Could not save settings.");
  revalidatePath("/", "layout");
  revalidatePath("/dashboard");
  revalidatePath("/");
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/system-settings");
}

async function updateAdminNavigationAction(formData: FormData) {
  "use server";
  await requireAdmin();
  const allowed = new Set(["digital-products", "coupons", "system-update"]);
  const hidden = formData.getAll("hidden_item").map(String).filter((item) => allowed.has(item));
  const { error } = await createAdminClient().from("system_settings").upsert(
    { key: "admin_nav_hidden", value: JSON.stringify([...new Set(hidden)]) },
    { onConflict: "key" },
  );
  if (error) throw Error("Could not save administrator navigation settings.");
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page", "layout");
}

export default async function AdminSystemSettingsPage() {
  await requireAdmin();
  const supabase = createAdminClient();
  const { data: settings } = await supabase.from("system_settings").select("key, value");
  const map = Object.fromEntries((settings ?? []).map((s) => [s.key, s.value]));
  let hiddenItems: string[] = [];
  try {
    const value: unknown = JSON.parse(map.admin_nav_hidden ?? "[]");
    if (Array.isArray(value)) hiddenItems = value.filter((item): item is string => typeof item === "string");
  } catch {
    hiddenItems = [];
  }

  return (
    <div>
      <h1 className="mb-6 text-2xl font-bold text-slate-900">System Settings</h1>
      <form action={updateSettingsAction} className="max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-bold text-slate-800">Amazon PA-API Fallback Credentials</h2>
        <p className="mb-4 text-xs text-slate-500">
          Used only if AMAZON_ACCESS_KEY/AMAZON_SECRET_KEY environment variables aren&apos;t set.
        </p>
        <div className="flex flex-col gap-3">
          <input name="amazon_access_key" defaultValue={map.amazon_access_key ?? ""} placeholder="Access Key" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="amazon_secret_key" defaultValue={map.amazon_secret_key ?? ""} placeholder="Secret Key" type="password" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="amazon_region" defaultValue={map.amazon_region ?? "eu-west-1"} placeholder="Region" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
          <input name="amazon_host" defaultValue={map.amazon_host ?? "webservices.amazon.in"} placeholder="Host" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        </div>
        <button type="submit" className="mt-4 rounded-lg bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90">
          Save
        </button>
      </form>
      <form action={updateSettingsAction} className="mt-6 max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-4 text-lg font-bold text-slate-800">Module Availability</h2>
        <p>Enter approved user IDs separated by commas to grant preview access in every mode.</p>
        {(["links", "store"] as const).map(module => <label key={module} className="mb-4 flex flex-col gap-2 text-sm font-semibold capitalize text-slate-700">
          {module === "links" ? "Manage Your Links" : "My Store"}
          <select name={`module_${module}_mode`} defaultValue={map[`module_${module}_mode`] ?? (module === "links" ? "active" : "coming_soon")} className="rounded-lg border border-slate-300 px-3 py-2">
            {Object.entries(labels).map(([value,label]) => <option key={value} value={value}>{label}</option>)}
          </select>
          Approved user IDs
          <input className="rounded-lg border p-2" name={`module_${module}_testers`} defaultValue={map[`module_${module}_testers`] ?? ""}/>
        </label>)}
        <button type="submit" className="mt-2 rounded-lg bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90">Save module availability</button>
      </form>
      <form action={updateAdminNavigationAction} className="mt-6 max-w-xl rounded-2xl border border-slate-200 bg-white p-6 shadow-sm">
        <h2 className="mb-1 text-lg font-bold text-slate-800">Admin Navigation</h2>
        <p className="mb-4 text-sm text-slate-500">Hide optional links from the sidebar. This does not disable features, change customer access, or protect a route from direct access.</p>
        <div className="space-y-3">
          {[
            ["digital-products", "Digital Products"],
            ["coupons", "Coupons"],
            ["system-update", "System Update"],
          ].map(([key, label]) => <label key={key} className="flex items-center gap-3 text-sm font-medium text-slate-700">
            <input type="checkbox" name="hidden_item" value={key} defaultChecked={hiddenItems.includes(key)} className="h-4 w-4 rounded border-slate-300 accent-primary focus-visible:ring-2 focus-visible:ring-primary" />
            Hide {label} from navigation
          </label>)}
          <p className="pt-1 text-xs text-slate-500"><span className="font-semibold text-slate-700">Analytics</span> remains unavailable until an administration analytics workspace is implemented.</p>
        </div>
        <button type="submit" className="mt-5 rounded-lg bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">Save navigation</button>
      </form>
    </div>
  );
}
