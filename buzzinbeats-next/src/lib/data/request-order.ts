"use server";
import { canUseModule } from "@/lib/data/modules";
import {createAdminClient} from "@/lib/supabase/admin";
import {hasActiveSubscription,loadPageOwner} from "./public-page";
import {revalidatePath} from "next/cache";

export async function requestOrder(previous:string,form:FormData) {
 if (!await canUseModule("store")) return "Store unavailable";
 const value=(key:string)=>String(form.get(key)??"").trim();
 const page=Number(value("page"));
 const quantity=Number(value("quantity"));
 if(!Number.isSafeInteger(page)||!Number.isInteger(quantity)||quantity<1||quantity>100||!/^\S+@\S+\.\S+$/.test(value("email"))||!value("name")) return "Check your contact details and quantity.";
 if (value("email").length>254 || value("details").length>700 || value("name").length>120 ||
     ![value("key"),value("item")].every(id=>/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id))) return "Refresh the storefront and check your details.";
 const db=createAdminClient();
 const {data}=await db.from("pages").select("user_id").eq("id",page).eq("workspace","store").eq("is_published",true).eq("status","active").is("deleted_at",null).maybeSingle();
 const seller=data && await loadPageOwner(data.user_id);
 if (!seller || (!seller.bypass_subscription && !await hasActiveSubscription(seller.id))) return "This store is unavailable.";
 const {data:receipt,error}=await db.rpc("request_store_order",{
   p_page:page,p_item:value("item"),p_quantity:quantity,p_request:value("key"),
   p_name:value("name"),p_email:value("email"),p_details:value("details")
 });
 if(error) return "Request unavailable. Check availability and delivery details, then wait a minute before retrying.";
 revalidatePath("/dashboard/orders");
 return "Received · "+receipt;
}
