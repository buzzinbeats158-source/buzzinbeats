import { discover, supported, automatic } from "../src/lib/recovery.mjs";
import { check, links, classify, good, priority } from "./link-probe.mjs";
import { setTimeout as wait } from "node:timers/promises";

export async function run(db, cache = new Map(), probe = check) {
  const {
    rows: [job],
  } = await db.query(`
update product_masters m set lease=gen_random_uuid(), expires=now()+interval '6 minutes'
from (select s.* from link_schedule s join product_masters lockrow using(id)
 where (s.expires is null or s.expires<now()) and (s.due<=now() or s.due is null)
 and (s.manual or (s.revision>0 and s.checked_at is null) or
 (s.enabled and s.level<>'off' and s.position_in_plan<=coalesce((s.rules->>'maximum')::int,2147483647)))
 order by s.manual desc,s.due nulls first,s.id limit 1 for update of lockrow skip locked) j
where m.id=j.id returning m.*,j.rules,j.enabled`);
  if (!job) return false;
  const results = [];
  for (const url of new Set(links(job.link))) {
    const previous = job.results.find((r) => r.url === url);
    if (!cache.has(url)) {
      await wait(300);
      cache.set(url, await probe(url));
    }
    const result = classify(cache.get(url) || {}, previous);
    results.push({
      ...result,
      url,
      success: good(result.status) ? new Date() : previous?.success,
      failures: good(result.status) ? 0 : (previous?.failures || 0) + 1,
    });
  }
  results.sort(
    (a, b) => priority.indexOf(a.status) - priority.indexOf(b.status),
  );
  const worst = results[0] || { status: "unverified" };
  const ok = good(worst.status);
  const rules = job.rules || {};
  const minutes = Math.max(1, rules.minutes || 1440);
  const delay =
    ok || worst.status === "broken"
      ? minutes
      : Math.min(minutes, 5 * 2 ** Math.min(job.failures, 7));
  const reminder =
    rules.reminder > 0 &&
    job.notified_at &&
    Date.now() - Date.parse(job.notified_at) >= rules.reminder * 3600000;
  const kind =
    worst.status === "broken"
      ? !job.alert_open || reminder
        ? "broken"
        : null
      : ok
        ? job.alert_open
          ? "recovery"
          : null
        : job.failures === 2 && !job.alert_open
          ? "warning"
          : null;
  await db.query(
    `with updated as (
 update product_masters set status=$1,results=$2,checked_at=now(),failures=case when $3 then 0 else failures+1 end,
 success_at=case when $3 then now() else success_at end,due=now()+$4*interval '1 minute',
 alert_open=case when $3 then false when $1='broken' then true else alert_open end,
 notified_at=case when $8='broken' then now() else notified_at end,lease=null,expires=null,manual=false
 where id=$5 and revision=$6 and lease=$7 returning *),
 history as (insert into link_events(master_id,user_id,source,status,results) select id,user_id,'check',status,results from updated)
 insert into link_mail(master_id,revision,kind,result,due)
 select u.id,u.revision,$8,$9,case p.digest when 'daily' then date_trunc('day',now())+interval '1 day'
 when 'weekly' then date_trunc('week',now())+interval '1 week' else now() end
 from updated u left join link_preferences p using(user_id)
 where $10 and case $8 when 'broken' then coalesce(p.alerts,true) when 'warning' then p.warnings when 'recovery' then p.recovery else false end`,
    [
      worst.status,
      JSON.stringify(results),
      ok,
      delay,
      job.id,
      job.revision,
      job.lease,
      kind,
      JSON.stringify(worst),
      !!rules.email && job.enabled,
    ],
  );
  if (
    worst.status === "broken" &&
    !job.alert_open &&
    rules.auto === 1 &&
    supported(worst.url)
  ) {
    try {
      const {
        rows: [{ allowed }],
      } = await db.query(
        "select reserve_discovery($1,$2,true) allowed from product_masters where id=$1 and revision=$3",
        [job.id, job.user_id, job.revision],
      );
      if (allowed) {
        const item = automatic(await discover(worst.url), rules.auto, true);
        if (item && good(classify((await probe(item.url)) || {}).status)) {
          const next = links(job.link).map((url) =>
            url === worst.url ? item.url : url,
          );
          await db.query(
            "select replace_links($1,$2,$3,'automatic',$4) from link_preferences where user_id=$4 and auto_exact",
            [job.id, job.revision, JSON.stringify(next), job.user_id],
          );
        }
      }
    } catch {
      console.warn("Automatic recovery skipped", job.id);
    }
  }
  return true;
}

