// ─────────────────────────────────────────────────────────────────────────────
// POST /api/admin — the only way to read anything back out of gap_leads.
//
// Everything else in this project writes. This reads, which makes it the one
// endpoint where a mistake is a disclosure rather than a lost lead: the table
// holds names, work emails, employers, their answers and their consent records.
// Three things follow from that and none of them are optional.
//
//   1. The service key never leaves the server. The browser talks to this
//      function; this function talks to Supabase. There is no anon-key path and
//      RLS stays enabled with no policies, so a leaked anon key reads nothing.
//   2. The password is compared in constant time and is never echoed back. A
//      successful login mints a short-lived HMAC token instead, so the password
//      itself is sent once per session rather than on every request.
//   3. Login is rate limited per IP, through the same shared counter as
//      everything else (api/_guard.js). A password is only as good as the
//      number of guesses allowed against it.
//
// Set ADMIN_PASSWORD in Vercel → Settings → Environment Variables. With it
// unset this endpoint answers 503 to everything, including login — an admin
// screen that is reachable but unconfigured is worse than one that is not
// there, because it looks like it is protecting something.
// ─────────────────────────────────────────────────────────────────────────────

import { createHmac, timingSafeEqual } from "node:crypto";
import { HOUR, clientIp, envInt, limit, originOk, tooMany, wrongOrigin } from "./_guard.js";

export const config = { maxDuration: 30 };

// Long enough to work through a morning's leads, short enough that a token left
// in a closed laptop's sessionStorage is not a standing key.
const TOKEN_TTL_SEC = 8 * 3600;

// The list is a table on screen; anything past this is a scroll nobody does.
const PAGE_SIZE = 100;

// Columns added after the first release. PostgREST rejects the *entire* select
// if one name is unknown, so naming these unconditionally would black out the
// whole screen on a database that has not had schema.sql re-run — the drift
// failure CLAUDE.md warns about, in read form. They are dropped and retried
// instead, so an un-migrated table costs you the columns, not the page.
const OPTIONAL_COLUMNS = ["report_cost_usd", "report_input_tokens", "report_output_tokens"];

// Columns the list returns. `report_pdf` is deliberately absent — it is base64
// and would make a 100-row page tens of megabytes. It is fetched one row at a
// time by the `pdf` action instead.
const LIST_COLUMNS = [
  "session_id",
  "created_at",
  "updated_at",
  "stage",
  "email",
  "name",
  "company",
  "website",
  "score",
  "band",
  "audit_risk",
  "annual_cost",
  "weakest",
  "share_url",
  "source",
  "consent",
  "consent_at",
  "consent_version",
  "demo_clicked",
  "demo_clicked_at",
  "demo_placement",
  "report_pdf_name",
  "report_pdf_bytes",
  ...OPTIONAL_COLUMNS,
];

const BASE_COLUMNS = LIST_COLUMNS.filter((c) => !OPTIONAL_COLUMNS.includes(c));

function json(res, status, body) {
  res.status(status).json(body);
}

function supabase(path, init = {}) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;
  return fetch(`${url.replace(/\/$/, "")}/rest/v1/${path}`, {
    ...init,
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      "Content-Type": "application/json",
      ...(init.headers || {}),
    },
    signal: AbortSignal.timeout(20000),
  });
}

// ── Auth ────────────────────────────────────────────────────────────────────

/**
 * Length-independent compare. `timingSafeEqual` throws on a length mismatch,
 * which is itself a signal, so both sides are hashed to a fixed 32 bytes first.
 */
function samePassword(supplied, actual) {
  const a = createHmac("sha256", "gap-scanner-compare").update(String(supplied)).digest();
  const b = createHmac("sha256", "gap-scanner-compare").update(String(actual)).digest();
  return timingSafeEqual(a, b);
}

function sign(payload, secret) {
  const body = Buffer.from(JSON.stringify(payload)).toString("base64url");
  const mac = createHmac("sha256", secret).update(body).digest("base64url");
  return `${body}.${mac}`;
}

/**
 * The token is signed with ADMIN_PASSWORD itself, which means changing the
 * password invalidates every token already issued. That is the behaviour you
 * want from a password change.
 */
