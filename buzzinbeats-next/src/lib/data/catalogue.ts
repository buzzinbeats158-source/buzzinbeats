import "server-only";
import {createAdminClient} from "@/lib/supabase/admin";
import {getCurrentUser} from "./current-user";
import {requireFeature} from "./features";
import {publicStorageUrl} from "@/lib/storage";
import {requireStoreAccess} from "./modules";

export async function seller() {
  await requireStoreAccess();
  await requireFeature("digital");
  const user = await getCurrentUser();
  if (!user) throw Error("Sign in to manage your store.");
  return user;
}

export type Listing = {
  id:string; category:string|null; title:string; kind:string; details:string; delivery:string; duration:string | null;
  price_minor:number; list_minor:number | null; shipping_minor:number; stock:number|null;
  download_id:number|null; image:string|null;
};

export async function catalogue(owner:number, selection?: string[]): Promise<Listing[]> {
  if (selection && (!Array.isArray(selection) || !selection.length || selection.length>200 || selection.some(id=>typeof id!=="string" || !/^[0-9a-f-]{36}$/i.test(id)))) return [];
  const db = createAdminClient();
  let query = db.from("catalogue_items")
    .select("id,title,kind,category,details,delivery,duration,price_minor,list_minor,shipping_minor,stock,image_path,download_id,digital_products(id,title,price,cover_image_path,status,deleted_at,user_id)")
    .eq("user_id",owner).eq("archived",false).order("created_at",{ascending:false});
  if (selection) query=query.in("id",selection);
  const {data,error}=await query;
  if (error) throw Error("Could not load the catalogue.");
  const listings:Listing[]=[];
  const {data:holds,error:holdError}=await db.from("store_orders").select("item_id,quantity")
    .eq("user_id",owner).eq("state","reserved").gt("expires_at",new Date().toISOString());
  if(holdError)throw Error("Could not check availability.");
  for (const {digital_products, image_path, ...item} of data) {
    const file=Array.isArray(digital_products)?digital_products[0]:digital_products;
    if (item.kind==="download") {
      if (!file || file.user_id!==owner || file.deleted_at || file.status!=="active") continue;
      item.title=file.title;
      item.price_minor=Math.round(Number(file.price)*100);
    }
    if(item.stock!==null) item.stock=Math.max(0,item.stock-holds.filter(hold=>hold.item_id===item.id).reduce((count,hold)=>count+hold.quantity,0));
    listings.push({...item,image:publicStorageUrl(file?.cover_image_path ?? image_path)});
  }
  return selection ? listings.sort((a,b)=>selection.indexOf(a.id)-selection.indexOf(b.id)) : listings;
}
