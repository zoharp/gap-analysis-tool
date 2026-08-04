// ─────────────────────────────────────────────────────────────────────────────
// ASSESSMENT — Step 3. A FIXED question bank. No AI generation at runtime.
//
// The question this whole step answers is "are you audit-ready, or not". Every
// stem therefore asks what the company DOES, never what it fails to do — a
// prospect who feels accused rounds their answer upward and the score, which is
// the credible core of the report, quietly becomes flattery. The consequence
// belongs in `help` and `pain`, and it leads on regulatory exposure (the finding,
// the blocked submission, the missed reportability clock) with cost second.
//
// Every option carries:
//   score  0–4   deterministic maturity value (0 = nothing, 4 = best practice)
//   pain          the consequence, pre-written, first-person QA voice
//
// A question carries AT MOST 5 OPTIONS. Longer lists get skimmed rather than
// read, and every extra option on a click-through assessment costs completions.
// If a new rung is worth adding, merge two neighbours that share a score first.
//
// `layout: "compact"` renders the options as a wrapping row of chips instead of
// stacked cards. Use it only where every label is short — a long label in a chip
// row wraps badly on a phone. It is what makes a 15-question assessment feel
// shorter than the 12-question one it replaced.
//
// `when(profile)` decides whether a question is asked. `MAX_QUESTIONS` then caps
// the total so the assessment can never grow past a length people finish — if
// the profile unlocks more than the cap, the lowest-weighted ones drop out.
// ─────────────────────────────────────────────────────────────────────────────

import { PRODUCT_META, STAGE_META, asArray } from "./profile.js";

export const MAX_QUESTIONS = 15;

const onMarket = (p) => Boolean(STAGE_META[p.stage]?.onMarket);
const hasSoftware = (p) => Boolean(PRODUCT_META[p.product]?.software);
const hasHardware = (p) => Boolean(PRODUCT_META[p.product]?.hardware);
const submittingOrLater = (p) => p.stage === "submission" || onMarket(p);
const multiTool = (p) => asArray(p.system).length >= 2;