function verify(token, secret) {
  if (typeof token !== "string" || !token.includes(".")) return null;
  const [body, mac] = token.split(".");
  const expected = createHmac("sha256", secret).update(body).digest("base64url");
  if (mac.length !== expected.length) return null;
  if (!timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return null;

  try {
    const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
    if (!payload || typeof payload.exp !== "number" || payload.exp * 1000 < Date.now()) return null;
    return payload;
  } catch {
    return null;
  }
}

// ── Actions ─────────────────────────────────────────────────────────────────

async function list(res, body) {
  const params = new URLSearchParams();
  params.set("order", "created_at.desc");
  params.set("limit", String(PAGE_SIZE));
  if (Number.isInteger(body?.offset) && body.offset > 0) {
    params.set("offset", String(Math.min(body.offset, 10000)));
  }

  // Free text, but it never reaches a model and never reaches SQL as SQL —
  // PostgREST takes it as a value in a parameterised filter. Commas and
  // parentheses are the two characters that would break OUT of the `or=(…)`
  // grouping, so they go.
  const q = typeof body?.q === "string" ? body.q.trim().slice(0, 80).replace(/[(),*]/g, " ") : "";
  if (q) {
    params.set("or", `(email.ilike.*${q}*,company.ilike.*${q}*,name.ilike.*${q}*)`);
  }
  if (body?.completedOnly === true) params.set("stage", "eq.completed");
  if (body?.withReport === true) params.set("report_pdf_name", "not.is.null");

  const fetchPage = async (columns) => {
    params.set("select", columns.join(","));
    return supabase(`gap_leads?${params}`, { headers: { Prefer: "count=estimated" } });
  };

  let r = await fetchPage(LIST_COLUMNS);
  if (!r) return json(res, 503, { error: "Supabase is not configured on the server." });

  // 42703 is Postgres' undefined_column. Retry once without the columns added
  // after the first release rather than failing the whole screen.
  if (r.status === 400) {
    const detail = await r.text();
    if (detail.includes("42703")) {
      console.warn("[admin] gap_leads is missing newer columns - re-run supabase/schema.sql");
      r = await fetchPage(BASE_COLUMNS);
    } else {
      console.error("[admin] list failed:", r.status, detail);
      return json(res, 502, { error: "Could not read the leads table." });
    }
  }

  if (!r.ok) {
    console.error("[admin] list failed:", r.status, await r.text());
    return json(res, 502, { error: "Could not read the leads table." });
  }

  const rows = await r.json();
  const range = r.headers.get("content-range") || "";
  const total = Number(range.split("/")[1]);

  return json(res, 200, {
    rows,
    total: Number.isFinite(total) ? total : rows.length,
    pageSize: PAGE_SIZE,
    costs: await spend(),
  });
}

/**
 * The spend figures for the header. Never throws — a failed aggregate should
 * cost you the totals line, not the list of leads underneath it.
 */
async function spend() {
  try {
    const r = await supabase("rpc/gap_report_costs", { method: "POST", body: "{}" });
    if (!r || !r.ok) {
      if (r) console.error("[admin] cost totals failed:", r.status, await r.text());
      return null;
    }
    // The function returns a one-row table, so PostgREST sends an array.
    const [row] = await r.json();
    return row ?? null;
  } catch (err) {
    console.error("[admin] cost totals failed:", err?.message || err);
    return null;
  }
}

async function pdf(res, body) {
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim().slice(0, 80) : "";
  if (!sessionId) return json(res, 400, { error: "No record specified." });

  const params = new URLSearchParams({
    select: "report_pdf,report_pdf_name,report,company,email,created_at",
    session_id: `eq.${sessionId}`,
    limit: "1",
  });

  const r = await supabase(`gap_leads?${params}`);
  if (!r) return json(res, 503, { error: "Supabase is not configured on the server." });
  if (!r.ok) {
    console.error("[admin] pdf fetch failed:", r.status, await r.text());
    return json(res, 502, { error: "Could not read that record." });
  }

  const row = (await r.json())[0];
  if (!row) return json(res, 404, { error: "No such record." });
  if (!row.report_pdf) {
    // Distinguish the two "no PDF" cases: an assessment that was abandoned
    // before the memo, versus one where the render itself failed. They need
    // different actions from whoever is looking at the screen.
    return json(res, 404, {
      error: row.report
        ? "The memo is stored but its PDF was never rendered."
        : "This assessment has no written report - it was abandoned before the results screen.",
    });
  }

  return json(res, 200, {
    filename: row.report_pdf_name || "gap-scanner-report.pdf",
    pdf: row.report_pdf,
  });
}

// ── Handler ─────────────────────────────────────────────────────────────────

export default async function handler(req, res) {
  if (req.method !== "POST") {
    return json(res, 405, { error: "Method not allowed" });
  }

  // Unlike /api/lead this one is worth protecting from a page on someone else's
  // domain: a foreign origin driving it is either a phishing shell around our
  // admin screen or an attempt to use a logged-in browser as a proxy.
  if (!originOk(req)) return wrongOrigin(res);

  const secret = process.env.ADMIN_PASSWORD;
  if (!secret) {
    console.warn("[admin] ADMIN_PASSWORD is not set - refusing every request");
    return json(res, 503, { error: "The admin area is not configured on this deployment." });
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      return json(res, 400, { error: "Malformed request body." });
    }
  }

  if (body?.action === "login") {
    const ip = clientIp(req);
    const quota = await limit([
      { key: `admin:ip:${ip}`, windowSec: HOUR, max: envInt("MAX_ADMIN_LOGINS_PER_IP_HOUR", 10) },
    ]);
    if (!quota.ok) {
      console.warn("[admin] login rate limited:", quota.key);
      return tooMany(res, "Too many attempts. Try again later.");
    }

    if (!samePassword(body?.password ?? "", secret)) {
      console.warn("[admin] failed login from", ip);
      // Deliberately vague, and deliberately the same shape as every other
      // failure here: a wrong password should not be distinguishable from a
      // malformed one.
      return json(res, 401, { error: "Incorrect password." });
    }

    const exp = Math.floor(Date.now() / 1000) + TOKEN_TTL_SEC;
    return json(res, 200, { token: sign({ exp }, secret), expiresAt: exp * 1000 });
  }

  if (!verify(body?.token, secret)) {
    return json(res, 401, { error: "Session expired. Sign in again." });
  }

  try {
    if (body?.action === "list") return await list(res, body);
    if (body?.action === "pdf") return await pdf(res, body);
    return json(res, 400, { error: "Unknown action." });
  } catch (err) {
    console.error("[admin] failed:", err?.message || err);
    return json(res, 502, { error: "That did not work. Check the function log." });
  }
}
