// ─────────────────────────────────────────────────────────────────────────────
// BENCHMARKS — the "companies like you typically score X" comparison.
//
// ⚠️ THESE ARE PLACEHOLDER ESTIMATES, NOT MEASURED DATA.
// They are deliberately isolated in one file so you can replace them with real
// numbers. Until you do, the UI labels them as "typical range we see", which is
// a qualitative claim you can stand behind — do NOT relabel them as research
// or survey data without real data behind them.
//
// Every lead is stored in the SQLite gap_leads table, so there is a real distribution:
// replace `typical` with the median score for each segment and flip
// BENCHMARK_SOURCE to describe the sample.
// ─────────────────────────────────────────────────────────────────────────────

export const BENCHMARK_SOURCE = "Typical range we see in pre-sales assessments";

const BY_SIZE = {
  s1: 34,
  s2: 41,
  s3: 52,
  s4: 61,
  s5: 68,
};

const BY_STAGE = {
  predev: -6,
  development: -2,
  submission: +4,
  market_one: +2,
  market_many: +6,
};

export function benchmarkFor(profile) {
  const base = BY_SIZE[profile.size] ?? 48;
  const adj = BY_STAGE[profile.stage] ?? 0;
  return Math.max(20, Math.min(85, base + adj));
}

export const BANDS = [
  {
    id: "critical",
    min: 0,
    max: 39,
    label: "Critical exposure",
    tone: "red",
    verdict:
      "An audit today would very likely produce major findings. The gaps are structural, not cosmetic.",
  },
  {
    id: "high",
    min: 40,
    max: 59,
    label: "Significant gaps",
    tone: "amber",
    verdict:
      "The framework exists but the evidence trail does not hold up under sampling. Expect minor findings, with major risk in the weakest areas.",
  },
  {
    id: "moderate",
    min: 60,
    max: 79,
    label: "Broadly controlled",
    tone: "blue",
    verdict:
      "Core processes are in place. Remaining risk is concentrated in the linkages between them - traceability, effectiveness and currency.",
  },
  {
    id: "strong",
    min: 80,
    max: 100,
    label: "Audit ready",
    tone: "green",
    verdict:
      "Mature system. Focus shifts from building controls to demonstrating continuous improvement.",
  },
];

export function bandFor(score) {
  return BANDS.find((b) => score >= b.min && score <= b.max) ?? BANDS[0];
}
