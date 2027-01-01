import "server-only";
import { createAdminClient } from "@/lib/supabase/admin";

export async function readSnapshot(db: ReturnType<typeof createAdminClient>, ownerId: number, pageId: number) {
  const results = await Promise.all(
    ["products", "redirect_links", "digital_products"].map(async (table, i) => {
      async function query(includeIcon: boolean) {
        let q = db
          .from(table)
          .select(
            [
              "id,title,description,image_path,show_price,starting_price,currency_symbol,action_text,store_platform,link,created_at",
              "id,title,description,image_path,button_text,open_in_new_tab,destination_url,created_at" + (includeIcon ? ",icon_name" : ""),
              "id,title,price,currency_code,description,cover_image_path,currency_symbol,delivery_note,created_at",
            ][i],
          )
          .eq("page_id", pageId)
          .eq("user_id", ownerId)
          .order("serial_number");
        if (i) q = q.is("deleted_at", null).eq("status", "active");
        return q;
      }
      const result = await query(i === 1);
      // Older installations predate the optional redirect icon column.
      if (i === 1 && result.error?.code === "42703" && result.error.message.includes("icon_name")) {
        return query(false);
      }
      return result;
    }),
  );
  if (results.some((r) => r.error)) throw Error("Could not read content");
  return results.map(
    (r) => (r.data ?? []) as unknown as { id: number }[],
  );
}

export async function freezeLegacyLinkPage(ownerId: number, pageId: number) {
  const db = createAdminClient();
  const { data } = await db.from("pages").select("content_layout,is_published")
    .eq("id", pageId).eq("user_id", ownerId).eq("workspace", "links").is("deleted_at", null).single();
  if (!data) throw Error("Could not read the published page.");
  if (!data.is_published || data.content_layout?.design || data.content_layout?.legacyRecords) return;
  const legacyRecords = await readSnapshot(db, ownerId, pageId);
  let write = db.from("pages").update({ content_layout: { ...data.content_layout, legacyRecords } })
    .eq("id", pageId).eq("user_id", ownerId).eq("is_published", true).is("deleted_at", null);
  write = data.content_layout === null
    ? write.is("content_layout", null)
    : write.eq("content_layout", JSON.stringify(data.content_layout));
  const { data: saved, error } = await write.select("id").maybeSingle();
  if (error || !saved) throw Error("The published page changed. Refresh before editing content.");
}
