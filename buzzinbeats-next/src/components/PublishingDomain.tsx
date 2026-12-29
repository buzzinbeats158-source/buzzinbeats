import { createAdminClient } from "@/lib/supabase/admin";
import { account, activeHosts } from "@/lib/premium/service";
import { revalidatePath } from "next/cache";

async function change(id: number, form: FormData) {
  "use server";
  const ctx = await account(),
    host = String(form.get("host") || "");
  if (
    host &&
    host !== "standard" &&
    !activeHosts(ctx).some((d) => d.host === host)
  )
    throw Error("Domain unavailable");
  const db = createAdminClient();
  await db
    .from("pages")
    .select("id")
    .eq("user_id", ctx.uid)
    .eq("id", id)
    .is("deleted_at", null)
    .single()
    .throwOnError();
  if (host)
    await db
      .from("page_domain_choices")
      .upsert({ page_id: id, host })
      .throwOnError();
  else
    await db
      .from("page_domain_choices")
      .delete()
      .eq("page_id", id)
      .throwOnError();
  revalidatePath("/dashboard/pages/" + id);
}
export async function publishingDomain(
  id: number,
  standard: string,
  slug: string,
) {
  if (process.env.DOMAIN_ROUTING !== "on")
    return { url: standard, selector: null };
  const hosts = activeHosts(await account());
  const { data } = await createAdminClient()
    .from("page_domain_choices")
    .select("host")
    .eq("page_id", id)
    .maybeSingle();
  const host = hosts.find((d) =>
    data ? d.host === data.host : d.preferred,
  )?.host;
  const url = host
    ? "https://" + host + "/" + encodeURIComponent(slug)
    : standard;
  return {
    url,
    selector:
      hosts.length || data ? (
        <form
          action={change.bind(null, id)}
          className="my-2 flex flex-wrap items-center gap-2 text-sm"
        >
          <label>
            Public address{" "}
            <select
              className="max-w-full rounded-lg border p-2"
              name="host"
              defaultValue={data?.host || ""}
            >
              <option value="">Follow primary address</option>
              <option value="standard">Standard domain</option>
              {data && data.host !== "standard" && !host && (
                <option disabled value={data.host}>
                  {data.host} · unavailable
                </option>
              )}
              {hosts.map((d) => (
                <option key={d.host}>{d.host}</option>
              ))}
            </select>
          </label>
          <button className="font-bold text-primary">Save address</button>
        </form>
      ) : null,
  };
}
