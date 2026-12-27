import { moduleSettings, labels } from "@/lib/data/modules";
import { getCurrentUser } from "@/lib/data/current-user";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { canUseModule } from "@/lib/data/modules";

export default async function Modules() {
  const settings = await moduleSettings();
  const user = await getCurrentUser();
  return <section aria-label="Workspaces" className="mx-auto grid max-w-6xl gap-5 px-5 py-8 md:grid-cols-2">
    {(["links","store"] as const).map(key => {
      const {visible,allowed,mode} = settings[key];
      if (!visible) return null;
      async function enter() {
        "use server";
        const account = await getCurrentUser();
        if (!account) redirect("/login");
        if (!await canUseModule(key)) redirect("/dashboard");
        const db = await createClient();
        const {error} = await db.from("users").update({last_workspace:key}).eq("id",account.id).select("id").single();
        if (error) throw Error("Unable to switch workspace.");
        redirect("/dashboard?open=1");
      }
      return <article key={key} className="rounded-3xl border border-orange-100 bg-white p-7 shadow-sm">
        <h2 className="text-2xl font-black text-slate-900">{key==="links"?"Manage Your Links":"My Store"}</h2>
        <p className="my-4 leading-7 text-slate-600">{key==="links"
          ? "Create beautiful landing pages, organize affiliate and external links, showcase products and generate permanent QR codes. Update your content anytime without changing your previously shared links or QR codes."
          : "Create your own online store, sell physical and digital products, accept payments and manage customers, orders and deliveries."}</p>
        {mode!=="active" && <strong className="inline-block rounded-full bg-orange-100 px-4 py-2 text-primary">{labels[mode]}</strong>}
        {allowed && <form action={enter}><button className="mt-3 rounded-xl bg-primary px-5 py-3 font-bold text-white">{user?"Open workspace":"Get Started"}</button></form>}
      </article>
    })}
  </section>
}
