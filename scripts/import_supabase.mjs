// ─────────────────────────────────────────────────────────────────────────────
// One-time copy of every existing lead from Supabase into the SQLite file.
//
//   SUPABASE_URL=... SUPABASE_SERVICE_KEY=... node scripts/import_supabase.mjs
//
// (or put the two vars in .env). Writes to SQLITE_PATH, default
// ./data/gap-scanner.db. Safe to re-run: rows upsert on session_id, so a second
// run refreshes rather than duplicates. Rate-limit counters are not copied —
// they are short-lived windows and start fresh.
//
// Keeps the original created_at / updated_at, which the app's own upsert would
// otherwise reset. To move the result to Fly:
//   fly sftp shell   →   put data/gap-scanner.db /data/gap-scanner.db
// with the app stopped (see FLY.md).
// ─────────────────────────────────────────────────────────────────────────────

import { existsSync, readFileSync } from "node:fs";
import { db, upsertLead } from "../api/_db.js";

if (existsSync(".env")) {
  for (const line of readFileSync(".env", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(.*)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^(['"])(.*)\1$/, "$2");
  }
}

const url = (process.env.SUPABASE_URL || "").replace(/\/$/, "");
const key = process.env.SUPABASE_SERVICE_KEY;
if (!url || !key) {
  console.error("Set SUPABASE_URL and SUPABASE_SERVICE_KEY (env or .env).");
  process.exit(1);
}

const d = db();
if (!d) process.exit(1);

const PAGE = 200;
let offset = 0;
let copied = 0;
const keepDates = d.prepare("UPDATE gap_leads SET created_at = ?, updated_at = ? WHERE session_id = ?");

for (;;) {
  const r = await fetch(
    `${url}/rest/v1/gap_leads?select=*&order=id.asc&limit=${PAGE}&offset=${offset}`,
    { headers: { apikey: key, Authorization: `Bearer ${key}` } },
  );
  if (!r.ok) {
    console.error(`Supabase ${r.status}: ${await r.text()}`);
    process.exit(1);
  }
  const rows = await r.json();
  if (!rows.length) break;

  for (const row of rows) {
    const { id, created_at, updated_at, ...rest } = row;
    if (rest.report_cost_usd != null) rest.report_cost_usd = Number(rest.report_cost_usd);
    upsertLead(rest);
    // Postgres timestamps → the same ISO-UTC form the app writes.
    const iso = (t) => (t ? new Date(t).toISOString() : new Date().toISOString());
    keepDates.run(iso(created_at), iso(updated_at), rest.session_id);
    copied++;
  }
  offset += rows.length;
  console.log(`  ${copied} rows...`);
}

const { n } = d.prepare("SELECT count(*) AS n FROM gap_leads").get();
console.log(`Done. Copied ${copied} rows; the SQLite file now holds ${n}.`);
