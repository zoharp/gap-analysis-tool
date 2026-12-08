// ─────────────────────────────────────────────────────────────────────────────
// The lead store: one SQLite file. Underscore prefix = not a route.
//
// Replaces Supabase. Everything that used to be a PostgREST call — the lead
// upsert, the memo PATCH, the rate-limit RPC, the admin list / pdf / spend
// totals — is a function here, and this file is also the schema. There is no
// separate schema.sql to drift out of step with the code: the table is created
// (and migrated) by the same module that writes to it, on first open.
//
// Uses `node:sqlite`, built into Node 22.5+ — no native module to compile on
// Windows or in the Docker image. Every call is synchronous, which is fine at
// this volume (a handful of writes per assessment) and is also what makes the
// rate limiter atomic: nothing can interleave between the read and the write.
//
// WHERE THE FILE LIVES
//   SQLITE_PATH, default ./data/gap-scanner.db. On Fly it must point inside the
//   mounted volume (fly.toml sets /data/gap-scanner.db) — anywhere else is the
//   container's own disk and is wiped on every deploy.
//
// ONE WRITER
//   SQLite is a file, so it is shared by one machine only. Run exactly one Fly
//   machine (fly.toml pins it). Two machines would mean two separate databases
//   and two sets of rate-limit counters, each seeing half the traffic.
//
// FAILING SOFT
//   If the file cannot be opened (read-only filesystem, e.g. a stray Vercel
//   deploy) db() returns null and every caller treats that as "no store
//   configured" — the same degrade path the old Supabase code had. A lead is
//   then only in the log as `[lead] NOT DELIVERED`, but the prospect's report
//   still works (rule 2).
// ─────────────────────────────────────────────────────────────────────────────

import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";

const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";

// Every column of gap_leads after the key and timestamps, with its SQLite type.
// Adding a field = one line here (the migration below adds it to an existing
// file automatically) + the value in upsertLead() or the memo patch + SCHEMA.md.
const LEAD_COLUMNS = {
  session_id: "TEXT NOT NULL UNIQUE",
  stage: "TEXT",
  email: "TEXT NOT NULL",
  name: "TEXT",
  company: "TEXT",
  role: "TEXT",
  website: "TEXT",
  company_brief: "TEXT",
  brief_confidence: "TEXT",
  consent: "INTEGER NOT NULL DEFAULT 0",
  consent_at: "TEXT",
  consent_version: "TEXT",
  score: "INTEGER",
  band: "TEXT",
  audit_risk: "INTEGER",
  annual_cost: "INTEGER",
  profile: "TEXT", // JSON
  answers: "TEXT", // JSON
  weakest: "TEXT", // JSON
  share_url: "TEXT",
  source: "TEXT",
  demo_clicked: "INTEGER NOT NULL DEFAULT 0",
  demo_clicked_at: "TEXT",
  demo_placement: "TEXT",
  report: "TEXT",
  report_pdf: "TEXT", // base64 — kept as text so the admin screen can Blob it as-is
  report_pdf_name: "TEXT",
  report_pdf_bytes: "INTEGER",
  report_cost_usd: "REAL",
  report_input_tokens: "INTEGER",
  report_output_tokens: "INTEGER",
};

const JSON_COLUMNS = new Set(["profile", "answers", "weakest"]);
const BOOL_COLUMNS = new Set(["consent", "demo_clicked"]);

// The columns the memo PATCH may touch. Anything else in the patch object is
// ignored rather than interpolated into SQL.
const PATCH_COLUMNS = new Set([
  "report",
  "report_pdf",
  "report_pdf_name",
  "report_pdf_bytes",
  "report_cost_usd",
  "report_input_tokens",
  "report_output_tokens",
]);

let handle; // undefined = not tried yet, null = tried and failed

/** The open database, or null if it cannot be opened. Opens lazily, once. */
export function db() {
  if (handle !== undefined) return handle;
  try {
    // Imported lazily so a runtime without node:sqlite (an old Node) still
    // serves the tool and only loses storage.
    const { DatabaseSync } = globalThis.process.getBuiltinModule("node:sqlite");
    const file = resolve(process.env.SQLITE_PATH || "./data/gap-scanner.db");
    mkdirSync(dirname(file), { recursive: true });
    const d = new DatabaseSync(file);
    d.exec("PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL; PRAGMA busy_timeout = 5000;");
    migrate(d);
    console.log(`[db] sqlite ready at ${file}`);
    handle = d;
  } catch (err) {
    console.error("[db] sqlite unavailable - leads will NOT be stored:", err?.message || err);
    handle = null;
  }
  return handle;
}

