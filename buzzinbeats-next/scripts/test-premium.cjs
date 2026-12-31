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
      "supabase/migrations/20261229000100_premium.sql",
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
    brand_urls: [{ name: "my-brand", user_id: 1, page_id: 1, disconnected_at: null, expires_at: "2099-01-01" }],
    brand_domain_paths: [
      { domain_name: "my-brand", path: "", page_id: 1 },
      { domain_name: "my-brand", path: "first", page_id: 1 },
      { domain_name: "my-brand", path: "second", page_id: 2 },
      { domain_name: "my-brand", path: "other", page_id: 4 },
    ],
    brand_domain_homepages: [],
    creator_domain_paths: [],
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
      gt(k, v) { results = results.filter(x => x[k] > v); return this; },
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
    "@/lib/supabase/admin": {
      createAdminClient: () => ({
        from,
        rpc(name, { label, branded_path }) {
          assert.equal(name, "resolve_paid_brand_path");
          const domain = rows.brand_urls.find(row => row.name === label && row.expires_at > new Date().toISOString());
          const path = rows.brand_domain_paths.find(row => row.domain_name === label && row.path === branded_path);
          const page = domain && path && rows.pages.find(row => row.id === path.page_id && row.user_id === domain.user_id);
          return { maybeSingle: () => ({ data: page }) };
        },
      }),
    },
    "@/lib/public-page-url": compile("src/lib/public-page-url.ts", {}),
    "@/lib/data/brand-profiles": { brandedSubdomainsEnabled: () => true },
    "./public-destination": {
      canRoutePage: async () => true,
      eligiblePremiumHost: async () => usable,
      directDestination: async () => "https://external.test/destination",
    },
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
    for (const slug of ["first"]) {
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
  for (const path of ["/", "/first"]) {
    const result = await open(path, "my-brand.15bzz.com");
    assert.match(result.headers.get("x-middleware-rewrite"), /\/api\/creator-view\/Old%20Name\/first$/);
  }
  assert.equal((await open("/second", "my-brand.15bzz.com")).headers.get("location"),
    "https://external.test/destination");
  assert.equal((await open("/other", "my-brand.15bzz.com")).status, 404);
  rows.brand_urls[0].expires_at = "2001-01-01";
  assert.equal((await open("/first", "my-brand.15bzz.com")).status, 404);
  assert.equal((await open("/first", "unknown.test")).status, 404);
  assert.equal((await open("/first", "brand.test", "POST")).status, 404);
  assert.equal(
    (await open("/redirect-link/track/10")).headers.get("x-middleware-next"),
    "1",
  );
  usable = false;
  assert.equal(
    (await open("/first")).headers.get("location"),
    "https://main.test/Old%20Name/first",
  );
  rows.creator_domains[0].state = "Suspended";
  assert.equal((await open("/first")).status, 404);
});

