// Run only after restoring the public schema and storage policies in an empty staging project.
import { Client } from "pg";
import { createClient } from "@supabase/supabase-js";
import { readFile } from "node:fs/promises";
import { randomUUID } from "node:crypto";
import ca from "../src/lib/broadcast/database-ca.mjs";
import assert from "node:assert/strict";

const env = process.env;
const ref = env.STAGING_SUPABASE_REF;
const site = "https://staging.buzzingbeats.com";
assert(
  /^[a-z]{20}$/.test(ref || "") && ref !== "lxmgzvxjehovzbrmtluh",
  "Separate project required",
);
assert.equal(env.CONFIRM_EMPTY_STAGING, ref, "Confirm the staging reference");
assert(
  env.STAGING_DB_PASSWORD &&
    env.STAGING_SUPABASE_SERVICE_ROLE_KEY &&
    env.STAGING_SUPABASE_ANON_KEY,
);
assert(env.STAGING_REVIEW_PASSWORD?.length >= 24);
const url = "https://" + ref + ".supabase.co";
const db = new Client({
  host: "db." + ref + ".supabase.co",
  database: "postgres",
  user: "postgres",
  port: 5432,
  password: env.STAGING_DB_PASSWORD,
  ssl: { ca, rejectUnauthorized: true },
});
const api = (key) =>
  createClient(url, key, {
    auth: { autoRefreshToken: false, persistSession: false },
  });
const admin = api(env.STAGING_SUPABASE_SERVICE_ROLE_KEY);
const email = "reviewer@example.invalid";
await db.connect();
try {
  const [row] = (
    await db.query(`select
 (select count(*) from public.users) as users,
 (select count(*) from auth.users) as accounts,
 (select count(*) from public.pages) as pages,
 (select count(*) from public.payments) as payments,
 (select count(*) from storage.objects) as objects,
 (select count(*) from pg_tables where schemaname='public') as tables,
 (select count(*) from pg_policies where schemaname in ('public','storage')) as policies,
 to_regclass('public.premium_orders') as premium`)
  ).rows;
  for (const key of ["users", "accounts", "pages", "payments", "objects"])
    assert.equal(Number(row[key]), 0, "Expected empty " + key);
  assert.equal(
    Number(row.tables),
    48,
    "Review schema drift before applying the premium migration",
  );
  assert.equal(Number(row.policies), 37, "Check RLS parity");
  assert.equal(row.premium, null);
  const sql = await readFile(
    new URL(
      "../supabase/migrations/20261229000100_premium.sql",
      import.meta.url,
    ),
    "utf8",
  );
  await db.query(sql);
  await db.query(`create or replace function public.new_page_origin() returns text language sql stable set search_path='' as $$ select 'https://staging.buzzingbeats.com'::text $$;
 insert into public.system_settings(key,value) values ('free_page_limit','3'),('razorpay_environment','test'),('feature_broadcast','off');
 select pg_notify('pgrst','reload schema')`);
  for (const [bucket, visible, limit] of [
    ["public-uploads", true, 10485760],
    ["digital-products", false, 52428800],
  ]) {
    const { data } = await admin.storage.getBucket(bucket);
    if (!data) {
      const { error } = await admin.storage.createBucket(bucket, {
        public: visible,
        fileSizeLimit: limit,
      });
      if (error) throw error;
    } else {
      assert.equal(data.public, visible);
      assert.equal(Number(data.file_size_limit), limit);
    }
  }
  const { data, error } = await admin.auth.admin.createUser({
    email,
    password: env.STAGING_REVIEW_PASSWORD,
    email_confirm: true,
    user_metadata: { name: "Review Creator" },
  });
  if (error) throw error;
  const {
    rows: [creator],
  } = await db.query(
    "insert into public.users(name,email,password,auth_user_id,username) values ($1,$2,$3,$4,$5) returning id",
    ["Review Creator", email, randomUUID(), data.user.id, "reviewcreator"],
  );
  const browser = api(env.STAGING_SUPABASE_ANON_KEY);
  const signed = await browser.auth.signInWithPassword({
    email,
    password: env.STAGING_REVIEW_PASSWORD,
  });
  if (signed.error) throw signed.error;
  const profile = await browser
    .from("users")
    .select("id")
    .eq("auth_user_id", signed.data.user.id)
    .single();
  assert.equal(String(profile.data?.id), String(creator.id));
  const origin = await admin.rpc("new_page_origin");
  assert.equal(origin.data, site);
  const forbidden = await browser.from("premium_orders").select("id");
  assert(forbidden.error || forbidden.data.length === 0);
  await browser.auth.signOut();
  console.log(
    "Staging schema, dummy login, profile mapping and creation origin verified.",
  );
} finally {
  await db.end();
}
