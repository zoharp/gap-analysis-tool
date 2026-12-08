/**
 * ─────────────────────────────────────────────────────────────────────────────
 * Orcanos Gap Scanner — Google Sheet lead sink
 *
 * This is NOT part of the deployed app. It is an Apps Script bound to a Google
 * Sheet; its web-app URL goes in the LEAD_WEBHOOK_URL env var on the server (Fly secret) and
 * api/lead.js POSTs each lead to it. See README.md in this folder for setup.
 *
 * The one thing it has to get right: api/lead.js posts TWICE per assessment —
 * once as `stage: "started"` when the details form is submitted, and again as
 * `stage: "completed"` with the score attached. Both carry the same sessionId.
 * The SQLite store collapses them with an upsert on session_id; this script does the
 * same by hand, so one prospect is one row, not two.
 * ─────────────────────────────────────────────────────────────────────────────
 */

// Must match the LEAD_WEBHOOK_TOKEN env var on the server (Fly secret).
//
// Empty means the script REFUSES EVERYTHING, not that it accepts everything.
// That is deliberate: pasting an updated version of this file over a working
// deployment resets this line, and an open endpoint that looks healthy is worse
// than a closed one that obviously is not. Set it before you deploy.
var SHARED_TOKEN = "";

var SHEET_NAME = "Leads";

// Column order is the sheet's contract. Append new fields at the END — inserting
// one in the middle shifts every existing row's data one column across.
var COLUMNS = [
  "receivedAt",
  "stage",
  "email",
  "name",
  "company",
  "role",
  "website",
  "score",
  "band",
  "auditRisk",
  "annualCost",
  "weakest",
  "briefConfidence",
  "consent",
  "consentAt",
  "consentVersion",
  "shareUrl",
  "source",
  "sessionId",
  "profile",
  "answers",
  "companyBrief",
  // Appended in v3.1.10. New fields go at the END - see the note above.
  "demoClicked",
  "demoClickedAt",
  "demoPlacement",
];

var KEY_COLUMN = "sessionId";

// ── Entry points ────────────────────────────────────────────────────────────

function doPost(e) {
  try {
    if (!e || !e.postData || !e.postData.contents) return deny();

    var lead = JSON.parse(e.postData.contents);

    // Preferred: the token arrives in the body, so it never sits in a URL that
    // could be logged or shoulder-read. `?token=` is still accepted for anything
    // that can only send a URL, but api/lead.js uses the body.
    var supplied = (lead && lead.token) || (e.parameter && e.parameter.token) || "";
    if (!authorised(supplied)) return deny();
    if (lead) delete lead.token; // never let the secret reach a cell

    if (!lead || !lead.email) return reply({ ok: false, error: "no email" });

    // Two requests can post at the same moment. Without the lock they
    // can both read the same lastRow and one overwrites the other.
    var lock = LockService.getScriptLock();
    lock.waitLock(25000);
    try {
      var action = save(lead);
      return reply({ ok: true, action: action });
    } finally {
      lock.releaseLock();
    }
  } catch (err) {
    // Apps Script cannot return a non-200 status, but api/lead.js reads this
    // body and treats {ok:false} as a failure, so it does surface in the server
    // logs. The full detail stays here: View → Executions.
    console.error("lead failed: " + (err && err.message ? err.message : err));
    return reply({ ok: false, error: "write failed" });
  }
}

/**
 * A health check for whoever holds the token. Unauthenticated callers get a bare
 * {ok:false} - the deployment has to be world-reachable, so it should not also
 * announce what it is or what it is attached to.
 */
function doGet(e) {
  if (!authorised(e && e.parameter ? e.parameter.token : "")) return deny();
  return reply({ ok: true, service: "gap-scanner lead sink" });
}

/**
 * Length-checked, non-short-circuiting compare. A plain `!==` returns as soon as
 * two characters differ, which in principle leaks the token a character at a
 * time; this always walks the whole string.
 */
