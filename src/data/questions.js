// ─────────────────────────────────────────────────────────────────────────────
// ASSESSMENT — Step 3. A FIXED question bank. No AI generation at runtime.
//
// Every option carries:
//   score  0–4   deterministic maturity value (0 = nothing, 4 = best practice)
//   pain          the consequence, pre-written, first-person QA voice
//
// `when(profile)` decides whether a question is asked. `MAX_QUESTIONS` then caps
// the total so the assessment can never grow past a length people finish — if
// the profile unlocks more than the cap, the lowest-weighted ones drop out.
// ─────────────────────────────────────────────────────────────────────────────

import { PRODUCT_META, STAGE_META } from "./profile.js";

export const MAX_QUESTIONS = 12;

const onMarket = (p) => Boolean(STAGE_META[p.stage]?.onMarket);
const preMarket = (p) => !onMarket(p);
const hasSoftware = (p) => Boolean(PRODUCT_META[p.product]?.software);
const hasHardware = (p) => Boolean(PRODUCT_META[p.product]?.hardware);
const submittingOrLater = (p) => p.stage === "submission" || onMarket(p);

export const QUESTIONS = [
  // ── Always asked ──────────────────────────────────────────────────────────
  {
    id: "doc_control",
    domain: "Document Control",
    icon: "\u{1F4C4}",
    weight: 1.2,
    orcanos: "Document Management",
    clause: "ISO 13485 §4.2.4 / 21 CFR 820.40",
    q: "How does a procedure get approved and reach the people who use it?",
    help: "Auditors open here. It sets the tone for everything after.",
    when: () => true,
    options: [
      { id: "none", label: "No formal approval — people use what they have", score: 0,
        pain: "We cannot prove any procedure was ever reviewed or approved." },
      { id: "email", label: "Email approvals, then saved to a shared folder", score: 1,
        pain: "Approvals live in inboxes. If someone leaves, the evidence leaves with them." },
      { id: "wet_sig", label: "Printed and wet-signed, then scanned", score: 1,
        pain: "Approval stalls whenever a signatory travels, and nobody can confirm which scan is current." },
      { id: "sharepoint", label: "SharePoint or Drive versioning, informal sign-off", score: 2,
        pain: "Version history exists but the approval record does not, so we cannot show who authorised what." },
      { id: "esign", label: "E-signature tool into a folder", score: 3,
        pain: "Signatures are solid, but nothing links the signed PDF to training, change control or the effective date." },
      { id: "workflow", label: "Enforced electronic workflow with controlled distribution", score: 4,
        pain: "Well controlled — the remaining exposure is whether periodic review happens on schedule." },
    ],
  },
  {
    id: "part11",
    domain: "Electronic Records",
    icon: "\u{1F510}",
    weight: 1.15,
    orcanos: "Validated eQMS / Part 11",
    clause: "21 CFR Part 11 / EU Annex 11",
    q: "Could you prove your electronic approvals are attributable and tamper-evident?",
    help:
      "Part 11 needs three things most setups lack: a computer-generated audit trail, signature manifestation, and system validation.",
    when: () => true,
    options: [
      { id: "unaware", label: "We have not looked at Part 11 at all", score: 0,
        pain: "Every electronic approval we hold may be inadmissible as evidence, which puts the whole records system in question." },
      { id: "no_trail", label: "We sign electronically but have no audit trail", score: 0,
        pain: "We cannot show who changed a record or when, so an auditor cannot rely on any of it." },
      { id: "esign_only", label: "We rely on a general e-signature tool", score: 1,
        pain: "The tool proves someone signed a PDF, not that the record is controlled, attributable, or unaltered since." },
      { id: "partial", label: "Audit trails exist but the system is not validated", score: 2,
        pain: "Without validation evidence the audit trail itself is not trustworthy, which is exactly what Annex 11 asks for." },
      { id: "validated", label: "Validated system with audit trail and signature manifestation", score: 4,
        pain: "Compliant — keep the validation current through upgrades." },
      { id: "na_paper", label: "We are still fully paper, so it does not apply", score: 1,
        pain: "Technically true, but paper carries its own §4.2.5 retrieval and legibility exposure and does not scale." },
    ],
  },
  {
    id: "change_control",
    domain: "Change Control",
    icon: "\u{1F504}",
    weight: 1.15,
    orcanos: "Change Management",
    clause: "ISO 13485 §7.3.9 / 21 CFR 820.30(i)",
    q: "When something changes — a design, a supplier, a procedure — what happens?",
    help: "Uncontrolled change is the fastest route to a major nonconformity.",
    when: () => true,
    options: [
      { id: "informal", label: "It gets discussed and then done", score: 0,
        pain: "There is no record that any change was reviewed, approved or assessed for impact." },
      { id: "email", label: "Someone emails QA and QA says yes", score: 1,
        pain: "No impact assessment, no cross-functional review, no traceable approval chain." },
      { id: "form", label: "A Word or Excel change form per change", score: 2,
        pain: "Each change is documented in isolation — we cannot show what a change touched downstream." },
      { id: "tracker", label: "Tracked in Jira or a similar ticket system", score: 2,
        pain: "The ticket trail is not a regulatory record and does not link to risk, requirements or the DHF." },
      { id: "eco", label: "Formal ECR/ECO workflow with impact assessment", score: 4,
        pain: "Strong — provided the impact assessment reliably reaches the risk file and test evidence." },
    ],
  },
  {
    id: "capa",
    domain: "CAPA",
    icon: "\u{1F527}",
    weight: 1.25,
    orcanos: "CAPA Management",
    clause: "ISO 13485 §8.5.2 / 21 CFR 820.100",
    q: "How do you track corrective actions and prove they actually worked?",
    help: "CAPA is the single most-cited finding in FDA device inspections.",
    when: () => true,
    options: [
      { id: "none", label: "We fix problems but do not run a CAPA process", score: 0,
        pain: "Recurring problems are invisible and there is no evidence of systemic correction." },
      { id: "email", label: "Email threads and verbal follow-up", score: 0,
        pain: "CAPAs quietly go cold. Nobody can produce a closure record or an effectiveness check." },
      { id: "excel", label: "A spreadsheet log", score: 1,
        pain: "Due dates slip unnoticed, ownership is unenforced, and the log is always behind reality." },
      { id: "docs", label: "One document per CAPA in a folder", score: 2,
        pain: "We cannot report trends or KPIs across CAPAs without manually reading every file." },
      { id: "system_no_eff", label: "A system with workflow, but effectiveness checks are manual", score: 3,
        pain: "Closure is documented; proving the fix held over time still relies on somebody remembering." },
      { id: "full", label: "Workflow with enforced root cause and effectiveness verification", score: 4,
        pain: "Mature — the remaining question is whether CAPA trends feed management review." },
    ],
  },
  {
    id: "training",
    domain: "Training Records",
    icon: "\u{1F393}",
    weight: 1.0,
    orcanos: "Training Management",
    clause: "ISO 13485 §6.2 / 21 CFR 820.25",
    q: "When a procedure is revised, how do you prove everyone was retrained?",
    help: "Auditors sample this. They pick a revised SOP and ask for the training records.",
    when: () => true,
    options: [
      { id: "none", label: "We do not track training against document revisions", score: 0,
        pain: "We cannot demonstrate competence, and staff may be working to a superseded procedure right now." },
      { id: "verbal", label: "Managers tell their teams", score: 0,
        pain: "There is no record at all. In an audit this is an immediate finding." },
      { id: "excel", label: "A training matrix in Excel", score: 1,
        pain: "The matrix is out of date the moment a document is revised, and no reminders go out." },
      { id: "hr_lms", label: "An HR system or general LMS", score: 2,
        pain: "Training exists but is not tied to document revisions, so we cannot close the loop on a revised SOP." },
      { id: "linked", label: "Retraining triggered automatically by document revision, with sign-off", score: 4,
        pain: "Strong — evidence is defensible and produced on demand." },
    ],
  },
  {
    id: "audit_prep",
    domain: "Audit Readiness",
    icon: "\u{1F50D}",
    weight: 1.15,
    orcanos: "Audit Management",
    clause: "ISO 13485 §8.2.4 / 21 CFR 820.22",
    q: "An auditor arrives in two weeks. What does the next fortnight look like?",
    help: "The honest answer here tells us more than any other question.",
    when: () => true,
    options: [
      { id: "panic", label: "All hands on deck — everything else stops", score: 0,
        pain: "Audit prep consumes weeks of senior time and still leaves gaps discovered on the day." },
      { id: "consultant", label: "We bring in a consultant to pull it together", score: 1,
        pain: "We pay for the same reconstruction every cycle and the knowledge walks out afterwards." },
      { id: "manual", label: "One person gathers evidence from across the business", score: 1,
        pain: "Evidence gathering is a single point of failure and takes weeks we have not budgeted." },
      { id: "binder", label: "We keep a maintained audit binder", score: 2,
        pain: "The binder helps, but it is maintained by hand and drifts out of step with live records." },
      { id: "ondemand", label: "Evidence is produced on demand from the system", score: 4,
        pain: "Prepared — the remaining work is rehearsing the narrative, not finding the records." },
    ],
  },
  {
    id: "risk",
    domain: "Risk Management",
    icon: "\u{26A0}\u{FE0F}",
    weight: 1.2,
    orcanos: "Risk Management",
    clause: "ISO 14971:2019 §4.4 / §10",
    q: "Where does your risk management file live and when was it last updated?",
    help: "Risk is where design, complaints and post-market data are supposed to converge.",
    when: () => true,
    options: [
      { id: "none", label: "We do not have a formal risk file", score: 0,
        pain: "ISO 14971 is not met. This blocks CE marking and is a major finding in any device audit." },
      { id: "word", label: "A Word or Excel FMEA, updated at milestones", score: 1,
        pain: "The risk file drifts out of date between milestones and is not linked to design or test evidence." },
      { id: "excel_live", label: "A spreadsheet risk register kept reasonably current", score: 2,
        pain: "We cannot show that each mitigation was verified, or trace a hazard to the test that proves control." },
      { id: "tool_unlinked", label: "A dedicated risk tool, separate from design records", score: 3,
        pain: "Risk is well structured but disconnected — design changes do not automatically prompt a risk review." },
      { id: "linked", label: "Risk linked to requirements, design changes and test results", score: 4,
        pain: "This is the target state. Focus shifts to feeding post-market data back into the file." },
    ],
  },

  // ── Design & development ──────────────────────────────────────────────────
  {
    id: "requirements",
    domain: "Requirements & Traceability",
    icon: "\u{1F4CB}",
    weight: 1.2,
    orcanos: "Requirements Management",
    clause: "ISO 13485 §7.3.3 / 21 CFR 820.30(c)",
    q: "Can you show a live trace from requirement to design to risk to test?",
    help: "The traceability matrix is the backbone of every submission.",
    when: () => true,
    options: [
      { id: "none", label: "No traceability — requirements live in documents", score: 0,
        pain: "We cannot demonstrate design verification coverage. A submission would be refused on this alone." },
      { id: "excel_rtm", label: "A traceability matrix maintained by hand in Excel", score: 1,
        pain: "The matrix is stale within days of any change, and errors in it go undetected until an audit." },
      { id: "jira", label: "Linked issues in Jira or a similar tracker", score: 2,
        pain: "Links exist but there is no baseline, no approval record, and no regulatory-grade export." },
      { id: "alm_partial", label: "An ALM tool covering requirements and tests", score: 3,
        pain: "Good coverage — the gap is usually the risk side of the trace and formal baselining." },
      { id: "full", label: "Full bi-directional traceability generated from the system", score: 4,
        pain: "Submission-ready. Impact analysis on change becomes a query rather than a project." },
    ],
  },
  {
    id: "testing",
    domain: "V&V Evidence",
    icon: "\u{1F9EA}",
    weight: 1.1,
    orcanos: "Test Management",
    clause: "ISO 13485 §7.3.6–7.3.7 / 21 CFR 820.30(f)(g)",
    q: "How do you manage verification and validation execution and evidence?",
    help: "Test evidence has to survive re-execution after every design change.",
    when: () => true,
    options: [
      { id: "docs", label: "Test protocols and results as documents", score: 1,
        pain: "Determining what to re-test after a change is guesswork, and results are not linked to requirements." },
      { id: "excel", label: "Spreadsheets tracking pass and fail", score: 1,
        pain: "No execution history, no evidence attachment discipline, no coverage view." },
      { id: "testrail", label: "A test management tool, not linked to requirements", score: 2,
        pain: "Execution is well managed but traceability back to requirements and risk is manual." },
      { id: "linked", label: "Test cases linked to requirements with recorded execution runs", score: 3,
        pain: "Strong — regression scope after a change is still partly a judgement call." },
      { id: "full", label: "Linked, with automated regression scope and evidence capture", score: 4,
        pain: "Target state. V&V evidence is continuously audit-ready." },
    ],
  },
  {
    id: "dhf",
    domain: "Design History File",
    icon: "\u{1F4C1}",
    weight: 1.1,
    orcanos: "DHF Management",
    clause: "21 CFR 820.30(j) / MDR Annex II",
    q: "If a notified body asked for your DHF or technical file tomorrow, where is it?",
    help: "Scattered DHFs are the number-one cause of submission delay.",
    when: submittingOrLater,
    options: [
      { id: "none", label: "It does not exist as a compiled file yet", score: 0,
        pain: "Compiling it later means archaeology across tools and people — typically months of work." },
      { id: "scattered", label: "Spread across drives, tools and inboxes", score: 1,
        pain: "We cannot prove completeness, and missing items surface late when they are most expensive." },
      { id: "folder", label: "A structured folder someone maintains", score: 2,
        pain: "It is only as current as the last person to update it, with no completeness check." },
      { id: "index", label: "A maintained index pointing to controlled records", score: 3,
        pain: "Navigable, but assembling the submission package is still a manual compilation exercise." },
      { id: "generated", label: "Generated from the system with a completeness check", score: 4,
        pain: "Submission-ready on demand." },
    ],
  },
  {
    id: "software_lifecycle",
    domain: "Software Lifecycle",
    icon: "\u{1F4BB}",
    weight: 1.15,
    orcanos: "ALM / IEC 62304",
    clause: "IEC 62304 §5 / §6 / §7",
    q: "How do you produce IEC 62304 software lifecycle records?",
    help: "Git history is not a lifecycle record. Notified bodies are explicit about this.",
    when: hasSoftware,
    options: [
      { id: "none", label: "We follow good engineering practice but have no 62304 records", score: 0,
        pain: "Software safety classification, SOUP list and unit verification records are all missing." },
      { id: "git", label: "Git history and pull requests are our record", score: 1,
        pain: "Commits do not evidence safety classification, SOUP management or anomaly resolution." },
      { id: "docs", label: "Lifecycle documents written up at the end of each phase", score: 2,
        pain: "Records are reconstructed after the fact, which auditors detect and challenge." },
      { id: "partial", label: "Structured records, but SOUP and anomalies tracked separately", score: 3,
        pain: "Mostly compliant — SOUP currency and anomaly-to-risk linkage are the usual gaps." },
      { id: "full", label: "Full lifecycle records maintained in the ALM as work proceeds", score: 4,
        pain: "Compliant and maintainable across releases." },
    ],
  },

  // ── Post-market ───────────────────────────────────────────────────────────
  {
    id: "complaints",
    domain: "Complaint Handling",
    icon: "\u{1F4E2}",
    weight: 1.25,
    orcanos: "Complaint Management",
    clause: "ISO 13485 §8.2.2 / 21 CFR 820.198",
    q: "A customer reports a problem. Where does it land and what starts automatically?",
    help: "Reportability clocks start when the complaint is received, not when it is noticed.",
    when: onMarket,
    options: [
      { id: "informal", label: "Support or sales handles it — nothing formal", score: 0,
        pain: "Reportable events can pass unnoticed. Missed MDR or vigilance deadlines carry regulatory consequence." },
      { id: "crm", label: "It sits in the CRM or helpdesk", score: 1,
        pain: "Quality never systematically sees it, and there is no complaint file an auditor would accept." },
      { id: "excel", label: "A complaint log in Excel", score: 2,
        pain: "Reportability assessment is manual and trending across lots or products is guesswork." },
      { id: "system", label: "A complaint module with investigation workflow", score: 3,
        pain: "Handled well — the usual gap is automatic escalation into CAPA and vigilance." },
      { id: "full", label: "Workflow with reportability decision, CAPA link and trending", score: 4,
        pain: "Mature post-market loop." },
    ],
  },
  {
    id: "pms",
    domain: "Post-Market Surveillance",
    icon: "\u{1F4E1}",
    weight: 1.1,
    orcanos: "PMS Reporting",
    clause: "EU MDR Art. 83–86 / ISO 13485 §8.2.1",
    q: "How do you produce your PMS report or PSUR?",
    help: "Under EU MDR this is an annual obligation with defined inputs.",
    when: onMarket,
    options: [
      { id: "none", label: "We have not produced one yet", score: 0,
        pain: "A direct MDR nonconformity. Notified bodies check this at every surveillance audit." },
      { id: "manual", label: "Compiled by hand each year from several sources", score: 1,
        pain: "Weeks of manual compilation, and the data is stale before the report is signed." },
      { id: "semi", label: "Partly automated exports, assembled manually", score: 2,
        pain: "Faster, but the link back to risk and CAPA is still reconstructed by hand each cycle." },
      { id: "integrated", label: "Generated from live complaint, CAPA and risk data", score: 4,
        pain: "Continuous surveillance rather than an annual scramble." },
    ],
  },
  {
    id: "supplier",
    domain: "Supplier Control",
    icon: "\u{1F3ED}",
    weight: 1.0,
    orcanos: "Supplier Management",
    clause: "ISO 13485 §7.4 / 21 CFR 820.50",
    q: "How do you qualify suppliers and prove they stay qualified?",
    help: "Supplier control is a standard audit trail once you are building product.",
    when: (p) => hasHardware(p) && submittingOrLater(p),
    options: [
      { id: "none", label: "No formal qualification process", score: 0,
        pain: "We cannot demonstrate purchasing control. ISO 13485 §7.4 is not met." },
      { id: "avl", label: "An approved vendor list in Excel", score: 1,
        pain: "No qualification evidence, no requalification schedule, and the list drifts out of date." },
      { id: "questionnaire", label: "Questionnaires on file, reviewed occasionally", score: 2,
        pain: "Initial qualification is evidenced; ongoing performance monitoring is not." },
      { id: "system", label: "Qualification, agreements and scorecards in one system", score: 4,
        pain: "Strong — supplier performance feeds nonconformance and CAPA automatically." },
    ],
  },
];

