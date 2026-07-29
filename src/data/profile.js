// ─────────────────────────────────────────────────────────────────────────────
// PROFILE — Step 1. Five click-only questions. Everything else in the app
// (which regulations apply, which assessment questions are asked, the manual-
// hours baseline, the module mix) is DERIVED from these answers. Nothing here
// is free text and nothing is optional.
// ─────────────────────────────────────────────────────────────────────────────

export const PROFILE_QUESTIONS = [
  {
    id: "product",
    label: "What do you make?",
    hint: "Sets which regulations we assess you against.",
    options: [
      {
        id: "device_hw",
        label: "Medical device — hardware",
        sub: "Electromechanical, implantable, disposable",
        icon: "\u{1FA7A}",
      },
      {
        id: "samd",
        label: "Medical device software",
        sub: "SaMD, embedded firmware, digital health",
        icon: "\u{1F4BB}",
      },
      {
        id: "ivd",
        label: "IVD / diagnostics",
        sub: "Assays, analyzers, companion diagnostics",
        icon: "\u{1F9EA}",
      },
      {
        id: "pharma",
        label: "Pharma / biotech",
        sub: "Drug product, API, cell & gene therapy",
        icon: "\u{1F48A}",
      },
      {
        id: "other_reg",
        label: "Other regulated manufacturing",
        sub: "Automotive, aerospace, industrial",
        icon: "\u{2699}\u{FE0F}",
      },
    ],
  },
  {
    id: "stage",
    label: "Where are you in the product lifecycle?",
    hint: "Determines whether we assess design controls, post-market, or both.",
    options: [
      {
        id: "predev",
        label: "Pre-development",
        sub: "Concept, feasibility, funding",
        icon: "\u{1F331}",
      },
      {
        id: "development",
        label: "In development",
        sub: "Design, V&V, design transfer",
        icon: "\u{1F527}",
      },
      {
        id: "submission",
        label: "Preparing submission",
        sub: "510(k), CE mark, PMA, certification audit",
        icon: "\u{1F4CB}",
      },
      {
        id: "market_one",
        label: "On market — one product",
        sub: "Shipping, single product family",
        icon: "\u{1F4E6}",
      },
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
    hint: "Be honest — this is the single biggest predictor of audit risk.",
    options: [
      {
        id: "paper",
        label: "Paper and binders",
        sub: "Wet signatures, physical files",
        icon: "\u{1F4C1}",
      },
      {
        id: "files",
        label: "Files and email",
        sub: "Word, Excel, shared drive, email approvals",
        icon: "\u{1F4E7}",
      },
      {
        id: "cloud_docs",
        label: "SharePoint or Google Drive",
        sub: "Cloud storage with some process on top",
        icon: "\u{2601}\u{FE0F}",
      },
      {
        id: "general_tools",
        label: "General-purpose tools",
        sub: "Jira, Confluence, Monday, Notion",
        icon: "\u{1F9E9}",
      },
      {
        id: "eqms",
        label: "A dedicated eQMS",
        sub: "Purpose-built quality platform",
        icon: "\u{2705}",
      },
    ],
  },
  {
    id: "deadline",
    label: "When is your next audit, inspection or submission?",
    hint: "Drives the urgency rating on your report.",
    options: [
      {
        id: "lt3",
        label: "Within 3 months",
        sub: "It is already on the calendar",
        icon: "\u{1F6A8}",
      },
      { id: "m3_6", label: "3 – 6 months", sub: "Approaching", icon: "\u{23F3}" },
      { id: "m6_12", label: "6 – 12 months", sub: "Planning window", icon: "\u{1F4C5}" },
      { id: "none", label: "Nothing scheduled", sub: "No date set yet", icon: "\u{1F5D3}\u{FE0F}" },
      {
        id: "never",
        label: "We have never been audited",
        sub: "First one still ahead of us",
        icon: "\u{2753}",
      },
    ],
  },
];

// ── Derived: which regulations apply ────────────────────────────────────────
export const REGULATIONS = {
  iso13485: { label: "ISO 13485:2016", desc: "Medical device QMS" },
  fda820: { label: "FDA 21 CFR 820 / QMSR", desc: "US device quality system" },
  mdr: { label: "EU MDR 2017/745", desc: "EU medical devices" },
  ivdr: { label: "EU IVDR 2017/746", desc: "EU in-vitro diagnostics" },
  iso14971: { label: "ISO 14971:2019", desc: "Risk management" },
  iec62304: { label: "IEC 62304", desc: "Medical device software lifecycle" },
  iec62366: { label: "IEC 62366-1", desc: "Usability engineering" },
  gmp: { label: "21 CFR 210/211 GMP", desc: "Pharmaceutical manufacturing" },
  iso9001: { label: "ISO 9001:2015", desc: "General quality management" },
  iatf: { label: "IATF 16949", desc: "Automotive quality" },
};

export function derivedRegulations(profile) {
  const { product, stage } = profile;
  const onMarket = stage === "market_one" || stage === "market_many";
  const set = [];

  if (product === "device_hw" || product === "samd") {
    set.push("iso13485", "fda820", "iso14971", "mdr");
    if (product === "samd") set.push("iec62304", "iec62366");
  } else if (product === "ivd") {
    set.push("iso13485", "fda820", "iso14971", "ivdr");
  } else if (product === "pharma") {
    set.push("gmp", "iso9001", "iso14971");
  } else {
    set.push("iso9001", "iatf");
  }

  if (!onMarket) {
    // Post-market surveillance clauses are not yet live for pre-market companies.
    return set.filter((r) => r !== "mdr" && r !== "ivdr").concat(
      stage === "submission" ? (product === "ivd" ? ["ivdr"] : ["mdr"]) : [],
    );
  }
  return set;
}

// ── Derived: manual-hours baseline per week, by company size ────────────────
// These are the starting estimates shown to the user. They scale up when the
// assessment reveals a low-maturity answer in the matching domain, and the
// user can override the blended hourly rate on the results screen.
export const SIZE_META = {
  s1: { label: "1–20 employees", qaHeads: 1, baseHours: 9, defaultRate: 55 },
  s2: { label: "21–50 employees", qaHeads: 2, baseHours: 16, defaultRate: 58 },
  s3: { label: "51–200 employees", qaHeads: 4, baseHours: 32, defaultRate: 62 },
  s4: { label: "201–500 employees", qaHeads: 8, baseHours: 60, defaultRate: 68 },
  s5: { label: "500+ employees", qaHeads: 14, baseHours: 105, defaultRate: 75 },
};

export const STAGE_META = {
  predev: { label: "Pre-development", onMarket: false, design: true },
  development: { label: "In development", onMarket: false, design: true },
  submission: { label: "Preparing submission", onMarket: false, design: true },
  market_one: { label: "On market — one product", onMarket: true, design: true },
  market_many: { label: "On market — multiple products", onMarket: true, design: true },
};

export const PRODUCT_META = {
  device_hw: { label: "Medical device (hardware)", software: false, medtech: true },
  samd: { label: "Medical device software / SaMD", software: true, medtech: true },
  ivd: { label: "IVD / diagnostics", software: false, medtech: true },
  pharma: { label: "Pharma / biotech", software: false, medtech: false },
  other_reg: { label: "Regulated manufacturing", software: false, medtech: false },
};

export const SYSTEM_META = {
  paper: { label: "Paper and binders", maturity: 0 },
  files: { label: "Files and email", maturity: 1 },
  cloud_docs: { label: "SharePoint / Google Drive", maturity: 2 },
  general_tools: { label: "General-purpose tools", maturity: 2 },
  eqms: { label: "Dedicated eQMS", maturity: 4 },
};

export const DEADLINE_META = {
  lt3: { label: "Within 3 months", urgency: 4, months: 3 },
  m3_6: { label: "3–6 months", urgency: 3, months: 6 },
  m6_12: { label: "6–12 months", urgency: 2, months: 12 },
  none: { label: "Nothing scheduled", urgency: 1, months: null },
  never: { label: "Never been audited", urgency: 3, months: null },
};

export function profileIsComplete(profile) {
  return PROFILE_QUESTIONS.every((q) => Boolean(profile[q.id]));
}

export function profileSummary(profile) {
  return {
    product: PRODUCT_META[profile.product]?.label,
    stage: STAGE_META[profile.stage]?.label,
    size: SIZE_META[profile.size]?.label,
    system: SYSTEM_META[profile.system]?.label,
    deadline: DEADLINE_META[profile.deadline]?.label,
  };
}
