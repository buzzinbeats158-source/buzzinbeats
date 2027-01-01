"use server"
import {getBrandOwner} from "@/lib/data/brand-profiles"
import {annualPrice} from "@/components/DomainPrice"
import {createAdminClient} from "@/lib/supabase/admin"
import {getActiveRazorpayKeyId} from "@/lib/payment-gateway"
import {razorpayClient} from "@/lib/razorpay"
import {settleDomains} from "@/lib/domain-payment"

export async function start(input:string,quote:number){
 const user=await getBrandOwner()
 const key=await getActiveRazorpayKeyId()
 if(!key || !user) return "Checkout unavailable."
 if(typeof input!=="string" || input.length>1500) return "Invalid input."
 const names=input.trim().toLowerCase().split(/[\s,]+/)
 const price=await annualPrice()
 if(price!==quote || !Number.isSafeInteger(price) || price<1) return "Refresh to see current pricing."
 if(names.length>20 || new Set(names).size!==names.length || names.some(name=>!/^[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?$/.test(name)||["www","api","admin"].includes(name))) return "Enter up to 20 unique, valid names."
 const hosts=names.map(name=>name+".15bzz.com")
 const db=createAdminClient()
 const table="custom_domain_purchases"
 // Keep expired purchases and gateway-bound orders for reconciliation.
 await db.from(table).delete().in("hostname",hosts).eq("payment_status","pending").is("verified_at",null).is("capture_id",null).not("checkout_id","like","order_%").lt("expires_at",new Date().toISOString()).throwOnError()
 const amount=price*100*hosts.length
 const receipt=crypto.randomUUID()
 const {error}=await db.from(table).insert(hosts.map(hostname=>({
   hostname,user_id:user.id,currency:"INR",country_code:"IN",amount_minor:price*100,
   payment_provider:"razorpay",checkout_id:receipt,expires_at:new Date(Date.now()+1800000).toISOString()
 })))
 if(error) return "A name is unavailable. Unpaid reservations last 30 minutes."
 const order=await (await razorpayClient()).orders.create({amount,currency:"INR",receipt,notes:{domain_checkout:receipt}})
 const {data:bound}=await db.from(table).update({checkout_id:order.id})
   .eq("checkout_id",receipt).select("id").throwOnError()
 if(bound?.length!==hosts.length) throw Error("Reservation expired")
 return {key,amount,currency:"INR",order_id:order.id}
}

export async function confirmPayment(order:string,id:string){
 const user=await getBrandOwner()
 if(!user || !/^pay_[a-zA-Z0-9]+$/.test(id)) return false
 const payment=await (await razorpayClient()).payments.fetch(id)
 return payment.order_id===order && settleDomains(payment,user.id)
}
