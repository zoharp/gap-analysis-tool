import { useState, useRef } from "react";

// ─── THEME ────────────────────────────────────────────────────────────────────
const C = {
  bg:"#05070f", surface:"#0b0f1d", surface2:"#0f1526", border:"#1e2847",
  text:"#e8edf8", textSub:"#a0b4d0", textDim:"#6a80a8",
  accent:"#4f8ef7", accentDim:"#1a3a7a",
  green:"#34d399", greenDim:"#0a2a1e",
  yellow:"#fbbf24", yellowDim:"#2a1800",
  red:"#f87171", redDim:"#2a0808",
  purple:"#a78bfa", cyan:"#22d3ee",
};
const T = {
  shell:{ fontFamily:"'DM Sans','Segoe UI',sans-serif", background:C.bg, minHeight:"100vh", color:C.text },
  card:{ background:C.surface, border:`1px solid ${C.border}`, borderRadius:12 },
  input:{ width:"100%", padding:"10px 14px", background:"#08091a", border:`1px solid ${C.border}`, borderRadius:8, color:C.text, fontSize:13, fontFamily:"inherit", outline:"none", boxSizing:"border-box" },
  label:{ fontSize:11, letterSpacing:"0.1em", textTransform:"uppercase", color:C.textSub, fontWeight:700, display:"block", marginBottom:6 },
  btnPrimary:{ padding:"11px 26px", background:"linear-gradient(135deg,#2563eb,#3b82f6)", border:"none", color:"#fff", borderRadius:9, fontSize:13, cursor:"pointer", fontWeight:700, fontFamily:"inherit" },
  btnGhost:{ padding:"9px 20px", background:"transparent", border:`1px solid ${C.border}`, color:C.textSub, borderRadius:9, fontSize:13, cursor:"pointer", fontFamily:"inherit" },
  btnDanger:{ padding:"9px 20px", background:"transparent", border:`1px solid ${C.red}44`, color:C.red, borderRadius:9, fontSize:13, cursor:"pointer", fontFamily:"inherit" },
};
const H1 = { fontSize:32, fontWeight:800, color:C.text, marginBottom:6, letterSpacing:"-0.02em" };
const Sub = { color:C.textSub, fontSize:14, marginBottom:32 };
const W = { maxWidth:880, margin:"0 auto", padding:"36px 24px 100px" };

// ─── SESSION STORAGE (in-memory — replace with Supabase for production) ───────
const SESSION_STORE = {}; // persists for the browser tab session

function genCode() {
  const words = ["ALPHA","BETA","DELTA","SIGMA","NEXUS","APEX","CORE","PRIME","VEGA","NOVA"];
  return words[Math.floor(Math.random()*words.length)] + Math.floor(1000+Math.random()*9000);
}

function loadSessions() {
  return { ...SESSION_STORE };
}

function saveSession(code, data) {
  SESSION_STORE[code] = { ...data, savedAt: new Date().toISOString(), code };
}

function deleteSession(code) {
  delete SESSION_STORE[code];
}

// ─── DATA ─────────────────────────────────────────────────────────────────────
const MODULES = [
  { id:"qms", label:"QMS", full:"Quality Management System", icon:"🏛", color:"#4f8ef7" },
  { id:"alm", label:"ALM", full:"Application Lifecycle Mgmt", icon:"🔗", color:"#a78bfa" },
  { id:"pms", label:"PMS", full:"Post-Market Surveillance", icon:"📡", color:"#22d3ee" },
];
const REGULATIONS = [
  { id:"iso13485", label:"ISO 13485", desc:"Medical Devices QMS" },
  { id:"fda820",   label:"FDA 21 CFR 820", desc:"US Medical Device" },
  { id:"iso14971", label:"ISO 14971", desc:"Risk Management" },
  { id:"iatf",     label:"IATF 16949", desc:"Automotive" },
  { id:"iso9001",  label:"ISO 9001", desc:"General Quality" },
  { id:"iec62304", label:"IEC 62304", desc:"Medical Software" },
  { id:"iso27001", label:"ISO 27001", desc:"InfoSec" },
  { id:"mdr",      label:"EU MDR 2017/745", desc:"EU Medical Device" },
];
const STAGES = ["Pre-development","Development","V&V","Manufacturing","On Market","Post-Market"];

// ─── SECTIONS ─────────────────────────────────────────────────────────────────
const QMS_SECTIONS = [
  { id:"doc_ctrl", label:"Document Control", icon:"📄", orcanos:"Document Management", questions:[
    { id:"storage",   q:"Where are documents stored?",
      options:["Network drive","SharePoint","Google Drive","Dedicated DMS","Paper binders","No system"],
      followups:{ "Network drive":["Anyone can overwrite files","No approval trail","No version history","Hard to find latest"],
        "SharePoint":["No approval workflow","Permissions inconsistent","Employees bypass it","Versioning unenforced"],
        "Google Drive":["No controlled distribution","No PDF lock on approval","No audit trail","Link sharing chaos"],
        "Paper binders":["No remote access","Impossible to audit","Distribution uncontrolled","Physical damage risk"] }},
    { id:"revisions", q:"How are revisions managed?",
      options:["File renaming (v2, FINAL)","SharePoint versions","Manual change log","ECO workflow in tool","No process"],
      followups:{ "File renaming (v2, FINAL)":["Wrong version reaches production","No per-revision approval record","Confusion over latest","No audit trail"],
        "Manual change log":["Log not always updated","No link to approvals","Person-dependent","Audit finding risk"] }},
    { id:"approval",  q:"Document approval process?",
      options:["Email chain","Wet signature","DocuSign","QMS built-in workflow","No approval"],
      followups:{ "Email chain":["Emails lost or deleted","No pending reminders","Hard to prove in audit","Approvers miss CCs"],
        "Wet signature":["Bottleneck when travelling","Scan required","No auto-distribution after approval","Slow"] }},
    { id:"pdf",       q:"Approved docs saved as PDF?",
      options:["Always — manually","Auto on approval","Sometimes","Never"] },
    { id:"obsolete",  q:"Obsolescence process?",
      options:["Delete / rename","Move to archive folder","Formal obsolescence workflow","No process"],
      followups:{ "Delete / rename":["Risk of using obsolete doc","No history of what was active","Audit NC risk"],
        "Move to archive folder":["Archive not clearly marked","People still find old version","No formal evidence"] }},
    { id:"access",    q:"How do staff find latest version?",
      options:["Ask QA person","Email distribution","Shared drive search","Controlled portal","Printed binder"],
      followups:{ "Ask QA person":["QA is single point of failure","Bottleneck in production","No scalability","Vacation = crisis"] }},
  ]},
  { id:"change_ctrl", label:"Change Control", icon:"🔄", orcanos:"Change Management", questions:[
    { id:"initiation",  q:"How are changes initiated?",
      options:["Verbal / informal","Email to QA","Word / Excel form","Jira ticket","Formal ECR in QMS"],
      followups:{ "Verbal / informal":["No change history","Cannot prove review","Unauthorized changes slip through","Audit failure risk"],
        "Email to QA":["Emails lost","No status tracking","No cross-functional review","Approvals not documented"] }},
    { id:"impact",      q:"Change impact assessment?",
      options:["Not assessed","Verbal discussion","Word checklist","Linked to risk & requirements"],
      followups:{ "Not assessed":["Downstream effects missed","Design outputs not updated","Regulatory impact ignored"],
        "Verbal discussion":["No traceability","Not auditable","Disagreements later"] }},
    { id:"approval_cc", q:"Change approval process?",
      options:["No approval","Single person email","Email to group","Formal ECO workflow"] },
    { id:"sw_change",   q:"Software change control?",
      options:["No special process","Same as doc change","Git version control only","IEC 62304 change process","N/A"] },
  ]},
  { id:"training", label:"Training", icon:"🎓", orcanos:"Training Management", questions:[
    { id:"tracking",    q:"How is training tracked?",
      options:["Not tracked","Excel matrix","HR system only","LMS","QMS training module"],
      followups:{ "Not tracked":["Cannot prove competence in audit","Regulatory NC risk","No gap identification","Staff use untrained procedures"],
        "Excel matrix":["Always out of date","No automated reminders","Person-dependent","No evidence trail per employee"] }},
    { id:"doc_update",  q:"Retraining when docs update?",
      options:["No retraining process","Manual email notification","Manager tells team verbally","Auto notification + sign-off required"] },
    { id:"records",     q:"Training records stored how?",
      options:["Paper / email","HR folder","QMS with signatures","LMS with compliance tracking","Nowhere"] },
  ]},
  { id:"capa", label:"CAPA", icon:"🔧", orcanos:"CAPA Management", questions:[
    { id:"tracking",      q:"CAPA tracking method?",
      options:["No tracking","Email threads","Excel spreadsheet","Word template per CAPA","Jira","Dedicated QMS module"],
      followups:{ "Email threads":["CAPAs get lost","No status visibility","No escalation","Not auditable"],
        "Excel spreadsheet":["No ownership enforcement","Version confusion","Not linked to root cause","No auto reminders"],
        "Word template per CAPA":["No aggregate view","Cannot report KPIs","Audit prep very painful","Isolated per CAPA"] }},
    { id:"root_cause",    q:"Root cause analysis method?",
      options:["None","5-Why — informal","5-Why — documented","Fishbone / formal RCA","Tool-guided RCA"] },
    { id:"effectiveness", q:"Effectiveness verification?",
      options:["No verification","Manual follow-up","Formal effectiveness check","Linked to audit findings"],
      followups:{ "No verification":["Problem may not be fixed","Recurring issues","Audit major finding risk","No closure evidence"] }},
    { id:"kpis",          q:"CAPA KPIs reported?",
      options:["No","Ad hoc","Excel-based report","QMS dashboard","Formal management review"] },
  ]},
  { id:"ncr", label:"NCR", icon:"⚠️", orcanos:"Nonconformance Management", questions:[
    { id:"ncr_log",     q:"Nonconformances logged how?",
      options:["Not logged","Email / verbal","Excel log","Paper form","QMS NCR module"],
      followups:{ "Not logged":["No trend analysis possible","Repeat issues undetected","Cannot report to management","Audit finding"],
        "Email / verbal":["No formal record","Cannot aggregate data","Knowledge lost when staff leave"] }},
    { id:"disposition", q:"Product disposition process?",
      options:["Verbal decision","Email chain","Documented disposition form","Linked to QMS workflow"] },
    { id:"link_capa",   q:"NCRs linked to CAPA?",
      options:["Never","Manually noted in text","Automatic link in system","N/A — no product"] },
  ]},
  { id:"audit_mgmt", label:"Audit Management", icon:"🔍", orcanos:"Audit Management", questions:[
    { id:"schedule",     q:"Internal audit schedule?",
      options:["No schedule","Ad hoc when issues arise","Annual plan in Excel","QMS-managed schedule"],
      followups:{ "No schedule":["Not meeting ISO requirement","Cannot show continuous improvement","Audit finding risk"] }},
    { id:"findings",     q:"Audit findings tracked how?",
      options:["Not tracked after audit","Word / Excel report only","Linked to CAPA in QMS","Dedicated QMS audit module"],
      followups:{ "Not tracked after audit":["No closure evidence","Same findings recur","Cannot show effectiveness"] }},
    { id:"prep",         q:"External audit preparation?",
      options:["Manual gather each time","Maintained document binder","QMS auto-generates package","Consultant handles it","Never been audited"],
      followups:{ "Manual gather each time":["Takes weeks of effort","Risk of missing docs","Inconsistent each time","Very stressful"] }},
    { id:"mgmt_review",  q:"Management review process?",
      options:["Informal discussions","Annual Word / Excel report","Formal QMS-driven review","Linked to KPI dashboard"] },
  ]},
  { id:"supplier", label:"Supplier Management", icon:"🏭", orcanos:"Supplier Management", questions:[
    { id:"qualification", q:"Supplier qualification process?",
      options:["No formal process","Approved vendor list in Excel","Email questionnaire only","Formal qualification in QMS","Third-party cert only"],
      followups:{ "No formal process":["Cannot prove supplier control in audit","Risk of poor-quality inputs","ISO 13485 §7.4 not met"],
        "Approved vendor list in Excel":["No qualification evidence","No requalification schedule","List always outdated"] }},
    { id:"monitoring",   q:"Ongoing supplier monitoring?",
      options:["None","Annual informal review","Performance metrics in QMS","Periodic supplier re-audit"] },
    { id:"agreement",    q:"Supplier quality agreements?",
      options:["None","Informal email agreement","Word document","Formal QA agreement in QMS"] },
  ]},
  { id:"calibration", label:"Calibration", icon:"⚖️", orcanos:"Calibration Management", questions:[
    { id:"cal_tracking", q:"Equipment tracking method?",
      options:["No equipment list","Excel list","Paper log","QMS calibration module"],
      followups:{ "No equipment list":["Unknown calibration status","Equipment used out of cal","Audit major finding"],
        "Excel list":["Reminders manual","Certificates scattered","Status not visible to operators"] }},
    { id:"cal_schedule", q:"Calibration schedule management?",
      options:["No schedule","Manual calendar reminders","Excel with due dates","Automated QMS alerts"] },
    { id:"cal_certs",    q:"Certificates stored how?",
      options:["Physical files only","Scanned in shared folder","Linked to equipment in QMS","N/A — no regulated equipment"] },
  ]},
  { id:"incoming", label:"Incoming Inspection", icon:"📦", orcanos:"Incoming Inspection", questions:[
    { id:"inspection_process", q:"Incoming inspection process?",
      options:["No inspection","Visual check only","Sampling per AQL plan","Full inspection per spec","Outsourced to supplier"],
      followups:{ "No inspection":["NC material enters production","Cannot trace defect to supplier","Audit NC"],
        "Visual check only":["Misses dimensional / functional issues","Subjective — no records","No acceptance criteria"] }},
    { id:"inspection_records", q:"Inspection results recorded?",
      options:["Not recorded","Paper form","Excel log","QMS incoming inspection module"] },
    { id:"rejection",          q:"Rejected material disposition?",
      options:["Verbal / informal","Email decision","Documented disposition form","Formal NCR + QMS disposition"] },
  ]},
];

