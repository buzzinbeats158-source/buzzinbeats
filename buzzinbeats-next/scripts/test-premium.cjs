const { PGlite } = require("@electric-sql/pglite");
const assert = require("node:assert/strict");
const { test } = require("node:test");
test("premium migration, billing, transitions and tenant isolation", async () => {
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create table users(id bigint primary key,username text);
create table pages(id bigint primary key);
create table subscriptions(id bigserial,user_id bigint,plan varchar,status varchar,started_at timestamp,expires_at timestamp);
insert into users values(1,'pat'),(2,'sam');`);
  await db.exec(
    require("fs").readFileSync(
      "supabase/migrations/20261229000000_premium.sql",
      "utf8",
    ),
  );
  const run = (sql) => db.exec(sql);
  const access = async () =>
    (await db.query("select * from premium_access(1) where code='custom'"))
      .rows[0];
  await run("set role authenticated");
  await assert.rejects(
    run("select * from premium_orders"),
    /permission denied/,
  );
  await assert.rejects(
    run("select * from premium_access(1)"),
    /permission denied/,
  );
  await run("reset role");
  assert.equal((await access()).usable, false);
  const order = (oid) =>
    "insert into premium_orders(user_id,code,amount,currency,tax_amount,months,item,provider_order) values(1,'custom',59900,'INR',0,12,'Domain','" +
    oid +
    "')";
  await assert.rejects(run(order("one")), /Checkout unavailable/);
  await run("update premium_addons set soon=false");
  await assert.rejects(
    run(order("one").replace("59900", "59000")),
    /Checkout unavailable/,
  );
  await run(order("short-order").replace("'custom',59900", "'short',29900"));
  await run("select premium_settle('short-order','p_short',29900,'INR','paid')");
  const short = await db.query("select * from premium_access(1) where code='short'");
  assert.equal(short.rows[0].plan, "free");
  assert.equal(short.rows[0].usable, true);
  await run("select domain_change(1,'connect','pat.short.test','short')");
  await assert.rejects(run("update users set username='new' where id=1"), /Disconnect/);
  await run("select domain_change(1,'disconnect','pat.short.test','short')");
  await run("insert into premium_grants values(2,'short',now()+interval '1 month')");
  await assert.rejects(run("select domain_change(2,'connect','pat.short.test','short')"), /Reserved/);
  await run(order("one"));
  await assert.rejects(run(order("two")), /duplicate/);
  await assert.rejects(
    run("select premium_settle('one','pid',1,'INR','paid')"),
    /mismatch/,
  );
  await run("select premium_settle('one','pid',59900,'INR','failed')");
  assert.equal((await access()).usable, false);
  const capture = "select premium_settle('one','pid',59900,'INR','paid')";
  await run(capture);
  const paid = await access();
  assert.equal(paid.usable, true);
  await run(capture);
  assert.deepEqual(await access(), paid);
  await run(
    "update premium_addons set included='{pro}' where code='custom'; insert into subscriptions(user_id,plan,status) values(1,'pro','active')",
  );
  assert.equal((await access()).included, true);
  await assert.rejects(run(order("overlap")), /Checkout unavailable/);
  await run("update subscriptions set plan='plus'");
  assert.equal((await access()).included, false);
  assert.equal((await access()).usable, true);
  await assert.rejects(
    run("select domain_change(1,'connect','bad/domain','custom')"),
    /check constraint/,
  );
  await run("select domain_change(1,'connect','brand.com','custom')");
  await assert.rejects(
    run("select domain_change(1,'primary','brand.com','custom')"),
    /Unavailable/,
  );
  await run(
    "update creator_domains set state='Connected' where code='custom';select domain_change(1,'primary','brand.com','custom')",
  );
  await run("select domain_change(2,'disconnect','brand.com','custom')");
  assert.equal(
    (await db.query("select preferred from creator_domains where code='custom'")).rows[0].preferred,
    true,
  );
  await run(
    "insert into premium_grants values(2,'custom',now()+interval '1 month')",
  );
  await assert.rejects(
    run("select domain_change(2,'connect','brand.com','custom')"),
    /Reserved/,
  );
  await run("update premium_orders set expires_at=now()-interval '1 day'");
  assert.equal((await access()).usable, false);
  await run("update premium_addons set grace=2");
  assert.equal((await access()).usable, true);
  await run(order("renew"));
  await run("select premium_settle('renew','pid2',59900,'INR','paid')");
  assert.ok((await access()).paid_until > new Date());
  await db.close();
});

test("host isolation, active pages, redirects and expiry fallback", async () => {
  const fs = require("node:fs"),
    vm = require("node:vm"),
    ts = require("typescript");
  const compile = (file, deps) => {
    const exports = {};
    vm.runInNewContext(
      ts.transpileModule(fs.readFileSync(file, "utf8"), {
        compilerOptions: {
          module: ts.ModuleKind.CommonJS,
          target: ts.ScriptTarget.ES2022,
        },
      }).outputText,
      {
        exports,
        require: (k) => deps[k],
        Headers,
        process: { env: { DOMAIN_ROUTING: "on" } },
      },
    );
    return exports;
  };
  let usable = true;
  const rows = {
    creator_domains: [
      { user_id: 1, code: "custom", state: "Connected", host: "brand.test" },
      { user_id: 1, code: "short", state: "Connected", host: "pat.short.test" },
    ],
    premium_addons: [
      { code: "custom", fallback: true },
      { code: "short", zone: "short.test", fallback: true },
    ],
    pages: ["first", "second", "private", "other"].map((slug, i) => ({
      id: i + 1,
      slug,
      public_username: "Old Name",
      public_origin: "https://main.test",
      user_id: i === 3 ? 2 : 1,
      status: "active",
      workspace: i === 1 ? "direct" : "links",
      is_published: i !== 2,
      deleted_at: null,
    })),
    redirect_links: [{ id: "10", page_id: 2, user_id: 1 }],
  };
  function from(t) {
    let results = rows[t];
    return {
      select() {
        return this;
      },
      order() {
        return this;
      },
      limit(n) {
        results = results.slice(0, n);
        return this;
      },
      in(k, v) {
        results = results.filter((x) => v.includes(x[k]));
        return this;
      },
      eq(k, v) {
        results = results.filter((x) => x[k] === v);
        return this;
      },
      is(k, v) {
        return this.eq(k, v);
      },
      single() {
        return { data: results[0] };
      },
      maybeSingle() {
        return this.single();
      },
      then(resolve) {
        resolve({ data: results });
      },
    };
  }
  const { creatorRoute } = compile("src/lib/premium/routing.ts", {
    "next/server": require("next/server"),
    "@/lib/supabase/admin": { createAdminClient: () => ({ from }) },
    "@/lib/public-page-url": compile("src/lib/public-page-url.ts", {}),
    "./service": {
      mainHosts: ["main.test"],
      origin: "https://main.test",
      ready: () => true,
      rights: async () =>
        ["custom", "short"].map((code) => ({ code, usable, capacity: 1 })),
    },
  });
  const open = (path, host = "brand.test", method = "GET") =>
    creatorRoute({
      headers: new Headers({ host }),
      method,
      nextUrl: {
        pathname: path,
        clone: () => new URL("https://" + host + path),
      },
    });
  assert.equal(await open("/dashboard", "main.test"), null);
  for (const host of ["brand.test", "pat.short.test"]) {
    for (const slug of ["first", "second"]) {
      const result = await open("/" + slug, host);
      assert.equal(
        result.headers.get("x-middleware-rewrite"),
        "https://" + host + "/api/creator-view/Old%20Name/" + slug,
      );
    }
    for (const path of [
      "/private",
      "/other",
      "/profile/branding",
      "/api/premium",
      "/login",
    ])
      assert.equal((await open(path, host)).status, 404);
  }
  assert.equal((await open("/first", "unknown.test")).status, 404);
  assert.equal((await open("/first", "brand.test", "POST")).status, 404);
  assert.equal(
    (await open("/redirect-link/track/10")).headers.get("location"),
    "https://main.test/redirect-link/track/10",
  );
  usable = false;
  assert.equal(
    (await open("/first")).headers.get("location"),
    "https://main.test/Old%20Name/first",
  );
  rows.creator_domains[0].state = "Suspended";
  assert.equal((await open("/first")).status, 404);
});
