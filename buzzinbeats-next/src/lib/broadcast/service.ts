import "server-only";
import crypto from "node:crypto";
import type { PoolClient } from "pg";
import { broadcastDb, allowance, withOwner } from "./db";
import { replacementCandidates, validatePost } from "./core.mjs";
import { configuration, beginConnection, completeConnection, platforms, type Platform } from "./oauth";
import * as storage from "./storage";

const mediaFields = "id,name,kind,content_type,size_bytes,status,created_at";
function uuid(value: unknown): string {
  if (typeof value !== "string" || !/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)) throw new Error("Invalid item.");
  return value;
}
async function library(db: Pick<PoolClient, "query">, userId: number) {
  const media = (await db.query(`select ${mediaFields} from public.broadcast_media where user_id=$1 and status not in ('deleted','deleting') order by created_at desc`, [userId])).rows;
  const { limit, plan } = await allowance(db, userId);
  return { media, limit, plan, used: media.reduce((n, m) => n + Number(m.size_bytes), 0) };
}
export async function state(userId: number) {
  const [lib, accounts, posts, jobs, health] = await Promise.all([
    library(broadcastDb, userId),
    broadcastDb.query("select id,platform,external_id,name,avatar_url,status from public.broadcast_accounts where user_id=$1 and status<>'disconnected' order by created_at", [userId]),
    broadcastDb.query("select * from public.broadcast_posts where user_id=$1 and status='draft' order by updated_at desc", [userId]),
    broadcastDb.query("select id,post_id,media_id,account_id,platform,status,progress,message,published_url,created_at from public.broadcast_jobs where user_id=$1 order by created_at desc limit 200", [userId]),
    broadcastDb.query("select last_seen>now()-interval '90 seconds' as online from broadcast_private.worker_health where id=1"),
  ]);
  return { ...lib, accounts: accounts.rows, drafts: posts.rows, jobs: jobs.rows, connections: configuration(), workerOnline: !!health.rows[0]?.online, partSize: storage.PART_SIZE };
}
async function requireWorker(db: Pick<PoolClient, "query">) {
  const { rows } = await db.query("select last_seen>now()-interval '90 seconds' as online from broadcast_private.worker_health where id=1");
  if (!rows[0]?.online) throw new Error("Publishing is temporarily unavailable. Your library and drafts are safe; please try again when processing is online.");
}
export async function handleGet(userId: number, path: string[], url: URL) {
  if (path[0] === "state") return state(userId);
  if (path[0] === "oauth") {
    const platform = path[1] as Platform;
    if (!platforms.includes(platform)) throw new Error("Unknown platform.");
    if (path[2] === "callback") {
      if (url.searchParams.has("error")) throw new Error("Connection was cancelled or declined.");
      await completeConnection(userId, platform, url.searchParams.get("state") || "", url.searchParams.get("code") || "");
      return { redirect: "/dashboard/broadcast?connected=1" };
    }
    return { redirect: await beginConnection(userId, platform) };
  }
  if (path[0] === "media" && path[2] === "preview") {
    const { rows } = await broadcastDb.query("select object_key from public.broadcast_media where id=$1 and user_id=$2 and status='ready'", [uuid(path[1]), userId]);
    if (!rows[0]) throw new Error("Media is not available.");
    return { redirect: await storage.mediaUrl(rows[0].object_key) };
  }
  throw new Error("Unknown Broadcast action.");
}
export async function handlePost(userId: number, path: string[], body: Record<string, unknown>) {
  if (path[0] === "uploads" && path.length === 1) {
    const name = String(body.name || "").slice(0, 240);
    const size = Number(body.size);
    const type = String(body.type || "");
    const kind = body.kind === "thumbnail" ? "thumbnail" : "video";
    if (!name || !Number.isSafeInteger(size) || size <= 0 || size > 5_000_000_000) throw new Error("Choose a file between 1 byte and 5 GB.");
    if (kind === "video" ? !["video/mp4","video/quicktime","video/webm","video/x-matroska","video/x-msvideo"].includes(type) : !["image/jpeg","image/png"].includes(type)) throw new Error("Choose a supported video, or a JPEG/PNG thumbnail.");
    if (kind === "thumbnail" && size > 2_000_000) throw new Error("Thumbnails must be 2 MB or smaller.");
    const reservation = await withOwner(userId, async db => {
      const lib = await library(db, userId);
      if (!lib.limit) throw new Error("Choose an active subscription with Broadcast storage before uploading.");
      if (size > lib.limit) throw new Error("This file is larger than your plan's entire storage allowance.");
      const shortage = lib.used + size - lib.limit;
      let victims: { id: string; name: string; size_bytes: string }[] = [];
      if (shortage > 0) {
        const jobs = (await db.query("select media_id,status from public.broadcast_jobs where user_id=$1", [userId])).rows;
        const draftMedia = (await db.query("select media_id from public.broadcast_posts where user_id=$1 and status='draft'", [userId])).rows.map(r => r.media_id);
        const eligible = lib.media.filter(m => !draftMedia.includes(m.id));
        const result = replacementCandidates(eligible, jobs, shortage);
        if (!result.enough) throw new Error("There is not enough space. Drafts and active posts are protected. Delete unused files or upgrade your plan.");
        victims = result.candidates;
        const approved = Array.isArray(body.replaceIds) ? body.replaceIds : [];
        if (!victims.every(v => approved.includes(v.id))) return { needsReplacement: true, candidates: victims, shortage };
        await db.query("update public.broadcast_media set status='deleting' where user_id=$1 and id=any($2::uuid[])", [userId, victims.map(v => v.id)]);
      }
      const id = crypto.randomUUID();
      const key = `broadcast/${userId}/originals/${id}`;
      await db.query(`insert into public.broadcast_media(id,user_id,name,kind,content_type,size_bytes,object_key,expires_at)
        values($1,$2,$3,$4,$5,$6,$7,now()+interval '24 hours')`, [id, userId, name, kind, type, size, key]);
      return { id, key, victims, needsReplacement: false };
    });
    if (reservation.needsReplacement || !reservation.id || !reservation.key) return reservation;
    try {
      // Delete only the disclosed, approved files before initiating the new upload.
      for (const victim of reservation.victims || []) {
        const row = (await broadcastDb.query("select object_key from public.broadcast_media where id=$1 and user_id=$2 and status='deleting'", [victim.id, userId])).rows[0];
        if (row) { await storage.removeObject(row.object_key); await broadcastDb.query("update public.broadcast_media set status='deleted' where id=$1 and user_id=$2", [victim.id, userId]); }
      }
      const uploadId = await storage.startUpload(reservation.key, type);
      await broadcastDb.query("update public.broadcast_media set upload_id=$1 where id=$2 and user_id=$3", [uploadId, reservation.id, userId]);
      return { id: reservation.id, partSize: storage.PART_SIZE };
    } catch (error) {
      await broadcastDb.query("update public.broadcast_media set status='deleting' where id=$1 and user_id=$2", [reservation.id, userId]);
      throw error;
    }
  }
  if (path[0] === "uploads" && path[1]) {
    return withOwner(userId, async db => {
      const item = (await db.query("select * from public.broadcast_media where id=$1 and user_id=$2 and status='uploading' and expires_at>now()", [uuid(path[1]), userId])).rows[0];
      if (!item?.upload_id) throw new Error("Upload expired or was cancelled. Please upload the file again.");
      if (path[2] === "parts") {
        const part = Number(body.part);
        if (!Number.isInteger(part) || part < 1 || part > Math.ceil(Number(item.size_bytes) / storage.PART_SIZE)) throw new Error("Invalid upload part.");
        return { url: await storage.partUrl(item.object_key, item.upload_id, part, Math.min(storage.PART_SIZE,Number(item.size_bytes)-(part-1)*storage.PART_SIZE)) };
      }
      if (path[2] === "resume") {
        return { parts: (await storage.uploadedParts(item.object_key, item.upload_id)).map(p => ({ part: p.PartNumber, size: p.Size })), partSize: storage.PART_SIZE };
      }
      if (path[2] === "complete") {
        // Completion is recoverable if R2 succeeded but the DB update was interrupted.
        try { await storage.finishUpload(item.object_key, item.upload_id, Number(item.size_bytes)); }
        catch (error) { try { await storage.verifyObject(item.object_key, Number(item.size_bytes)); } catch { throw error; } }
        await db.query("update public.broadcast_media set status='ready',upload_id=null,expires_at=null where id=$1 and user_id=$2", [item.id, userId]);
        return { id: item.id };
      }
      throw new Error("Unknown upload action.");
    });
  }
  if (path[0] === "media" && path[2] === "delete") {
    return withOwner(userId, async db => {
      const id = uuid(path[1]);
      const active = await db.query(`select id from public.broadcast_jobs where user_id=$1 and status not in ('published','failed')
        and (media_id=$2 or payload->>'thumbnail_id'=$2::text) limit 1`, [userId, id]);
      if (active.rows.length) throw new Error("This file is protected while publishing or awaiting a publishing status check.");
      const item = (await db.query("select * from public.broadcast_media where id=$1 and user_id=$2 and status not in ('deleted','deleting')", [id, userId])).rows[0];
      if (!item) throw new Error("File not found.");
      await db.query("update public.broadcast_media set status='deleting' where id=$1 and user_id=$2", [id,userId]);
      // Keep the tombstone and publishing links; cleanup can retry safely after a storage failure.
      if (item.upload_id) await storage.abortUpload(item.object_key, item.upload_id).catch(() => undefined);
      await storage.removeObject(item.object_key);
      await db.query("update public.broadcast_media set status='deleted',upload_id=null where id=$1 and user_id=$2", [id,userId]);
      return { success: true };
    });
  }
  if (path[0] === "accounts" && path[2] === "disconnect") {
    return withOwner(userId, async db => {
      const id = uuid(path[1]);
      const active = await db.query("select id from public.broadcast_jobs where user_id=$1 and account_id=$2 and status not in ('published','failed') limit 1", [userId, id]);
      if (active.rows.length) throw new Error("Wait for active publishing jobs to finish before disconnecting.");
      await db.query("delete from broadcast_private.credentials where account_id in (select id from public.broadcast_accounts where id=$1 and user_id=$2)", [id,userId]);
      await db.query("update public.broadcast_accounts set status='disconnected' where id=$1 and user_id=$2", [id,userId]);
      return { success: true };
    });
  }
  if (path[0] === "posts") {
    return withOwner(userId, async db => {
      const id = body.id ? uuid(body.id) : crypto.randomUUID();
      const mediaId = uuid(body.mediaId);
      const thumbnailId = body.thumbnailId ? uuid(body.thumbnailId) : null;
      const ids = Array.isArray(body.accountIds) ? [...new Set(body.accountIds.map(uuid))] : [];
      const title = String(body.title || "").trim().slice(0, 500);
      const description = String(body.description || "").slice(0, 65000);
      const visibility = ["public","private","unlisted"].includes(String(body.visibility)) ? String(body.visibility) : "public";
      const overrides = body.overrides && typeof body.overrides === "object" ? body.overrides as Record<string, { title?: string; description?: string }> : {};
      const old = (await db.query("select status from public.broadcast_posts where id=$1 and user_id=$2", [id,userId])).rows[0];
      if (old?.status === "submitted") return { id, submitted: true };
      const media = (await db.query("select id,kind from public.broadcast_media where user_id=$1 and id=any($2::uuid[]) and status='ready'", [userId,[mediaId,...(thumbnailId ? [thumbnailId] : [])]])).rows;
      if (!media.some(m => m.id===mediaId && m.kind==='video') || (thumbnailId && !media.some(m => m.id===thumbnailId && m.kind==='thumbnail'))) throw new Error("Choose an available library video and thumbnail.");
      const accounts = (await db.query("select * from public.broadcast_accounts where user_id=$1 and id=any($2::uuid[]) and status='connected'", [userId,ids])).rows;
      if (accounts.length !== ids.length) throw new Error("A selected account needs reconnecting.");
      const publish = body.publish === true;
      if (publish) {
        if (!accounts.length) throw new Error("Select at least one connected account.");
        if (!(await allowance(db,userId)).limit) throw new Error("An active Broadcast subscription is required to publish.");
        await requireWorker(db);
        for (const account of accounts) validatePost({ title: overrides[account.id]?.title ?? title, description: overrides[account.id]?.description ?? description, visibility }, account.platform);
      }
      await db.query(`insert into public.broadcast_posts(id,user_id,media_id,thumbnail_id,title,description,visibility,made_for_kids,account_ids,overrides,status)
        values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11) on conflict(id) do update set
        media_id=excluded.media_id,thumbnail_id=excluded.thumbnail_id,title=excluded.title,description=excluded.description,
        visibility=excluded.visibility,made_for_kids=excluded.made_for_kids,account_ids=excluded.account_ids,overrides=excluded.overrides,status=excluded.status,updated_at=now()
        where public.broadcast_posts.user_id=excluded.user_id and public.broadcast_posts.status='draft'`,
        [id,userId,mediaId,thumbnailId,title,description,visibility,body.madeForKids===true,ids,JSON.stringify(overrides),publish ? "submitted" : "draft"]);
      if (publish) for (const account of accounts) {
        const payload = { title: overrides[account.id]?.title ?? title, description: overrides[account.id]?.description ?? description,
          visibility, made_for_kids: body.madeForKids===true, thumbnail_id: thumbnailId };
        await db.query(`insert into public.broadcast_jobs(user_id,post_id,media_id,account_id,platform,payload) values($1,$2,$3,$4,$5,$6) on conflict(post_id,account_id) do nothing`, [userId,id,mediaId,account.id,account.platform,JSON.stringify(payload)]);
      }
      return { id, submitted: publish };
    });
  }
  if (path[0] === "jobs" && path[2] === "retry") {
    return withOwner(userId, async db => {
      await requireWorker(db);
      if (!(await allowance(db,userId)).limit) throw new Error("An active Broadcast subscription is required.");
      const job = (await db.query(`select j.* from public.broadcast_jobs j join public.broadcast_media m on m.id=j.media_id
        join public.broadcast_accounts a on a.id=j.account_id where j.id=$1 and j.user_id=$2 and j.status='failed' and m.status='ready' and a.status='connected'`, [uuid(path[1]),userId])).rows[0];
      if (!job) throw new Error("This post cannot be retried. Check the media and account connection.");
      await db.query("update public.broadcast_jobs set status='queued',message=null,available_at=now(),attempts=0,updated_at=now() where id=$1 and user_id=$2", [job.id,userId]);
      return { success: true };
    });
  }
  throw new Error("Unknown Broadcast action.");
}
