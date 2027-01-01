import {createAdminClient} from "@/lib/supabase/admin"
import {requireAdmin} from "@/lib/data/admin"
import {revalidatePath} from "next/cache"

const key="domain_annual_inr"
export async function annualPrice(){
 const {data,error}=await createAdminClient().from("system_settings").select("value").eq("key",key).maybeSingle()
 if(error) throw error
 return Number(data?.value??999)
}
export default async function DomainPrice(){
 await requireAdmin()
 async function save(form:FormData){
 "use server"
 await requireAdmin()
 const value=String(form.get("price"))
 if(!/^[1-9]\d{0,6}$/.test(value)) throw Error("Invalid price")
 const {error}=await createAdminClient().from("system_settings").upsert({key,value},{onConflict:"key"})
 if(error) throw error
 revalidatePath("/profile/branding")
 revalidatePath("/manage-56buzzinbeats-qr-master-admin-page/subscription-settings")
 }
 return <form action={save} className="rounded-xl bg-white p-6 shadow-sm space-y-4">
 <h1 className="text-xl font-bold">Custom domains</h1>
 <p>One payment per 15bzz.com address for one year. All plans qualify. Activation requires confirmed payment.</p>
 <label>Annual price per domain (₹)<input className="ml-3 rounded-lg border p-2" type="number" required min="1" max="9999999" name="price" defaultValue={await annualPrice()}/></label>
 <button className="ml-4 rounded-lg bg-violet-700 text-white px-4 py-2">Save price</button>
 </form>
}
