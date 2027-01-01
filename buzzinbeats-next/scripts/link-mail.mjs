export const buzzinBeatsSender = { name: "BuzzinBeats", email: "verify@buzzinbeats.com" };

const esc = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
export { esc as escapeEmailHtml };

export function message(rows, origin) {
  return (
    "<p>Hello " +
    esc(rows[0].name) +
    ",</p>" +
    rows
      .map(
        (r) => `<h2>${esc(r.title)}</h2>
<p>${esc(r.item_type ?? "Affiliate product")} · ${esc(r.kind)} · ${esc(r.result.status)} · HTTP ${r.result.code || "unknown"} · ${esc(r.detected.toISOString())}</p>
<p>${r.result.code === 410 ? "The destination is gone." : r.result.code === 404 ? "The destination was not found." : "Destination reachability changed."}</p>
<p>${esc(r.result.url)}</p><p>${r.pages.length} pages · ${r.pages.map(esc).join(", ")}</p>
<a style="background:#ea580c;color:white;padding:10px" href="${new URL("/dashboard/links-products?filter=attention&" + (r.redirect_id ? "link=" + r.redirect_id : "product=" + r.master_id), origin)}">Review &amp; Fix Link</a>`,
      )
      .join("")
  );
}
export async function deliver(db, send = fetch) {
  const { rows } = await db.query(`with batch as (
 select l.id,m.user_id,l.detected,u.email,u.name,pl.title,pl.pages
 from link_mail l join link_schedule m on m.id=l.master_id and m.revision=l.revision
 join users u on u.id=m.user_id left join link_preferences p on p.user_id=u.id
 join lateral(select (array_agg(pr.title order by pr.id))[1] title,array_agg(pg.title) pages from products pr join pages pg on pg.id=pr.page_id and pg.user_id=pr.user_id where pr.master_id=m.id and pg.deleted_at is null) pl on true
 where m.enabled and l.sent is null and l.due<=now() and l.attempts<6 and (m.rules->>'email')::boolean
 and case l.kind when 'broken' then m.status='broken' and coalesce(p.alerts,true)
 when 'warning' then p.warnings and m.status=l.result->>'status' else p.recovery and not m.alert_open end
 order by l.id limit 100 for update of l skip locked)
 update link_mail l set attempts=attempts+1,due=now()+interval '15 minutes' from batch b where l.id=b.id returning l.*,b.user_id,b.name,b.email,b.title,b.pages,b.detected`);
  await sendGroups(db, rows, send, "link_mail");
}

async function sendGroups(db, rows, send, table) {
  for (const group of Object.values(Object.groupBy(rows, (r) => r.user_id))) {
    const ids = group.map((r) => r.id);
    const res = await send("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      signal: AbortSignal.timeout(10000),
      headers: {
        "api-key": process.env.BREVO_API_KEY,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        sender: buzzinBeatsSender,
        to: [{ email: group[0].email }],
        subject: "Link health update",
        htmlContent: message(group, process.env.LINK_APP_ORIGIN),
      }),
    });
    if (res.ok)
      await db.query(
        `update ${table} set sent=now(),receipt=$1 where id=any($2)`,
        [(await res.json()).messageId, ids],
      );
  }
}

export async function deliverRedirects(db, send = fetch) {
  const { rows } = await db.query(`
    with batch as (
      select e.id,h.user_id,u.name,u.email,d.title,
        case d.kind when 'direct' then 'Direct link' else 'External link' end item_type,
        array(select p->>'title' from jsonb_array_elements(d.pages) p) pages
      from redirect_health_events e
      join redirect_health h on h.redirect_id=e.redirect_id and h.revision=e.revision
      join redirect_check_schedule s on s.id=h.redirect_id and s.user_id=h.user_id and s.destination=h.destination
      join dashboard_link_items d on d.item_key='redirect:'||s.id and d.user_id=h.user_id
      join users u on u.id=h.user_id left join link_preferences p on p.user_id=u.id
      where e.sent is null and e.mail_due<=now() and e.attempts<6 and (s.rules->>'email')::boolean
        and case e.mail_kind when 'broken' then h.status='broken' and coalesce(p.alerts,true)
          when 'warning' then p.warnings and h.status=e.status when 'recovery' then p.recovery and not h.alert_open else false end
      order by e.id limit 100 for update of e skip locked
    )
    update redirect_health_events e set attempts=attempts+1,mail_due=now()+interval '15 minutes'
      from batch b where e.id=b.id returning e.id,e.redirect_id,e.result,e.mail_kind kind,e.happened detected,
      b.user_id,b.name,b.email,b.title,b.item_type,b.pages
  `);
  await sendGroups(db, rows, send, "redirect_health_events");
}
