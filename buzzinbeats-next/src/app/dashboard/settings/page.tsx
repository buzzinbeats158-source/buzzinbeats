import { createAdminClient } from "@/lib/supabase/admin";
import { amazonGuide } from "@/lib/amazon-guide";
import AmazonSettings from "./AmazonSettings";
import { customerFeatures } from "@/lib/data/features";

import { getCurrentUser } from "@/lib/data/current-user";
import { createClient } from "@/lib/supabase/server";


export default async function GeneralSettingsPage() {
  const flags = await customerFeatures();
  const user = await getCurrentUser();
  const supabase = await createClient();
  const { data: redirect } = flags.amazon
    ? await createAdminClient().from("redirect_page_settings").select("amazon_guide_url").order("id").limit(1).maybeSingle()
    : { data: null };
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

      {flags.layouts && <section className="mb-6 rounded-3xl border border-slate-200 bg-white p-8 shadow-sm">
        <div className="flex flex-col items-start justify-between gap-6 md:flex-row md:items-center">
          <div className="flex items-start gap-4">
            <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-primary/10 text-primary">
              <span className="material-symbols-outlined text-3xl">palette</span>
            </div>
            <div>
              <h3 className="mb-2 text-xl font-bold">Customise Landing Page</h3>
              <p className="text-sm leading-relaxed text-slate-500">Personalize your link-in-bio with premium design presets.</p>
            </div>
          </div>
          <a
            href="/dashboard/landing-layouts"
            className="inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl bg-primary px-6 py-3 text-sm font-bold text-white transition-all hover:scale-[1.02]"
          >
            <span className="material-symbols-outlined text-base">palette</span>
            Select Theme
          </a>
        </div>
      </section>}

      {flags.amazon && <AmazonSettings guide={amazonGuide(redirect?.amazon_guide_url)} />}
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