export async function runRedirect(db, cache = new Map(), probe = check) {
  // Synchronize effective published destinations. Draft-only edits do not reset checks.
  await db.query(`
    insert into redirect_health as h (redirect_id,user_id,destination)
    select id,user_id,destination from redirect_check_schedule where destination is not null
    on conflict (redirect_id) do update set destination=excluded.destination,revision=h.revision+1,
      status='unchecked',result=null,checked_at=null,due=now(),manual=false,lease=null,
      expires=null,failures=0,alert_open=false,notified_at=null
    where h.user_id=excluded.user_id and h.destination is distinct from excluded.destination
  `);
  const { rows: [job] } = await db.query(`
    update redirect_health h set lease=gen_random_uuid(),expires=now()+interval '6 minutes'
    from (
      select lockrow.redirect_id,s.rules
      from redirect_health lockrow join redirect_check_schedule s on s.id=lockrow.redirect_id
        and s.user_id=lockrow.user_id and s.destination=lockrow.destination
      where (lockrow.expires is null or lockrow.expires<now()) and lockrow.due<=now()
      order by lockrow.manual desc,lockrow.due,lockrow.redirect_id limit 1
      for update of lockrow skip locked
    ) selected where h.redirect_id=selected.redirect_id returning h.*,selected.rules
  `);
  if (!job) return false;
  if (!cache.has(job.destination)) {
    await wait(300);
    cache.set(job.destination, await probe(job.destination));
  }
  const result = { ...classify(cache.get(job.destination) || {}, job.result ?? undefined), url: job.destination };
  const ok = good(result.status);
  const minutes = Math.max(1, job.rules.minutes || 1440);
  const delay = ok || result.status === "broken" ? minutes : Math.min(minutes, 5 * 2 ** Math.min(job.failures, 7));
  const reminder = job.rules.reminder > 0 && job.notified_at &&
    Date.now() - Date.parse(job.notified_at) >= job.rules.reminder * 3600000;
  const kind = result.status === "broken" && (!job.alert_open || reminder) ? "broken"
    : ok && job.alert_open ? "recovery" : !ok && result.status !== "broken" && job.failures === 2 && !job.alert_open ? "warning" : null;
  await db.query(`
    with updated as (
      update redirect_health h set status=$1,result=$2,checked_at=now(),due=now()+$3*interval '1 minute',
        failures=case when $4 then 0 else failures+1 end,
        alert_open=case when $4 then false when $1='broken' then true else alert_open end,
        notified_at=case when $8='broken' then now() else notified_at end,
        lease=null,expires=null,manual=false
      where redirect_id=$5 and revision=$6 and lease=$7 and exists (
        select from redirect_check_schedule s where s.id=h.redirect_id and s.user_id=h.user_id and s.destination=h.destination
      ) returning *
    ), events as (
      select u.*,case when $9 and case $8 when 'broken' then coalesce(p.alerts,true)
        when 'warning' then p.warnings when 'recovery' then p.recovery else false end then $8 end mail_kind,
        case p.digest when 'daily' then date_trunc('day',now())+interval '1 day'
        when 'weekly' then date_trunc('week',now())+interval '1 week' else now() end mail_due
      from updated u left join link_preferences p using(user_id)
    )
    insert into redirect_health_events(redirect_id,revision,status,result,mail_kind,mail_due)
      select redirect_id,revision,status,result,mail_kind,case when mail_kind is not null then mail_due end from events
  `, [result.status, JSON.stringify(result), delay, ok, job.redirect_id, job.revision, job.lease, kind, Boolean(job.rules.email)]);
  return true;
}