test("brand migration preserves root addresses and rejects partial or cross-owner assignments", async () => {
  const fs = require("node:fs");
  const db = new PGlite();
  try {
    await db.exec(`
      create role anon; create role authenticated; create role service_role bypassrls;
      create table users (
        id bigint primary key, auth_user_id uuid, name text, email text, password text, is_blocked boolean, public_branding_enabled boolean, services_text text,
        brand_settings jsonb, business_title text, category text, bio text, banner_path text,
        logo_enabled boolean, header_branding_enabled boolean, logo_path text, profile_photo_path text, contact_email text,
        contact_phone_code text, contact_phone text, contact_whatsapp text
      );
      create table pages (
        id bigint generated by default as identity (start with 100) primary key,
        user_id bigint references users, workspace text, status text default 'active',
        title text, views bigint default 0, qr_color text,
        slug text, public_username text, public_origin text, is_published boolean,
        deleted_at timestamptz, content_layout jsonb
      );
      create table user_social_media (
        id bigint, user_id bigint, platform text, label text, url text, icon text,
        is_enabled boolean, sort_order integer
      );
      create table user_landing_sections(user_id bigint,section_key text,is_enabled boolean);
      create table subscriptions(id bigint, user_id bigint, plan text, status text, started_at date, expires_at date);
      create table creator_domains(host text primary key, user_id bigint, state text, code text, activated_at timestamptz);
      create function premium_access(bigint) returns table(code text, usable boolean, capacity integer)
        language sql as $$select 'custom'::text, true, 10$$;
      create table page_domain_choices(page_id bigint primary key, host text);
      create function current_app_user_id() returns bigint language sql as $$
        select id from public.users where auth_user_id = nullif(current_setting('request.jwt.claim.sub',true),'')::uuid
      $$;
      create function create_page(p_user_id bigint,p_title text,p_slug text,p_description text) returns pages
        language plpgsql as $$
      declare created public.pages;
      begin
        if p_user_id is distinct from public.current_app_user_id() then
          raise exception 'create_page: not authorized for user %',p_user_id;
        end if;
        insert into public.pages(user_id,title,slug,workspace,is_published)
          values(p_user_id,p_title,p_slug,'links',false) returning * into created;
        return created;
      end $$;
      create function create_workspace_page(text,text,text,text,text,boolean) returns pages
        language sql as 'select * from public.create_page(public.current_app_user_id(),$1,$2,$3)';
      create table page_addresses(public_username text,slug text,primary key(public_username,slug));
      create function reserve_page_address() returns trigger language plpgsql as $$
      begin
        insert into public.page_addresses values(new.public_username,new.slug);
        return new;
      end $$;
      insert into users(id,name,public_branding_enabled,brand_settings) values
        (1,'Existing brand',true,'{}'), (2,'Other account',false,null);
      update users set auth_user_id=gen_random_uuid();
      insert into pages(id,user_id,workspace,status,slug,public_username,public_origin,is_published)
      values (1,1,'links','active','first','owner','https://main.test',true),
             (2,1,'direct','active','second','owner','https://main.test',true),
             (3,2,'links','active','first','other','https://main.test',true),
             (4,1,'links','active','first','historical','https://main.test',true),
             (5,1,'links','active','fifth','owner','https://main.test',true);
    `);
    for (const file of ["20261230000100_brand_urls", "20261230000200_brand_terms"]) {
      await db.exec(fs.readFileSync("supabase/migrations/" + file + ".sql", "utf8"));
    }
    await db.exec(`
      insert into brand_urls values ('legacy',1,1,now()+interval '1 year');
      insert into brand_orders(order_id,user_id,years,quantity,paise,payment_id)
        values ('paid',1,3,2,100,'payment'), ('unpaid',1,3,1,200,null);
    `);
    // Use the installed address-trigger bodies and the staging reservation
    // behavior without changing the existing fixture addresses.
    const initialAddresses = fs.readFileSync("supabase/migrations/0007_permanent_page_urls.sql", "utf8");
    await db.exec(initialAddresses.slice(initialAddresses.indexOf("create function public.lock_page_public_address"), initialAddresses.indexOf("comment on column")));
    const origins = fs.readFileSync("supabase/migrations/20261229000000_permanent_page_origins.sql", "utf8");
    await db.exec(origins.slice(origins.indexOf("create function"), origins.indexOf("alter table")) +
      origins.slice(origins.indexOf("create function public.lock_page_origin")));
    await db.exec(fs.readFileSync("supabase/migrations/20261228060000_url_safe_page_usernames.sql", "utf8"));
    await db.exec(`
      insert into page_addresses select public_username,slug from pages;
      create trigger reserve_page_address after insert on pages for each row execute function reserve_page_address();
    `);
    const migration = fs.readFileSync("supabase/migrations/20261230165701_brands_and_domains.sql", "utf8");
    await db.exec(migration);
    await db.exec(migration);
    for (const name of ["brand_terms", "permanent_page_urls", "page_publication"]) {
      await db.exec(fs.readFileSync("supabase/tests/" + name + ".sql", "utf8"));
    }
    assert.equal((await db.query("select id from resolve_paid_brand_path('legacy','')")).rows[0].id, 1);
    const brand = (await db.query("select id from brand_profiles where user_id=1")).rows[0].id;
    await assert.rejects(db.query("select activate_brand_domain(1,'unpaid','unpaid',null,'New')"), /No paid credit/);
    assert.equal((await db.query("select count(*)::int as brands from brand_profiles")).rows[0].brands, 1);
    await db.query("select activate_brand_domain(1,'paid','new-domain',$1,null)", [brand]);
    await assert.rejects(db.query("select activate_brand_domain(1,'paid','new-domain',null,'Duplicate')"), /duplicate/);
    assert.equal((await db.query("select used from brand_orders where order_id='paid'")).rows[0].used, 1);
    await db.query("select activate_brand_domain(1,'paid','second-domain',null,'New brand')");
    assert.equal((await db.query("select count(*)::int as brands from brand_profiles where user_id=1")).rows[0].brands, 2);
    await db.query("select assign_brand_pages(1,array[1,2]::bigint[],$1,'new-domain')", [brand]);
    assert.equal((await db.query("select count(*)::int as pages from brand_page_addresses where domain_name='new-domain'")).rows[0].pages, 2);
    assert.equal((await db.query("select id from resolve_paid_brand_path('new-domain','second')")).rows[0].id, 2);
    await db.exec("begin; update brand_urls set expires_at=now()-interval '1 second' where name='new-domain'");
    assert.equal((await db.query("select id from resolve_paid_brand_path('new-domain','second')")).rows.length, 0);
    await db.exec("rollback");
    await assert.rejects(db.query("select assign_brand_pages(1,array[5,4]::bigint[],$1,'new-domain')", [brand]), /reserved/);
    assert.equal((await db.query("select count(*)::int as pages from brand_page_addresses where page_id in (4,5)")).rows[0].pages, 0);
    await assert.rejects(db.query("select assign_brand_pages(1,array[3]::bigint[],$1,'new-domain')", [brand]), /unavailable/);
    await db.query("select assign_brand_pages(1,array[4]::bigint[],$1,'new-domain',false,'alternate')", [brand]);
    assert.equal((await db.query("select slug from pages where id=4")).rows[0].slug, "first");
    await db.query("select assign_brand_pages(1,array[2]::bigint[],$1,null,true)", [brand]);
    await db.exec("insert into creator_domains(host,user_id,state,code) values ('premium.test',1,'Connected','custom')");
    await db.query("select manage_creator_brand(1,'premium.test','transfer',$1,null)", [brand]);
    await db.query("select manage_creator_brand(1,'premium.test','primary',null,null)");
    assert.equal((await db.query("select host from page_domain_choices where page_id=2")).rows[0].host, "premium.test");
    assert.equal((await db.query("select page_id from brand_domain_paths where domain_name='new-domain' and path='second'")).rows[0].page_id, 2);
    await db.query("select manage_brand_domain(1,'new-domain','primary',null,null)");
    assert.equal((await db.query("select host from page_domain_choices where page_id=2")).rows[0].host, "standard");
    assert.equal((await db.query("select page_id from creator_domain_paths where host='premium.test' and path='second'")).rows[0].page_id, 2);

    await db.query(`insert into brand_orders (order_id,user_id,years,quantity,paise,activation)
      values ('named',1,1,1,300,jsonb_build_object('label','named-checkout','brandId',$1::uuid,'brandName',''))`, [brand]);
    assert.equal((await db.query("select complete_brand_order(1,'named') as result")).rows[0].result, false);
    await db.exec("update brand_orders set payment_id='named-payment' where order_id='named'");
    const completions = await Promise.all([
      db.query("select complete_brand_order(1,'named') as result"),
      db.query("select complete_brand_order(1,'named') as result"),
    ]);
    assert(completions.every(result => result.rows[0].result));
    assert.equal((await db.query("select used from brand_orders where order_id='named'")).rows[0].used, 1);

    await assert.rejects(db.query(`select create_branded_workspace_page(
      1,20,'Conflicting draft','alternate',null,'links','',false,$1,'new-domain',false)`, [brand]), /reserved/);
    assert.equal((await db.query("select count(*)::int as pages from pages where title='Conflicting draft'")).rows[0].pages, 0);
    const draft = (await db.query(`select * from create_branded_workspace_page(
      1,20,'Assigned draft','new-draft',null,'links','',false,$1,'new-domain',false)`, [brand])).rows[0];
    assert.equal(draft.brand_id, brand);
    assert.equal(draft.is_published, false);

    await db.exec("insert into brand_plan_limits (plan,max_brands,max_paid_domains,max_pages_per_domain) values ('free',2,5,1)");
    await assert.rejects(db.query("insert into brand_profiles(user_id,branding) values (1,'{}')"), /Brand limit/);
    await assert.rejects(db.query("select assign_brand_pages(1,array[5]::bigint[],$1,'new-domain')", [brand]), /Pages per domain/);
    assert.equal((await db.query("select count(*)::int as existing from brand_page_addresses where domain_name='new-domain'")).rows[0].existing, 4);

    await db.exec(fs.readFileSync("supabase/migrations/20261230180000_staging_test_subdomains.sql", "utf8"));
    // Upgrade a populated database. Old duplicates must remain independently editable.
    await db.exec("update brand_plan_limits set max_brands=5 where plan='free'");
    await db.exec("insert into brand_profiles(user_id,branding) values(1,jsonb_build_object('name',' NEW BRAND '))");
    await db.exec(fs.readFileSync("supabase/migrations/20261231000000_brand_management.sql","utf8"));
    await assert.rejects(db.query("insert into brand_profiles(user_id,branding) values (1,jsonb_build_object('name','new BRAND'))"), /already exists/);
    await db.exec("update brand_profiles set branding=jsonb_build_object('name','Distinct') where branding->>'name'=' NEW BRAND '");
    await assert.rejects(db.query("select manage_identity(1,'assign',ids=>array[1,3]::bigint[])"),/Selection changed/);
    assert.equal((await db.query("select brand_id from pages where id=1")).rows[0].brand_id,brand);
    await db.exec("update pages set follows_brand_primary=true where id=1");
    await db.query("select manage_creator_brand(1,'premium.test','primary',null,null)");
    await db.query("select manage_identity(1,'assign',ids=>array[1]::bigint[])");
    assert.equal((await db.query("select domain_name from brand_page_addresses where page_id=1")).rows[0].domain_name,"new-domain");
    await db.exec("begin");
    await db.query("select manage_identity(1,'archive',$1)",[brand]);
    assert.equal((await db.query("select id from resolve_paid_brand_path('new-domain','second')")).rows[0].id,2);
    assert.equal((await db.query("select brand_id from brand_urls where name='new-domain'")).rows[0].brand_id,null);
    await db.exec("rollback");
    await db.exec(fs.readFileSync("supabase/migrations/20261231010000_brand_order_recovery.sql", "utf8"));
    await db.exec("update brand_plan_limits set max_paid_domains=10 where plan='free'");
    const reserve = (owner, receipt, label, renewal = false) => db.query(
      "select reserve_brand_checkout($1,$2,1,12000,$3) as reserved",
      [owner, receipt, { label, renewal, brandId: null, brandName: "" }],
    );
    assert.equal((await reserve(1, "brand_test", "new-checkout")).rows[0].reserved, true);
    assert.equal((await reserve(2, "brand_other", "new-checkout")).rows[0].reserved, false);
    await db.exec("update brand_orders set payment_id='pay_test' where order_id='brand_test'");
    assert.equal((await db.query("select complete_brand_order(2,'brand_test') as activated")).rows[0].activated, false);
    for (let attempt = 0; attempt < 2; attempt++)
      assert.equal((await db.query("select complete_brand_order(1,'brand_test') as activated")).rows[0].activated, true);
    assert.equal((await db.query("select used from brand_orders where order_id='brand_test'")).rows[0].used, 1);
    await db.exec("select manage_brand_domain(1,'new-checkout','disconnect',null,null)");
    await db.exec("select manage_brand_domain(1,'new-checkout','reconnect',null,null)");
    await db.exec("update brand_urls set expires_at='2096-02-29 12:00:00Z' where name='new-checkout'");
    assert.equal((await reserve(1, "brand_renewal", "new-checkout", true)).rows[0].reserved, true);
    await db.exec("update brand_orders set payment_id='pay_renewal' where order_id='brand_renewal'");
    await db.exec("select complete_brand_order(1,'brand_renewal'); select complete_brand_order(1,'brand_renewal');");
    assert.equal((await db.query("select expires_at from brand_urls where name='new-checkout'")).rows[0].expires_at.toISOString(), "2097-02-28T12:00:00.000Z");
    assert.equal((await reserve(1, "brand_refund", "refund-test")).rows[0].reserved, true);
    await db.exec("update brand_orders set payment_id='pay_refund',refunded_at=now() where order_id='brand_refund'");
    assert.equal((await db.query("select complete_brand_order(1,'brand_refund') as activated")).rows[0].activated, false);
    await assert.rejects(db.query("select activate_brand_domain(1,'brand_refund','refund-test',null,'')"), /No paid credit/);
    await db.exec(`create or replace function public.new_page_origin() returns text
      language sql stable set search_path='' as $$select 'https://staging.buzzingbeats.com'::text$$`);
    const freeId = "f1234567-1234-1234-1234-123456789abc";
    for (let attempt = 0; attempt < 2; attempt++)
      await db.query("select activate_test_domain_once(1,'free-staging',null,'',1,false,$1,false)", [freeId]);
    assert.equal((await db.query("select user_id from brand_urls where name='free-staging'")).rows[0].user_id, 1);
    assert.equal((await db.query("select count(*)::int as orders from brand_orders where order_id like 'staging-test-%'")).rows[0].orders, 0);
    const { captureBrandExpiryReminders } = await import("./brand-expiry-reminders.mjs");
    const captured = [];
    const pool = { connect: async () => ({ query: db.query.bind(db), release() {} }) };
    const previousEnv = process.env.BB_ENV;
    process.env.BB_ENV = "staging";
    try {
      await db.exec("update brand_urls set expires_at=now()+interval '7 days' where name='new-checkout'");
      const sandbox = {
        origin: "https://staging.example.test",
        recipient: "fixture@example.test",
        capture: async (_client, message) => captured.push(message),
      };
      const count = await captureBrandExpiryReminders(pool, sandbox);
      assert.ok(count > 0);
      assert.equal(await captureBrandExpiryReminders(pool, sandbox), 0);
      assert.ok(captured.some((message) => message.subject.includes("new-checkout.15bzz.com") &&
        message.to[0].email === sandbox.recipient && message.htmlContent.includes("Renew domain")));
    } finally {
      if (previousEnv === undefined) delete process.env.BB_ENV;
      else process.env.BB_ENV = previousEnv;
    }
    const defaults = await db.query("select id,is_default from brand_profiles where user_id=1 and status='active' order by is_default desc");
    const [oldDefault, replacement] = defaults.rows;
    await assert.rejects(db.query("select manage_identity(1,'archive',$1)", [oldDefault.id]), /replacement default/);
    await db.query("select manage_identity(1,'archive',$1,hostname=>$2)", [oldDefault.id, replacement.id]);
    assert.equal((await db.query("select is_default from brand_profiles where id=$1", [replacement.id])).rows[0].is_default, true);
    await db.exec("set role authenticated");
    await assert.rejects(db.query("select assign_brand_pages(1,array[1]::bigint[],$1,null)", [brand]), /permission denied/);
  } finally {
    await db.close();
  }
});

