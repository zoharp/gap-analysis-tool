// ─────────────────────────────────────────────────────────────────────────────
// One copy of the legal strings, shared by the footer and the consent tick box.
//
// CONSENT_VERSION is stored with every lead. It is the whole point of the
// exercise: if the wording below ever changes, an old row still says which text
// that person was shown. Bump it (and only it) whenever CONSENT_TEXT changes,
// and never edit CONSENT_TEXT in place without bumping.
// ─────────────────────────────────────────────────────────────────────────────

export const LEGAL_LINKS = [
  { label: "Terms of Use", href: "https://www.orcanos.com/orcanos-terms-of-use" },
  { label: "Privacy Policy", href: "https://www.orcanos.com/privacy-policy" },
  { label: "Cookies", href: "https://www.orcanos.com/privacy-policy#cookies" },
];

export const TERMS_URL = LEGAL_LINKS[0].href;
export const PRIVACY_URL = LEGAL_LINKS[1].href;

export const CONSENT_VERSION = "2026-07-29";

/**
 * The plain-text record of what the checkbox says. Intro.jsx renders the same
 * sentences with the two links live — if you change one, change both, because
 * this string is what we can produce later as evidence of what was agreed.
 */
export const CONSENT_TEXT =
  "I have read and accept the Orcanos Terms of Use and Privacy Policy, and I " +
  "consent to Orcanos storing these answers and contacting me about this " +
  "assessment. I understand the Gap Scanner is a self-reported maturity " +
  "indicator, not a regulatory audit, certification, or legal advice, and that " +
  "no reliance may be placed on its output for any regulatory submission or " +
  "compliance decision.";
