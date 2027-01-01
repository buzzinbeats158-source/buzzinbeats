import "server-only";
import { Pool, type PoolClient } from "pg";
import databaseCA from "./database-ca.mjs";

const globalDb = globalThis as typeof globalThis & { broadcastPool?: Pool };
export const broadcastDb = globalDb.broadcastPool ?? new Pool({
  connectionString: process.env.NEXT_PUBLIC_BB_STAGING === "yes" ? "postgres://127.0.0.1:1/disabled" : process.env.SUPABASE_DB_URL,
  ssl: { rejectUnauthorized: true, ca: process.env.BROADCAST_DB_CA || databaseCA },
  max: 3, connectionTimeoutMillis: 10000, idleTimeoutMillis: 10000,
});
if (process.env.NODE_ENV !== "production") globalDb.broadcastPool = broadcastDb;
export async function withOwner<T>(userId: number, fn: (db: PoolClient) => Promise<T>): Promise<T> {
  const db = await broadcastDb.connect();
  try {
    await db.query("begin");
    // Shared by uploads, deletion and queue creation to prevent storage/job races.
    await db.query("select pg_advisory_xact_lock(72419, $1::integer)", [userId]);
    const result = await fn(db);
    await db.query("commit");
    return result;
  } catch (error) { await db.query("rollback"); throw error; }
  finally { db.release(); }
}
export async function allowance(db: Pick<PoolClient, "query">, userId: number) {
  const { rows } = await db.query(`select u.bypass_subscription, s.plan, f.broadcast_storage_mb
    from public.users u
    left join lateral (select plan from public.subscriptions where user_id=u.id and status='active'
      and (started_at is null or started_at <= current_date) and (expires_at is null or expires_at >= current_date)
      order by id desc limit 1) s on true
    left join public.subscription_plans p on p.slug=coalesce(s.plan, case when u.bypass_subscription then 'pro' end) and p.is_active=true
    left join public.subscription_plan_features f on f.plan_id=p.id where u.id=$1`, [userId]);
  const row = rows[0];
  return { plan: row?.plan ?? (row?.bypass_subscription ? "pro" : null), limit: Number(row?.broadcast_storage_mb ?? 0) * 1_000_000 };
}
