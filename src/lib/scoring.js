// ─────────────────────────────────────────────────────────────────────────────
// SCORING — fully deterministic. Runs identically in the browser and in the
// serverless function, so the report the AI writes can never contradict the
// numbers on screen. No API call is required to render a result.
// ─────────────────────────────────────────────────────────────────────────────

import { questionsFor, REMEDIATION } from "../data/questions.js";
import { bandFor, benchmarkFor } from "../data/benchmarks.js";
import {
  DEADLINE_META,
  SIZE_META,
  derivedRegulations,
  REGULATIONS,
  profileSummary,
  fragmentation,
} from "../data/profile.js";

/** Per-domain result for one answered question. */
function scoreQuestion(q, answerId) {
  const opt = q.options.find((o) => o.id === answerId);
  if (!opt) return null;
  return {
    id: q.id,
    domain: q.domain,
    icon: q.icon,
    clause: q.clause,
    orcanos: q.orcanos,
    weight: q.weight,
    question: q.q,
    answer: opt.label,
    score: opt.score,
    pct: Math.round((opt.score / 4) * 100),
    pain: opt.pain,
    remediation: REMEDIATION[q.id] ?? null,
  };
}

/**
 * Manual-effort model.
 *
 * Baseline weekly hours come from company size. Each domain then contributes a
 * share of that baseline scaled by how immature the answer is: a score of 4
 * contributes nothing, a score of 0 contributes its full share. So the number
 * moves with the actual answers instead of asking the user to type in eight
 * separate hour estimates.
 */
export function effortModel(domains, profile, hourlyRate) {
  const meta = SIZE_META[profile.size] ?? SIZE_META.s3;
  const rate = hourlyRate ?? meta.defaultRate;
  if (!domains.length) {
    return { hoursPerWeek: 0, annualCost: 0, rate, defaultRate: meta.defaultRate, lines: [] };
  }

  const totalWeight = domains.reduce((a, d) => a + d.weight, 0);
  const lines = domains.map((d) => {
    const share = (d.weight / totalWeight) * meta.baseHours;
    const inefficiency = (4 - d.score) / 4; // 0 when best practice, 1 when absent
    const hours = share * inefficiency;
    return { domain: d.domain, hours: Math.round(hours * 10) / 10 };
  });

  const hoursPerWeek = lines.reduce((a, l) => a + l.hours, 0);
  return {
    hoursPerWeek: Math.round(hoursPerWeek * 10) / 10,
    annualCost: Math.round((hoursPerWeek * 46 * rate) / 100) * 100, // 46 working weeks
    rate,
    defaultRate: meta.defaultRate,
    lines: lines.filter((l) => l.hours > 0).sort((a, b) => b.hours - a.hours),
  };
}

/**
 * Audit-risk rating 1–10. Combines maturity, how soon the audit is, and how
 * fragmented the toolchain is — three or more disconnected systems is itself an
 * exposure, because no single one of them holds the whole evidence trail.
 */
function auditRisk(overall, profile) {
  const urgency = DEADLINE_META[profile.deadline]?.urgency ?? 2;
  const maturityRisk = (100 - overall) / 10; // 0-10
  const frag = fragmentation(profile);
  const fragPenalty = frag.verdict === "fragmented" && !frag.hasEqms ? 0.7 : 0;
  const blended = maturityRisk * 0.75 + urgency * 0.9 + fragPenalty;
  return Math.max(1, Math.min(10, Math.round(blended)));
}

/**
 * The single entry point. Give it a profile + answers, get back everything the
 * results screen and the AI prompt need.
 */
export function computeResults(profile, answers, hourlyRate) {
  // A null profile threw on the first `when()` predicate that read a field. No
  // caller passes one — api/report.js validates against the question bank first
  // and 400s, and the UI always holds an object — but "garbage input does not
  // throw" is the engine's stated contract, and an empty profile is a defined
  // case (it scores 0) rather than a crash.
  profile = profile ?? {};
  answers = answers ?? {};

  const asked = questionsFor(profile);
  const domains = asked
    .map((q) => scoreQuestion(q, answers[q.id]))
    .filter(Boolean);

  const answeredWeight = domains.reduce((a, d) => a + d.weight, 0);
  const earned = domains.reduce((a, d) => a + d.score * d.weight, 0);
  const overall = answeredWeight
    ? Math.round((earned / (answeredWeight * 4)) * 100)
    : 0;

  const band = bandFor(overall);
  const benchmark = benchmarkFor(profile);
  const sorted = [...domains].sort((a, b) => a.pct - b.pct || b.weight - a.weight);

  return {
    profile,
    summary: profileSummary(profile),
    fragmentation: fragmentation(profile),
    regulations: derivedRegulations(profile).map((id) => ({
      id,
      ...REGULATIONS[id],
    })),
    domains,
    sortedDomains: sorted,
    weakest: sorted.slice(0, 3),
    strongest: [...domains].sort((a, b) => b.pct - a.pct).slice(0, 2),
    overall,
    band,
    benchmark,
    vsBenchmark: overall - benchmark,
    auditRisk: auditRisk(overall, profile),
    effort: effortModel(domains, profile, hourlyRate),
    answeredCount: domains.length,
    totalCount: asked.length,
  };
}

/** Compact, URL-safe encoding of an assessment for share links. */
export function encodeState(profile, answers) {
  const payload = { p: profile, a: answers, v: 2 };
  const json = JSON.stringify(payload);
  const b64 =
    typeof window === "undefined"
      ? Buffer.from(json, "utf8").toString("base64")
      : btoa(unescape(encodeURIComponent(json)));
  return b64.replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodeState(str) {
  try {
    const b64 = str.replace(/-/g, "+").replace(/_/g, "/");
    const json =
      typeof window === "undefined"
        ? Buffer.from(b64, "base64").toString("utf8")
        : decodeURIComponent(escape(atob(b64)));
    const payload = JSON.parse(json);
    if (!payload || typeof payload !== "object") return null;
    return { profile: payload.p ?? {}, answers: payload.a ?? {} };
  } catch {
    return null;
  }
}
