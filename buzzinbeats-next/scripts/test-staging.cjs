const { test } = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const ts = require("typescript");
const vm = require("node:vm");
function load(file, env, deps = {}) {
  const exports = {};
  const compiled = ts.transpileModule(fs.readFileSync(file, "utf8"), {
    compilerOptions: {
      target: ts.ScriptTarget.ES2022,
      module: ts.ModuleKind.CommonJS,
    },
  });
  vm.runInNewContext(compiled.outputText, {
    exports,
    process: { env },
    Headers,
    Buffer,
    Response,
    require: (k) => deps[k] || (k === "node:crypto" ? require(k) : {}),
    fetch: () => {
      throw Error("Unexpected outbound message");
    },
  });
  return exports;
}
test("branch build isolates Supabase, disables live keys and does not publish secrets", () => {
  const env = {
    VERCEL_GIT_COMMIT_REF: "staging",
    STAGING_SUPABASE_REF: "lxmgzvxjehovzbrmtluh",
    STAGING_SUPABASE_ANON_KEY: "anon",
    STAGING_RAZORPAY_KEY_ID: "rzp_live_wrong",
    STAGING_SUPABASE_SERVICE_ROLE_KEY: "private",
  };
  const stage = load("next.config.ts", env).default;
  assert.equal(stage.env.NEXT_PUBLIC_SUPABASE_URL, "http://127.0.0.1:54321");
  assert.equal(stage.env.NEXT_PUBLIC_RAZORPAY_KEY_ID, "");
  assert.equal(stage.env.NEXT_PUBLIC_BB_STAGING, "yes");
  assert(!Object.values(stage.env).includes("private"));
  const valid = load("next.config.ts", {
    ...env,
    STAGING_SUPABASE_REF: "abcdefghijklmnopqrst",
    STAGING_RAZORPAY_KEY_ID: "rzp_test_example",
  }).default;
  assert.equal(valid.env.NEXT_PUBLIC_RAZORPAY_KEY_ID, "rzp_test_example");
  assert.equal(
    valid.env.NEXT_PUBLIC_SUPABASE_URL,
    "https://abcdefghijklmnopqrst.supabase.co",
  );
  assert.equal(
    load("next.config.ts", { VERCEL_GIT_COMMIT_REF: "main" }).default.env,
    undefined,
  );
});
test("mail and database-backed live payment settings cannot escape staging", async () => {
  const env = {
    NEXT_PUBLIC_BB_STAGING: "yes",
    BREVO_API_KEY: "never-used",
    NEXT_PUBLIC_RAZORPAY_KEY_ID: "rzp_test_demo",
  };
  const mail = load("src/lib/brevo.ts", env);
  await mail.sendOtpEmail("dummy@example.invalid", "123456");
  await mail.sendDeletionWarningEmail(
    "dummy@example.invalid",
    "dummy",
    new Date(),
  );
  await mail.sendPurchaseConfirmationEmail({});
  const gateway = load("src/lib/payment-gateway.ts", env, {
    "@/lib/supabase/admin": {
      createAdminClient: () => ({
        from: () => ({
          select: () => ({
            in: () => ({
              data: [{ key: "razorpay_key_id", value: "rzp_live_from_db" }],
            }),
          }),
        }),
      }),
    },
  });
  assert.equal((await gateway.getGatewayConfig()).keyId, "rzp_test_demo");
});


test("feature deployment resolves branded routes without a staging password gate", async () => {
  const stage = load("next.config.ts", {
    VERCEL_GIT_COMMIT_REF: "feature/brands-and-domains", BB_ENV: "staging",
    STAGING_SUPABASE_REF: "abcdefghijklmnopqrst",
    STAGING_RAZORPAY_KEY_ID: "rzp_live_wrong",
    STAGING_DOMAIN_ROUTING: "on",
    STAGING_SUPABASE_ANON_KEY: "fixture-publishable-key",
  }).default;
  assert.equal(stage.env.NEXT_PUBLIC_BB_STAGING, "yes");
  assert.equal(stage.env.NEXT_PUBLIC_RAZORPAY_KEY_ID, "");
  assert.equal(stage.env.DOMAIN_ROUTING, "on");
  let resolved = false;
  const { proxy } = load("src/proxy.ts", {}, {
    "@/lib/staging": { staging: true, stagingSubdomains: false },
    "@/lib/premium/routing": { creatorRoute: () => { resolved = true; return null; } },
    "@/lib/features": { routeFeature: () => null, visible: () => true },
    "@/lib/data/features": { customerFeatures: async () => ({}) },
    "@/lib/links-products": { linksProductsPath: "/links-products" },
    "next/server": { NextResponse: { next: () => new Response(null, { status: 200 }) } },
    "@/lib/supabase/proxy": { updateSession: async () => new Response(null, { status: 200 }) },
  });
  const response = await proxy({ headers: new Headers(), nextUrl: { pathname: "/mobiles" } });
  assert.equal(response.status, 200);
  assert.equal(resolved, true);
});

test("free subdomain activation is scoped to the staging Supabase project", () => {
  const env = { NEXT_PUBLIC_BB_STAGING: "yes", NEXT_PUBLIC_SUPABASE_URL: "https://jlpmmjnnfkglnwyxikxf.supabase.co" };
  assert.equal(load("src/lib/staging.ts", env).stagingSubdomains, true);
  assert.equal(load("src/lib/staging.ts", { ...env, NEXT_PUBLIC_BB_STAGING: "" }).stagingSubdomains, false);
  assert.equal(load("src/lib/staging.ts", { ...env, NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" }).stagingSubdomains, false);
});

test("paid page links always use 15bzz.com", () => {
  for (const env of [{}, { NEXT_PUBLIC_SITE_URL: "http://localhost:3010" }, { NEXT_PUBLIC_SITE_URL: "https://staging.buzzingbeats.com" }]) {
    const urls = load("src/lib/public-page-url.ts", env);
    assert.equal(urls.paidSubdomainUrl("vivo", "testing-3"), "https://vivo.15bzz.com/testing-3");
    assert.throws(() => urls.paidSubdomainUrl("outside.example", "testing-3"));
  }
});

test("production forwards branded paths to the creator resolver", async () => {
  const { proxy } = load("src/proxy.ts", {}, {
    "@/lib/staging": { staging: false },
    "@/lib/premium/routing": { creatorRoute: request => request.nextUrl.pathname },
  });
  const request = { headers: new Headers({ host: "vivo.15bzz.com" }), nextUrl: { pathname: "/testing-3" } };
  assert.equal(await proxy(request), "/testing-3");
});