const ALM_SECTIONS = [
  { id:"requirements", label:"Requirements Management", icon:"📋", orcanos:"Requirements Management", questions:[
    { id:"capture",     q:"Requirements captured how?",
      options:["Word documents","Excel spreadsheet","Jira / issue tracker","DOORS / Polarion","Orcanos","No formal process"],
      followups:{ "Word documents":["No traceability possible","Impact analysis is manual","Baseline hard to freeze","Changes uncontrolled"],
        "Excel spreadsheet":["RTM always outdated","Hard to link to tests","No baseline management","Changes lost"],
        "Jira / issue tracker":["Not designed for regulated requirements","Traceability via workarounds","No IEC 62304 structure"] }},
    { id:"traceability", q:"Requirements traced to tests?",
      options:["No traceability","Manual Excel RTM","Partial links in Jira","Full automated RTM in tool"],
      followups:{ "No traceability":["Cannot demonstrate design V&V","DHF incomplete","Submission risk","Major audit finding"],
        "Manual Excel RTM":["Always outdated","Cannot scale","Errors go undetected","Very high maintenance effort"] }},
    { id:"baseline",     q:"Requirement baselines / freezes?",
      options:["No baselines","Manual file naming","Tagged in tool","Formal baseline management in ALM"] },
    { id:"req_changes",  q:"Requirement change impact analysis?",
      options:["None performed","Manual review","Partially automated","Fully automated via links"] },
  ]},
  { id:"risk_mgmt", label:"Risk Management", icon:"⚠️", orcanos:"Risk Management", questions:[
    { id:"risk_tool",   q:"Risk management tool?",
      options:["No risk process","Word FMEA doc","Excel risk register","Dedicated risk tool","Linked within ALM / QMS"],
      followups:{ "No risk process":["ISO 14971 not met","Cannot submit to FDA / EU","Liability exposure","Major audit finding"],
        "Word FMEA doc":["No link to requirements","Out of date when design changes","Cannot prove traceability"],
        "Excel risk register":["Disconnected from design","Version control issues","Cannot link mitigations to test results"] }},
    { id:"risk_update",  q:"Risk file update frequency?",
      options:["Project start only","Ad hoc — when someone remembers","At formal phase gates","Continuously on every design change"] },
    { id:"residual",     q:"Residual risk acceptance process?",
      options:["None","Informal verbal discussion","Benefit-risk analysis in Word","Formal criteria + sign-off in tool"] },
  ]},
  { id:"testing", label:"V&V Management", icon:"🧪", orcanos:"Test Management", questions:[
    { id:"test_mgmt",    q:"Test cases managed how?",
      options:["Word / Excel","TestRail","Xray in Jira","ALM test module","No test management"],
      followups:{ "Word / Excel":["No link to requirements","Test results manual","No pass/fail tracking","Re-test scope unknown"],
        "TestRail":["Not linked to requirements","Traceability is manual","No regulatory structure"] }},
    { id:"test_results", q:"Test results linked to requirements?",
      options:["Not linked","Manual cross-reference","Partial automation","Full bi-directional traceability"] },
    { id:"regression",   q:"Regression testing process?",
      options:["No regression testing","Re-run everything manually","Manually selected tests","Automated regression suite"] },
  ]},
  { id:"dhf", label:"Design History File", icon:"📁", orcanos:"DHF Management", questions:[
    { id:"dhf_loc",      q:"Where is the DHF?",
      options:["Scattered across tools","SharePoint folder","Physical binder","Formal DHF module in tool","No DHF exists"],
      followups:{ "Scattered across tools":["Cannot prove completeness","Audit prep takes weeks","Missing items found late","Submission delays"],
        "Physical binder":["Not remotely accessible","Version control impossible","Loss or damage risk"] }},
    { id:"dhf_complete", q:"DHF completeness verification?",
      options:["Never checked","Manual checklist","Automated completeness check in tool","External consultant reviews"],
      followups:{ "Never checked":["Incomplete DHF at submission","FDA / Notified Body finding","Costly late-stage remediation"] }},
  ]},
];

const PMS_SECTIONS = [
  { id:"complaints", label:"Complaint Handling", icon:"📢", orcanos:"Complaint Management", questions:[
    { id:"intake",       q:"Complaints received / logged how?",
      options:["Email / phone — informal","Excel complaint log","CRM (Salesforce / HubSpot)","QMS complaint module","No process"],
      followups:{ "Email / phone — informal":["Complaints get lost","MDR reporting deadlines missed","Cannot prove handling to auditor","No trend data"],
        "Excel complaint log":["No escalation automation","Trend analysis manual","Not linked to product lot"] }},
    { id:"mdr",          q:"MDR / vigilance reporting process?",
      options:["No process","Manual RA review per complaint","Decision tree in Word","Automated flagging in QMS"] },
    { id:"investigation",q:"Complaint investigation process?",
      options:["Ad hoc per complaint","Word investigation template","Linked to CAPA workflow","Formal structured process in QMS"] },
  ]},
  { id:"pms_plan", label:"PMS Plan & Reporting", icon:"📡", orcanos:"PMS Reporting", questions:[
    { id:"data_sources", q:"Post-market data sources monitored?",
      options:["None monitored","Complaints only","+ Field service data","+ Literature surveillance","+ Registry / claims data"] },
    { id:"psur",         q:"PSUR / PMSR generation?",
      options:["Not produced","Manual Word compilation","Semi-automated export","Fully integrated with complaint data"] },
  ]},
  { id:"vigilance", label:"Vigilance", icon:"🚨", orcanos:"Vigilance Management", questions:[
    { id:"fsca",   q:"FSCA / recall management?",
      options:["No process","Email coordination","Excel-based tracker","Formal FSCA workflow in QMS","Never needed one"] },
    { id:"signal", q:"Safety signal detection?",
      options:["Reactive only — wait for complaints","Periodic manual Excel review","Automated signal detection in tool","No process"] },
  ]},
];

const SECTION_MAP = { qms:QMS_SECTIONS, alm:ALM_SECTIONS, pms:PMS_SECTIONS };

// ─── API ──────────────────────────────────────────────────────────────────────
let totalTokens = 0;
let totalCost = 0;

async function callClaude(prompt, maxTokens=800) {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method:"POST",
    headers:{ "Content-Type":"application/json" },
    body: JSON.stringify({ model:"claude-sonnet-4-20250514", max_tokens:maxTokens, messages:[{role:"user",content:prompt}] }),
  });
  const data = await res.json();
  const inp = data.usage?.input_tokens||0, out = data.usage?.output_tokens||0;
  totalTokens += inp+out;
  totalCost   += inp*0.000003 + out*0.000015;
  return data.content?.map(c=>c.text||"").join("")||"";
}

async function getAIPains(answer, sectionLabel, regs) {
  const t = await callClaude(
    `A company uses "${answer}" for ${sectionLabel}. Regulations: ${regs.join(", ")||"ISO 13485"}.
List 4 specific pains they face RIGHT NOW. First-person QA manager voice, max 12 words each.
Return ONLY a JSON array of 4 strings. No markdown.`, 300);
  try { return JSON.parse(t.replace(/```json|```/g,"").trim()); }
  catch { return ["Manual effort creates bottlenecks","Audit trail is incomplete","Hard to scale","Single point of failure"]; }
}

