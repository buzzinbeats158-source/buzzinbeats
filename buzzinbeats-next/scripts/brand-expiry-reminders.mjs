import { buzzinBeatsSender, escapeEmailHtml } from "./link-mail.mjs";

/**
 * Captures staging reminder payloads. The capture adapter receives a transaction
 * client so it can store the message atomically with its deduplication record.
 */
export async function captureBrandExpiryReminders(db, { origin, recipient, capture }) {
  if (process.env.BB_ENV !== "staging" || !recipient || typeof capture !== "function") {
    throw new Error("A staging capture adapter and controlled recipient are required");
  }
  const renewal = new URL("/dashboard/brands-domains?tab=domains", origin);
  const client = await db.connect();
  try {
    await client.query("begin");
    const { rows } = await client.query(`
      insert into brand_expiry_reminders(domain_name, expires_at, days_before)
      select d.name, d.expires_at, i.days_before
      from brand_urls d cross join (values (30),(7),(1),(0)) as i(days_before)
      where now() >= d.expires_at - i.days_before * interval '24 hours'
        and now() < d.expires_at - i.days_before * interval '24 hours' + interval '24 hours'
      on conflict do nothing
      returning domain_name, expires_at, days_before
    `);
    for (const reminder of rows) {
      const hostname = reminder.domain_name + ".15bzz.com";
      const expiry = reminder.expires_at.toISOString().slice(0, 10);
      renewal.searchParams.set("q", hostname);
      await capture(client, {
        sender: buzzinBeatsSender,
        to: [{ email: recipient }],
        subject: reminder.days_before ? `${hostname} expires soon` : `${hostname} expired`,
        htmlContent: `<p>${escapeEmailHtml(hostname)} · Expiry ${expiry} UTC</p><p><a href="${escapeEmailHtml(renewal.href)}">Renew domain</a></p>`,
      });
    }
    await client.query("commit");
    return rows.length;
  } catch (error) {
    await client.query("rollback");
    throw error;
  } finally {
    client.release();
  }
}
