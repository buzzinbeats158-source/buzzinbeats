import DomainCheckout from "./DomainCheckout"
import {annualPrice} from "@/components/DomainPrice"
import {createAdminClient} from "@/lib/supabase/admin"
import {getCurrentUser} from "@/lib/data/current-user"
import {redirect} from "next/navigation"

const path="/profile/domains"
async function activate(form:FormData){
 "use server"
 const user=await getCurrentUser()
 if(!user) throw Error("Sign in required")
 const db=createAdminClient()

 if(form.has("slot")){
 const page=Number(form.get("page"))
 if(page){
 const {data}=await db.from("pages").select("id").eq("user_id",user.id).eq("id",page).is("deleted_at",null).maybeSingle()
 if(!data) redirect(path+"?domain=error")
 }
 const {data}=await db.from("custom_domain_purchases").update({page_id:page||null}).eq("user_id",user.id).eq("id",Number(form.get("slot"))).eq("payment_status","paid").not("verified_at","is",null).gt("expires_at",new Date().toISOString()).select("id").single()
 if(!data) redirect(path+"?domain=error")
 }
 redirect(path+"?domain=saved")
}

export default async function Domains({uid,message}:{uid:number,message?:string}){
 const db=createAdminClient()
 const [price,slots,pages]=await Promise.all([annualPrice(),db.from("custom_domain_purchases").select("id,hostname,page_id,expires_at").eq("user_id",uid).eq("payment_status","paid").not("verified_at","is",null).gt("expires_at",new Date().toISOString()),db.from("pages").select("id,title,is_published").eq("user_id",uid).is("deleted_at",null)])
 const button="rounded-lg bg-violet-700 px-4 py-2 font-semibold text-white"
 return <section className="mb-5 space-y-4 rounded-2xl border bg-white p-5 text-sm">
 <h2 className="text-lg font-bold">Custom domains · ₹{price} per domain / year</h2>
 <p>Available on every plan. Choose up to 20 names per order, separated by commas. Each gets a .15bzz.com address.</p>
 {message==="saved"?<p role="status">Saved successfully.</p>:message==="taken"?<p role="alert">A name is taken or repeated. Choose unique names.</p>:message==="error"?<p role="alert">Check the current price and names. Use letters, numbers and internal hyphens. Try again.</p>:null}
 {slots.error||pages.error?<p>Domain setup is unavailable.</p>:<>
 <DomainCheckout price={price}/>
 <a className="block text-violet-700 underline" href="/dashboard/pages">Build or publish in My Pages</a>
 {slots.data.map(slot=><form key={slot.id} action={activate} className="flex flex-wrap items-center gap-3 border-t pt-3">
 <input type="hidden" name="slot" value={slot.id}/>
 <div className="mr-auto"><a href={"https://"+slot.hostname} className="font-semibold">{slot.hostname}</a><p>Expires {slot.expires_at.slice(0,10)}</p></div>
 <select aria-label={slot.hostname} className="rounded-lg border p-2" name="page" defaultValue={slot.page_id??""}><option value="">Unassigned</option>{pages.data.map(page=><option key={page.id} value={page.id}>{page.title}{page.is_published?"":" (draft)"}</option>)}</select>
 <button className={button}>Save page</button></form>)}
 </>}
 </section>
}
