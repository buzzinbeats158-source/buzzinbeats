// Run from the application root. The fixture is always isolated from Supabase.
import { createRequire } from "node:module";
const { PGlite } = createRequire(import.meta.url)("@electric-sql/pglite");
import fs from "node:fs";
const db = new PGlite();
const migration = (name) =>
  fs.readFileSync(
    "supabase/migrations/" +
      fs
        .readdirSync("supabase/migrations")
        .find((f) => f.endsWith(name + ".sql")),
    "utf8",
  );
try {
  await db.exec(`
create role authenticated;create role anon;create role service_role;
create table users(id bigint primary key,is_blocked boolean default false);
create table pages(id bigint primary key,user_id bigint,workspace text,deleted_at timestamptz);
create table brand_urls(name text primary key,user_id bigint,page_id bigint,expires_at timestamptz);
create table creator_domains(host text primary key,user_id bigint,state text,homepage_id bigint);
create table brand_orders(activation jsonb,refunded_at timestamptz,used int,quantity int,payment_id text,hold_released boolean,created_at timestamptz);
create table custom_domain_purchases(hostname text,id bigint,user_id bigint,page_id bigint,payment_status text,verified_at timestamptz,expires_at timestamptz);
create table page_domain_choices(page_id bigint,host text);
create table brand_domain_paths(domain_name text,path text,page_id bigint);
create table brand_domain_homepages(domain_name text,user_id bigint,page_id bigint);
create table brand_page_addresses(domain_name text,user_id bigint,page_id bigint);
create table brand_plan_limits(max_brands int,extra_brands int,max_paid_domains int);
insert into brand_plan_limits values(0,0,5);
create function account_brand_limits(bigint) returns brand_plan_limits language sql as 'select * from public.brand_plan_limits';
create function create_branded_workspace_page(bigint,integer,text,text,text,text,text,boolean,uuid,text,boolean)
returns pages language sql as 'insert into public.pages(id,user_id,workspace) values(999,$1,$6) returning *';
`);
  const base = migration("brands_and_domains");
  await db.exec(
    base.slice(
      base.indexOf("create table public.brand_profiles"),
      base.indexOf("alter table public.brand_urls"),
    ),
  );
  await db.exec(`alter table brand_urls add column brand_id uuid,add column is_primary boolean;
alter table creator_domains add column brand_id uuid,add column brand_primary boolean;
insert into users(id) values (1);insert into pages values(101,1,'links',null),(102,1,'store',null);`);
  await db.exec(
    base.slice(
      base.indexOf("create function public.enforce_brand_capacity"),
      base.indexOf("-- Premium connection"),
    ),
  );
  const manage = migration("brand_order_recovery");
  await db.exec(
    manage.slice(
      manage.indexOf("create or replace function public.manage_identity"),
      manage.indexOf("-- The staging harness"),
    ),
  );
  await db.exec(
    manage.slice(
      manage.indexOf("create or replace function public.manage_brand_domain"),
      manage.indexOf("create or replace function public.manage_creator_brand"),
    ),
  );
  const management = migration("brand_management");
  await db.exec(
    management.slice(
      management.indexOf("create or replace function public.check_brand_name"),
      management.indexOf("-- A missing preference"),
    ),
  );
  await db.exec(migration("brand_workspaces"));
  await db.exec(fs.readFileSync("supabase/tests/brand_workspaces.sql", "utf8"));

  console.log("passed");
} catch (e) {
  console.error(
    e.message,
    e.where,
    e.position,
    e.query?.slice(+e.position - 80, +e.position + 80),
  );
  process.exitCode = 1;
}
await db.close();
