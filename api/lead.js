// ─────────────────────────────────────────────────────────────────────────────
// POST /api/lead — the point of the whole exercise.
//
// Every destination is optional and driven by env vars. With none configured
// the endpoint still returns 200 so the tool keeps working; it just logs.
// Configure at least one before you send traffic to this thing.
//
//   SUPABASE_URL + SUPABASE_SERVICE_KEY   → insert into public.gap_leads
//   LEAD_WEBHOOK_URL                      → POST JSON (Zapier / Make / Slack,
//                                           or the Google Apps Script in
//                                           google-sheet/ — see its README)
//   HUBSPOT_TOKEN                         → create/update a HubSpot contact
// ─────────────────────────────────────────────────────────────────────────────

import { captchaOk } from "./_captcha.js";
import {
  DAY,
  HOUR,
  clientIp,
  emailDomain,
  envInt,
  isDisposableDomain,
  isFreeMailDomain,
  limit,
  tooMany,
} from "./_guard.js";

export const config = { maxDuration: 15 };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const str = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");

async function toSupabase(lead) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return { skipped: "supabase" };

  // Upsert on session_id so the "started" post and the later "completed" post
  // (with the score attached) collapse into a single row per assessment.
  const r = await fetch(
    `${url.replace(/\/$/, "")}/rest/v1/gap_leads?on_conflict=session_id`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
        Prefer: "return=minimal,resolution=merge-duplicates",
      },
      body: JSON.stringify([
        {
          session_id: lead.sessionId,
          stage: lead.stage || null,
          email: lead.email,
          name: lead.name || null,
          company: lead.company || null,
          role: lead.role || null,
          website: lead.website || null,
          company_brief: lead.companyBrief || null,
          brief_confidence: lead.briefConfidence || null,
          consent: lead.consent,
          consent_at: lead.consentAt || null,
          consent_version: lead.consentVersion || null,
          score: lead.score,
          band: lead.band,
          audit_risk: lead.auditRisk,
          annual_cost: lead.annualCost,
          profile: lead.profile,
          answers: lead.answers,
          weakest: lead.weakest,
          share_url: lead.shareUrl || null,
          source: lead.source || null,
          demo_clicked: lead.demoClicked,
          demo_clicked_at: lead.demoClickedAt || null,
          demo_placement: lead.demoPlacement || null,
        },
      ]),
    },
  );
  if (!r.ok) throw new Error(`supabase ${r.status}: ${await r.text()}`);
  return { ok: "supabase" };
}

async function toWebhook(lead) {
  const url = process.env.LEAD_WEBHOOK_URL;
  if (!url) return { skipped: "webhook" };

  // The shared secret travels in the BODY, not the query string. A URL leaks in
  // ways a body does not - logs, screenshots, a pasted env var, an error report -
  // and the Google Sheet receiver cannot read custom headers, so the body is the
  // only place left. With this set, the webhook URL on its own is useless.
  const token = process.env.LEAD_WEBHOOK_TOKEN;

  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(token ? { ...lead, token } : lead),
  });
  if (!r.ok) throw new Error(`webhook ${r.status}`);

  // Google Apps Script cannot return a non-200 status, so a rejected post looks
  // identical to a successful one at the HTTP layer. Read the body and treat an
  // explicit {ok:false} as the failure it is, otherwise a bad token silently
  // drops every lead. Anything that is not our JSON is left alone - Zapier,
  // Make and Slack all answer differently and all of them are fine.
  const body = await r.text();
  try {
    const parsed = JSON.parse(body);
    if (parsed && parsed.ok === false) {
      throw new Error(`webhook rejected: ${parsed.error || "unknown"}`);
    }
  } catch (err) {
    if (err instanceof SyntaxError === false) throw err;
  }
  return { ok: "webhook" };
}

