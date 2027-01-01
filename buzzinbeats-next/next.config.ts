import type { NextConfig } from "next";

const staging =
  ["staging", "staging-brands-domains", "staging-affiliate-product-form"].includes(process.env.VERCEL_GIT_COMMIT_REF ?? "") ||
  process.env.BB_ENV === "staging";
const ref = process.env.STAGING_SUPABASE_REF || "";
const ready =
  /^[a-z]{20}$/.test(ref) &&
  ref !== "lxmgzvxjehovzbrmtluh" &&
  !!process.env.STAGING_SUPABASE_ANON_KEY;
const testKey = process.env.STAGING_RAZORPAY_KEY_ID || "";
const nextConfig: NextConfig = {
  ...(staging
    ? {
        // Only public values belong here. Do not inherit the production project's preview defaults.
        env: {
          NEXT_PUBLIC_BB_STAGING: "yes",
          NEXT_PUBLIC_SITE_URL: process.env.VERCEL
            ? "https://staging.buzzingbeats.com"
            : process.env.NEXT_PUBLIC_SITE_URL || "https://staging.buzzingbeats.com",
          NEXT_PUBLIC_SUPABASE_URL: ready
            ? `https://${ref}.supabase.co`
            : "http://127.0.0.1:54321",
          NEXT_PUBLIC_SUPABASE_ANON_KEY: ready
            ? process.env.STAGING_SUPABASE_ANON_KEY!
            : "locked",
          NEXT_PUBLIC_RAZORPAY_KEY_ID: testKey.startsWith("rzp_test_")
            ? testKey
            : "",
          NEXT_PUBLIC_R2_PUBLIC_URL: process.env.STAGING_R2_PUBLIC_URL || "",
          NEXT_PUBLIC_TURNSTILE_SITE_KEY: "",
          BROADCAST_ENABLED: "false",
          DOMAIN_ROUTING: ready && process.env.STAGING_DOMAIN_ROUTING === "on" ? "on" : "off",
        },
        async headers() {
          return [
            {
              source: "/:path*",
              headers: [
                {
                  key: "X-Robots-Tag",
                  value: "noindex, nofollow, noarchive, nosnippet",
                },
                { key: "Cache-Control", value: "private, no-store" },
              ],
            },
          ];
        },
      }
    : {}),
  experimental: {
    serverActions: {
      // Raw uploads (product/redirect-link/digital-product images, plus
      // digital-product files) go through Server Actions before resizing —
      // the framework default (1mb) is too small for an unedited photo.
      bodySizeLimit: "15mb",
    },
  },
};

export default nextConfig;
