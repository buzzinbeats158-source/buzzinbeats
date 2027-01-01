import { createAdminClient } from "@/lib/supabase/admin";
import { requireAdmin } from "@/lib/data/admin";
import { revalidatePath } from "next/cache";

async function save(form: FormData) {
  "use server";
  await requireAdmin();
  const value = Number(form.get("pages"));
  if (!Number.isSafeInteger(value) || value < 0)
    throw Error("Enter a nonnegative limit");
  await createAdminClient()
    .from("system_settings")
    .upsert(
      { key: "free_page_limit", value: String(value) },
      { onConflict: "key" },
    )
    .throwOnError();
  revalidatePath("/", "layout");
}
export default async function FreePlan() {
  await requireAdmin();
  const { data } = await createAdminClient()
    .from("system_settings")
    .select("value")
    .eq("key", "free_page_limit")
    .maybeSingle();
  return (
    <form
      action={save}
      className="my-4 flex flex-wrap items-center gap-3 rounded-2xl border bg-white p-4 text-sm"
    >
      <label className="font-bold">
        Free · active pages{" "}
        <input
          required
          type="number"
          min={0}
          name="pages"
          className="w-20 rounded border p-2"
          defaultValue={data?.value ?? 0}
        />
      </label>
      <button className="font-bold text-primary">Save free limit</button>
      <p>
        Accounts without a subscription inherit Starter workspace limits. Set
        zero to disable free publishing.
      </p>
    </form>
  );
}
