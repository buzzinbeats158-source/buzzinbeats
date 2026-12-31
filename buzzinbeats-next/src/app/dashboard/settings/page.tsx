import ButtonBranding from "./ButtonBranding";
import { customerFeatures } from "@/lib/data/features";

import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";


export default async function GeneralSettingsPage() {
  const flags = await customerFeatures();
  const user = await getCurrentUser();
  const supabase = await createClient();
  const {data:pref}=await supabase.from("link_preferences").select("*").eq("user_id",user!.id).maybeSingle()
  async function savePreferences(form:FormData){
   "use server";
   const owner=await getCurrentUser()
   if(!owner)throw Error("Sign in required")
   const {error}=await (await createClient()).from("link_preferences").upsert({user_id:owner.id,auto_exact:form.has("auto_exact"),alerts:form.has("alerts"),warnings:form.has("warnings"),recovery:form.has("recovery"),digest:form.get("digest")})
   if(error)throw Error("Could not save notifications")
  }
  const { data: deletedPages } = await supabase
    .from("pages")
    .select("id, title, deleted_at")
    .eq("user_id", user!.id)
    .not("deleted_at", "is", null)
    .order("deleted_at", { ascending: false });

  return (
    <div className="mx-auto max-w-5xl">
      <header className="mb-10 flex items-center gap-4">
        <div className="flex h-12 w-12 items-center justify-center rounded-xl bg-primary text-white shadow-lg shadow-primary/20">
          <span className="material-symbols-outlined">settings</span>
        </div>
        <div>
          <h1 className="text-3xl font-bold tracking-tight">General Settings</h1>
          <p className="text-slate-500">Manage your account preferences and page recovery options.</p>
        </div>
      </header>
      {flags.store && <ButtonBranding userId={user!.id} />}
      {flags.health&&<form action={savePreferences} className="mb-6 grid gap-3 rounded-3xl border border-slate-200 bg-white p-8">
      <h2 className="text-xl font-bold">Link Health Notifications</h2>
      <p>Delivery depends on your subscription.</p>
      <label><input type="checkbox" name="alerts" defaultChecked={pref?.alerts??true}/> Broken link email alerts</label>
      <label><input type="checkbox" name="warnings" defaultChecked={pref?.warnings}/> Persistent warning alerts</label>
      <label><input type="checkbox" name="recovery" defaultChecked={pref?.recovery}/> Recovery notifications</label>
      <label><input type="checkbox" name="auto_exact" defaultChecked={pref?.auto_exact}/> Automatically repair verified exact products and use my plan’s discovery credits</label>
      <label>Delivery <select name="digest" defaultValue={pref?.digest}><option value="immediate">Immediate</option><option value="daily">Daily digest</option><option value="weekly">Weekly digest</option></select></label>
      <button className="w-fit rounded-xl bg-primary px-4 py-2 text-white">Save preferences</button></form>}

      {flags.pages && deletedPages && deletedPages.length > 0 && (
        <section className="rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
          <h2 className="mb-4 text-xl font-bold">Deleted Pages</h2>
          <div className="flex flex-col gap-2">
            {deletedPages.map((p) => (
              <div key={p.id} className="flex items-center justify-between rounded-xl bg-slate-50 px-4 py-3 text-sm">
                <span className="font-bold text-slate-700">{p.title}</span>
                <span className="text-slate-400">
                  Deleted {p.deleted_at && new Date(p.deleted_at).toLocaleDateString()}
                </span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
