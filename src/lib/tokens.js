// ─────────────────────────────────────────────────────────────────────────────
// Bridge from the CSS palette to the places that need a colour as a JS value —
// currently the SVG score ring and the domain bars.
//
// These read the live custom properties off :root rather than hardcoding hexes,
// so retheming styles.css retones the charts automatically. Hardcoded duplicates
// are how a palette drifts: the previous blue scale survived a whole rebrand
// because it lived in two JS objects nobody thought to grep.
// ─────────────────────────────────────────────────────────────────────────────

// Kept in sync with :root purely as a server-render / test fallback.
const FALLBACK = {
  red: "#fb7d8e",
  amber: "#f5b445",
  accent: "#a97cf0",
  green: "#3ddba4",
};

let cache = null;

export function tokens() {
  if (cache) return cache;
  if (typeof window === "undefined" || !document?.documentElement) return FALLBACK;
  const cs = getComputedStyle(document.documentElement);
  const get = (name, fallback) => cs.getPropertyValue(name).trim() || fallback;
  cache = {
    red: get("--red", FALLBACK.red),
    amber: get("--amber", FALLBACK.amber),
    accent: get("--accent", FALLBACK.accent),
    green: get("--green", FALLBACK.green),
  };
  return cache;
}

/**
 * Maturity percentage → tone name. Matches the `.tone-*` CSS classes, so the
 * band pill and the bar colour always agree.
 */
export function riskTone(pct) {
  if (pct <= 25) return "red";
  if (pct <= 50) return "amber";
  if (pct <= 75) return "blue"; // `.tone-blue` is the brand accent in this palette
  return "green";
}

/** Maturity percentage → concrete colour for SVG/inline use. */
export function riskColor(pct) {
  const t = tokens();
  const tone = riskTone(pct);
  return tone === "red" ? t.red : tone === "amber" ? t.amber : tone === "blue" ? t.accent : t.green;
}

/** Tone name (as used by score bands) → concrete colour. */
export function toneColor(tone) {
  const t = tokens();
  return { red: t.red, amber: t.amber, blue: t.accent, green: t.green }[tone] ?? t.accent;
}