async function toHubspot(lead) {
  const token = process.env.HUBSPOT_TOKEN;
  if (!token) return { skipped: "hubspot" };

  const properties = {
    email: lead.email,
    company: lead.company || undefined,
    jobtitle: lead.role || undefined,
    website: lead.website || undefined,
    gap_scanner_stage: lead.stage || undefined,
    gap_scanner_score: lead.score != null ? String(lead.score) : undefined,
    gap_scanner_band: lead.band || undefined,
    gap_scanner_audit_risk: lead.auditRisk != null ? String(lead.auditRisk) : undefined,
    gap_scanner_annual_cost:
      lead.annualCost != null ? String(lead.annualCost) : undefined,
    gap_scanner_weakest: lead.weakest.length ? lead.weakest.join(", ") : undefined,
    gap_scanner_report_url: lead.shareUrl || undefined,
    gap_scanner_demo_clicked: lead.demoClicked ? "true" : undefined,
    gap_scanner_demo_clicked_at: lead.demoClickedAt || undefined,
    // Marketing consent is the field legal will ask for, so it travels with the
    // contact rather than living only in our own table.
    gap_scanner_consent: lead.consent ? "true" : "false",
    gap_scanner_consent_at: lead.consentAt || undefined,
  };
  if (lead.name) {
    const [first, ...rest] = lead.name.split(" ");
    properties.firstname = first;
    if (rest.length) properties.lastname = rest.join(" ");
  }

  const r = await fetch("https://api.hubapi.com/crm/v3/objects/contacts", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ properties }),
  });

  // 409 = contact already exists. Patch it instead of failing the lead.
  if (r.status === 409) {
    const search = await fetch(
      "https://api.hubapi.com/crm/v3/objects/contacts/search",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          filterGroups: [
            {
              filters: [
                { propertyName: "email", operator: "EQ", value: lead.email },
              ],
            },
          ],
          limit: 1,
        }),
      },
    );
    const found = await search.json();
    const id = found?.results?.[0]?.id;
    if (id) {
      await fetch(`https://api.hubapi.com/crm/v3/objects/contacts/${id}`, {
        method: "PATCH",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({ properties }),
      });
      return { ok: "hubspot-updated" };
    }
  }

  if (!r.ok) throw new Error(`hubspot ${r.status}: ${await r.text()}`);
  return { ok: "hubspot" };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // Deliberately no Origin check here: unlike the two AI endpoints this one
  // costs nothing to serve, and a header quirk that loses a lead is the one
  // failure this project cannot afford.
  const ip = clientIp(req);

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: "Malformed request body." });
      return;
    }
  }

  // Honeypot: a hidden field a human never sees, so anything in it is a bot.
  // It must NOT be `website` — that is a real field the prospect fills in, and
  // using it here silently discarded every lead that supplied a URL.
  if (str(body?.hp, 200)) {
    console.warn("[lead] honeypot tripped from", ip);
    res.status(200).json({ ok: true }); // lie: a bot learns nothing from this
    return;
  }

  // Proof that a real browser ran our page, not a script posting JSON. Checked
  // before anything else costs us: it is one HMAC and one hash. It fails open
  // when the server has no secret to sign with, so a misconfiguration cannot be
  // the thing that loses a lead — see api/_captcha.js.
  if (!(await captchaOk(req, res, body))) return;

  const email = str(body?.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: "Enter a valid work email address." });
    return;
  }

  const domain = emailDomain(email);
  if (isDisposableDomain(domain)) {
    res.status(400).json({
      error: "Please use your work email address - we cannot send a report to a temporary inbox.",
    });
    return;
  }

  // Explicit consent is a hard requirement, not a nicety: it is what makes
  // storing these answers and following up lawful, and the form cannot be
  // submitted without it, so a missing flag means the post did not come from
  // our form. That makes it an anti-spam check as much as a legal one.
  const consent = body?.consent === true;
  if (!consent) {
    res.status(400).json({
      error: "Please accept the terms and privacy policy to continue.",
    });
    return;
  }

  // Two ceilings. The per-IP one stops one machine hammering the form; the
  // per-email-domain one is the "X submissions from the same company" rule,
  // and free consumer providers are exempt because gmail.com is not a company.
  const quota = await limit([
    { key: `lead:ip:${ip}`, windowSec: HOUR, max: envInt("MAX_LEADS_PER_IP_HOUR", 10) },
    !isFreeMailDomain(domain) && {
      key: `lead:dom:${domain}`,
      windowSec: DAY,
      max: envInt("MAX_LEADS_PER_DOMAIN_DAY", 20),
    },
  ]);
  if (!quota.ok) {
    console.warn("[lead] rate limited:", quota.key);
    tooMany(
      res,
      quota.key.startsWith("lead:dom:")
        ? "We have already had several assessments from your organisation today. Please contact us directly and we will help from there."
        : "Too many submissions from this connection. Try again later.",
    );
    return;
  }

  const lead = {
    email,
    sessionId: str(body?.sessionId, 80) || `s_${Date.now().toString(36)}`,
    stage: ["started", "completed"].includes(body?.stage) ? body.stage : "started",
    name: str(body?.name, 120),
    company: str(body?.company, 160),
    role: str(body?.role, 120),
    website: str(body?.website, 300),
    companyBrief: str(body?.companyBrief, 6000),
    briefConfidence: ["high", "medium", "low"].includes(body?.briefConfidence)
      ? body.briefConfidence
      : "",
    score: Number.isFinite(body?.score) ? Math.round(body.score) : null,
    band: str(body?.band, 60),
    auditRisk: Number.isFinite(body?.auditRisk) ? Math.round(body.auditRisk) : null,
    annualCost: Number.isFinite(body?.annualCost) ? Math.round(body.annualCost) : null,
    profile: body?.profile && typeof body.profile === "object" ? body.profile : {},
    answers: body?.answers && typeof body.answers === "object" ? body.answers : {},
    weakest: Array.isArray(body?.weakest)
      ? body.weakest.slice(0, 5).map((w) => str(w, 80))
      : [],
    shareUrl: str(body?.shareUrl, 1000),
    source: str(body?.source, 200),
    // A demo click is the buying signal, so it is recorded on the lead itself
    // rather than living only in whatever analytics the marketing site runs.
    // `demoPlacement` is which button, from a fixed set - never free text.
    demoClicked: body?.demoClicked === true,
    demoClickedAt: str(body?.demoClickedAt, 40),
    demoPlacement: ["quick_wins", "footer_cta"].includes(body?.demoPlacement)
      ? body.demoPlacement
      : "",
    // Consent is recorded as given, plus which wording was on screen at the
    // time (src/data/legal.js → CONSENT_VERSION) and when it was ticked. The
    // timestamp is trusted only as far as the client is; `receivedAt` is ours.
    consent,
    consentAt: str(body?.consentAt, 40),
    consentVersion: str(body?.consentVersion, 40),
    receivedAt: new Date().toISOString(),
  };

  const results = await Promise.allSettled([
    toSupabase(lead),
    toWebhook(lead),
    toHubspot(lead),
  ]);

  const failures = results.filter((r) => r.status === "rejected");
  const delivered = results.filter(
    (r) => r.status === "fulfilled" && r.value?.ok,
  ).length;

  for (const f of failures) {
    console.error("[lead] delivery failed:", f.reason?.message || f.reason);
  }

  if (!delivered) {
    // Nothing configured, or everything failed. Log it so the lead is at least
    // recoverable from Vercel's function logs.
    console.warn("[lead] NOT DELIVERED TO ANY DESTINATION:", JSON.stringify(lead));
  }

  // Never block the user on a CRM outage — they have earned their report.
  res.status(200).json({ ok: true, delivered });
}