function migrate(d) {
  const cols = Object.entries(LEAD_COLUMNS)
    .map(([c, t]) => `  ${c} ${t}`)
    .join(",\n");
  d.exec(`
    CREATE TABLE IF NOT EXISTS gap_leads (
      id         INTEGER PRIMARY KEY AUTOINCREMENT,
      created_at TEXT NOT NULL DEFAULT (${NOW}),
      updated_at TEXT NOT NULL DEFAULT (${NOW}),
    ${cols}
    );
    CREATE INDEX IF NOT EXISTS gap_leads_created_at_idx ON gap_leads (created_at DESC);
    CREATE INDEX IF NOT EXISTS gap_leads_email_idx      ON gap_leads (email);
    CREATE INDEX IF NOT EXISTS gap_leads_stage_idx      ON gap_leads (stage);

    CREATE TABLE IF NOT EXISTS gap_rate_limits (
      key          TEXT PRIMARY KEY,
      window_start INTEGER NOT NULL,   -- unix ms
      count        INTEGER NOT NULL DEFAULT 0
    );
  `);

  // Columns added to LEAD_COLUMNS after a file was created. SQLite cannot add a
  // UNIQUE column in place, but session_id has been in the table from the start.
  const have = new Set(d.prepare("PRAGMA table_info(gap_leads)").all().map((r) => r.name));
  for (const [c, t] of Object.entries(LEAD_COLUMNS)) {
    if (!have.has(c)) d.exec(`ALTER TABLE gap_leads ADD COLUMN ${c} ${t.replace(/\s+UNIQUE/, "")}`);
  }
}

// node:sqlite binds only null / number / bigint / string / Uint8Array.
function bind(column, value) {
  if (value === undefined || value === null) return null;
  if (JSON_COLUMNS.has(column)) return JSON.stringify(value);
  if (BOOL_COLUMNS.has(column) || typeof value === "boolean") return value ? 1 : 0;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  return String(value);
}

/** Back to the shape the admin screen got from PostgREST. */
function hydrate(row) {
  if (!row) return row;
  const out = { ...row };
  for (const c of JSON_COLUMNS) {
    if (typeof out[c] === "string") {
      try {
        out[c] = JSON.parse(out[c]);
      } catch {
        /* leave the raw text */
      }
    }
  }
  for (const c of BOOL_COLUMNS) if (c in out) out[c] = out[c] === 1;
  return out;
}

// ── Leads ───────────────────────────────────────────────────────────────────

/**
 * Insert, or overwrite every supplied column of the row with the same
 * session_id — the semantics of the old PostgREST `merge-duplicates` upsert,
 * so the "started" and "completed" posts collapse into one row.
 * Throws on failure; api/lead.js runs it inside Promise.allSettled.
 */
export function upsertLead(row) {
  const d = db();
  if (!d) return { skipped: "sqlite" };
  const cols = Object.keys(row).filter((c) => c in LEAD_COLUMNS);
  const sets = cols
    .filter((c) => c !== "session_id")
    .map((c) => `${c} = excluded.${c}`)
    .concat(`updated_at = ${NOW}`);
  d.prepare(
    `INSERT INTO gap_leads (${cols.join(", ")}) VALUES (${cols.map(() => "?").join(", ")})
     ON CONFLICT(session_id) DO UPDATE SET ${sets.join(", ")}`,
  ).run(...cols.map((c) => bind(c, row[c])));
  return { ok: "sqlite" };
}

/**
 * Attach the memo / PDF / cost to an existing row. An UPDATE that matches
 * nothing is a no-op — the right outcome for a share-link visitor who was
 * never a lead (an insert would violate `email NOT NULL`).
 */
export function patchLead(sessionId, patch) {
  const d = db();
  if (!d) return { skipped: "sqlite" };
  const cols = Object.keys(patch).filter((c) => PATCH_COLUMNS.has(c));
  if (!cols.length) return { ok: "sqlite" };
  d.prepare(
    `UPDATE gap_leads SET ${cols.map((c) => `${c} = ?`).join(", ")}, updated_at = ${NOW}
     WHERE session_id = ?`,
  ).run(...cols.map((c) => bind(c, patch[c])), String(sessionId));
  return { ok: "sqlite" };
}

// ── Admin reads ─────────────────────────────────────────────────────────────