async function analyzeURL(url) {
  const t = await callClaude(
    `You are a compliance research assistant. Based on your knowledge of this company URL: ${url}
Provide: description (1 sentence), industry, likely applicable regulations (from: ISO 13485, FDA 21 CFR 820, ISO 14971, IATF 16949, ISO 9001, IEC 62304, EU MDR, ISO 27001), estimated employee count, compliance maturity (startup/growing/mature), top 3 compliance risks.
Return ONLY JSON: {description,industry,regulations:[],size,maturity,risks:[]}. No markdown.`, 500);
  try { return JSON.parse(t.replace(/```json|```/g,"").trim()); }
  catch { return null; }
}

async function analyzeDocList(content, type) {
  const t = await callClaude(
    `Analyze this ${type}:\n${content.substring(0,2500)}\n
Identify: which required ISO 13485 / FDA 820 documents are present, which are missing, naming convention quality, overall maturity.
Return ONLY JSON: {present:[],missing:[],namingQuality:"good/fair/poor",maturity:"low/medium/high",notes:""}. No markdown.`, 600);
  try { return JSON.parse(t.replace(/```json|```/g,"").trim()); }
  catch { return null; }
}

async function genModuleSummary(modId, answers, sections) {
  const lines = sections.flatMap(s=>s.questions.map(q=>{
    const ans=answers[`${s.id}_${q.id}`];
    return ans&&ans!=="N/A"?`${q.q}: ${ans}`:null;
  }).filter(Boolean));
  if (!lines.length) return "No data collected for this module.";
  const mod = MODULES.find(m=>m.id===modId);
  return await callClaude(
    `Assessment for ${mod?.full||modId}:\n${lines.join("\n")}\n
Write 2 sentences: current state and single biggest gap. Be direct and specific.`, 200);
}

async function generateReport(state) {
  const {company,selectedModules,selectedRegs,answers,confirmedChallenges,customChallenges,aiPains,hoursData,criticalityRatings,uploadInsights} = state;
  const regList = selectedRegs.map(r=>REGULATIONS.find(x=>x.id===r)?.label).join(", ")||"general quality";
  const allSections = selectedModules.flatMap(m=>SECTION_MAP[m]||[]);

  const answerLines = allSections.flatMap(sec=>sec.questions.map(q=>{
    const key=`${sec.id}_${q.id}`, ans=answers[key];
    if (!ans||ans==="N/A") return null;
    const chalIds = confirmedChallenges[key]||[];
    const chalTexts = chalIds.map(id=>{
      if (id.startsWith("static_")) return (q.followups?.[ans]||[])[parseInt(id.split("_")[1])];
      if (id.startsWith("ai_"))     return (aiPains[key]||[])[parseInt(id.split("_")[1])];
      if (id.startsWith("custom_")) return (customChallenges[key]||[])[parseInt(id.split("_")[1])];
    }).filter(Boolean);
    return `[${sec.label}] ${q.q}: ${ans}${chalTexts.length?` → confirmed pains: ${chalTexts.join("; ")}`:""}`;
  }).filter(Boolean));

  const hrs = Object.values(hoursData).reduce((a,b)=>a+(parseFloat(b)||0),0);
  const annualCost = hrs*52*50;
  const uploadStr = uploadInsights?.url?`Company intelligence: ${JSON.stringify(uploadInsights.url)}`:"";
  const qmsGaps   = uploadInsights?.qms?`Missing QMS docs: ${(uploadInsights.qms.missing||[]).slice(0,10).join(", ")}`:"";

  const prompt = `You are a senior quality auditor and just completed a gap analysis for ${company.name||"this company"}.

COMPANY PROFILE:
- Name: ${company.name||"Unknown"} | Size: ${company.size||"?"} | Stage: ${company.stage||"?"} | Years: ${company.years||"?"}
- Locations: ${company.locations||"N/A"} | Certifications: ${company.certs||"None stated"}
- Last audit: ${company.lastAudit||"Unknown"} | Next audit: ${company.nextAudit||"Unknown"} | Audit history: ${company.hadAuditNC||"Unknown"}
- Regulations: ${regList} | Modules assessed: ${selectedModules.join(", ").toUpperCase()}
${uploadStr}
${qmsGaps}

ASSESSMENT ANSWERS WITH CONFIRMED PAINS:
${answerLines.join("\n")||"No answers recorded"}

MANUAL LABOUR COST: ${hrs.toFixed(1)} hrs/week → $${annualCost.toLocaleString()}/year (at $50/hr blended rate)
SECTION CRITICALITY: ${Object.entries(criticalityRatings).map(([k,v])=>`${k}: ${v}/5`).join(", ")||"Not rated"}

Write a comprehensive gap analysis report. Use the exact section headers and formatting below.

## Executive Summary
3 sentences: overall compliance posture, single biggest risk, urgency level.

## Critical Gaps by Module
For each module assessed, list top 2–3 gaps with specific regulation clause references (e.g. ISO 13485 §4.2.3). Reference their actual answers.

## Readiness for Next Audit
Output a markdown pipe table with EXACTLY these columns: | Area | Status | What Auditors Will Find |
One row per assessed section. Status column: use 🔴 for high risk, 🟡 for medium, 🟢 for low.
Be brutally specific — reference their actual answers. After the table write "**Overall Audit Risk: [High/Medium/Low]**" on its own line.

## How Critical is an eQMS for This Company?
Rate 1–10. Justify based on: size=${company.size}, stage=${company.stage}, regulations=${regList}, and actual answers. Be honest, not a sales pitch.

## Pain Quantification
Use the $${annualCost.toLocaleString()}/yr figure. Estimate cost of one audit failure for their profile. Total the real cost of staying manual.

## Quick Wins — Next 30 Days
2–3 immediate zero-cost actions that reduce audit risk before any system purchase.

## Orcanos Module Fit
Output a markdown pipe table with EXACTLY these columns: | Gap | Orcanos Module | What It Solves |
One row per major gap identified. Be precise, not generic.

## Urgency Signal
One sentence in bold: what happens if they do nothing for 6 months?`;

  return { prompt, response: await callClaude(prompt, 2200) };
}

// ─── MARKDOWN + TABLE RENDERER ────────────────────────────────────────────────
function boldify(str) {
  return (str||"").replace(/\*\*(.*?)\*\*/g, `<strong style="color:${C.text}">$1</strong>`);
}

