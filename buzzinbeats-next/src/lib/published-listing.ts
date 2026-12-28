import { canUseModule } from "@/lib/data/modules";
import { createAdminClient } from "@/lib/supabase/admin";

type Listing = { id:number; page_id:number|null; user_id:number };
type Snapshot = {id:number; link?:string; destination_url?:string; price?:string|number; currency_code?:string};

// Legacy pages keep live listings until the owner starts editing a draft.
export async function publishedListing(db: ReturnType<typeof createAdminClient>, item:Listing, type:0|1|2): Promise<Snapshot|null>{
  if(type===2 && !await canUseModule("store")) return null;
  if(!item.page_id)return type===2 ? null : item;
  const {data:page}=await db.from("pages").select("content_layout")
    .eq("id",item.page_id).eq("user_id",item.user_id).eq("is_published",true)
    .eq("status","active").is("deleted_at",null).maybeSingle();
  const layout=page?.content_layout;
  if(!page||layout?.hidden?.includes(type+"-"+item.id))return null;
  if(!layout?.design && !layout?.legacyRecords)return item;
  const records = layout.design ? layout.records : layout.legacyRecords;
  return records?.[type]?.find((row:Snapshot)=>String(row.id)===String(item.id))??null;
}
