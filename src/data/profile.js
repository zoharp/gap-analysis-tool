// ─────────────────────────────────────────────────────────────────────────────
// PROFILE — Step 2. Click-only questions. Everything else in the app (which
// regulations apply, which assessment questions are asked, the manual-hours
// baseline) is DERIVED from these answers.
//
// `multi: true` questions store an ARRAY of option ids. Single questions store
// a string. Anything reading `profile.system` must handle the array.
// ─────────────────────────────────────────────────────────────────────────────

export const PROFILE_QUESTIONS = [
  {
    id: "product",
    label: "What kind of medical device do you make?",
    hint: "Sets which regulations we assess you against.",
    options: [
      {
        id: "hw",
        label: "Hardware",
        sub: "Electromechanical, implantable, disposable, instrument",
        icon: "\u{1FA7A}",
      },
      {
        id: "sw",
        label: "Software",
        sub: "SaMD, digital health, mobile or cloud application",
        icon: "\u{1F4BB}",
      },
      {
        id: "hw_sw",
        label: "Hardware and software",
        sub: "Device with embedded firmware or a companion app",
        icon: "\u{1F9E9}",
      },
    ],
  },
  {
    id: "stage",
    label: "Where are you in the product lifecycle?",
    hint: "Determines whether we assess design controls, post-market, or both.",
    options: [
      { id: "predev", label: "Pre-development", sub: "Concept, feasibility, funding", icon: "\u{1F331}" },
      { id: "development", label: "In development", sub: "Design, V&V, design transfer", icon: "\u{1F527}" },
      {
        id: "submission",
        label: "Preparing submission",
        sub: "510(k), CE mark, PMA, certification audit",
        icon: "\u{1F4CB}",
      },
      { id: "market_one", label: "On market — one product", sub: "Shipping a single product family", icon: "\u{1F4E6}" },
      {
        id: "market_many",
        label: "On market — multiple products",
        sub: "Several families and/or sites",
        icon: "\u{1F3ED}",
      },
    ],
  },
  {
    id: "size",
    label: "How many people work at the company?",
    hint: "Sets the labour-cost baseline for the manual-effort estimate.",
    options: [
      { id: "s1", label: "1 – 20", sub: "Early stage", icon: "\u{1F464}" },
      { id: "s2", label: "21 – 50", sub: "Scaling", icon: "\u{1F465}" },
      { id: "s3", label: "51 – 200", sub: "Established", icon: "\u{1F3E2}" },
      { id: "s4", label: "201 – 500", sub: "Multi-team", icon: "\u{1F3E2}" },
      { id: "s5", label: "500+", sub: "Enterprise", icon: "\u{1F30D}" },
    ],
  },
  {
    id: "system",
    label: "What runs your quality system today?",
    hint: "Pick everything that applies — most companies run more than one.",
    multi: true,
    options: [
      { id: "paper", label: "Paper and binders", sub: "Wet signatures, physical files", icon: "\u{1F4C1}" },
      { id: "files", label: "Files and email", sub: "Word, Excel, shared drive, email approvals", icon: "\u{1F4E7}" },
      { id: "cloud_docs", label: "SharePoint or Google Drive", sub: "Cloud storage with process on top", icon: "\u{2601}\u{FE0F}" },
      { id: "general_tools", label: "Jira, Confluence, Monday", sub: "General-purpose tools", icon: "\u{1F9E9}" },
      { id: "esign", label: "DocuSign or similar", sub: "E-signature tool for approvals", icon: "\u{270D}\u{FE0F}" },
      { id: "eqms", label: "A dedicated eQMS", sub: "Purpose-built quality platform", icon: "\u{2705}" },
    ],
  },
  {
    id: "deadline",
    label: "When is your next audit, inspection or submission?",
    hint: "Drives the urgency rating on your report.",
    options: [
      { id: "lt3", label: "Within 3 months", sub: "Already on the calendar", icon: "\u{1F6A8}" },
      { id: "m3_6", label: "3 – 6 months", sub: "Approaching", icon: "\u{23F3}" },
      { id: "m6_12", label: "6 – 12 months", sub: "Planning window", icon: "\u{1F4C5}" },
      { id: "none", label: "Nothing scheduled", sub: "No date set yet", icon: "\u{1F5D3}\u{FE0F}" },
      { id: "never", label: "We have never been audited", sub: "First one still ahead", icon: "\u{2753}" },
    ],
  },
];

// ── Metadata ────────────────────────────────────────────────────────────────
export const PRODUCT_META = {
  hw: { label: "Medical device — hardware", software: false, hardware: true },
  sw: { label: "Medical device — software (SaMD)", software: true, hardware: false },
  hw_sw: { label: "Medical device — hardware and software", software: true, hardware: true },
};

