import { createClient } from "@/lib/supabase/server";
import { createStoreAction, deleteStoreAction } from "@/lib/data/stores";

export default async function ButtonBranding({ userId }: { userId: number }) {
  const supabase = await createClient();
  const { data: stores } = await supabase
    .from("user_stores")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });

  return (
    <section id="button-branding" aria-labelledby="button-branding-heading" className="mb-6 scroll-mt-4 rounded-3xl border border-slate-200 bg-white p-4 sm:p-8">
      <h2 id="button-branding-heading" className="mb-4 text-xl font-bold">Button branding</h2>

      <form
        action={createStoreAction}
        className="flex flex-col gap-3"
      >
        <input name="name" aria-label="Store name" placeholder="Store name (e.g. Amazon, My Shop)" required className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <input name="button_text" aria-label="Button text" placeholder="Button text (default: Buy Now)" className="rounded-lg border border-slate-300 px-3 py-2 text-sm" />
        <div className="flex flex-wrap gap-3">
          <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
            Button color
            <input name="button_color" type="color" defaultValue="#FF6600" className="h-8 w-12 rounded" />
          </label>
          <label className="flex items-center gap-2 text-xs font-bold text-slate-500">
            Text color
            <input name="text_color" type="color" defaultValue="#FFFFFF" className="h-8 w-12 rounded" />
          </label>
        </div>
        <button type="submit" className="mt-1 self-start rounded-lg bg-primary px-5 py-2 text-sm font-bold text-white hover:bg-primary/90">
          Add store
        </button>
      </form>

      <div className="mt-4 flex flex-col gap-3">
        {(stores ?? []).map((store) => (
          <div key={store.id} className="flex items-center justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-sm">
            <div className="flex min-w-0 flex-wrap items-center gap-3">
              <span
                style={{ backgroundColor: store.button_color, color: store.text_color }}
                className="rounded-lg px-4 py-2 text-xs font-bold"
              >
                {store.button_text || "Buy Now"}
              </span>
              <span className="font-bold text-slate-800 wrap-anywhere">{store.name}</span>
            </div>
            <form
              action={async () => {
                "use server";
                await deleteStoreAction(store.id);
              }}
            >
              <button type="submit" className="text-xs font-bold text-red-600 hover:underline">
                Delete
              </button>
            </form>
          </div>
        ))}
      </div>
    </section>
  );
}
