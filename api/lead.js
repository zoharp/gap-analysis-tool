// ─────────────────────────────────────────────────────────────────────────────
// POST /api/lead — the point of the whole exercise.
//
// Every destination is optional and driven by env vars. With none configured
// the endpoint still returns 200 so the tool keeps working; it just logs.
// Configure at least one before you send traffic to this thing.
//
//   SUPABASE_URL + SUPABASE_SERVICE_KEY   → insert into public.gap_leads
//   LEAD_WEBHOOK_URL                      → POST JSON (Zapier / Make / Slack)
//   HUBSPOT_TOKEN                         → create/update a HubSpot contact
// ─────────────────────────────────────────────────────────────────────────────

export const config = { maxDuration: 15 };

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[a-z]{2,}$/i;

const WINDOW_MS = 60 * 60 * 1000;
const MAX_PER_WINDOW = 10;
const hits = new Map();

function rateLimited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) ?? []).filter((t) => now - t < WINDOW_MS);
  if (list.length >= MAX_PER_WINDOW) return true;
  list.push(now);
  hits.set(ip, list);
  if (hits.size > 5000) hits.clear();
  return false;
}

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
          website: lead.website || null,
          company_brief: lead.companyBrief || null,
          brief_confidence: lead.briefConfidence || null,
          score: lead.score,
          band: lead.band,
          audit_risk: lead.auditRisk,
          annual_cost: lead.annualCost,
          profile: lead.profile,
          answers: lead.answers,
          weakest: lead.weakest,
          share_url: lead.shareUrl || null,
          source: lead.source || null,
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
  const r = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(lead),
  });
  if (!r.ok) throw new Error(`webhook ${r.status}`);
  return { ok: "webhook" };
}

async function toHubspot(lead) {
  const token = process.env.HUBSPOT_TOKEN;
  if (!token) return { skipped: "hubspot" };

  const properties = {
    email: lead.email,
    company: lead.company || undefined,
    website: lead.website || undefined,
    gap_scanner_stage: lead.stage || undefined,
    gap_scanner_score: lead.score != null ? String(lead.score) : undefined,
    gap_scanner_band: lead.band || undefined,
    gap_scanner_audit_risk: lead.auditRisk != null ? String(lead.auditRisk) : undefined,
    gap_scanner_annual_cost:
      lead.annualCost != null ? String(lead.annualCost) : undefined,
    gap_scanner_weakest: lead.weakest.length ? lead.weakest.join(", ") : undefined,
    gap_scanner_report_url: lead.shareUrl || undefined,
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

  const ip =
    (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown";
  if (rateLimited(ip)) {
    res.status(429).json({ error: "Too many submissions. Try again later." });
    return;
  }

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: "Malformed request body." });
      return;
    }
  }

  // Honeypot: a real user never fills a field they cannot see.
  if (str(body?.website, 200)) {
    res.status(200).json({ ok: true });
    return;
  }

  const email = str(body?.email, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    res.status(400).json({ error: "Enter a valid work email address." });
    return;
  }

  const lead = {
    email,
    sessionId: str(body?.sessionId, 80) || `s_${Date.now().toString(36)}`,
    stage: ["started", "completed"].includes(body?.stage) ? body.stage : "started",
    name: str(body?.name, 120),
    company: str(body?.company, 160),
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
