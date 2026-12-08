// ─────────────────────────────────────────────────────────────────────────────
// POST /api/admin — the only way to read anything back out of gap_leads.
//
// Everything else in this project writes. This reads, which makes it the one
// endpoint where a mistake is a disclosure rather than a lost lead: the table
// holds names, work emails, employers, their answers and their consent records.
// Three things follow from that and none of them are optional.
//
//   1. The database never leaves the server. The browser talks to this
//      function; this function reads the SQLite file (api/_db.js). There is no
//      other path to the data.
//   2. The password is compared in constant time and is never echoed back. A
//      successful login mints a short-lived HMAC token instead, so the password
//      itself is sent once per session rather than on every request.
//   3. Login is rate limited per IP, through the same shared counter as
//      everything else (api/_guard.js). A password is only as good as the
//      number of guesses allowed against it.
//
// Set ADMIN_PASSWORD as a secret (`fly secrets set ADMIN_PASSWORD=...`). With it
// unset this endpoint answers 503 to everything, including login — an admin
// screen that is reachable but unconfigured is worse than one that is not
// there, because it looks like it is protecting something.
// ─────────────────────────────────────────────────────────────────────────────

import { createHmac, timingSafeEqual } from "node:crypto";
import { leadPdf, listLeads, reportCosts } from "./_db.js";
import { HOUR, clientIp, envInt, limit, originOk, tooMany, wrongOrigin } from "./_guard.js";

export const config = { maxDuration: 30 };

// Long enough to work through a morning's leads, short enough that a token left
// in a closed laptop's sessionStorage is not a standing key.
const TOKEN_TTL_SEC = 8 * 3600;

// The list is a table on screen; anything past this is a scroll nobody does.
const PAGE_SIZE = 100;

// Columns the list returns. Every one exists, because api/_db.js adds any
// missing column when it opens the file — the PostgREST "drop and retry on
// 42703" dance is no longer needed. `report_pdf` is deliberately absent — it is base64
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
  "report_cost_usd",
  "report_input_tokens",
  "report_output_tokens",
];

function json(res, status, body) {
  res.status(status).json(body);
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

function list(res, body) {
  const offset = Number.isInteger(body?.offset) && body.offset > 0 ? Math.min(body.offset, 10000) : 0;
  // Free text, but it never reaches a model and never reaches SQL as SQL —
  // listLeads() binds it as a parameter and escapes LIKE's wildcards.
  const q = typeof body?.q === "string" ? body.q.trim().slice(0, 80) : "";

  const page = listLeads({
    columns: LIST_COLUMNS,
    limit: PAGE_SIZE,
    offset,
    q,
    completedOnly: body?.completedOnly === true,
    withReport: body?.withReport === true,
  });
  if (!page) return json(res, 503, { error: "The lead store is not available on the server." });

  return json(res, 200, {
    rows: page.rows,
    total: page.total,
    pageSize: PAGE_SIZE,
    costs: spend(),
  });
}

/**
 * The spend figures for the header. Never throws — a failed aggregate should
 * cost you the totals line, not the list of leads underneath it.
 */
function spend() {
  try {
    return reportCosts();
  } catch (err) {
    console.error("[admin] cost totals failed:", err?.message || err);
    return null;
  }
}

function pdf(res, body) {
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim().slice(0, 80) : "";
  if (!sessionId) return json(res, 400, { error: "No record specified." });

  const row = leadPdf(sessionId);
  if (!row) return json(res, 503, { error: "The lead store is not available on the server." });
  if (row.missing) return json(res, 404, { error: "No such record." });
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
    if (body?.action === "list") return list(res, body);
    if (body?.action === "pdf") return pdf(res, body);
    return json(res, 400, { error: "Unknown action." });
  } catch (err) {
    console.error("[admin] failed:", err?.message || err);
    return json(res, 502, { error: "That did not work. Check the function log." });
  }
}
