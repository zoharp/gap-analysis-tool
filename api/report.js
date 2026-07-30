// ─────────────────────────────────────────────────────────────────────────────
// POST /api/report — the ONE Claude call in the whole product.
//
// The API key never reaches the browser. The client sends only id-maps; this
// function re-derives the score with the same module the UI uses and builds the
// prompt itself, so there is no free-text path from the browser to the model.
//
// The response is streamed as plain text so the first token appears in about a
// second and the request never sits idle against the platform timeout.
// ─────────────────────────────────────────────────────────────────────────────

import Anthropic from "@anthropic-ai/sdk";
import { PROFILE_QUESTIONS } from "../src/data/profile.js";
import { questionsFor } from "../src/data/questions.js";
import { computeResults } from "../src/lib/scoring.js";
import { buildReportPrompt } from "../src/lib/prompt.js";
import {
  DAY,
  HOUR,
  clientIp,
  emailDomain,
  envInt,
  isFreeMailDomain,
  limit,
  originOk,
  tooMany,
  wrongOrigin,
} from "./_guard.js";

export const config = { maxDuration: 60 };

const MODEL = "claude-opus-5";

// ── Payload validation: ids only, nothing free-form ─────────────────────────
function cleanProfile(raw) {
  if (!raw || typeof raw !== "object") return null;
  const out = {};
  for (const q of PROFILE_QUESTIONS) {
    const value = raw[q.id];
    const valid = (v) => typeof v === "string" && q.options.some((o) => o.id === v);

    if (q.multi) {
      // Multi-select: keep only recognised ids, require at least one, and cap
      // the length so a padded array cannot bloat the prompt.
      if (!Array.isArray(value)) return null;
      const picked = [...new Set(value.filter(valid))].slice(0, q.options.length);
      if (!picked.length) return null;
      out[q.id] = picked;
    } else {
      if (!valid(value)) return null;
      out[q.id] = value;
    }
  }
  return out;
}

function cleanAnswers(raw, profile) {
  if (!raw || typeof raw !== "object") return null;
  const asked = questionsFor(profile);
  const out = {};
  for (const q of asked) {
    const value = raw[q.id];
    if (typeof value !== "string") continue;
    if (q.options.some((o) => o.id === value)) out[q.id] = value;
  }
  return out;
}

function cleanLead(raw) {
  if (!raw || typeof raw !== "object") return {};
  const trim = (v, n) => (typeof v === "string" ? v.trim().slice(0, n) : "");
  return { company: trim(raw.company, 120), name: trim(raw.name, 120) };
}

export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(500).json({
      error:
        "ANTHROPIC_API_KEY is not configured on the server. Add it in Vercel → Settings → Environment Variables.",
    });
    return;
  }

  // This is the expensive endpoint (~$0.09 a call), so it gets the origin check
  // as well as the quotas.
  if (!originOk(req)) {
    wrongOrigin(res);
    return;
  }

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

  const profile = cleanProfile(body?.profile);
  if (!profile) {
    res.status(400).json({ error: "Incomplete or invalid profile." });
    return;
  }

  const answers = cleanAnswers(body?.answers, profile);
  if (!answers || Object.keys(answers).length < 4) {
    res.status(400).json({ error: "Not enough answers to generate a report." });
    return;
  }

  // ── Quotas ────────────────────────────────────────────────────────────────
  // Only counted once the payload is known-good, so a malformed flood cannot
  // spend a real prospect's allowance.
  //
  // `body.email` is used for ONE thing: the per-organisation bucket. It is
  // never passed to cleanLead and never reaches the prompt (rule 3) — only its
  // domain is hashed into a counter key. Share links carry no email, which is
  // why that bucket is conditional rather than required.
  const domain = emailDomain(typeof body?.email === "string" ? body.email : "");
  const quota = await limit([
    { key: `report:ip:${ip}`, windowSec: HOUR, max: envInt("MAX_REPORTS_PER_IP_HOUR", 6) },
    domain && !isFreeMailDomain(domain) && {
      key: `report:dom:${domain}`,
      windowSec: DAY,
      max: envInt("MAX_REPORTS_PER_DOMAIN_DAY", 20),
    },
    // Absolute daily ceiling on the Anthropic spend, whatever shape the traffic
    // arrives in. Raise it deliberately, not reflexively.
    { key: "report:global:day", windowSec: DAY, max: envInt("MAX_REPORTS_PER_DAY", 300) },
  ]);
  if (!quota.ok) {
    console.warn("[report] rate limited:", quota.key);
    tooMany(
      res,
      quota.key === "report:global:day"
        ? "The assessment engine is at its daily limit. Your score and findings above are complete - contact us and we will send the written report."
        : "Too many reports generated from here. Your score and findings above are unaffected. Try again later.",
    );
    return;
  }

  const rate =
    Number.isFinite(body?.hourlyRate) && body.hourlyRate > 0 && body.hourlyRate < 500
      ? Math.round(body.hourlyRate)
      : undefined;

  // The brief is server-authored (by /api/enrich) but round-trips through the
  // client, so treat it as untrusted: cap it hard and let buildReportPrompt
  // fence it as unverified background rather than instructions.
  const brief =
    typeof body?.brief === "string" ? body.brief.slice(0, 4000) : "";

  const results = computeResults(profile, answers, rate);
  const prompt = buildReportPrompt(results, cleanLead(body?.lead), brief);

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-transform");
  res.setHeader("X-Accel-Buffering", "no");

  const client = new Anthropic();

  try {
    const stream = client.messages.stream({
      model: MODEL,
      max_tokens: 8000,
      // Adaptive thinking is on by default on Opus 5. `medium` effort keeps the
      // report sharp while holding latency and cost down — raise to "high" if
      // you want deeper analysis and can accept a slower page.
      output_config: { effort: "medium" },
      messages: [{ role: "user", content: prompt }],
    });

    stream.on("text", (delta) => {
      res.write(delta);
    });

    const final = await stream.finalMessage();

    if (final.stop_reason === "refusal") {
      res.write(
        "\n\n_The assessment engine declined to complete this report. Please contact us directly and we will produce it manually._",
      );
    }
    res.end();
  } catch (err) {
    console.error("[report] generation failed:", err?.message || err);
    if (res.headersSent && res.writableEnded === false) {
      res.write(
        "\n\n_The report was interrupted. Your score and findings above are complete and unaffected - reload to try the written assessment again._",
      );
      res.end();
    } else {
      res.status(502).json({ error: "Report generation failed." });
    }
  }
}