test("brand settlement only consumes exact captured gateway records and preserves refunds", async () => {
  const vm = require("node:vm");
  const ts = require("typescript");
  const fs = require("node:fs");
  const orders = [{ order_id: "order_brand", paise: 12000, payment_id: null, refunded_at: null }];
  const client = {
    from(table) {
      assert.equal(table, "brand_orders");
      const queries = [];
      let update;
      const query = {
        update(fields) { update = fields; return query; },
        eq(key, value) { queries.push((row) => row[key] === value); return query; },
        is(key, value) { return query.eq(key, value); },
        throwOnError() { return query; },
        then(resolve) {
          const row = orders.find((item) => queries.every((match) => match(item)));
          if (row) Object.assign(row, update);
          resolve({ error: null });
        },
      };
      return query;
    },
  };
  const exports = {};
  vm.runInNewContext(ts.transpileModule(fs.readFileSync("src/lib/brand-url.ts", "utf8"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, target: ts.ScriptTarget.ES2022 },
  }).outputText, {
    exports,
    require(name) {
      return {
        "server-only": {},
        "@/lib/supabase/admin": { createAdminClient: () => client },
        react: { cache: (fn) => fn },
      }[name];
    },
  });
  const gateway = { id: "pay_brand", order_id: "order_brand", amount: 12000, currency: "INR", status: "captured" };
  for (const invalid of [
    { status: "failed" }, { status: "authorized" }, { amount: 100 }, { amount: "12.25" },
    { currency: "USD" }, { order_id: "unknown" }, { id: "" },
  ]) {
    await exports.settle({ ...gateway, ...invalid });
    assert.equal(orders[0].payment_id, null);
  }
  await exports.settle(gateway);
  await exports.settle({ ...gateway, id: "pay_duplicate" });
  assert.equal(orders[0].payment_id, "pay_brand");
  await exports.settle({ ...gateway, amount_refunded: 100 });
  assert.ok(orders[0].refunded_at);
  const refundedAt = orders[0].refunded_at;
  await exports.settle(gateway);
  assert.equal(orders[0].refunded_at, refundedAt);
});
