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
test("private staging denies missing config, missing credentials and wrong password", () => {
  const env = {
    NEXT_PUBLIC_BB_STAGING: "yes",
    NEXT_PUBLIC_SUPABASE_URL: "https://test.supabase.co",
  };
  const { stagingGate } = load("src/lib/staging.ts", env);
  const request = (p) =>
    new Request("https://staging.buzzingbeats.com/dashboard", {
      headers: p
        ? {
            Authorization:
              "Basic " + Buffer.from("review:" + p).toString("base64"),
          }
        : {},
    });
  assert.equal(stagingGate(request()).status, 503);
  env.STAGING_ACCESS_PASSWORD = "x".repeat(32);
  env.STAGING_SUPABASE_SERVICE_ROLE_KEY = "test";
  assert.equal(stagingGate(request()).status, 401);
  assert.equal(stagingGate(request("y".repeat(32))).status, 401);
  assert.match(stagingGate(request()).headers.get("X-Robots-Tag"), /noindex/);
  assert.equal(stagingGate(request(env.STAGING_ACCESS_PASSWORD)), null);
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


test("feature deployment can use staging isolation before resolving branded routes", async () => {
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
    "@/lib/staging": { staging: true, stagingGate: () => new Response(null, { status: 401 }) },
    "@/lib/premium/routing": { creatorRoute: () => { resolved = true; } },
  });
  const response = await proxy({ nextUrl: { pathname: "/mobiles" } });
  assert.equal(response.status, 401);
  assert.equal(resolved, false);
});

test("free subdomain activation is scoped to the staging Supabase project", () => {
  const env = { NEXT_PUBLIC_BB_STAGING: "yes", NEXT_PUBLIC_SUPABASE_URL: "https://jlpmmjnnfkglnwyxikxf.supabase.co" };
  assert.equal(load("src/lib/staging.ts", env).stagingSubdomains, true);
  assert.equal(load("src/lib/staging.ts", { ...env, NEXT_PUBLIC_BB_STAGING: "" }).stagingSubdomains, false);
  assert.equal(load("src/lib/staging.ts", { ...env, NEXT_PUBLIC_SUPABASE_URL: "https://other.supabase.co" }).stagingSubdomains, false);
});
