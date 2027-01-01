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
<p>${esc(r.kind)} · ${esc(r.result.status)} · HTTP ${r.result.code || "unknown"} · ${esc(r.detected.toISOString())}</p>
<p>${r.result.code === 410 ? "The destination is gone." : r.result.code === 404 ? "The destination was not found." : "Destination reachability changed."}</p>
<p>${esc(r.result.url)}</p><p>${r.pages.length} pages · ${r.pages.map(esc).join(", ")}</p>
<a style="background:#ea580c;color:white;padding:10px" href="${new URL("/dashboard/link-monitor?product=" + r.master_id, origin)}">Review &amp; Fix Link</a>`,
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
        subject: "Product link health update",
        htmlContent: message(group, process.env.LINK_APP_ORIGIN),
      }),
    });
    if (res.ok)
      await db.query(
        "update link_mail set sent=now(),receipt=$1 where id=any($2)",
        [(await res.json()).messageId, ids],
      );
  }
}
