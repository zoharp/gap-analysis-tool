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
import { computeResults, encodeState } from "../src/lib/scoring.js";
import { BANDS, BENCHMARK_SOURCE } from "../src/data/benchmarks.js";
import { buildReportPrompt } from "../src/lib/prompt.js";
import { deliverReport } from "./_sink.js";
import { captchaOk } from "./_captcha.js";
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

// Anthropic list price for MODEL, dollars per million tokens. Cache writes are
// 1.25x input and cache reads 0.1x, per the pricing docs.
//
// This table and MODEL have to move together — a model swap that leaves these
// numbers behind produces a cost column that is confidently wrong, which is
// worse than no cost column. There is no API that reports the dollar figure, so
// it cannot be derived; it can only be kept in step by hand.
const PRICE_PER_MTOK = {
  input: 5.0,
  output: 25.0,
  cacheWrite: 6.25,
  cacheRead: 0.5,
};

/**
 * What this one report cost, from the usage the API reported. Returns null if
 * the stream never produced usage, so a missing number is stored as NULL rather
 * than as a confident $0.00.
 */
function costOf(usage) {
  if (!usage) return null;
  const input = usage.input_tokens ?? 0;
  const output = usage.output_tokens ?? 0;
  const cacheWrite = usage.cache_creation_input_tokens ?? 0;
  const cacheRead = usage.cache_read_input_tokens ?? 0;

  const dollars =
    (input * PRICE_PER_MTOK.input +
      output * PRICE_PER_MTOK.output +
      cacheWrite * PRICE_PER_MTOK.cacheWrite +
      cacheRead * PRICE_PER_MTOK.cacheRead) /
    1_000_000;

  return {
    // Six decimals: a report is ~$0.09, so cents would round most of the
    // signal away and the daily total would drift.
    report_cost_usd: Math.round(dollars * 1e6) / 1e6,
    // Cache tokens are folded into the input count rather than given their own
    // columns — they are billing detail, and the cost figure already reflects
    // the rate difference.
    report_input_tokens: input + cacheWrite + cacheRead,
    report_output_tokens: output,
  };
}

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

  // The spam check goes ahead of validation and quotas: this is the endpoint
  // that spends money, and a caller that cannot prove it ran our page has no
  // business reaching the payload logic at all. Its own replay counter is keyed
  // on the token, so it cannot eat a real prospect's report allowance.
  if (!(await captchaOk(req, res, body))) return;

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
  const leadName = cleanLead(body?.lead);
  const prompt = buildReportPrompt(results, leadName, brief);

  // Ids only, used to find the lead row the finished memo belongs to. Neither
  // goes near the prompt — `email` is already the quota key above, and this is
  // its second and last read.
  const sessionId = typeof body?.sessionId === "string" ? body.sessionId.trim().slice(0, 80) : "";
  const leadEmail = typeof body?.email === "string" ? body.email.trim().slice(0, 200) : "";

  // Everything the PDF header needs, taken from the score this function just
  // derived rather than from the browser — the file has to agree with the page,
  // and the page's numbers are recomputed here anyway (rule 2). The share link
  // is re-encoded from the same validated id-maps for the same reason.
  const proto = (req.headers["x-forwarded-proto"] || "https").toString().split(",")[0];
  const host = (req.headers["x-forwarded-host"] || req.headers.host || "").toString().split(",")[0];
  const pdfMeta = {
    company: leadName.company,
    name: leadName.name,
    score: results.overall,
    band: results.band.label,
    auditRisk: results.auditRisk,
    annualCost: results.effort.annualCost,
    weakest: results.weakest.map((d) => d.domain).join(", "),
    shareUrl: host ? `${proto}://${host}/#r=${encodeState(profile, answers)}` : "",
    completedAt: new Date().toISOString(),
    // The whole scored result, so the PDF can redraw what the results screen
    // draws — ring, band scale, tiles, domain bars, cost model, benchmark.
    // Same object the page renders from, so the two cannot disagree.
    results,
    bands: BANDS,
    benchmarkSource: `${BENCHMARK_SOURCE} for a ${String(results.summary.size ?? "").toLowerCase()} company at the "${String(results.summary.stage ?? "").toLowerCase()}" stage. Indicative, not a statistical benchmark.`,
  };

  res.setHeader("Content-Type", "text/plain; charset=utf-8");
  res.setHeader("Cache-Control", "no-store, no-transform");
  res.setHeader("X-Accel-Buffering", "no");

  const client = new Anthropic();

  // The memo is the one artefact this tool produces that is not regenerable
  // from the stored id-maps — a second run of the same answers writes different
  // prose. So keep a copy of what the prospect actually saw, on the server side
  // of the wire: taking it from the stream means the stored text is what the
  // model wrote, not what a browser later claimed it wrote.
  let memo = "";
  let usage = null;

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
      memo += delta;
      res.write(delta);
    });

    const final = await stream.finalMessage();
    // The accumulated message carries the whole turn's usage, so this is the
    // one place the true cost of a report is knowable.
    usage = final.usage ?? null;

    if (final.stop_reason === "refusal") {
      res.write(
        "\n\n_The assessment engine declined to complete this report. Please contact us directly and we will produce it manually._",
      );
    }
  } catch (err) {
    console.error("[report] generation failed:", err?.message || err);
    if (!res.headersSent) {
      res.status(502).json({ error: "Report generation failed." });
      return; // nothing was generated, so there is nothing to store
    }
    res.write(
      "\n\n_The report was interrupted. Your score and findings above are complete and unaffected - reload to try the written assessment again._",
    );
  }

  // Stored BEFORE the response is closed, not after.
  //
  // The obvious place for this is after res.end(): the prospect has the whole
  // memo on screen by then, so nothing here could delay the page. It does not
  // work. `vercel dev` tears the function's child process down the moment the
  // response ends — visible as a libuv assertion in the dev server log — so the
  // await never resolves and nothing is ever written. Vercel's own runtime may
  // well keep the invocation alive until the handler returns, but a storage
  // path that only works on one of the two runtimes is not one we can verify,
  // and "it should work in production" is not a thing to find out in production.
  //
  // The cost of doing it here is that the request stays open for the render
  // plus the write (~1.5s). The client has already received and rendered every
  // token, so all the prospect sees is the streaming cursor blinking a moment
  // longer. The write is capped by DELIVER_TIMEOUT_MS in _sink.js, which keeps
  // the worst case comfortably inside the 60s maxDuration.
  //
  // Reached on the failure path too: a memo that was cut off is still the memo
  // the prospect read, and a truncated one on the record is a signal in itself.
  await deliverReport({
    sessionId,
    email: leadEmail,
    report: memo,
    meta: pdfMeta,
    cost: costOf(usage),
  });

  if (!res.writableEnded) res.end();
}
