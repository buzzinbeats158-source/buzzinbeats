import { getCurrentUser } from "@/lib/data/current-user";
import { updateLandingLayoutAction } from "@/lib/data/profile";

import { LAYOUTS } from "@/lib/landing-layouts";

export default async function LandingLayoutsPage() {
  const user = await getCurrentUser();
  // Matches DashboardController::landingLayouts() fallback — an unrecognized
  // stored value (e.g. a legacy "card_deck") displays as classic_grid
  // selected, without overwriting the actual stored value.
  const selected = LAYOUTS.some((l) => l.key === user!.landing_layout) ? user!.landing_layout : "classic_grid";

  return (
    <div className="mx-auto max-w-5xl">
      <h1 className="mb-2 text-3xl font-extrabold tracking-tight text-slate-900">Landing Page Layout</h1>
      <p className="mb-8 text-slate-500">Choose how your public page displays your content.</p>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {LAYOUTS.map((layout) => {
          const active = selected === layout.key;
          return (
            <form
              key={layout.key}
              action={async () => {
                "use server";
                await updateLandingLayoutAction(layout.key);
              }}
            >
              <button
                type="submit"
                className={`flex w-full flex-col items-start gap-2 rounded-2xl border-2 p-6 text-left transition-all ${
                  active ? "border-primary bg-primary/5" : "border-slate-200 bg-white hover:border-primary/30"
                }`}
              >
                <div className="flex w-full items-center gap-3">
                  <span className={`material-symbols-outlined text-2xl ${active ? "text-primary" : "text-slate-400"}`}>
                    {layout.icon}
                  </span>
                  <span className={`text-sm font-bold ${active ? "text-primary" : "text-slate-700"}`}>{layout.label}</span>
                  {active && (
                    <span className="ml-auto text-[10px] font-black uppercase tracking-widest text-primary">Active</span>
                  )}
                </div>
                <p className="text-xs text-slate-500">{layout.description}</p>
              </button>
            </form>
          );
        })}
      </div>
    </div>
  );
}