export const STAGE_META = {
  predev: { label: "Pre-development", onMarket: false },
  development: { label: "In development", onMarket: false },
  submission: { label: "Preparing submission", onMarket: false },
  market_one: { label: "On market — one product", onMarket: true },
  market_many: { label: "On market — multiple products", onMarket: true },
};

export const SIZE_META = {
  s1: { label: "1–20 employees", baseHours: 9, defaultRate: 55 },
  s2: { label: "21–50 employees", baseHours: 16, defaultRate: 58 },
  s3: { label: "51–200 employees", baseHours: 32, defaultRate: 62 },
  s4: { label: "201–500 employees", baseHours: 60, defaultRate: 68 },
  s5: { label: "500+ employees", baseHours: 105, defaultRate: 75 },
};

export const SYSTEM_META = {
  paper: { label: "Paper and binders", maturity: 0 },
  files: { label: "Files and email", maturity: 1 },
  cloud_docs: { label: "SharePoint / Google Drive", maturity: 2 },
  general_tools: { label: "Jira / Confluence / Monday", maturity: 2 },
  esign: { label: "DocuSign or similar", maturity: 2 },
  eqms: { label: "Dedicated eQMS", maturity: 4 },
};

export const DEADLINE_META = {
  lt3: { label: "Within 3 months", urgency: 4 },
  m3_6: { label: "3–6 months", urgency: 3 },
  m6_12: { label: "6–12 months", urgency: 2 },
  none: { label: "Nothing scheduled", urgency: 1 },
  never: { label: "Never been audited", urgency: 3 },
};

// ── Regulations ─────────────────────────────────────────────────────────────
export const REGULATIONS = {
  iso13485: { label: "ISO 13485:2016", desc: "Medical device QMS" },
  fda820: { label: "FDA 21 CFR 820 / QMSR", desc: "US device quality system" },
  part11: { label: "21 CFR Part 11", desc: "Electronic records & signatures" },
  mdr: { label: "EU MDR 2017/745", desc: "EU medical devices" },
  iso14971: { label: "ISO 14971:2019", desc: "Risk management" },
  iec62304: { label: "IEC 62304", desc: "Medical device software lifecycle" },
  iec62366: { label: "IEC 62366-1", desc: "Usability engineering" },
  iso27001: { label: "ISO 27001", desc: "Information security" },
};

export function derivedRegulations(profile) {
  const { product, stage } = profile;
  const meta = PRODUCT_META[product];
  const set = ["iso13485", "fda820", "iso14971", "part11"];

  if (meta?.software) set.push("iec62304", "iec62366");

  // EU MDR bites once you are placing product on the market or certifying for it.
  if (stage === "submission" || STAGE_META[stage]?.onMarket) set.push("mdr");

  // Cloud/connected software carries an infosec expectation alongside the rest.
  if (product === "sw") set.push("iso27001");

  return [...new Set(set)];
}

// ── Helpers ─────────────────────────────────────────────────────────────────
/** Normalises a multi-select value to an array. */
export function asArray(v) {
  if (Array.isArray(v)) return v;
  return v ? [v] : [];
}

export function profileIsComplete(profile) {
  return PROFILE_QUESTIONS.every((q) =>
    q.multi ? asArray(profile[q.id]).length > 0 : Boolean(profile[q.id]),
  );
}

export function systemLabels(profile) {
  return asArray(profile.system)
    .map((id) => SYSTEM_META[id]?.label)
    .filter(Boolean);
}

export function profileSummary(profile) {
  const systems = systemLabels(profile);
  return {
    product: PRODUCT_META[profile.product]?.label,
    stage: STAGE_META[profile.stage]?.label,
    size: SIZE_META[profile.size]?.label,
    system: systems.length ? systems.join(" + ") : undefined,
    systemCount: systems.length,
    deadline: DEADLINE_META[profile.deadline]?.label,
  };
}

/**
 * How fragmented the quality system is. Running four different tools is itself
 * a finding — evidence lives in four places and nothing reconciles them.
 */
export function fragmentation(profile) {
  const ids = asArray(profile.system);
  const hasEqms = ids.includes("eqms");
  if (!ids.length) return { count: 0, hasEqms, verdict: null };
  if (hasEqms && ids.length === 1)
    return { count: 1, hasEqms, verdict: "single-system" };
  if (ids.length >= 3)
    return { count: ids.length, hasEqms, verdict: "fragmented" };
  return { count: ids.length, hasEqms, verdict: "partial" };
}