// Remediation library — deterministic "quick wins" on the results screen.
export const REMEDIATION = {
  doc_control:
    "Freeze a master document list this week: document number, title, current revision, approval date, owner. One spreadsheet, thirty minutes. It is the first artefact every auditor asks for and most companies cannot produce it.",
  part11:
    "Pick one recently approved document and try to answer three questions from records alone: who approved it, exactly when, and can you prove the file has not changed since. If any answer needs someone's memory, you have your Part 11 gap in writing.",
  change_control:
    "Adopt a one-page change record with a mandatory impact tick-list (design, risk, labelling, supplier, training, validation). Retrofit it to the last three changes you made so there is precedent in the file.",
  capa:
    "Reconcile every open CAPA against a single list with owner, due date and status. Close or formally extend anything overdue — an aged open CAPA reads worse to an auditor than a closed one that took too long.",
  training:
    "Pick your five most safety-critical SOPs and confirm signed training records exist for every person who performs them. That subset is what gets sampled.",
  audit_prep:
    "Run a one-day internal mock audit against ISO 13485 clause 4 and clause 8. Log the findings as internal audit findings — evidence of self-detection is treated far more favourably than an external finding.",
  risk:
    "Verify that every mitigation in your risk file names the specific verification record that proves it works. Unverified mitigations are the most common ISO 14971 finding.",
  requirements:
    "Build the trace for one representative requirement end to end — requirement, design output, risk control, test result. If you cannot complete that chain for one, the full matrix is not defensible.",
  testing:
    "Confirm each V&V protocol names the requirement it verifies and that raw data is attached, not summarised. Summary-only results get challenged.",
  dhf: "Produce a DHF index against 21 CFR 820.30 subsections and mark each entry present, partial or missing. The missing column is your submission plan.",
  software_lifecycle:
    "Document your software safety classification and compile the SOUP list with version and anomaly status. These two artefacts are checked first in every 62304 review.",
  complaints:
    "Define in writing who receives a complaint, within what timeframe reportability is decided, and who decides. One page, signed. Missing reportability decisions are a serious finding.",
  pms: "Draft the PMS plan template now, even without data. Having a plan with thin data is materially better than having no plan.",
  supplier:
    "Confirm a signed quality agreement exists for every supplier of a critical component or outsourced process. Absence of one is the standard §7.4 finding.",
};

/**
 * Which questions this profile gets, capped at MAX_QUESTIONS.
 *
 * The cap is deliberate: an on-market, multi-product hardware+software company
 * unlocks 14 questions, which is more than people finish. When over the cap the
 * lowest-weighted questions drop, then the original order is restored so the
 * flow still reads domain-by-domain. Weights are fixed, so this is deterministic
 * — the same profile always gets the same set.
 */
export function questionsFor(profile) {
  const eligible = QUESTIONS.filter((q) => q.when(profile));
  if (eligible.length <= MAX_QUESTIONS) return eligible;

  const keep = new Set(
    [...eligible]
      .sort((a, b) => b.weight - a.weight)
      .slice(0, MAX_QUESTIONS)
      .map((q) => q.id),
  );
  return eligible.filter((q) => keep.has(q.id));
}
