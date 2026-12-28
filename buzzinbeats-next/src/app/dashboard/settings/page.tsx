import { customerFeatures } from "@/lib/data/features";

import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";


export default async function GeneralSettingsPage() {
  const flags = await customerFeatures();
  const user = await getCurrentUser();
  const supabase = await createClient();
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