/**
 * One page of leads, newest first, plus the filtered total.
 * `columns` comes from api/admin.js's fixed list, never from the request.
 */
export function listLeads({ columns, limit, offset = 0, q = "", completedOnly, withReport }) {
  const d = db();
  if (!d) return null;
  const safe = columns.filter((c) => c in LEAD_COLUMNS || c === "created_at" || c === "updated_at");

  const where = [];
  const args = [];
  if (q) {
    // Parameterised, and LIKE's own wildcards are escaped so a search for
    // "50%" means the text, not a pattern. SQLite's LIKE is case-insensitive
    // for ASCII, which is what PostgREST's ilike gave us.
    const like = `%${q.replace(/[\\%_]/g, (m) => "\\" + m)}%`;
    where.push("(email LIKE ? ESCAPE '\\' OR company LIKE ? ESCAPE '\\' OR name LIKE ? ESCAPE '\\')");
    args.push(like, like, like);
  }
  if (completedOnly) where.push("stage = 'completed'");
  if (withReport) where.push("report_pdf_name IS NOT NULL");
  const w = where.length ? `WHERE ${where.join(" AND ")}` : "";

  const rows = d
    .prepare(`SELECT ${safe.join(", ")} FROM gap_leads ${w} ORDER BY created_at DESC LIMIT ? OFFSET ?`)
    .all(...args, limit, offset)
    .map(hydrate);
  const { n } = d.prepare(`SELECT count(*) AS n FROM gap_leads ${w}`).get(...args);
  return { rows, total: n };
}

/** The PDF and the fields needed to explain its absence. */
export function leadPdf(sessionId) {
  const d = db();
  if (!d) return null;
  return (
    d
      .prepare(
        `SELECT report_pdf, report_pdf_name, report, company, email, created_at
           FROM gap_leads WHERE session_id = ? LIMIT 1`,
      )
      .get(String(sessionId)) ?? { missing: true }
  );
}

/**
 * Spend totals for the admin header — unfiltered on purpose (see CLAUDE.md).
 * Day and month boundaries are UTC; created_at is an ISO string, so plain
 * string comparison orders correctly.
 */
export function reportCosts() {
  const d = db();
  if (!d) return null;
  return d
    .prepare(
      `SELECT
         count(report_cost_usd)                AS reports,
         coalesce(sum(report_cost_usd), 0)     AS total_usd,
         coalesce(sum(CASE WHEN created_at >= strftime('%Y-%m-%dT00:00:00.000Z','now')
                           THEN report_cost_usd END), 0) AS today_usd,
         coalesce(sum(CASE WHEN created_at >= strftime('%Y-%m-01T00:00:00.000Z','now')
                           THEN report_cost_usd END), 0) AS month_usd
       FROM gap_leads`,
    )
    .get();
}

// ── Rate limiting ───────────────────────────────────────────────────────────

/**
 * Fixed-window counters, one row per key. Increments each bucket in order and
 * returns the first key over its ceiling, or null to allow — the contract of
 * the old gap_rate_hit() RPC. Buckets before the offending one are still
 * counted, which is the right direction to fail in.
 *
 * Atomic because node:sqlite is synchronous: no other request runs between the
 * read and the write in this process, and there is only one process (see ONE
 * WRITER above). The transaction is for the disk, not for concurrency.
 */
export function rateHit(buckets) {
  const d = db();
  if (!d) return undefined; // undefined = store not available
  const now = Date.now();
  const upsert = d.prepare(
    `INSERT INTO gap_rate_limits (key, window_start, count) VALUES (?, ?, 1)
     ON CONFLICT(key) DO UPDATE SET
       count        = CASE WHEN ? - window_start >= ? THEN 1 ELSE count + 1 END,
       window_start = CASE WHEN ? - window_start >= ? THEN ? ELSE window_start END
     RETURNING count`,
  );

  d.exec("BEGIN IMMEDIATE");
  try {
    // Opportunistic housekeeping, roughly one call in a hundred.
    if (Math.random() < 0.01) {
      d.prepare("DELETE FROM gap_rate_limits WHERE window_start < ?").run(now - 2 * 86400_000);
    }
    let blocked = null;
    for (const b of buckets) {
      const win = b.windowSec * 1000;
      const { count } = upsert.get(b.key, now, now, win, now, win, now);
      if (count > b.max) {
        blocked = b.key;
        break;
      }
    }
    d.exec("COMMIT");
    return blocked;
  } catch (err) {
    d.exec("ROLLBACK");
    throw err;
  }
}