function authorised(supplied) {
  // Fail closed. See the note on SHARED_TOKEN above.
  if (!SHARED_TOKEN) {
    console.error("SHARED_TOKEN is not set - refusing every request until it is");
    return false;
  }
  if (typeof supplied !== "string" || supplied.length !== SHARED_TOKEN.length) return false;
  var diff = 0;
  for (var i = 0; i < SHARED_TOKEN.length; i++) {
    diff |= supplied.charCodeAt(i) ^ SHARED_TOKEN.charCodeAt(i);
  }
  return diff === 0;
}

/** Identical answer for a bad token, a malformed body and a probe. */
function deny() {
  return reply({ ok: false });
}

// ── The write ───────────────────────────────────────────────────────────────

function save(lead) {
  var sheet = getSheet();
  var row = rowFrom(lead);
  var keyIndex = COLUMNS.indexOf(KEY_COLUMN);
  var existing = findRow(sheet, keyIndex, row[keyIndex]);

  if (!existing) {
    sheet.appendRow(row);
    return "appended";
  }

  // Merge rather than replace. The "completed" post carries everything, but if a
  // later post ever omits a field we do not want it blanking what we already
  // have — an empty cell reads as "we never captured it", which is a lie.
  var range = sheet.getRange(existing, 1, 1, COLUMNS.length);
  var current = range.getValues()[0];
  for (var i = 0; i < COLUMNS.length; i++) {
    if (row[i] !== "" && row[i] !== null && row[i] !== undefined) current[i] = row[i];
  }
  range.setValues([current]);
  return "updated";
}

function findRow(sheet, keyIndex, key) {
  if (!key) return 0;
  var last = sheet.getLastRow();
  if (last < 2) return 0;
  var keys = sheet.getRange(2, keyIndex + 1, last - 1, 1).getValues();
  for (var i = keys.length - 1; i >= 0; i--) {
    if (String(keys[i][0]) === String(key)) return i + 2; // +2: 1-based, skip header
  }
  return 0;
}

function getSheet() {
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  var sheet = ss.getSheetByName(SHEET_NAME) || ss.insertSheet(SHEET_NAME);
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(COLUMNS);
    sheet.getRange(1, 1, 1, COLUMNS.length).setFontWeight("bold");
    sheet.setFrozenRows(1);
  }
  return sheet;
}

// ── Shaping ─────────────────────────────────────────────────────────────────

function rowFrom(lead) {
  var values = {
    receivedAt: lead.receivedAt || new Date().toISOString(),
    stage: lead.stage,
    email: lead.email,
    name: lead.name,
    company: lead.company,
    role: lead.role,
    website: lead.website,
    score: num(lead.score),
    band: lead.band,
    auditRisk: num(lead.auditRisk),
    annualCost: num(lead.annualCost),
    weakest: Array.isArray(lead.weakest) ? lead.weakest.join(", ") : "",
    briefConfidence: lead.briefConfidence,
    consent: lead.consent === true ? "yes" : "",
    consentAt: lead.consentAt,
    consentVersion: lead.consentVersion,
    shareUrl: lead.shareUrl,
    source: lead.source,
    sessionId: lead.sessionId,
    profile: json(lead.profile),
    answers: json(lead.answers),
    companyBrief: lead.companyBrief,
    // Empty rather than "no" when it has not happened, so the merge in save()
    // leaves it alone. A demo click can only ever turn this on, never back off.
    demoClicked: lead.demoClicked === true ? "yes" : "",
    demoClickedAt: lead.demoClickedAt,
    demoPlacement: lead.demoPlacement,
  };
  return COLUMNS.map(function (c) {
    return cell(values[c]);
  });
}

function num(v) {
  return typeof v === "number" && isFinite(v) ? v : "";
}

function json(v) {
  return v && typeof v === "object" && Object.keys(v).length ? JSON.stringify(v) : "";
}

/**
 * companyBrief is model-written from a site we do not control, so a value could
 * begin with = + - or @ and Sheets would evaluate it as a formula. Quote-prefix
 * those so they stay text.
 */
function cell(v) {
  if (v === null || v === undefined) return "";
  if (typeof v === "number") return v;
  var s = String(v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function reply(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(
    ContentService.MimeType.JSON,
  );
}
