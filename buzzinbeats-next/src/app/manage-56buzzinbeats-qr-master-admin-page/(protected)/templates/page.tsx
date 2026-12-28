import { requireAdmin } from "@/lib/data/admin";
import { createAdminClient } from "@/lib/supabase/admin";
import { templateLibrary, libraryKey } from "@/lib/data/templates";
import { defaults } from "@/lib/templates";
import { TemplateDemo, TemplateThumbnail } from "@/components/TemplateDemo";
import { revalidatePath } from "next/cache";

async function save(form: FormData) {
  "use server";
  await requireAdmin();
  const items = defaults.map(({ id }) => {
    function field(name: string, max: number) {
      const value = String(form.get(id + name) ?? "").trim();
      if (value.length > max || (!value && name !== "thumbnail"))
        throw Error("Invalid " + name);
      return value;
    }
    const thumbnail = field("thumbnail", 1024);
    const order = Number(field("order", 5));
    if (
      (thumbnail && new URL(thumbnail).protocol !== "https:") ||
      !Number.isInteger(order) ||
      order < 0
    )
      throw Error("Invalid thumbnail or order");
    return {
      id,
      name: field("name", 60),
      description: field("description", 240),
      version: field("version", 24),
      thumbnail,
      order,
      enabled: form.has(id + "enabled"),
      pro: form.has(id + "pro"),
      primary: form.get("primary") === id,
    };
  });
  if (!items.some((x) => x.primary && x.enabled && !x.pro))
    throw Error("Choose an enabled Free template as default.");
  const { error } = await createAdminClient()
    .from("system_settings")
    .upsert(
      { key: libraryKey, value: JSON.stringify(items) },
      { onConflict: "key" },
    );
  if (error) throw Error("Template save failed");
  revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/templates");
}
export default async function Library() {
  await requireAdmin();
  const items = await templateLibrary();
  return (
    <form action={save} className="grid gap-5">
      <h1 className="text-2xl font-bold">Template Library</h1>
      <p>
        Choose an enabled Free template as default. Availability changes affect
        new selections only.
      </p>
      {items.map((x) => (
        <section
          key={x.id}
          className="grid gap-5 rounded-xl bg-white p-5 md:grid-cols-[230px_1fr]"
        >
          <TemplateThumbnail item={x} />
          <div className="grid gap-3">
            {(
              ["name", "description", "thumbnail", "version", "order"] as const
            ).map((k) => (
              <label key={k} className="grid gap-1 capitalize">
                {k}
                {k === "thumbnail" ? " (optional HTTPS URL)" : ""}
                <input
                  className="rounded border p-2 normal-case"
                  type={
                    k === "order"
                      ? "number"
                      : k === "thumbnail"
                        ? "url"
                        : "text"
                  }
                  name={x.id + k}
                  required={k !== "thumbnail"}
                  defaultValue={x[k]}
                />
              </label>
            ))}
            <div className="flex flex-wrap gap-5">
              <label>
                <input
                  type="radio"
                  name="primary"
                  value={x.id}
                  defaultChecked={x.primary}
                />{" "}
                Default
              </label>
              <label>
                <input
                  type="checkbox"
                  name={x.id + "enabled"}
                  defaultChecked={x.enabled}
                />{" "}
                Available
              </label>
              <label>
                <input
                  type="checkbox"
                  name={x.id + "pro"}
                  defaultChecked={x.pro}
                />{" "}
                Pro only
              </label>
            </div>
          </div>
          <details className="col-span-full">
            <summary className="cursor-pointer font-bold">
              Preview {x.name}
            </summary>
            <TemplateDemo id={x.id} />
          </details>
        </section>
      ))}
      <button className="sticky bottom-3 rounded-xl bg-slate-900 p-4 font-bold text-white">
        Save Template Library
      </button>
    </form>
  );
}
