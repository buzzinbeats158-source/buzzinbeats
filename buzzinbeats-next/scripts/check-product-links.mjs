import dotenv from "dotenv";
import { Pool } from "pg";
import databaseCA from "../src/lib/broadcast/database-ca.mjs";

dotenv.config({ path: [".env.local", ".env"], quiet: true });
if (
  process.env.BB_ENV === "staging" ||
  process.env.VERCEL_GIT_COMMIT_REF === "staging" ||
  process.env.NEXT_PUBLIC_BB_STAGING === "yes"
)
  throw new Error(
    "Scheduled checks and external delivery are disabled in staging.",
  );
if (!process.env.SUPABASE_DB_URL) throw new Error("Missing SUPABASE_DB_URL");
const db = new Pool({
  connectionString: process.env.SUPABASE_DB_URL,
  ssl: {
    rejectUnauthorized: true,
    ca: process.env.BROADCAST_DB_CA || databaseCA,
  },
  max: 1,
});

import { run, runRedirect } from "./link-worker.mjs";
import { deliver, deliverRedirects } from "./link-mail.mjs";
const cache = new Map();
try {
  for (let i = 0; i < 10 && (await run(db, cache)); i++) {}
  for (let i = 0; i < 3 && (await runRedirect(db, cache)); i++) {}
  if (process.env.BREVO_API_KEY && process.env.LINK_APP_ORIGIN) {
    await deliver(db);
    await deliverRedirects(db);
  }
} finally {
  await db.end();
}
