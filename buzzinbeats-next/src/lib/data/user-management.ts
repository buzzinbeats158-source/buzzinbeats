import "server-only";
import { createClient } from "@/lib/supabase/server";
import { broadcastDb } from "@/lib/broadcast/db";

const protectedEmails = ["1967tanu@gmail.com", "buzzinbeats158@gmail.com"];

export function isProtected(user: { role: string; is_admin: boolean; email: string }) {
  return user.role !== "user" || user.is_admin || protectedEmails.includes(user.email.trim().toLowerCase());
}

export async function listUsers() {
  if (process.env.NEXT_PUBLIC_BB_STAGING === "yes") {
    const client = await createClient();
    const { data, error } = await client.rpc("staging_admin_user_list");
    if (error) throw error;
    return formatUsers(data);
  }
  const { rows } = await broadcastDb.query(`
    select u.id, u.name, u.email, u.role, u.is_admin, u.created_at, u.scheduled_deletion_at,
      (select count(*)::int from public.pages p where p.user_id=u.id and p.deleted_at is null) pages,
      (select count(*)::int from public.support_tickets t where t.user_id=u.id) tickets,
      s.plan, s.expires_at
    from public.users u
    left join lateral (
      select plan, expires_at from public.subscriptions
      where user_id=u.id and status='active' order by id desc limit 1
    ) s on true
    order by u.created_at desc, u.id desc`);
  return formatUsers(rows);
}

function formatUsers(rows: Array<import("pg").QueryResultRow & Parameters<typeof isProtected>[0]>) {
  return rows.map(row => ({
    id: String(row.id), name: String(row.name ?? ""), email: String(row.email),
    protected: isProtected(row), admin: row.role === "admin" || row.is_admin,
    joined: new Date(row.created_at).getTime(), scheduled: row.scheduled_deletion_at?.toString(),
    pages: Number(row.pages), tickets: Number(row.tickets), plan: row.plan as string | null,
    expires: row.expires_at?.toString() as string | undefined,
  }));
}

export async function removeUsers(ids: string[]) {
  if (!ids.length || ids.some(id => !/^[0-9]+$/.test(id))) throw new Error("Invalid selection.");
  const db = await broadcastDb.connect();
  try {
    await db.query("begin");
    await db.query("set local lock_timeout = '3s'");
    const { rows } = await db.query(`
      select id, email, is_admin, role, auth_user_id from public.users
      where id = any($1::bigint[]) order by id for update`, [ids]);
    if (rows.length !== ids.length || rows.some(isProtected)) throw new Error("Selection changed or protected.");
    const authIds = rows.map(row => row.auth_user_id).filter(Boolean);
    const accounts = await db.query(`
      select a.id from auth.users a join public.users u on u.auth_user_id=a.id
      where u.id = any($1::bigint[]) and lower(a.email)=lower(u.email)
      order by a.id for update of a`, [ids]);
    if (accounts.rowCount !== authIds.length) throw new Error("Account mismatch.");
    const profiles = await db.query("delete from public.users where id = any($1::bigint[])", [ids]);
    const deleted = await db.query("delete from auth.users where id = any($1::uuid[])", [authIds]);
    if (profiles.rowCount !== ids.length || deleted.rowCount !== authIds.length) throw new Error("Incomplete deletion.");
    await db.query("commit");
  } catch (error) {
    await db.query("rollback");
    throw error;
  } finally {
    db.release();
  }
}