export const QUESTIONS = [
  // ── Always asked ──────────────────────────────────────────────────────────
  {
    id: "doc_control",
    domain: "Document Control",
    icon: "document",
    weight: 1.2,
    orcanos: "Document Management",
    clause: "ISO 13485 §4.2.4 / 21 CFR 820.40",
    q: "How much manual work sits behind approving a procedure and getting it to the people who use it?",
    help: "Audits open here. An approval nobody can evidence puts every downstream record in question, and re-issuing revisions by hand is where the effort quietly goes.",
    when: () => true,
    options: [
      { id: "none", label: "No formal approval - people use what they have", score: 0,
        pain: "We cannot prove any procedure was ever reviewed or approved, so §4.2.4 is unmet at the first question asked." },
      { id: "email", label: "Approvals chased by email or on paper, then filed", score: 1,
        pain: "Approvals live in inboxes and scans. If someone leaves the evidence leaves with them, and nobody can confirm which copy is current." },
      { id: "sharepoint", label: "SharePoint or Drive versioning, sign-off is informal", score: 2,
        pain: "Version history exists but the approval record does not, so we cannot show who authorised what." },
      { id: "esign", label: "E-signed, then filed in a folder by hand", score: 3,
        pain: "Signatures are solid, but nothing links the signed PDF to training, change control or the effective date." },
      { id: "workflow", label: "An enforced workflow approves and distributes it for us", score: 4,
        pain: "Well controlled - the remaining exposure is whether periodic review happens on schedule." },
    ],
  },
  {
    id: "part11",
    domain: "Electronic Records",
    icon: "records",
    weight: 1.15,
    orcanos: "Validated eQMS / Part 11",
    clause: "21 CFR Part 11 / EU Annex 11",
    q: "If someone claimed a signed record had been changed after approval, could you disprove it?",
    help: "That takes a computer-generated audit trail on a validated system. Most e-signature tools do not give you one, and an approval that cannot be defended is not evidence.",
    when: () => true,
    options: [
      { id: "no_trail", label: "No - we would be taking it on trust", score: 0,
        pain: "We cannot show who changed a record or when, so an auditor cannot rely on any of it - which puts every electronic approval we hold in question." },
      { id: "na_paper", label: "We are still on paper, so nothing is signed electronically", score: 1,
        pain: "Part 11 does not bite, but §4.2.5 does: paper carries its own retrieval and legibility exposure and it does not scale." },
      { id: "partial", label: "Partly - there is a trail, but the system is not validated", score: 2,
        pain: "Without validation evidence the audit trail itself is not trustworthy, which is exactly what Annex 11 asks us to show." },
      { id: "validated", label: "Yes - validated, with audit trail and signature manifestation", score: 4,
        pain: "Compliant - keep the validation current through upgrades." },
    ],
  },
  {
    id: "change_control",
    domain: "Change Control",
    icon: "cycle",
    weight: 1.15,
    orcanos: "Change Management",
    clause: "ISO 13485 §7.3.9 / 21 CFR 820.30(i)",
    q: "Something changes - a design, a supplier, a procedure. How much work is it to establish what else it affects?",
    help: "Impact assessment done from memory is the fastest route to a major nonconformity, and the hardest thing to explain once the change has already shipped.",
    when: () => true,
    options: [
      { id: "informal", label: "It gets discussed, then done", score: 0,
        pain: "There is no record that any change was reviewed, approved or assessed for impact." },
      { id: "email", label: "Someone emails QA and QA says yes", score: 1,
        pain: "No impact assessment, no cross-functional review, no traceable approval chain." },
      { id: "form", label: "A Word or Excel change form per change", score: 2,
        pain: "Each change is documented in isolation - we cannot show what a change touched downstream." },
      { id: "tracker", label: "Tracked in Jira or a similar ticket system", score: 2,
        pain: "The ticket trail is not a regulatory record and does not link to risk, requirements or the DHF." },
      { id: "eco", label: "A formal ECR/ECO workflow with a mandatory impact assessment", score: 4,
        pain: "Strong - provided the impact assessment reliably reaches the risk file and test evidence." },
    ],
  },
  {
    id: "capa",
    domain: "CAPA",
    icon: "correct",
    weight: 1.25,
    orcanos: "CAPA Management",
    clause: "ISO 13485 §8.5.2 / 21 CFR 820.100",
    q: "How do you keep CAPAs moving to their due dates, and show closure was justified?",
    help: "CAPA is the most-cited finding in FDA device inspections - usually for drift and thin closure evidence, not for the fix itself.",
    when: () => true,
    options: [
      { id: "none", label: "No CAPA process - email threads and verbal follow-up", score: 0,
        pain: "Recurring problems are invisible, corrections quietly go cold, and nobody can produce a closure record or an effectiveness check." },
      { id: "excel", label: "A spreadsheet log, chased manually", score: 1,
        pain: "Due dates slip unnoticed, ownership is unenforced, and the log is always behind reality." },
      { id: "docs", label: "One document per CAPA in a folder", score: 2,
        pain: "We cannot report trends or KPIs across CAPAs without manually reading every file." },
      { id: "system_no_eff", label: "A system with workflow; due-date chasing is still manual", score: 3,
        pain: "Closure is documented; proving the fix held over time still relies on somebody remembering." },
      { id: "full", label: "Workflow with owners, automatic reminders and effectiveness verification", score: 4,
        pain: "Mature - the remaining question is whether CAPA trends feed management review." },
    ],
  },
  {
    id: "capa_overdue",
    domain: "CAPA Timeliness",
    icon: "stopwatch",
    weight: 1.05,
    orcanos: "CAPA Dashboards",
    clause: "ISO 13485 §8.5.2 / 21 CFR 820.100",
    layout: "compact",
    q: "How many CAPAs are past their due date right now?",
    help: "It is the number an auditor asks for first, and how fast you can answer it matters as much as the answer. An aged open CAPA reads worse than a closed one that took too long.",
    when: () => true,
    options: [
      { id: "unknown", label: "We would have to go and check", score: 0,
        pain: "Nobody can state the overdue position on demand, so we would discover it in the audit rather than before it." },
      { id: "some", label: "A few, and we know which", score: 2,
        pain: "The position is known but held manually - it is accurate on the day someone updates it and drifts after that." },
      { id: "none", label: "None - the list is current and visible", score: 4,
        pain: "Strong - the remaining question is whether the same visibility reaches management review." },
    ],
  },
  {
    id: "training",
    domain: "Training Records",
    icon: "training",
    weight: 1.1,
    orcanos: "Training Management",
    clause: "ISO 13485 §6.2 / 21 CFR 820.25",
    q: "What stops someone working to an out-of-date revision of a procedure?",
    help: "Auditors sample this: they pick a revised SOP and ask who was retrained, and when. Someone found working to a superseded revision is a finding on the spot.",
    when: () => true,
    options: [
      { id: "none", label: "Nothing systematic - we rely on people noticing", score: 0,
        pain: "We cannot demonstrate competence, and staff may be working to a superseded procedure right now." },
      { id: "verbal", label: "Managers pass the word to their teams", score: 0,
        pain: "There is no record at all. In an audit this is an immediate finding." },
      { id: "excel", label: "A training matrix in Excel, updated after each revision", score: 1,
        pain: "The matrix is out of date the moment a document is revised, and no reminders go out." },
      { id: "hr_lms", label: "An HR system or general LMS, kept separately", score: 2,
        pain: "Training exists but is not tied to document revisions, so we cannot close the loop on a revised SOP." },
      { id: "linked", label: "The revision triggers retraining automatically, with sign-off", score: 4,
        pain: "Strong - evidence is defensible and produced on demand." },
    ],
  },
  {
    id: "training_ack",
    domain: "Training Evidence",
    icon: "signature",
    weight: 1.05,
    orcanos: "Training Management",
    clause: "ISO 13485 §6.2(e) / 21 CFR 820.25(b)",
    layout: "compact",
    q: 'How is "read and understood" recorded when someone is trained on a document?',
    help: "A signature tied to a specific revision is what makes a training record defensible. A record that does not name the revision proves attendance, not competence.",
    when: () => true,
    options: [
      { id: "none", label: "It is verbal, or not recorded", score: 0,
        pain: "There is no evidence of competence to produce, which is the §6.2 finding in its simplest form." },
      { id: "paper", label: "A signed sheet or a spreadsheet entry", score: 2,
        pain: "The acknowledgement exists but is not bound to the revision trained on, so we cannot prove which version was read." },
      { id: "esign", label: "Electronic sign-off against that revision", score: 4,
        pain: "Defensible - the record names the person, the revision and the date without anyone assembling it." },
    ],
  },
  {
    id: "audit_prep",
    domain: "Audit Readiness",
    icon: "audit",
    weight: 1.3,
    orcanos: "Audit Management",
    clause: "ISO 13485 §8.2.4 / 21 CFR 820.22",
    q: "An auditor arrives in two weeks. What does the next fortnight look like?",
    help: "The honest answer tells us more than any other question here. Reconstruction under time pressure is both the expensive failure and the one that surfaces gaps on the day.",
    when: () => true,
    options: [
      { id: "panic", label: "All hands on deck - everything else stops", score: 0,
        pain: "Audit prep consumes weeks of senior time and still leaves gaps discovered on the day." },
      { id: "consultant", label: "We bring in a consultant to pull it together", score: 1,
        pain: "We pay for the same reconstruction every cycle and the knowledge walks out afterwards." },
      { id: "manual", label: "One person chases evidence across the business", score: 1,
        pain: "Evidence gathering is a single point of failure and takes weeks we have not budgeted." },
      { id: "binder", label: "We keep a maintained audit binder", score: 2,
        pain: "The binder helps, but it is maintained by hand and drifts out of step with live records." },
      { id: "ondemand", label: "Evidence is produced on demand from the system", score: 4,
        pain: "Prepared - the remaining work is rehearsing the narrative, not finding the records." },
    ],
  },
  {
    id: "risk",
    domain: "Risk Management",
    icon: "risk",
    weight: 1.2,
    orcanos: "Risk Management",
    clause: "ISO 14971:2019 §4.4 / §10",
    q: "When a design changes, what does it take to update the risk file and show the controls still hold?",
    help: "Risk is meant to move with the design. A file that only moves at milestones has stopped describing the product, and unverified mitigations are the most common 14971 finding.",
    when: () => true,
    options: [
      { id: "none", label: "We do not have a formal risk file yet", score: 0,
        pain: "ISO 14971 is not met. This blocks CE marking and is a major finding in any device audit." },
      { id: "word", label: "We revisit a Word or Excel FMEA at the next milestone", score: 1,
        pain: "The risk file drifts out of date between milestones and is not linked to design or test evidence." },
      { id: "excel_live", label: "We update a spreadsheet register as we go", score: 2,
        pain: "We cannot show that each mitigation was verified, or trace a hazard to the test that proves control." },
      { id: "tool_unlinked", label: "A dedicated risk tool, updated separately from design records", score: 3,
        pain: "Risk is well structured but disconnected - design changes do not automatically prompt a risk review." },
      { id: "linked", label: "The change flags the affected hazards and their verification automatically", score: 4,
        pain: "This is the target state. Focus shifts to feeding post-market data back into the file." },
    ],
  },
  {
    id: "nonconformance",
    domain: "Nonconformance",
    icon: "clipboard",
    weight: 1.1,
    orcanos: "Nonconformance Management",
    clause: "ISO 13485 §8.3 / 21 CFR 820.90",
    q: "What happens when a part, a batch or a build is rejected?",
    help: "The pattern across rejects is what tells you whether a CAPA is owed. While each one is filed on its own the trend is invisible, and §8.3 asks you to show the disposition either way.",
    when: hasHardware,
    options: [
      { id: "none", label: "Dealt with locally, not formally recorded", score: 0,
        pain: "There is no nonconforming-product record and no disposition decision to show, so §8.3 is unmet." },
      { id: "paper", label: "A paper or PDF NCR form, filed", score: 1,
        pain: "Each rejection is evidenced in isolation - we cannot trend across lots, suppliers or products without reading every form." },
      { id: "excel", label: "An NCR log in a spreadsheet", score: 2,
        pain: "The log records what happened but not who authorised the disposition, and rework or concession approvals sit outside it." },
      { id: "system", label: "A nonconformance workflow with disposition and approval", score: 3,
        pain: "Dispositions are controlled; the usual gap is the automatic escalation into CAPA when the same defect repeats." },
      { id: "linked", label: "Workflow linked to supplier records, CAPA and trending", score: 4,
        pain: "Strong - rejects feed supplier performance and CAPA without anyone compiling a report." },
    ],
  },

  // ── Design & development ──────────────────────────────────────────────────
  {
    id: "requirements",
    domain: "Requirements & Traceability",
    icon: "trace",
    weight: 1.2,
    orcanos: "Requirements Management",
    clause: "ISO 13485 §7.3.3 / 21 CFR 820.30(c)",
    q: "How long does it take to produce a current traceability matrix - requirement to design to risk to test?",
    help: "The matrix is the backbone of every submission and the first thing a reviewer pulls apart. Maintained by hand it is stale within days of a change, and its errors surface at the worst possible moment.",
    when: () => true,
    options: [
      { id: "none", label: "We do not maintain one - requirements live in documents", score: 0,
        pain: "We cannot demonstrate design verification coverage. A submission would be refused on this alone." },
      { id: "excel_rtm", label: "Days - it is rebuilt by hand in Excel", score: 1,
        pain: "The matrix is stale within days of any change, and errors in it go undetected until an audit." },
      { id: "jira", label: "Hours - linked issues in Jira or a similar tracker", score: 2,
        pain: "Links exist but there is no baseline, no approval record, and no regulatory-grade export." },
      { id: "alm_partial", label: "Minutes for requirements and tests; risk is added by hand", score: 3,
        pain: "Good coverage - the gap is usually the risk side of the trace and formal baselining." },
      { id: "full", label: "It is generated on demand, both directions, from the system", score: 4,
        pain: "Submission-ready. Impact analysis on change becomes a query rather than a project." },
    ],
  },
  {
    id: "testing",
    domain: "V&V Evidence",
    icon: "flask",
    weight: 0.94,
    orcanos: "Test Management",
    clause: "ISO 13485 §7.3.6-7.3.7 / 21 CFR 820.30(f)(g)",
    q: "A design change lands. How do you decide what has to be re-tested?",
    help: "Regression scope worked out by hand is a judgement call nobody records, and the coverage gap it leaves is found in review rather than by you.",
    when: () => true,
    options: [
      { id: "docs", label: "Test protocols and results as documents", score: 1,
        pain: "Determining what to re-test after a change is guesswork, and results are not linked to requirements." },
      { id: "excel", label: "Spreadsheets tracking pass and fail", score: 1,
        pain: "No execution history, no evidence attachment discipline, no coverage view." },
      { id: "testrail", label: "A test management tool, not linked to requirements", score: 2,
        pain: "Execution is well managed but traceability back to requirements and risk is manual." },
      { id: "linked", label: "Test cases linked to requirements, with recorded execution runs", score: 3,
        pain: "Strong - regression scope after a change is still partly a judgement call." },
      { id: "full", label: "The system scopes the regression and captures the evidence", score: 4,
        pain: "Target state. V&V evidence is continuously audit-ready." },
    ],
  },
  {
    id: "dhf",
    domain: "Design History File",
    icon: "folder",
    weight: 1.05,
    orcanos: "DHF Management",
    clause: "21 CFR 820.30(j) / MDR Annex II",
    layout: "compact",
    q: "How long would it take you to export a complete DHF or technical file today?",
    help: "Assembling one by hand is the number-one cause of submission delay, and the missing items surface late, when they are most expensive to fix.",
    when: submittingOrLater,
    options: [
      { id: "none", label: "It does not exist as a compiled file yet", score: 0,
        pain: "Compiling it later means archaeology across tools and people - typically months of work." },
      { id: "scattered", label: "Weeks or months - it is spread across drives and inboxes", score: 1,
        pain: "We cannot prove completeness, and missing items surface late when they are most expensive." },
      { id: "folder", label: "Days - assembled from a maintained folder or index", score: 2,
        pain: "It is only as current as the last person to update it, and there is no completeness check." },
      { id: "generated", label: "It exports from the system with a completeness check", score: 4,
        pain: "Submission-ready on demand." },
    ],
  },
  {
    id: "software_lifecycle",
    domain: "Software Lifecycle",
    icon: "code",
    weight: 1.15,
    orcanos: "ALM / IEC 62304",
    clause: "IEC 62304 §5 / §6 / §7",
    q: "How much of your IEC 62304 record set could you hand over without writing it up first?",
    help: "Git history is not a lifecycle record, notified bodies are explicit about it, and records reconstructed after the fact are visible as such.",
    when: hasSoftware,
    options: [
      { id: "none", label: "We follow good engineering practice but have no 62304 records", score: 0,
        pain: "Software safety classification, SOUP list and unit verification records are all missing." },
      { id: "git", label: "Git history and pull requests are our record", score: 1,
        pain: "Commits do not evidence safety classification, SOUP management or anomaly resolution." },
      { id: "docs", label: "Lifecycle documents written up at the end of each phase", score: 2,
        pain: "Records are reconstructed after the fact, which auditors detect and challenge." },
      { id: "partial", label: "Structured records, but SOUP and anomalies tracked separately", score: 3,
        pain: "Mostly compliant - SOUP currency and anomaly-to-risk linkage are the usual gaps." },
      { id: "full", label: "All of it - the ALM holds the records as work proceeds", score: 4,
        pain: "Compliant and maintainable across releases." },
    ],
  },

  // ── Post-market ───────────────────────────────────────────────────────────
  {
    id: "complaints",
    domain: "Complaint Handling",
    icon: "complaint",
    weight: 1.25,
    orcanos: "Complaint Management",
    clause: "ISO 13485 §8.2.2 / 21 CFR 820.198",
    q: "A customer reports a problem. Does it follow your complaint SOP from that moment, or does it depend who takes the call?",
    help: "The reportability clock starts when the customer reports it, not when quality finally hears about it. A missed vigilance deadline is a regulatory event, not a process gap.",
    when: onMarket,
    options: [
      { id: "informal", label: "It depends who takes the call - there is no defined flow", score: 0,
        pain: "Reportable events can pass unnoticed. Missed MDR or vigilance deadlines carry regulatory consequence." },
      { id: "crm", label: "It sits in the CRM or helpdesk until someone escalates it", score: 1,
        pain: "Quality never systematically sees it, and there is no complaint file an auditor would accept." },
      { id: "excel", label: "It is logged in a complaint spreadsheet and reviewed", score: 2,
        pain: "Reportability assessment is manual and trending across lots or products is guesswork." },
      { id: "system", label: "It enters a complaint workflow with defined steps", score: 3,
        pain: "Handled well - the usual gap is automatic escalation into CAPA and vigilance." },
      { id: "full", label: "Workflow with a timed reportability decision, CAPA link and trending", score: 4,
        pain: "Mature post-market loop." },
    ],
  },
  {
    id: "pms",
    domain: "Post-Market Surveillance",
    icon: "signal",
    weight: 0.98,
    orcanos: "PMS Reporting",
    clause: "EU MDR Art. 83-86 / ISO 13485 §8.2.1",
    q: "Your PSUR or PMS report is due next month. Where does the data come from?",
    help: "An annual MDR obligation with defined inputs, and a standing item at every surveillance audit - an absent one is a direct nonconformity.",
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
    icon: "supplier",
    weight: 0.88,
    orcanos: "Supplier Management",
    clause: "ISO 13485 §7.4 / 21 CFR 820.50",
    q: "Can you show every critical supplier was qualified - and still is?",
    help: "A standard audit trail once you are building product. A missing quality agreement is the routine §7.4 finding, and requalification is the one everybody forgets.",
    when: (p) => hasHardware(p) && submittingOrLater(p),
    options: [
      { id: "none", label: "No formal qualification process", score: 0,
        pain: "We cannot demonstrate purchasing control. ISO 13485 §7.4 is not met." },
      { id: "avl", label: "An approved vendor list in Excel", score: 1,
        pain: "No qualification evidence, no requalification schedule, and the list drifts out of date." },
      { id: "questionnaire", label: "Questionnaires on file, reviewed occasionally", score: 2,
        pain: "Initial qualification is evidenced; ongoing performance monitoring is not." },
      { id: "system", label: "Qualification, agreements and scorecards in one system", score: 4,
        pain: "Strong - supplier performance feeds nonconformance and CAPA automatically." },
    ],
  },

  // ── Cross-cutting ─────────────────────────────────────────────────────────
  // Only fires when the profile step said two or more tools are in use, so it is
  // never a hypothetical — the prospect has already told us the toolchain splits.
  {
    id: "sync_effort",
    domain: "System Fragmentation",
    icon: "layers",
    weight: 1.05,
    orcanos: "Unified eQMS",
    clause: "ISO 13485 §4.2.4 / 21 CFR 820.180",
    layout: "compact",
    q: "Roughly how much time each month goes into keeping your separate tools in step with each other?",
    help: "Copying between a tracker, a drive and a spreadsheet is work nobody is assigned and everybody does. When the copies disagree, the auditor decides which one is the record.",
    when: multiTool,
    options: [
      { id: "days", label: "More than two days a month", score: 0,
        pain: "Reconciliation is a standing cost, and the window where our systems disagree is permanently open." },
      { id: "day", label: "About a day a month", score: 1,
        pain: "The copies are kept close but not in step, so which system holds the record is a question we cannot answer cleanly." },
      { id: "hours", label: "A few hours", score: 2,
        pain: "Manageable today, but the reconciliation is manual and scales with every product and person we add." },
      { id: "none", label: "Nothing - it all lives in one place", score: 4,
        pain: "Single source of truth. Evidence does not have to be reconciled before it can be shown." },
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
    "Reconcile every open CAPA against a single list with owner, due date and status. Close or formally extend anything overdue - an aged open CAPA reads worse to an auditor than a closed one that took too long.",
  capa_overdue:
    "Put the overdue count on one page and review it at a fixed weekly slot with the owners named. The number matters far less than being able to state it without going to look.",
  training:
    "Pick your five most safety-critical SOPs and confirm signed training records exist for every person who performs them. That subset is what gets sampled.",
  training_ack:
    "Take your most recently revised SOP and check the training records name that revision, not just the document. If they name only the document, add the revision to the acknowledgement now - retrofitting it later is not credible.",
  audit_prep:
    "Run a one-day internal mock audit against ISO 13485 clause 4 and clause 8. Log the findings as internal audit findings - evidence of self-detection is treated far more favourably than an external finding.",
  risk:
    "Verify that every mitigation in your risk file names the specific verification record that proves it works. Unverified mitigations are the most common ISO 14971 finding.",
  nonconformance:
    "List every rejection from the last quarter on one sheet with its disposition and who approved it. If the same defect appears twice, that is a CAPA you owe - and finding it yourself is worth far more than an auditor finding it.",
  requirements:
    "Build the trace for one representative requirement end to end - requirement, design output, risk control, test result. If you cannot complete that chain for one, the full matrix is not defensible.",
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
  sync_effort:
    "Name the system of record for each type of evidence - documents, risk, tests, CAPA - and write it into one page. Where two systems both claim a record, decide which one wins before an auditor asks you to.",
};

/**
 * Which questions this profile gets, capped at MAX_QUESTIONS.
 *
 * The cap is deliberate: an on-market, multi-product hardware+software company
 * running several tools unlocks all 18, which is more than people finish. When
 * over the cap the lowest-weighted questions drop, then the original order is
 * restored so the flow still reads domain-by-domain. Weights are fixed, so this
 * is deterministic — the same profile always gets the same set.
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
