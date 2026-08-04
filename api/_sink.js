// ─────────────────────────────────────────────────────────────────────────────
// Late delivery of the written memo, and the PDF made from it.
//
// /api/lead posts the whole lead, twice, and both posts happen before the memo
// exists — it is only finished when /api/report has streamed its last token.
// This module is how that text, and the file rendered from it, catch up with
// the record they belong to.
//
// It is deliberately NOT part of api/lead.js. That endpoint writes a whole row
// and must keep doing so; this one PATCHES a row that already exists, keyed on
// the same session_id, and touches nothing else. Nothing here can blank a field
// the lead flow already captured.
//
// Called from api/report.js once the last token has been written but BEFORE
// res.end() — see the long comment at that call site. The prospect has already
// received and rendered every token by then, so the only visible cost is the
// streaming cursor blinking for another second or so.
//
// Rule 3 still holds: this text came out of the model, it never goes back in.
// ─────────────────────────────────────────────────────────────────────────────

import { pdfFilename, renderReportPdf } from "./_pdf.js";

// The report call has already spent ~37s of its 60s budget by the time we get
// here, and this now runs inside the response window, so it has to be small
// enough that it can never be the thing that hits maxDuration. 37s of memo,
// ~60ms of PDF and 10s worst case here still leaves headroom.
const DELIVER_TIMEOUT_MS = 10000;

// Headroom rather than a real limit — the memo is ~10KB. It exists so a runaway
// generation cannot post something a destination will reject outright.
const MAX_REPORT_CHARS = 40000;

// A text-only memo renders to roughly 25-40KB. Ten times that is a bug, not a
// long report, and base64 in a column is not where a bug should be stored.
const MAX_PDF_BYTES = 400 * 1024;

/**
 * PATCH, not the upsert api/lead.js uses. An upsert here would insert a bare
 * row if the lead post never landed, and that row would violate `email not
 * null`; a PATCH that matches nothing is a no-op, which is the right failure
 * for a share-link visitor who was never a lead.
 */
async function patchLead(sessionId, patch) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return { skipped: "supabase" };

  const r = await fetch(
    `${url.replace(/\/$/, "")}/rest/v1/gap_leads?session_id=eq.${encodeURIComponent(sessionId)}`,
    {
      method: "PATCH",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: "return=minimal",
      },
      body: JSON.stringify(patch),
      signal: AbortSignal.timeout(DELIVER_TIMEOUT_MS),
    },
  );
  if (!r.ok) throw new Error(`supabase ${r.status}: ${await r.text()}`);
  return { ok: "supabase" };
}

/**
 * Render the PDF. Returns null rather than throwing: a memo stored without its
 * file is still a readable row on the admin screen — and the memo is what the
 * prospect actually saw — whereas a throw here would take the memo down with
 * the file. `[report] memo stored without a PDF` in the log is the signal.
 */
async function buildPdf(meta, markdown) {
  try {
    const bytes = await renderReportPdf({ ...meta, markdown });
    if (bytes.length > MAX_PDF_BYTES) {
      console.warn(`[report] pdf too large (${bytes.length} bytes), not stored`);
      return null;
    }
    return {
      report_pdf: Buffer.from(bytes).toString("base64"),
      report_pdf_name: pdfFilename(meta),
      report_pdf_bytes: bytes.length,
    };
  } catch (err) {
    console.error("[report] pdf render failed:", err?.message || err);
    return null;
  }
}

/**
 * Attach the finished memo, and the PDF rendered from it, to an existing lead
 * record. Never throws: the report has already reached the prospect by the time
 * this runs, so there is nothing left to fail. Everything lands in the log.
 *
 * `meta` carries the scored figures for the PDF header — they come from the
 * server's own computeResults, not from the browser.
 */
export async function deliverReport({ sessionId, email, report, meta, cost }) {
  const markdown = typeof report === "string" ? report.trim().slice(0, MAX_REPORT_CHARS) : "";
  if (!sessionId || !markdown) return 0;

  const pdf = await buildPdf({ ...meta, email }, markdown);

  // Supabase only. The Google Sheet destination is not a target here: a base64
  // PDF is neither readable in a cell nor within Sheets' 50,000-character
  // limit, and splitting the memo across two stores means two answers to
  // "what did we tell them". api/lead.js still posts the lead itself to both.
  const [result] = await Promise.allSettled([
    patchLead(sessionId, { report: markdown, ...(pdf || {}), ...(cost || {}) }),
  ]);

  if (result.status === "rejected") {
    console.error("[report] memo delivery failed:", result.reason?.message || result.reason);
    console.warn(`[report] memo NOT STORED for session ${sessionId}`);
    return 0;
  }
  if (result.value?.skipped) {
    console.warn("[report] Supabase is not configured - memo not stored");
    return 0;
  }
  if (!pdf) console.warn(`[report] memo stored without a PDF for session ${sessionId}`);
  return 1;
}
