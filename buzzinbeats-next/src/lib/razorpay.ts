import "server-only";
import crypto from "node:crypto";
import Razorpay from "razorpay";
import { credentials, sandbox, productKey } from "@/lib/payment-gateway";

function productSecret() {
  return sandbox ? process.env.STAGING_RAZORPAY_KEY_SECRET : process.env.RAZORPAY_KEY_SECRET;
}

export function productClient() {
  const key_id = productKey();
  const key_secret = productSecret();
  if (!key_id || !key_secret) throw Error("Product checkout unavailable");
  return new Razorpay({key_id,key_secret});
}

export async function razorpayClient() {
  const row = await credentials();
  if (!row?.connected || !row.key_id.startsWith(sandbox ? "rzp_test_" : "rzp_live_"))
    throw Error("Payment gateway unavailable");
  return new Razorpay({key_id:row.key_id,key_secret:row.key_secret});
}

/**
 * Mirrors Laravel PaymentController::verify() ->
 * $razorpay->utility->verifyPaymentSignature(). Razorpay's documented
 * algorithm: expected = HMAC_SHA256(order_id + "|" + payment_id, key_secret),
 * hex digest, compared to the signature the client returned after checkout.
 */
export async function verifyPaymentSignature(params: {
  orderId: string;
  paymentId: string;
  signature: string;
}, product = false) {
  const row = product ? null : await credentials();
  const secret = product ? productSecret() : row?.connected && row.key_id.startsWith(sandbox ? "rzp_test_" : "rzp_live_") ? row.key_secret : null;
  if (!secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(`${params.orderId}|${params.paymentId}`)
    .digest("hex");

  return timingSafeEqualHex(expected, params.signature);
}

/**
 * Mirrors Laravel PaymentController::webhook() HMAC check:
 * expected = HMAC_SHA256(raw_body, webhook_secret), hex digest.
 * `rawBody` MUST be the exact unparsed request body — recomputing the
 * signature from a re-serialized JSON object will not match.
 */
export async function verifyWebhookSignature(rawBody: string, signature: string) {
  const row = await credentials();
  const secret = row ? (row.connected && row.key_id.startsWith(sandbox ? "rzp_test_" : "rzp_live_") && row.webhook_secret)
    : (sandbox ? process.env.STAGING_RAZORPAY_WEBHOOK_SECRET : process.env.RAZORPAY_WEBHOOK_SECRET);
  if (!secret) return false;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(rawBody)
    .digest("hex");

  return timingSafeEqualHex(expected, signature);
}

function timingSafeEqualHex(a: string, b: string) {
  const bufA = Buffer.from(a, "hex");
  const bufB = Buffer.from(b, "hex");
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}