function StyledTable({ headers, rows }) {
  return (
    <div style={{ overflowX:"auto", margin:"18px 0", borderRadius:10, border:`1px solid ${C.border}`, overflow:"hidden" }}>
      <table style={{ width:"100%", borderCollapse:"collapse", fontSize:13 }}>
        <thead>
          <tr>
            {headers.map((h,i) => (
              <th key={i} style={{ padding:"11px 16px", background:"#0d1628", color:C.accent, fontWeight:700, textAlign:"left", borderBottom:`2px solid ${C.accentDim}`, fontSize:11, letterSpacing:"0.08em", textTransform:"uppercase", whiteSpace:"nowrap" }}>
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, ri) => (
            <tr key={ri} style={{ background: ri%2===0 ? "#080d1a" : "#0a1020", transition:"background 0.1s" }}>
              {row.map((cell, ci) => {
                const hasRed   = cell.includes("🔴");
                const hasGreen = cell.includes("🟢");
                const hasYellow= cell.includes("🟡");
                const isEmoji  = hasRed||hasGreen||hasYellow;
                const rowBg    = isEmoji ? (hasRed?`${C.red}15`:hasGreen?`${C.green}15`:`${C.yellow}15`) : "transparent";
                return (
                  <td key={ci} style={{
                    padding:"11px 16px",
                    borderBottom:`1px solid ${C.border}`,
                    color: ci===0 ? C.text : C.textSub,
                    fontWeight: ci===0 ? 600 : 400,
                    verticalAlign:"top",
                    background: rowBg,
                    textAlign: isEmoji && ci===1 ? "center" : "left",
                    fontSize: isEmoji && ci===1 ? 18 : 13,
                    lineHeight: 1.6,
                  }} dangerouslySetInnerHTML={{ __html: boldify(cell) }} />
                );
              })}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function parsePipeTable(lines) {
  // lines: array of raw text lines that form a pipe table
  const dataLines = lines.filter(l => !l.match(/^\|[-| :]+\|?\s*$/)); // remove separator rows
  if (dataLines.length < 2) return null;
  const parseRow = l => l.replace(/^\||\|$/g,"").split("|").map(c=>c.trim());
  const headers = parseRow(dataLines[0]);
  const rows = dataLines.slice(1).map(parseRow).filter(r => r.some(c=>c));
  return { headers, rows };
}

function Md({ text }) {
  if (!text) return null;

  // Split text into blocks: detect pipe-table blocks (contiguous lines containing |)
  const lines = text.split("\n");
  const blocks = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    // Detect start of a pipe table: line contains | and has content
    if (line.includes("|") && line.trim().startsWith("|") && line.trim().length > 1) {
      const tableLines = [];
      while (i < lines.length && lines[i].includes("|") && lines[i].trim().length > 0) {
        tableLines.push(lines[i]);
        i++;
      }
      blocks.push({ type:"table", lines: tableLines });
    } else {
      blocks.push({ type:"line", content: line });
      i++;
    }
  }

  return (
    <div style={{ lineHeight:1.8 }}>
      {blocks.map((block, bi) => {
        if (block.type === "table") {
          const parsed = parsePipeTable(block.lines);
          if (parsed) return <StyledTable key={bi} headers={parsed.headers} rows={parsed.rows} />;
          return null;
        }
        const line = block.content;
        const key = `line-${bi}`;

        if (line.startsWith("### "))
          return <h4 key={key} style={{ fontSize:14, fontWeight:700, color:C.text, margin:"18px 0 6px", paddingBottom:4 }}>{line.slice(4)}</h4>;
        if (line.startsWith("## "))
          return <h3 key={key} style={{ fontSize:16, fontWeight:700, color:C.text, margin:"24px 0 8px", borderBottom:`1px solid ${C.border}`, paddingBottom:7 }}>{line.slice(3)}</h3>;
        if (line.startsWith("# "))
          return <h2 key={key} style={{ fontSize:19, fontWeight:800, color:C.accent, margin:"28px 0 10px" }}>{line.slice(2)}</h2>;
        if (line.match(/^[-•*] /)) {
          const html = boldify(line.replace(/^[-•*] /,""));
          return (
            <div key={key} style={{ display:"flex", gap:8, marginBottom:5, fontSize:13, color:C.textSub, paddingLeft:8 }}>
              <span style={{ color:C.accent, flexShrink:0, marginTop:1 }}>›</span>
              <span dangerouslySetInnerHTML={{ __html: html }} />
            </div>
          );
        }
        if (/^[🔴🟡🟢]/.test(line)) {
          const bg = line.startsWith("🔴")?C.redDim : line.startsWith("🟡")?C.yellowDim : C.greenDim;
          return <div key={key} style={{ fontSize:13, color:C.text, margin:"4px 0", padding:"9px 14px", background:bg, borderRadius:8 }}>{line}</div>;
        }
        if (line.trim()==="") return <div key={key} style={{ height:6 }} />;
        return <p key={key} style={{ fontSize:13, color:C.textSub, margin:"3px 0", lineHeight:1.7 }} dangerouslySetInnerHTML={{ __html: boldify(line) }} />;
      })}
    </div>
  );
}

// ─── UI PRIMITIVES ────────────────────────────────────────────────────────────
function Chip({ children, active, color=C.accent, onClick, small }) {
  return <div onClick={onClick} style={{ padding:small?"4px 10px":"7px 14px", borderRadius:20, fontSize:small?11:12, cursor:onClick?"pointer":"default", userSelect:"none", border:`1px solid ${active?color:C.border}`, background:active?`${color}22`:"#080a14", color:active?color:C.textSub, fontWeight:active?600:400, transition:"all 0.15s" }}>{children}</div>;
}

function Field({ label, children }) {
  return <div><div style={T.label}>{label}</div>{children}</div>;
}

function StepLabel({ n, total=5 }) {
  return <div style={{ fontSize:11, color:C.accent, letterSpacing:"0.15em", fontWeight:700, textTransform:"uppercase", marginBottom:8 }}>Step {n} of {total}</div>;
}

function Spinner({ color=C.accent, size=11 }) {
  return <div style={{ width:size, height:size, border:`1.5px solid #1a2040`, borderTopColor:color, borderRadius:"50%", animation:"spin .7s linear infinite", flexShrink:0 }} />;
}

function UploadZone({ label, desc, onFile, file, multi, onFiles }) {
  const ref = useRef();
  const displayName = file ? (typeof file==="string" ? file : Array.isArray(file) ? `${file.length} file(s)` : file.name) : null;
  return (
    <div style={{ ...T.card, padding:"16px 20px" }}>
      <div style={{ fontSize:13, fontWeight:700, color:C.text, marginBottom:3 }}>{label}</div>
      <div style={{ fontSize:12, color:C.textDim, marginBottom:10 }}>{desc}</div>
      <div onClick={()=>ref.current.click()} style={{ border:`1.5px dashed ${C.accentDim}`, borderRadius:8, padding:"10px 16px", cursor:"pointer", background:"#06091a", fontSize:12, color:displayName?C.green:C.accent, textAlign:"center" }}>
        {displayName ? `✓ ${displayName}` : "Click to upload"}
      </div>
      <input ref={ref} type="file" multiple={multi} style={{ display:"none" }} onChange={e=>multi?onFiles(Array.from(e.target.files)):onFile(e.target.files[0])} />
    </div>
  );
}

function QBlock({ sec, q, answer, onAnswer, aiPainsData, loadingAI, confirmedIds, onToggle, customList, onAddCustom, onRemoveCustom }) {
  const [customInput, setCustomInput] = useState("");
  const staticPains = (q.followups||{})[answer]||[];
  const all = [
    ...staticPains.map((t,i)=>({ id:`static_${i}`, text:t, src:"built-in" })),
    ...(aiPainsData||[]).map((t,i)=>({ id:`ai_${i}`, text:t, src:"AI" })),
    ...(customList||[]).map((t,i)=>({ id:`custom_${i}`, text:t, src:"custom" })),
  ];
  const confirmed = confirmedIds||[];
  const showPanel = answer && answer!=="N/A";

  return (
    <div style={{ marginBottom:24, paddingBottom:24, borderBottom:`1px solid ${C.border}` }}>
      <div style={{ fontSize:13, color:C.textSub, marginBottom:10, fontStyle:"italic" }}>{q.q}</div>
      <div style={{ display:"flex", flexWrap:"wrap", gap:7 }}>
        {[...q.options,"N/A"].map(opt=>(
          <Chip key={opt} active={answer===opt} color={opt==="N/A"?C.textDim:C.accent} onClick={()=>onAnswer(opt)}>{opt}</Chip>
        ))}
      </div>
      {showPanel && (
        <div style={{ marginTop:14, background:"#060918", border:`1px solid ${C.accentDim}`, borderRadius:10, overflow:"hidden" }}>
          <div style={{ padding:"9px 14px", borderBottom:`1px solid ${C.accentDim}`, display:"flex", justifyContent:"space-between", alignItems:"center" }}>
            <span style={{ fontSize:11, color:C.accent, fontWeight:700, letterSpacing:"0.1em", textTransform:"uppercase" }}>⚡ Confirm challenges that apply</span>
            {confirmed.length>0 && <span style={{ fontSize:11, color:C.accent, background:`${C.accent}20`, padding:"2px 10px", borderRadius:10 }}>{confirmed.length} confirmed</span>}
          </div>
          <div style={{ padding:"10px 12px", display:"flex", flexDirection:"column", gap:6 }}>
            {loadingAI && <div style={{ fontSize:12, color:C.textDim, display:"flex", alignItems:"center", gap:7, padding:"4px 0" }}><Spinner />Loading AI challenges...</div>}
            {all.length===0&&!loadingAI && <div style={{ fontSize:12, color:C.textDim, fontStyle:"italic" }}>Add challenges manually below.</div>}
            {all.map(ch=>{
              const sel=confirmed.includes(ch.id);
              const srcColor = ch.src==="built-in"?C.cyan:ch.src==="AI"?C.purple:C.yellow;
              return (
                <div key={ch.id} onClick={()=>onToggle(ch.id)} style={{ display:"flex", alignItems:"flex-start", gap:9, padding:"8px 10px", borderRadius:8, cursor:"pointer", transition:"all 0.15s", background:sel?"#0f2040":"#09101e", border:`1px solid ${sel?C.accentDim:"#121a2e"}` }}>
                  <div style={{ width:16, height:16, borderRadius:4, border:`1.5px solid ${sel?C.accent:C.border}`, background:sel?C.accent:"transparent", display:"flex", alignItems:"center", justifyContent:"center", fontSize:9, color:"#fff", flexShrink:0, marginTop:1 }}>{sel?"✓":""}</div>
                  <div style={{ flex:1, fontSize:12, color:sel?"#c8dcf8":C.textSub, lineHeight:1.5 }}>{ch.text}</div>
                  <div style={{ display:"flex", gap:5, flexShrink:0, alignItems:"center" }}>
                    {ch.src==="custom" && <div onClick={e=>{e.stopPropagation();onRemoveCustom(ch.id);}} style={{ fontSize:10, color:C.textDim, cursor:"pointer", padding:"1px 5px", borderRadius:4, border:`1px solid ${C.border}` }}>✕</div>}
                    <div style={{ fontSize:9, letterSpacing:"0.06em", textTransform:"uppercase", color:srcColor, background:"#080a14", padding:"1px 6px", borderRadius:6 }}>{ch.src}</div>
                  </div>
                </div>
              );
            })}
            <div style={{ display:"flex", gap:7, marginTop:4, paddingTop:8, borderTop:`1px solid #0f1626` }}>
              <input value={customInput} onChange={e=>setCustomInput(e.target.value)}
                onKeyDown={e=>{ if (e.key==="Enter"&&customInput.trim()){ onAddCustom(customInput.trim()); setCustomInput(""); }}}
                placeholder="Add a challenge manually… (Enter)" style={{ ...T.input, flex:1, fontSize:12, padding:"7px 11px", background:"#070919" }} />
              <button onClick={()=>{ if(customInput.trim()){ onAddCustom(customInput.trim()); setCustomInput(""); }}}
                style={{ padding:"7px 14px", background:C.accentDim, border:`1px solid #2a4a8a`, color:C.accent, borderRadius:8, fontSize:12, cursor:"pointer", fontFamily:"inherit" }}>+ Add</button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── SAVE BANNER ──────────────────────────────────────────────────────────────
function SaveBanner({ code, onSave, onStop, lastSaved }) {
  return (
    <div style={{ position:"fixed", bottom:0, left:0, right:0, background:"#070b18", borderTop:`1px solid ${C.border}`, padding:"10px 24px", display:"flex", alignItems:"center", justifyContent:"space-between", zIndex:40 }}>
      <div style={{ display:"flex", alignItems:"center", gap:12 }}>
        <div style={{ fontSize:12, color:C.textDim }}>
          {lastSaved ? `Last saved ${new Date(lastSaved).toLocaleTimeString()}` : "Not yet saved"}
        </div>
        {code && (
          <div style={{ display:"flex", alignItems:"center", gap:6, background:`${C.accent}18`, border:`1px solid ${C.accentDim}`, borderRadius:8, padding:"4px 12px" }}>
            <span style={{ fontSize:11, color:C.textDim }}>Access code:</span>
            <span style={{ fontSize:13, fontWeight:800, color:C.accent, letterSpacing:"0.1em" }}>{code}</span>
          </div>
        )}
      </div>
      <div style={{ display:"flex", gap:8 }}>
        <button onClick={onStop} style={{ ...T.btnDanger, padding:"7px 16px", fontSize:12 }}>⏸ Save & Exit</button>
        <button onClick={onSave} style={{ ...T.btnPrimary, padding:"7px 16px", fontSize:12 }}>💾 Save Progress</button>
      </div>
    </div>
  );
}

// ─── MAIN APP ─────────────────────────────────────────────────────────────────
const SCREENS = ["Setup","Company","Uploads","Assessment","Report"];

export default function App() {
  // Session management
  const [appMode, setAppMode]   = useState("home"); // home | new | resume
  const [sessions, setSessions] = useState(loadSessions);
  const [sessionCode, setSessionCode] = useState("");
  const [codeInput, setCodeInput]     = useState("");
  const [codeError, setCodeError]     = useState("");
  const [lastSaved, setLastSaved]     = useState(null);

  // Assessment state
  const [screen, setScreen]   = useState(0);
  const [selectedModules, setSelectedModules] = useState([]);
  const [selectedRegs, setSelectedRegs]       = useState([]);
  const [company, setCompany] = useState({ name:"",size:"",stage:"",locations:"",years:"",certs:"",lastAudit:"",nextAudit:"",hadAuditNC:"" });
  const [answers, setAnswers] = useState({});
  const [aiPains, setAiPains] = useState({});
  const [loadingAI, setLoadingAI] = useState({});
  const [confirmedChallenges, setConfirmedChallenges] = useState({});
  const [customChallenges, setCustomChallenges]       = useState({});
  const [hoursData, setHoursData]         = useState({});
  const [criticalityRatings, setCriticalityRatings] = useState({});
  const [activeTab, setActiveTab] = useState(null);
  const [activeSec, setActiveSec] = useState(0);
  const [uploads, setUploads]     = useState({ qms:null, dhf:null, url:"", other:[] });
  const [uploadInsights, setUploadInsights]   = useState({});
  const [analyzingUploads, setAnalyzingUploads] = useState(false);
  const [reportText, setReportText]   = useState("");
  const [moduleSummaries, setModuleSummaries] = useState({});
  const [generating, setGenerating]   = useState(false);
  const [displayCost, setDisplayCost] = useState(0);
  const [showPrompt, setShowPrompt]   = useState(false);
  const [lastPrompt, setLastPrompt]   = useState("");

  // ── Persistence helpers ──────────────────────────────────────────────────
  function getStateSnapshot() {
    return { screen, selectedModules, selectedRegs, company, answers, aiPains, confirmedChallenges, customChallenges, hoursData, criticalityRatings, activeTab, activeSec, uploadInsights, reportText, moduleSummaries, displayCost };
  }

  function restoreState(s) {
    setScreen(s.screen||0);
    setSelectedModules(s.selectedModules||[]);
    setSelectedRegs(s.selectedRegs||[]);
    setCompany(s.company||{ name:"",size:"",stage:"",locations:"",years:"",certs:"",lastAudit:"",nextAudit:"",hadAuditNC:"" });
    setAnswers(s.answers||{});
    setAiPains(s.aiPains||{});
    setConfirmedChallenges(s.confirmedChallenges||{});
    setCustomChallenges(s.customChallenges||{});
    setHoursData(s.hoursData||{});
    setCriticalityRatings(s.criticalityRatings||{});
    setActiveTab(s.activeTab||null);
    setActiveSec(s.activeSec||0);
    setUploadInsights(s.uploadInsights||{});
    setReportText(s.reportText||"");
    setModuleSummaries(s.moduleSummaries||{});
    setDisplayCost(s.displayCost||0);
  }

  function handleSave() {
    const code = sessionCode || genCode();
    if (!sessionCode) setSessionCode(code);
    saveSession(code, getStateSnapshot());
    setSessions(loadSessions());
    setLastSaved(new Date().toISOString());
  }

  function handleStop() {
    handleSave();
    setAppMode("home");
  }

  function startNew() {
    const code = genCode();
    setSessionCode(code);
    setLastSaved(null);
    setAppMode("new");
    setScreen(0);
    // reset all state
    setSelectedModules([]); setSelectedRegs([]); setCompany({ name:"",size:"",stage:"",locations:"",years:"",certs:"",lastAudit:"",nextAudit:"",hadAuditNC:"" });
    setAnswers({}); setAiPains({}); setConfirmedChallenges({}); setCustomChallenges({});
    setHoursData({}); setCriticalityRatings({}); setActiveTab(null); setActiveSec(0);
    setUploads({ qms:null,dhf:null,url:"",other:[] }); setUploadInsights({});
    setReportText(""); setModuleSummaries({}); setDisplayCost(0);
    totalTokens=0; totalCost=0;
  }

  function resumeByCode(code) {
    const all = loadSessions();
    const s = all[code];
    if (!s) { setCodeError("No session found with that code. Check and try again."); return; }
    setSessionCode(code);
    restoreState(s);
    setLastSaved(s.savedAt);
    setAppMode("new");
    setCodeError("");
  }

  function resumeSession(code) {
    resumeByCode(code);
  }

  const toggleMod = id => setSelectedModules(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id]);
  const toggleReg = id => setSelectedRegs(p=>p.includes(id)?p.filter(x=>x!==id):[...p,id]);
  const goAssessment = () => { setActiveTab(selectedModules[0]); setActiveSec(0); setScreen(3); };

  async function handleAnswer(secId, qId, opt) {
    const key = `${secId}_${qId}`;
    setAnswers(p=>({...p,[key]:opt}));
    if (opt==="N/A"||!opt) return;
    const allSec = [...QMS_SECTIONS,...ALM_SECTIONS,...PMS_SECTIONS];
    const sec = allSec.find(s=>s.id===secId);
    const q   = sec?.questions.find(q=>q.id===qId);
    const hasStatic = !!(q?.followups?.[opt]);
    if (!hasStatic && !aiPains[key]) {
      setLoadingAI(p=>({...p,[key]:true}));
      const pains = await getAIPains(opt, sec?.label||secId, selectedRegs.map(r=>REGULATIONS.find(x=>x.id===r)?.label).filter(Boolean));
      setAiPains(p=>({...p,[key]:pains}));
      setLoadingAI(p=>({...p,[key]:false}));
      setDisplayCost(+totalCost.toFixed(4));
    }
  }

  function toggleChallenge(key, id) {
    setConfirmedChallenges(p=>{ const c=p[key]||[]; return {...p,[key]:c.includes(id)?c.filter(x=>x!==id):[...c,id]}; });
  }
  function addCustom(key, text) {
    const idx=(customChallenges[key]||[]).length;
    setCustomChallenges(p=>({...p,[key]:[...(p[key]||[]),text]}));
    setConfirmedChallenges(p=>({...p,[key]:[...(p[key]||[]),`custom_${idx}`]}));
  }
  function removeCustom(key, id) {
    const idx=parseInt(id.replace("custom_",""));
    setCustomChallenges(p=>({...p,[key]:(p[key]||[]).filter((_,i)=>i!==idx)}));
    setConfirmedChallenges(p=>({...p,[key]:(p[key]||[]).filter(x=>x!==id)}));
  }

  async function analyzeUploads() {
    setAnalyzingUploads(true);
    const ins={};
    if (uploads.url.trim())   ins.url = await analyzeURL(uploads.url.trim());
    if (uploads.qms) { const t=await readFile(uploads.qms); if(t) ins.qms=await analyzeDocList(t,"QMS document list"); }
    if (uploads.dhf) { const t=await readFile(uploads.dhf); if(t) ins.dhf=await analyzeDocList(t,"DHF document list"); }
    setUploadInsights(ins);
    setDisplayCost(+totalCost.toFixed(4));
    setAnalyzingUploads(false);
    goAssessment();
  }

  async function handleGenerateReport() {
    setGenerating(true);
    setScreen(4);
    const summaries={};
    for (const modId of selectedModules) {
      summaries[modId] = await genModuleSummary(modId, answers, SECTION_MAP[modId]||[]);
    }
    setModuleSummaries(summaries);
    const result = await generateReport({ company, selectedModules, selectedRegs, answers, confirmedChallenges, customChallenges, aiPains, hoursData, criticalityRatings, uploadInsights });
    setReportText(result.response);
    setLastPrompt(result.prompt);
    setDisplayCost(+totalCost.toFixed(4));
    setGenerating(false);
    // Auto-save when report generated
    const code = sessionCode||genCode();
    if (!sessionCode) setSessionCode(code);
    saveSession(code, { ...getStateSnapshot(), reportText: result.response, moduleSummaries:summaries, displayCost:+totalCost.toFixed(4) });
    setSessions(loadSessions());
    setLastSaved(new Date().toISOString());
  }

  // ── HEADER ────────────────────────────────────────────────────────────────
  const Header = () => (
    <div style={{ borderBottom:`1px solid ${C.border}`, padding:"13px 28px", display:"flex", alignItems:"center", gap:14, background:"#04050d", position:"sticky", top:0, zIndex:30 }}>
      <div style={{ display:"flex", alignItems:"center", gap:8, cursor:"pointer" }} onClick={()=>{ handleSave(); setAppMode("home"); }}>
        <div style={{ width:24,height:24,background:"linear-gradient(135deg,#2563eb,#3b82f6)",borderRadius:6,display:"flex",alignItems:"center",justifyContent:"center",fontSize:11 }}>⚡</div>
        <span style={{ fontSize:13,fontWeight:800,letterSpacing:"0.06em",color:C.text }}>ORCANOS</span>
        <span style={{ fontSize:11,color:C.textDim }}>Gap Scanner</span>
      </div>
      <div style={{ flex:1,display:"flex",alignItems:"center" }}>
        {SCREENS.map((sc,i)=>(
          <div key={sc} style={{ display:"flex",alignItems:"center",flex:1 }}>
            <div style={{ flex:1,height:2,background:i<screen?C.accent:C.border }} />
            <div style={{ padding:"0 8px",fontSize:11,color:i===screen?C.accent:i<screen?"#4a7ab0":C.textDim,fontWeight:i===screen?700:400,whiteSpace:"nowrap" }}>{sc}</div>
          </div>
        ))}
      </div>
      <div style={{ display:"flex", alignItems:"center", gap:10 }}>
        {sessionCode && (
          <div style={{ fontSize:11, color:C.textDim, background:C.surface2, border:`1px solid ${C.border}`, padding:"4px 10px", borderRadius:8 }}>
            Code: <strong style={{ color:C.accent, letterSpacing:"0.08em" }}>{sessionCode}</strong>
          </div>
        )}
        {displayCost>0 && <div style={{ fontSize:11, color:C.textDim, background:C.surface2, border:`1px solid ${C.border}`, padding:"4px 10px", borderRadius:8 }}>AI: <strong style={{ color:C.yellow }}>${displayCost.toFixed(4)}</strong></div>}
      </div>
    </div>
  );

  // ── HOME SCREEN ───────────────────────────────────────────────────────────
  if (appMode==="home") {
    const allSessions = Object.values(sessions).sort((a,b)=>new Date(b.savedAt)-new Date(a.savedAt));
    return (
      <div style={T.shell}>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700;800&display=swap');`}</style>
        <div style={{ maxWidth:780, margin:"0 auto", padding:"60px 24px" }}>
          <div style={{ display:"flex", alignItems:"center", gap:12, marginBottom:48 }}>
            <div style={{ width:40,height:40,background:"linear-gradient(135deg,#2563eb,#3b82f6)",borderRadius:10,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18 }}>⚡</div>
            <div>
              <div style={{ fontSize:22,fontWeight:800,color:C.text }}>Orcanos Gap Scanner</div>
              <div style={{ fontSize:13,color:C.textDim }}>Compliance readiness assessment for regulated industries</div>
            </div>
          </div>

          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:24, marginBottom:40 }}>
            {/* New assessment */}
            <div style={{ ...T.card, padding:"28px", cursor:"pointer", transition:"all 0.2s", border:`1px solid ${C.accentDim}` }} onClick={startNew}>
              <div style={{ fontSize:28, marginBottom:12 }}>🆕</div>
              <div style={{ fontSize:16, fontWeight:700, color:C.text, marginBottom:6 }}>New Assessment</div>
              <div style={{ fontSize:13, color:C.textDim, lineHeight:1.6 }}>Start a fresh gap analysis. You'll receive an access code to save and resume at any time.</div>
              <div style={{ marginTop:16, ...T.btnPrimary, display:"inline-block", padding:"9px 20px", fontSize:12 }}>Start →</div>
            </div>

            {/* Resume by code */}
            <div style={{ ...T.card, padding:"28px" }}>
              <div style={{ fontSize:28, marginBottom:12 }}>🔑</div>
              <div style={{ fontSize:16, fontWeight:700, color:C.text, marginBottom:6 }}>Resume by Code</div>
              <div style={{ fontSize:13, color:C.textDim, marginBottom:14, lineHeight:1.6 }}>Have an access code? Enter it below to continue or view a saved assessment.</div>
              <div style={{ display:"flex", gap:8 }}>
                <input value={codeInput} onChange={e=>setCodeInput(e.target.value.toUpperCase())}
                  onKeyDown={e=>e.key==="Enter"&&resumeByCode(codeInput)}
                  placeholder="e.g. ALPHA1234" style={{ ...T.input, flex:1, fontSize:13 }} />
                <button onClick={()=>resumeByCode(codeInput)} style={{ ...T.btnPrimary, padding:"10px 16px", whiteSpace:"nowrap" }}>Open</button>
              </div>
              {codeError && <div style={{ fontSize:12, color:C.red, marginTop:8 }}>{codeError}</div>}
            </div>
          </div>

          {/* Saved sessions */}
          {allSessions.length>0 && (
            <div>
              <div style={{ ...T.label, marginBottom:14 }}>Saved Assessments</div>
              <div style={{ display:"flex", flexDirection:"column", gap:10 }}>
                {allSessions.map(s=>(
                  <div key={s.code} style={{ ...T.card, padding:"16px 20px", display:"flex", alignItems:"center", gap:14 }}>
                    <div style={{ flex:1 }}>
                      <div style={{ display:"flex", alignItems:"center", gap:10, marginBottom:4 }}>
                        <span style={{ fontSize:13, fontWeight:700, color:C.text }}>{s.company?.name||"Unnamed Company"}</span>
                        <span style={{ fontSize:11, background:`${C.accent}18`, color:C.accent, padding:"2px 8px", borderRadius:8, letterSpacing:"0.08em", fontWeight:700 }}>{s.code}</span>
                        {s.screen===4 && <span style={{ fontSize:11, background:`${C.green}18`, color:C.green, padding:"2px 8px", borderRadius:8 }}>Report ready</span>}
                        {s.screen>0&&s.screen<4 && <span style={{ fontSize:11, background:`${C.yellow}18`, color:C.yellow, padding:"2px 8px", borderRadius:8 }}>Step {s.screen+1}/5</span>}
                      </div>
                      <div style={{ fontSize:12, color:C.textDim }}>
                        {s.selectedModules?.join(", ").toUpperCase()||"No modules"} · Saved {new Date(s.savedAt).toLocaleDateString()} {new Date(s.savedAt).toLocaleTimeString()}
                      </div>
                    </div>
                    <div style={{ display:"flex", gap:8 }}>
                      <button onClick={()=>resumeSession(s.code)} style={{ ...T.btnGhost, padding:"7px 16px", fontSize:12 }}>Resume →</button>
                      <button onClick={()=>{ deleteSession(s.code); setSessions(loadSessions()); }} style={{ ...T.btnDanger, padding:"7px 12px", fontSize:12 }}>🗑</button>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    );
  }

  // ── SCREEN 0: SETUP ───────────────────────────────────────────────────────
  if (screen===0) return (
    <div style={T.shell}>
      <Header />
      <style>{`@keyframes spin{to{transform:rotate(360deg)}}@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700;800&display=swap');`}</style>
      <div style={W}>
        <StepLabel n={1} />
        <h1 style={H1}>What are we <span style={{ color:C.accent }}>assessing?</span></h1>
        <p style={Sub}>Select modules and regulations. The assessment adapts to your selection.</p>

        <div style={{ marginBottom:32 }}>
          <div style={T.label}>Orcanos Modules</div>
          <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr 1fr", gap:12 }}>
            {MODULES.map(m=>{ const sel=selectedModules.includes(m.id); return (
              <div key={m.id} onClick={()=>toggleMod(m.id)} style={{ ...T.card, padding:"20px", cursor:"pointer", transition:"all 0.2s", border:`2px solid ${sel?m.color:C.border}`, background:sel?`${m.color}12`:C.surface }}>
                <div style={{ fontSize:26,marginBottom:8 }}>{m.icon}</div>
                <div style={{ fontSize:18,fontWeight:800,color:sel?m.color:C.text }}>{m.label}</div>
                <div style={{ fontSize:11,color:C.textDim,marginTop:2 }}>{m.full}</div>
                {sel&&<div style={{ marginTop:10,fontSize:10,color:m.color,fontWeight:800,letterSpacing:"0.1em" }}>✓ SELECTED</div>}
              </div>
            );})}
          </div>
        </div>

        <div style={{ marginBottom:36 }}>
          <div style={T.label}>Applicable Regulations</div>
          <div style={{ display:"flex", flexWrap:"wrap", gap:8 }}>
            {REGULATIONS.map(r=>(
              <div key={r.id} onClick={()=>toggleReg(r.id)} style={{ padding:"8px 16px", borderRadius:22, cursor:"pointer", transition:"all 0.15s", border:`1px solid ${selectedRegs.includes(r.id)?C.accent:C.border}`, background:selectedRegs.includes(r.id)?`${C.accent}18`:"#07091a" }}>
                <div style={{ fontSize:13,fontWeight:700,color:selectedRegs.includes(r.id)?C.accent:C.textSub }}>{r.label}</div>
                <div style={{ fontSize:10,color:C.textDim }}>{r.desc}</div>
              </div>
            ))}
          </div>
        </div>

        <button onClick={()=>setScreen(1)} disabled={!selectedModules.length} style={{ ...T.btnPrimary, opacity:selectedModules.length?1:0.4 }}>Continue →</button>
      </div>
      <SaveBanner code={sessionCode} onSave={handleSave} onStop={handleStop} lastSaved={lastSaved} />
    </div>
  );

  // ── SCREEN 1: COMPANY ─────────────────────────────────────────────────────
  if (screen===1) return (
    <div style={T.shell}>
      <Header />
      <div style={W}>
        <StepLabel n={2} />
        <h1 style={H1}>Company <span style={{ color:C.accent }}>Profile</span></h1>
        <p style={Sub}>Audit timeline and stage are major risk determinants.</p>

        <div style={{ display:"grid", gridTemplateColumns:"1fr 1fr", gap:18 }}>
          <Field label="Company Name"><input value={company.name} onChange={e=>setCompany({...company,name:e.target.value})} placeholder="Acme Medical Ltd." style={T.input}/></Field>
          <Field label="Locations / Sites"><input value={company.locations} onChange={e=>setCompany({...company,locations:e.target.value})} placeholder="Tel Aviv, Boston" style={T.input}/></Field>
          <Field label="Company Size">
            <select value={company.size} onChange={e=>setCompany({...company,size:e.target.value})} style={T.input}>
              <option value="">Select</option>
              {["1–20","20–50","50–200","200–500","500+"].map(o=><option key={o}>{o} employees</option>)}
            </select>
          </Field>
          <Field label="Years in Business">
            <select value={company.years} onChange={e=>setCompany({...company,years:e.target.value})} style={T.input}>
              <option value="">Select</option>
              {["< 1 year","1–3 years","3–7 years","7–15 years","15+ years"].map(o=><option key={o}>{o}</option>)}
            </select>
          </Field>
          <div style={{ gridColumn:"1/-1" }}>
            <div style={T.label}>Company Stage</div>
            <div style={{ display:"flex",flexWrap:"wrap",gap:8,marginTop:4 }}>
              {STAGES.map(st=><Chip key={st} active={company.stage===st} onClick={()=>setCompany({...company,stage:st})}>{st}</Chip>)}
            </div>
          </div>
          <Field label="Current Certifications"><input value={company.certs} onChange={e=>setCompany({...company,certs:e.target.value})} placeholder="ISO 9001, CE Mark, FDA registered…" style={T.input}/></Field>
          <div>
            <div style={T.label}>Audit History</div>
            <div style={{ display:"flex",flexWrap:"wrap",gap:7,marginTop:4 }}>
              {["Major NC","Minor NC","No findings","Never audited"].map(o=><Chip key={o} active={company.hadAuditNC===o} onClick={()=>setCompany({...company,hadAuditNC:o})}>{o}</Chip>)}
            </div>
          </div>
          <Field label="Last Audit Date">
            <input type="date" value={company.lastAudit} onChange={e=>setCompany({...company,lastAudit:e.target.value})} style={{ ...T.input,colorScheme:"dark" }}/>
          </Field>
          <Field label="Next Scheduled Audit">
            <input type="date" value={company.nextAudit} onChange={e=>setCompany({...company,nextAudit:e.target.value})} style={{ ...T.input,colorScheme:"dark" }}/>
          </Field>

          <div style={{ gridColumn:"1/-1", ...T.card, padding:"18px 20px", marginTop:8 }}>
            <div style={T.label}>Manual Hours / Week <span style={{ color:C.textDim,textTransform:"none",letterSpacing:0,fontSize:10,fontWeight:400 }}>(optional — used to calculate annual cost of manual QMS)</span></div>
            <div style={{ display:"grid",gridTemplateColumns:"1fr 1fr",gap:10,marginTop:12 }}>
              {[{id:"doc_approval",label:"Document approval & signatures"},{id:"doc_search",label:"Finding correct doc version"},{id:"capa_admin",label:"CAPA tracking & updates"},{id:"audit_prep",label:"Audit prep & doc gathering"},{id:"training_admin",label:"Training records admin"},{id:"report_gen",label:"Management review reports"},{id:"traceability",label:"Traceability maintenance"},{id:"calibration",label:"Calibration record management"}].map(item=>(
                <div key={item.id} style={{ display:"flex",alignItems:"center",gap:8 }}>
                  <div style={{ flex:1,fontSize:12,color:C.textSub }}>{item.label}</div>
                  <input type="number" min="0" value={hoursData[item.id]||""} onChange={e=>setHoursData(p=>({...p,[item.id]:e.target.value}))} placeholder="0" style={{ ...T.input,width:58,textAlign:"center",padding:"7px" }}/>
                  <span style={{ fontSize:11,color:C.textDim }}>hrs</span>
                </div>
              ))}
            </div>
            {Object.values(hoursData).some(v=>v)&&(()=>{
              const hrs=Object.values(hoursData).reduce((a,b)=>a+(parseFloat(b)||0),0);
              return <div style={{ marginTop:14,padding:"12px 16px",background:"#06091a",borderRadius:8,border:`1px solid ${C.accentDim}`,display:"flex",justifyContent:"space-between",alignItems:"center" }}>
                <div style={{ fontSize:12,color:C.textDim }}>{hrs.toFixed(1)} hrs/wk × 52 × $50/hr</div>
                <div style={{ fontSize:22,fontWeight:800,color:C.yellow }}>${(hrs*52*50).toLocaleString()}/yr</div>
              </div>;
            })()}
          </div>
        </div>

        <div style={{ display:"flex",gap:12,marginTop:32 }}>
          <button onClick={()=>setScreen(0)} style={T.btnGhost}>← Back</button>
          <button onClick={()=>setScreen(2)} style={T.btnPrimary}>Continue →</button>
        </div>
      </div>
      <SaveBanner code={sessionCode} onSave={handleSave} onStop={handleStop} lastSaved={lastSaved} />
    </div>
  );

  // ── SCREEN 2: UPLOADS ─────────────────────────────────────────────────────
  if (screen===2) return (
    <div style={T.shell}>
      <Header />
      <div style={W}>
        <StepLabel n={3} />
        <h1 style={H1}>Upload <span style={{ color:C.accent }}>Documents & URL</span></h1>
        <p style={Sub}>AI analyzes these to find missing docs and pre-populate company context. All optional.</p>

        <div style={{ display:"flex",flexDirection:"column",gap:12,marginBottom:24 }}>
          <div style={{ ...T.card,padding:"16px 20px" }}>
            <div style={{ fontSize:13,fontWeight:700,color:C.text,marginBottom:3 }}>🌐 Company URL</div>
            <div style={{ fontSize:12,color:C.textDim,marginBottom:10 }}>Claude will research the company using its knowledge of their website, LinkedIn, FDA database, Crunchbase, and news coverage.</div>
            <input value={uploads.url} onChange={e=>setUploads(p=>({...p,url:e.target.value}))} placeholder="https://www.company.com" style={T.input}/>
          </div>
          <UploadZone label="📄 QMS Document List" desc="Excel / CSV / text export of your document library. AI checks against ISO 13485 / FDA 820 required documents." onFile={f=>setUploads(p=>({...p,qms:f}))} file={uploads.qms}/>
          <UploadZone label="📁 DHF Document List" desc="Design History File index. AI checks completeness for regulatory submission." onFile={f=>setUploads(p=>({...p,dhf:f}))} file={uploads.dhf}/>
          <UploadZone label="📎 Other Documents" desc="Procedures, org charts, audit reports, templates." multi onFiles={fs=>setUploads(p=>({...p,other:[...p.other,...fs]}))} file={uploads.other.length?`${uploads.other.length} file(s)`:null}/>
        </div>

        {uploadInsights.url&&(
          <div style={{ ...T.card,padding:"14px 18px",marginBottom:20,border:`1px solid ${C.accentDim}` }}>
            <div style={{ fontSize:11,color:C.accent,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.1em",marginBottom:8 }}>🌐 Company Intelligence</div>
            <div style={{ fontSize:13,color:C.text,marginBottom:8 }}>{uploadInsights.url.description}</div>
            <div style={{ display:"flex",gap:6,flexWrap:"wrap" }}>
              {(uploadInsights.url.regulations||[]).map(r=><Chip key={r} active small color={C.cyan}>{r}</Chip>)}
            </div>
          </div>
        )}

        <div style={{ display:"flex",gap:12 }}>
          <button onClick={()=>setScreen(1)} style={T.btnGhost}>← Back</button>
          <button onClick={goAssessment} style={T.btnGhost}>Skip →</button>
          <button onClick={analyzeUploads} disabled={analyzingUploads} style={{ ...T.btnPrimary,opacity:analyzingUploads?0.7:1 }}>
            {analyzingUploads?<span style={{ display:"flex",alignItems:"center",gap:8 }}><Spinner color="#fff" size={13}/>Analyzing…</span>:"⚡ Analyze & Continue →"}
          </button>
        </div>
      </div>
      <SaveBanner code={sessionCode} onSave={handleSave} onStop={handleStop} lastSaved={lastSaved} />
    </div>
  );

  // ── SCREEN 3: ASSESSMENT ──────────────────────────────────────────────────
  if (screen===3) {
    const curSections = SECTION_MAP[activeTab]||[];
    const curSec = curSections[activeSec];
    const modIdx = selectedModules.indexOf(activeTab);

    return (
      <div style={T.shell}>
        <Header />
        <div style={{ maxWidth:900,margin:"0 auto",padding:"28px 24px 120px" }}>
          <StepLabel n={4} />
          <h1 style={{ ...H1,marginBottom:4 }}>Process <span style={{ color:C.accent }}>Assessment</span></h1>
          <p style={{ ...Sub,marginBottom:20 }}>Work through each section. Use N/A to skip. Set criticality per section.</p>

          {/* Module tabs */}
          <div style={{ display:"flex",gap:0,borderBottom:`1px solid ${C.border}`,marginBottom:0 }}>
            {selectedModules.map(modId=>{ const mod=MODULES.find(m=>m.id===modId); const isActive=activeTab===modId; return (
              <div key={modId} onClick={()=>{ setActiveTab(modId); setActiveSec(0); }} style={{ padding:"10px 22px",cursor:"pointer",fontSize:13,fontWeight:isActive?700:500,color:isActive?mod.color:C.textDim,borderBottom:`2px solid ${isActive?mod.color:"transparent"}`,marginBottom:-1,transition:"all 0.15s" }}>
                {mod.icon} {mod.label}
              </div>
            );})}
          </div>

          {/* Section pills */}
          <div style={{ display:"flex",gap:6,marginTop:16,marginBottom:22,flexWrap:"wrap" }}>
            {curSections.map((sec,i)=>{ const nAns=sec.questions.filter(q=>answers[`${sec.id}_${q.id}`]).length; const isActive=i===activeSec; return (
              <div key={sec.id} onClick={()=>setActiveSec(i)} style={{ padding:"6px 14px",borderRadius:20,cursor:"pointer",fontSize:12,border:`1px solid ${isActive?C.accent:C.border}`,background:isActive?`${C.accent}18`:"#07091a",color:isActive?C.accent:nAns>0?C.textSub:C.textDim,fontWeight:isActive?700:400,display:"flex",alignItems:"center",gap:6 }}>
                {sec.icon} {sec.label}
                {nAns>0&&<span style={{ fontSize:10,background:`${C.green}20`,color:C.green,padding:"1px 6px",borderRadius:8 }}>{nAns}</span>}
              </div>
            );})}
          </div>

          {curSec&&(
            <div style={{ ...T.card,padding:"24px 26px" }}>
              <div style={{ display:"flex",alignItems:"center",justifyContent:"space-between",marginBottom:22 }}>
                <div style={{ display:"flex",alignItems:"center",gap:10 }}>
                  <span style={{ fontSize:20 }}>{curSec.icon}</span>
                  <div>
                    <div style={{ fontSize:16,fontWeight:700,color:C.text }}>{curSec.label}</div>
                    <div style={{ fontSize:11,color:C.accent,marginTop:1 }}>Orcanos → {curSec.orcanos}</div>
                  </div>
                </div>
                <div style={{ display:"flex",alignItems:"center",gap:7 }}>
                  <span style={{ fontSize:11,color:C.textSub }}>Criticality:</span>
                  {[1,2,3,4,5].map(n=>{ const c=criticalityRatings[curSec.id]||0; const col=c>=4?C.red:c>=3?C.yellow:C.accent; return <div key={n} onClick={()=>setCriticalityRatings(p=>({...p,[curSec.id]:n}))} style={{ width:24,height:24,borderRadius:5,cursor:"pointer",display:"flex",alignItems:"center",justifyContent:"center",fontSize:11,fontWeight:700,background:n<=c?col:"#08091a",border:`1px solid ${n<=c?"transparent":C.border}`,color:n<=c?"#fff":C.textDim,transition:"all 0.1s" }}>{n}</div>;})}
                </div>
              </div>

              {curSec.questions.map(q=>{
                const key=`${curSec.id}_${q.id}`;
                return <QBlock key={q.id} sec={curSec} q={q}
                  answer={answers[key]} onAnswer={opt=>handleAnswer(curSec.id,q.id,opt)}
                  aiPainsData={aiPains[key]} loadingAI={loadingAI[key]}
                  confirmedIds={confirmedChallenges[key]} onToggle={id=>toggleChallenge(key,id)}
                  customList={customChallenges[key]} onAddCustom={t=>addCustom(key,t)} onRemoveCustom={id=>removeCustom(key,id)}/>;
              })}

              <div style={{ display:"flex",justifyContent:"space-between",marginTop:8 }}>
                <button onClick={()=>setActiveSec(i=>Math.max(0,i-1))} disabled={activeSec===0} style={{ ...T.btnGhost,opacity:activeSec===0?0.3:1 }}>← Prev</button>
                {activeSec<curSections.length-1
                  ? <button onClick={()=>setActiveSec(i=>i+1)} style={T.btnPrimary}>Next Section →</button>
                  : selectedModules[modIdx+1]
                    ? <button onClick={()=>{ setActiveTab(selectedModules[modIdx+1]); setActiveSec(0); }} style={{ ...T.btnPrimary,background:"linear-gradient(135deg,#7c3aed,#a78bfa)" }}>Next Module →</button>
                    : <button onClick={handleGenerateReport} style={{ ...T.btnPrimary,background:"linear-gradient(135deg,#059669,#34d399)" }}>⚡ Generate Report →</button>
                }
              </div>
            </div>
          )}

        </div>
        <SaveBanner code={sessionCode} onSave={handleSave} onStop={handleStop} lastSaved={lastSaved} />
      </div>
    );
  }

  // ── SCREEN 4: REPORT ──────────────────────────────────────────────────────
  if (screen===4) {
    const hrs=Object.values(hoursData).reduce((a,b)=>a+(parseFloat(b)||0),0);
    return (
      <div style={T.shell}>
        <Header />
        <div style={W}>
          <div style={{ display:"flex",justifyContent:"space-between",alignItems:"flex-start",marginBottom:28 }}>
            <div>
              <div style={{ fontSize:11,color:C.accent,fontWeight:700,textTransform:"uppercase",letterSpacing:"0.15em",marginBottom:8 }}>Gap Analysis Report</div>
              <h1 style={{ fontSize:28,fontWeight:800,color:C.text,marginBottom:6 }}>{company.name||"Prospect"} — Compliance Readiness</h1>
              <div style={{ display:"flex",gap:6,flexWrap:"wrap" }}>
                {selectedModules.map(m=>{ const mod=MODULES.find(x=>x.id===m); return <Chip key={m} active small color={mod.color}>{mod.label}</Chip>; })}
                {selectedRegs.slice(0,4).map(r=>{ const reg=REGULATIONS.find(x=>x.id===r); return <Chip key={r} active small color={C.textDim}>{reg?.label}</Chip>; })}
              </div>
            </div>
            {displayCost>0&&(
              <div style={{ ...T.card,padding:"12px 18px",textAlign:"right",flexShrink:0,marginLeft:16 }}>
                <div style={{ fontSize:10,color:C.textDim,textTransform:"uppercase",letterSpacing:"0.1em" }}>Total AI Cost</div>
                <div style={{ fontSize:22,fontWeight:800,color:C.yellow }}>${displayCost.toFixed(4)}</div>
                <div style={{ fontSize:10,color:C.textDim }}>{totalTokens.toLocaleString()} tokens</div>
              </div>
            )}
          </div>

          {/* Section rubric cards */}
          <div style={{ marginBottom:28 }}>
            <div style={{ ...T.label, marginBottom:12 }}>Section Overview</div>
            <div style={{ display:"grid", gridTemplateColumns:"repeat(auto-fill,minmax(200px,1fr))", gap:10 }}>
              {selectedModules.flatMap(modId => (SECTION_MAP[modId]||[]).map(sec => {
                const mod = MODULES.find(m=>m.id===modId);
                const answered = sec.questions.filter(q => {
                  const a = answers[`${sec.id}_${q.id}`]; return a && a !== "N/A";
                }).length;
                const total = sec.questions.length;
                const crit  = criticalityRatings[sec.id] || 0;
                const hasRed = sec.questions.some(q => {
                  const a = answers[`${sec.id}_${q.id}`]||"";
                  return ["No process","Not tracked","Not logged","No formal","Email","Excel","verbal","Word","paper","never","nowhere"].some(w => a.toLowerCase().includes(w.toLowerCase()));
                });
                const riskColor = answered === 0 ? C.textDim : hasRed ? C.red : crit >= 4 ? C.red : crit >= 3 ? C.yellow : C.green;
                const riskLabel = answered === 0 ? "—" : hasRed ? "High Risk" : crit >= 4 ? "High Risk" : crit >= 3 ? "Medium" : "Lower Risk";
                const nConfirmed = sec.questions.reduce((sum,q) => sum + ((confirmedChallenges[`${sec.id}_${q.id}`]||[]).length), 0);
                return (
                  <div key={sec.id} style={{ ...T.card, padding:"14px 16px", border:`1px solid ${riskColor}30`, position:"relative", overflow:"hidden" }}>
                    <div style={{ position:"absolute", top:0, left:0, width:3, height:"100%", background:riskColor, borderRadius:"12px 0 0 12px" }} />
                    <div style={{ display:"flex", alignItems:"center", gap:7, marginBottom:8 }}>
                      <span style={{ fontSize:16 }}>{sec.icon}</span>
                      <span style={{ fontSize:12, fontWeight:700, color:C.text }}>{sec.label}</span>
                    </div>
                    <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
                      <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                        <span style={{ fontSize:11, color:C.textDim }}>Answered</span>
                        <span style={{ fontSize:12, fontWeight:700, color:C.textSub }}>{answered}/{total}</span>
                      </div>
                      {crit > 0 && (
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                          <span style={{ fontSize:11, color:C.textDim }}>Criticality</span>
                          <div style={{ display:"flex", gap:2 }}>
                            {[1,2,3,4,5].map(n=><div key={n} style={{ width:8, height:8, borderRadius:2, background:n<=crit?(crit>=4?C.red:crit>=3?C.yellow:C.accent):"#1a2030" }}/>)}
                          </div>
                        </div>
                      )}
                      {nConfirmed > 0 && (
                        <div style={{ display:"flex", justifyContent:"space-between", alignItems:"center" }}>
                          <span style={{ fontSize:11, color:C.textDim }}>Challenges</span>
                          <span style={{ fontSize:11, color:C.yellow, fontWeight:700 }}>{nConfirmed} confirmed</span>
                        </div>
                      )}
                      <div style={{ marginTop:4, display:"inline-flex", alignSelf:"flex-start", fontSize:10, fontWeight:700, color:riskColor, background:`${riskColor}18`, padding:"2px 8px", borderRadius:8, letterSpacing:"0.05em" }}>{riskLabel}</div>
                    </div>
                    <div style={{ fontSize:10, color:mod.color, marginTop:8, opacity:0.8 }}>{mod.label}</div>
                  </div>
                );
              }))}
            </div>
          </div>

          {/* Module summaries — thermal style */}
          <div style={{ marginBottom:28 }}>
            <div style={{ ...T.label, marginBottom:12 }}>Module Summaries</div>
            <div style={{ display:"grid", gridTemplateColumns:selectedModules.length>1?"1fr 1fr":"1fr", gap:14 }}>
              {selectedModules.map(modId => {
                const mod  = MODULES.find(m=>m.id===modId);
                const secs = SECTION_MAP[modId]||[];
                const totalQ   = secs.flatMap(s=>s.questions).length;
                const answeredQ = secs.flatMap(s=>s.questions).filter(q=>{
                  const a=answers[`${s.id}_${q.id}`]; return a&&a!=="N/A";
                }).length;
                const highRisk = secs.filter(s=>(criticalityRatings[s.id]||0)>=4).length;
                const medRisk  = secs.filter(s=>(criticalityRatings[s.id]||0)===3).length;
                const pct = totalQ>0 ? Math.round(answeredQ/totalQ*100) : 0;
                const barColor = highRisk>0 ? C.red : medRisk>0 ? C.yellow : C.green;
                return (
                  <div key={modId} style={{ ...T.card, padding:"20px 22px", border:`1px solid ${mod.color}25` }}>
                    <div style={{ display:"flex", justifyContent:"space-between", alignItems:"flex-start", marginBottom:14 }}>
                      <div style={{ display:"flex", gap:10, alignItems:"center" }}>
                        <div style={{ width:36,height:36,borderRadius:9,background:`${mod.color}18`,border:`1px solid ${mod.color}30`,display:"flex",alignItems:"center",justifyContent:"center",fontSize:18 }}>{mod.icon}</div>
                        <div>
                          <div style={{ fontSize:14,fontWeight:700,color:mod.color }}>{mod.label}</div>
                          <div style={{ fontSize:11,color:C.textDim }}>{mod.full}</div>
                        </div>
                      </div>
                      <div style={{ textAlign:"right" }}>
                        <div style={{ fontSize:22,fontWeight:800,color:C.text }}>{pct}%</div>
                        <div style={{ fontSize:10,color:C.textDim }}>{answeredQ}/{totalQ} answered</div>
                      </div>
                    </div>
                    <div style={{ height:4,background:"#0f1626",borderRadius:4,marginBottom:14,overflow:"hidden" }}>
                      <div style={{ height:"100%",width:`${pct}%`,background:`linear-gradient(90deg,${mod.color},${barColor})`,borderRadius:4 }}/>
                    </div>
                    <div style={{ display:"flex",flexWrap:"wrap",gap:6,marginBottom:14 }}>
                      {secs.map(s=>{
                        const c=criticalityRatings[s.id]||0;
                        const nA=s.questions.filter(q=>answers[`${s.id}_${q.id}`]&&answers[`${s.id}_${q.id}`]!=="N/A").length;
                        const col=c>=4?C.red:c>=3?C.yellow:nA>0?C.green:C.textDim;
                        return <div key={s.id} style={{ display:"flex",alignItems:"center",gap:4,fontSize:11,color:col,background:`${col}15`,border:`1px solid ${col}30`,padding:"3px 9px",borderRadius:10 }}>
                          <span>{s.icon}</span>{s.label}{c>0&&<span style={{fontWeight:700}}>·{c}</span>}
                        </div>;
                      })}
                    </div>
                    {generating
                      ? <div style={{ fontSize:12,color:C.textDim,display:"flex",alignItems:"center",gap:8,borderTop:`1px solid ${C.border}`,paddingTop:12 }}><Spinner color={mod.color}/>Generating…</div>
                      : <div style={{ fontSize:13,color:C.textSub,lineHeight:1.7,borderTop:`1px solid ${C.border}`,paddingTop:12 }}>{moduleSummaries[modId]||"Complete assessment to generate summary."}</div>
                    }
                  </div>
                );
              })}
            </div>
          </div>

          {/* AI Report */}
          <div style={{ ...T.card,padding:"26px 30px",border:`1px solid ${C.accentDim}`,background:"#070b18",marginBottom:24 }}>
            <div style={{ display:"flex",alignItems:"center",gap:10,marginBottom:22 }}>
              <div style={{ width:30,height:30,background:"linear-gradient(135deg,#2563eb,#3b82f6)",borderRadius:8,display:"flex",alignItems:"center",justifyContent:"center",fontSize:14 }}>⚡</div>
              <span style={{ fontSize:13,fontWeight:700,color:C.accent,letterSpacing:"0.08em",textTransform:"uppercase" }}>AI Executive Assessment</span>
            </div>
            {generating
              ? <div style={{ display:"flex",alignItems:"center",gap:10,color:C.textDim,fontSize:14,padding:"16px 0" }}><Spinner size={16}/>Generating expert gap analysis…</div>
              : <Md text={reportText}/>
            }
          </div>

          {/* Prompt viewer */}
          {lastPrompt && (
            <div style={{ marginBottom:24 }}>
              <button onClick={()=>setShowPrompt(p=>!p)} style={{ ...T.btnGhost, fontSize:12, padding:"7px 16px", display:"flex", alignItems:"center", gap:6 }}>
                <span style={{ fontSize:13 }}>{showPrompt ? "▲" : "▼"}</span>
                {showPrompt ? "Hide AI Prompt" : "Show AI Prompt Sent"}
              </button>
              {showPrompt && (
                <div style={{ marginTop:10, ...T.card, padding:"18px 20px", background:"#06070f", border:`1px solid #1a2030` }}>
                  <div style={{ fontSize:11, color:C.textDim, fontWeight:700, textTransform:"uppercase", letterSpacing:"0.1em", marginBottom:10 }}>Prompt sent to Claude</div>
                  <pre style={{ fontSize:11, color:C.textSub, lineHeight:1.7, whiteSpace:"pre-wrap", wordBreak:"break-word", margin:0, fontFamily:"'Courier New',monospace" }}>{lastPrompt}</pre>
                </div>
              )}
            </div>
          )}

          <div style={{ display:"flex",gap:10 }}>
            <button onClick={()=>setScreen(3)} style={T.btnGhost}>← Revise</button>
            <button onClick={handleSave} style={T.btnGhost}>💾 Save</button>
            <button onClick={()=>window.print()} style={T.btnGhost}>🖨 Print</button>
            <button style={{ ...T.btnPrimary,flex:1 }}>Book Orcanos Demo →</button>
          </div>
        </div>
        <style>{`@keyframes spin{to{transform:rotate(360deg)}}@import url('https://fonts.googleapis.com/css2?family=DM+Sans:wght@400;500;700;800&display=swap');`}</style>
      </div>
    );
  }
}

// ─── FILE READER ──────────────────────────────────────────────────────────────
function readFile(file) {
  return new Promise(res=>{ const r=new FileReader(); r.onload=e=>res(e.target.result); r.onerror=()=>res(null); r.readAsText(file); });
}
