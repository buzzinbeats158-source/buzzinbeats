import { account, activeHosts, valid, origin } from "@/lib/premium/service";
import { verify } from "@/lib/premium/verify";
import { createAdminClient } from "@/lib/supabase/admin";
import { getActiveRazorpayKeyId } from "@/lib/payment-gateway";
import { razorpayClient } from "@/lib/razorpay";
export async function GET() {
  if (process.env.DOMAIN_ROUTING !== "on") return Response.json([]);
  const ctx = await account();
  return Response.json(
    activeHosts(ctx).filter(domain => !domain.brand_id).map(({ host, preferred }) => ({ host, preferred })),
  );
}
export async function POST(req: Request) {
  if (
    req.headers.get("origin") !== origin ||
    !req.headers.get("content-type")?.startsWith("application/json")
  )
    return new Response(null, { status: 403 });
  const fail = (message = "This action is unavailable.") =>
    Response.json({ message }, { status: 409 });
  try {
    const { action, code, host = "", paymentId } = await req.json();
    const db = createAdminClient(),
      ctx = await account(),
      { uid, items, domains } = ctx;
    const item = items.find((i) => i.a.code === code);
    if (!item) return fail();
    const { a, r, pending, buy } = item;
    if (action === "confirm") {
      if (!/^pay_[a-zA-Z0-9]+$/.test(paymentId)) return fail();
      const payment = await (await razorpayClient()).payments.fetch(paymentId);
      const {data:owned} = await db.from("premium_orders").select("id")
        .match({user_id:uid,code,provider_order:payment.order_id}).maybeSingle();
      if (!owned || payment.status !== "captured") return fail();
      const {data:matched} = await db.rpc("premium_settle",{
        oid:payment.order_id,pid:payment.id,total:payment.amount,iso:payment.currency,outcome:"paid"
      }).throwOnError();
      return matched ? Response.json({ok:true}) : fail();
    }
    if (action === "buy") {
      if (!buy) return fail();
      const key = await getActiveRazorpayKeyId();
      if (!key) return fail();
      if (
        code === "short" &&
        (await verify({
          host: item.host,
          code,
          challenge: "",
          state: "",
          preferred: false,
          activated_at: null,
        })) !== "Connected"
      )
        return fail("Wildcard DNS or HTTPS is unavailable.");
      let order = pending;
      if (!order) {
        const base = Math.round(a.price * 100),
          tax = Math.round((base * a.tax) / 100);
        if (!["INR", "USD", "EUR", "GBP"].includes(a.currency))
          return fail("Unsupported checkout currency.");
        const { data, error } = await db
          .from("premium_orders")
          .insert({
            code,
            user_id: uid,
            item: a.name,
            amount: base + tax,
            tax_amount: tax,
            currency: a.currency,
            months: a.months,
          })
          .select()
          .single();
        if (error) return fail("Reload to resume your current checkout.");
        order = data;
        try {
          const created = await (
            await razorpayClient()
          ).orders.create({
            amount: order.amount,
            currency: order.currency,
            receipt: order.id,
            notes: { premium: order.id },
          });
          await db
            .from("premium_orders")
            .update({ provider_order: created.id })
            .eq("id", order.id)
            .throwOnError();
          order.provider_order = created.id;
        } catch {
          await db
            .from("premium_orders")
            .update({ status: "failed" })
            .eq("id", order.id)
            .is("provider_order", null);
          return fail("Checkout could not start.");
        }
      }
      if (
        order.amount !==
          Math.round(a.price * 100) +
            Math.round((Math.round(a.price * 100) * a.tax) / 100) ||
        order.currency !== a.currency ||
        order.months !== a.months
      )
        return fail("Checkout terms changed. Contact billing support.");
      if (!order.provider_order) return fail("Checkout is being prepared.");
      return Response.json({
        key,
        amount: order.amount,
        currency: order.currency,
        order_id: order.provider_order,
      });
    }
    const address =
      action === "connect" && code === "short"
        ? item.host
        : String(host).trim().toLowerCase();
    const domain = domains.find((d) => d.host === address && d.code === code);
    if (action === "connect") {
      if (code !== "short" || !/^[a-z0-9-]+[.]15bzz[.]com$/.test(address)) return fail("Use a 15bzz.com brand address.");
      const zone = items.find((i) => i.a.code === "short")?.a.zone;
      if (
        !item.available ||
        !r.usable ||
        !valid(address) ||
        !["short", "custom"].includes(code) ||
        (code === "custom" &&
          zone &&
          (address === zone || address.endsWith("." + zone)))
      )
        return fail("Check the hostname and your access.");
      if (
        code === "short" &&
        (await verify({
          host: address,
          code,
          challenge: "",
          state: "",
          preferred: false,
          activated_at: null,
        })) !== "Connected"
      )
        return fail("Wildcard DNS or HTTPS is unavailable.");
    } else if (action === "verify") {
      if (
        !item.available ||
        !domain ||
        domain.state === "Suspended" ||
        !r.usable ||
        !["custom", "short"].includes(code)
      )
        return fail();
      const state = await verify(domain);
      await db
        .from("creator_domains")
        .update({
          state,
          preferred: state === "Connected" && domain.preferred,
          activated_at:
            state === "Connected"
              ? domain.activated_at || new Date().toISOString()
              : null,
        })
        .eq("host", address)
        .eq("user_id", uid)
        .eq("state", domain.state)
        .eq("challenge", domain.challenge)
        .select()
        .single()
        .throwOnError();
      return Response.json({ state });
    } else if (
      action === "primary"
        ? !activeHosts(ctx).includes(domain!)
        : action !== "disconnect" && action !== "standard"
    )
      return fail();
    const { error } = await db.rpc("domain_change", {
      uid,
      action,
      address,
      kind: code,
    });
    if (error) return fail("Address reserved or account limit reached.");
    return Response.json({ ok: true });
  } catch {
    return fail("Unable to complete this request. Please retry.");
  }
}
