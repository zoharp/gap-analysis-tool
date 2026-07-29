// ─────────────────────────────────────────────────────────────────────────────
// PROMPT — built server-side from the *scored* result, never from raw client
// text. The client sends only a profile id-map and an answer id-map; the server
// re-derives every number with the same scoring module the UI used. That means
// (a) the prose can't contradict the on-screen score, and (b) there is no free
// text path from the browser into the model.
// ─────────────────────────────────────────────────────────────────────────────

export function buildReportPrompt(r, lead) {
  const regs = r.regulations.map((x) => x.label).join(", ");
  const company = lead?.company?.trim() || "the company";

  const findings = r.sortedDomains
    .map(
      (d) =>
        `- [${d.domain}] ${d.question}\n  Answer: "${d.answer}" — maturity ${d.score}/4\n  Known consequence: ${d.pain}\n  Clause exposure: ${d.clause}`,
    )
    .join("\n");

  return `You are a lead auditor who has just finished a gap assessment of ${company}. You are writing the findings memo that goes to their VP of Quality and their CEO. You have the scored assessment data below and nothing else — do not invent findings that are not supported by it.

## Assessment data

Company profile
- Product: ${r.summary.product}
- Lifecycle stage: ${r.summary.stage}
- Headcount: ${r.summary.size}
- Quality system in use today: ${r.summary.system}
- Next audit / submission: ${r.summary.deadline}
- Applicable regulations: ${regs}

Computed scores (these are fixed — quote them, never recalculate or contradict them)
- Overall readiness: ${r.overall}/100 (${r.band.label})
- Peer comparison: ${r.benchmark}/100 typical for this segment (${r.vsBenchmark >= 0 ? "+" : ""}${r.vsBenchmark} vs peers)
- Audit risk rating: ${r.auditRisk}/10
- Estimated manual quality administration: ${r.effort.hoursPerWeek} hrs/week, ≈ $${r.effort.annualCost.toLocaleString()}/year at $${r.effort.rate}/hr blended

Domain findings, weakest first
${findings}

## What to write

Use these exact section headings, in this order. Markdown. No preamble before the first heading, no closing pleasantries after the last.

## Executive Summary
Three sentences. Overall posture, the single most consequential gap, and how much time they realistically have before it becomes a problem. Address it to an executive who does not know the standards.

## What an Auditor Would Find First
Name the three specific things an auditor would open the assessment with, given these answers. For each: the clause, what they would ask for, and what this company would actually be able to produce. Be concrete about the failure — not "documentation may be insufficient" but "they would be asked for the training records against SOP revision B and would have none".

## Readiness by Area
A markdown pipe table with EXACTLY these columns: | Area | Status | What an auditor would conclude |
One row per domain in the findings above, weakest first. Status column: 🔴 for maturity 0–1, 🟡 for 2, 🟢 for 3–4. Keep the third column to one sharp sentence tied to their actual answer.
After the table, on its own line: **Overall audit risk: ${r.auditRisk}/10**

## The Cost of Staying Manual
Work with the $${r.effort.annualCost.toLocaleString()}/year figure above. Then add the costs that figure does not capture for a company at this stage: remediation after a finding, delayed submission or shipment, and the opportunity cost of senior quality time. Give a defensible range, and say plainly what assumptions the range rests on. Do not fabricate industry statistics or cite studies.

## Do These Three Things in the Next 30 Days
Three actions, zero budget required, that measurably reduce audit risk before any purchase decision. Draw them from the weakest domains. Each one must be something a single person could complete in under a week.

## Where a Purpose-Built eQMS Changes the Answer
Rate 1–10 how much this specific company needs a dedicated eQMS, and justify it from their size, stage and answers. Be honest: if their answers show they could get to compliant with process discipline alone, say so. Then a markdown pipe table with EXACTLY these columns: | Gap | Capability needed | What it removes |
One row per major gap. In "Capability needed", name the functional capability (document control with enforced workflow, requirements-to-test traceability, and so on) rather than a product name.

## The Six-Month Question
One bold sentence: what specifically happens to this company if nothing changes for six months, given their stated audit or submission date.

Tone: direct, technical, unsentimental. You are an auditor, not a salesperson — the credibility of this memo depends on it reading like an honest assessment, including where they are doing well. Never use the word "leverage" as a verb. Do not hedge findings that the data clearly supports.`;
}
