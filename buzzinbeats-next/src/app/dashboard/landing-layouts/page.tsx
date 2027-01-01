import Link from "next/link";
import { revalidatePath } from "next/cache";
import { TemplateThumbnail } from "@/components/TemplateDemo";
import { getCurrentUser } from "@/lib/data/current-user";
import {
  activeSubscription,
  customerFeatures,
  requireFeature,
} from "@/lib/data/features";
import { startingTemplate } from "@/lib/data/templates";
import { selectable } from "@/lib/templates";
import { createAdminClient } from "@/lib/supabase/admin";

async function gallery() {
  await requireFeature("layouts");
  const user = await getCurrentUser();
  if (!user) throw Error("Not authenticated");
  const pro = (await activeSubscription(user.id))?.plan === "pro";
  return { user, pro, ...(await startingTemplate(user.id, pro)) };
}

async function choose(form: FormData) {
  "use server";
  const { user, pro, library } = await gallery();
  const item = library.find((entry) => entry.id === form.get("template"));
  if (!item || !selectable(item, pro)) throw Error("Template unavailable");
  const { error } = await createAdminClient()
    .from("system_settings")
    .upsert(
      {
        key: "user_page_template_" + user.id,
        value: item.id,
      },
      { onConflict: "key" },
    );
  if (error) throw Error("Could not save your default template");
  revalidatePath("/dashboard/landing-layouts");
}

export default async function Templates() {
  const { library, selected, pro } = await gallery();
  const flags = await customerFeatures();
  return (
    <div className="mx-auto max-w-7xl space-y-6 p-4 md:p-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-3xl font-bold">Templates</h1>
          <p className="mt-2 text-sm">
            Choose a starting design for new landing pages. You can change it
            later in the editor.
          </p>
        </div>
        {flags.create && (
          <Link
            href="/dashboard/pages/create"
            className="rounded-xl bg-primary px-5 py-3 font-bold text-white"
          >
            Create new page
          </Link>
        )}
      </div>
      <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-3 2xl:grid-cols-4">
        {library.map((item) => {
          const current = selected?.id === item.id;
          return (
            <form
              key={item.id}
              action={choose}
              className={`flex flex-col gap-3 rounded-2xl border bg-white p-4 text-slate-900 ${current ? "border-primary ring-2 ring-primary" : "border-slate-200"}`}
            >
              <div inert>
                <TemplateThumbnail item={item} />
              </div>
              <h2 className="text-lg font-bold">{item.name}</h2>
              <p className="grow text-sm text-slate-600">{item.description}</p>
              <div className="flex flex-wrap gap-2">
              <button
                name="template"
                value={item.id}
                disabled={current || !selectable(item, pro)}
                className="grow rounded-xl border border-primary px-2 py-2 font-semibold text-primary enabled:hover:bg-primary/10 disabled:border-slate-200 disabled:bg-slate-50"
              >
                {current
                  ? "✓ Default template"
                  : !item.enabled
                    ? "Unavailable"
                    : !selectable(item, pro)
                      ? "Pro only"
                      : "Set as default"}
              </button>
              <Link
                href={`/templates/${item.id}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={`Preview ${item.name} in a new tab`}
                className="rounded-xl border border-slate-300 px-3 py-2 font-semibold hover:bg-slate-50"
              >
                Preview
              </Link>
              </div>
            </form>
          );
        })}
      </div>
    </div>
  );
}
