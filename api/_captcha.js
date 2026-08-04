// ─────────────────────────────────────────────────────────────────────────────
// Invisible captcha. Underscore prefix = not a route.
//
// The prospect sees nothing and clicks nothing. Before the browser may post to
// /api/lead, /api/report or /api/enrich it must present a challenge token this
// server issued, together with a proof of work over that token's salt.
//
//   1. GET /api/challenge → { token, salt, bits }
//      token = "c1.<salt>.<exp>.<bits>.<sig>", sig = HMAC(secret, the rest).
//      Nothing is stored: the signature IS the record that we issued it.
//
//   2. The browser searches for a nonce where the first `bits` bits of
//      sha256("<salt>.<nonce>") are zero. At the default 16 bits that is ~65k
//      hashes — tens of milliseconds, run once when the app boots, so it is
//      finished long before anyone reaches the Continue button.
//
//   3. The protected route re-checks the HMAC, the expiry and the work. One
//      sha256 and one HMAC, so verifying costs us nothing while forging costs
//      the attacker the whole search — which is the entire point.
//
// What this stops: curl loops, scripted form posts, anything driving the JSON
// endpoints directly. What it does not stop: a real browser under automation,
// which pays the same 150ms a prospect does. That is what the quotas in
// _guard.js are for; the two layers are complementary, not alternatives.
//
// Deliberate choices:
//
//   * It fails OPEN when no secret can be derived. Losing a lead to our own
//     misconfiguration is the one failure this project cannot afford, so an
//     unconfigured server logs a warning and lets the post through rather than
//     rejecting every prospect. CAPTCHA_DISABLED=1 is the manual kill switch.
//
//   * A token is good for several posts, not one. A session legitimately posts
//     the lead twice (started, completed) and then the report, and hard
//     single-use would break that. MAX_CAPTCHA_USES bounds the replay window
//     instead — and it only bounds it for real when a shared store is
//     configured, exactly like every other counter here.
//
//   * A rejection sets `X-Captcha: retry` so the client can mint a fresh token
//     and try once more without reading the body. The assessment takes minutes
//     and a token expires in thirty, so an honest prospect WILL hit this.
// ─────────────────────────────────────────────────────────────────────────────

import { createHash, createHmac, randomBytes, timingSafeEqual } from "node:crypto";
import { clientIp, envInt, limit } from "./_guard.js";

const VERSION = "c1";
const SIG_LEN = 32; // base64url chars of the HMAC kept — 192 bits, plenty

/** How long an issued challenge stays valid. Longer than a slow assessment. */
export const CHALLENGE_TTL_SEC = 1800;

/** Tolerance for a token that claims an expiry further out than we ever issue. */
const FUTURE_SKEW_SEC = 120;

// Leading zero bits demanded. Each extra bit doubles what it costs the attacker
// AND what it costs the prospect: 16 is ~65k hashes and around 50ms on a
// desktop, 18 is ~700ms, 20 is several seconds on a phone.
//
// 16 is deliberate. This layer's job is to filter out anything that did not run
// our page at all — a curl loop, a scripted post — and every difficulty does
// that equally, because none of those implement the solver. Against something
// that DOES implement it, no setting here is the binding constraint; the quotas
// in _guard.js are. So take the cheap end and leave the latency to the
// prospect's benefit. Raise CAPTCHA_BITS if you are actually being hit.
function difficultyBits() {
  return Math.min(Math.max(envInt("CAPTCHA_BITS", 16), 4), 24);
}

function disabled() {
  const v = String(process.env.CAPTCHA_DISABLED || "").toLowerCase();
  return v === "1" || v === "true" || v === "yes";
}

// ── The signing key ─────────────────────────────────────────────────────────
//
// CAPTCHA_SECRET is the right thing to set. Absent one, the key is derived by
// hashing whichever server-side secret this deployment already has, so the
// check works with no new configuration and — this is the part that matters —
// every lambda instance derives the SAME key, which a per-process random value
// would not. SHA-256 is one-way and all we ever publish is a truncated HMAC
// over a random salt, so nothing about the source secret leaks.
let cachedKey;
function signingKey() {
  if (cachedKey !== undefined) return cachedKey;
  const source =
    process.env.CAPTCHA_SECRET ||
    process.env.SUPABASE_SERVICE_KEY ||
    process.env.LEAD_WEBHOOK_TOKEN ||
    process.env.ANTHROPIC_API_KEY ||
    "";
  cachedKey = source
    ? createHash("sha256").update(`orcanos-gap-captcha/${VERSION}:${source}`).digest()
    : null;
  return cachedKey;
}

const sign = (key, payload) =>
  createHmac("sha256", key).update(payload).digest("base64url").slice(0, SIG_LEN);

// ── Issue ───────────────────────────────────────────────────────────────────

/** A fresh challenge, or null when no key can be derived (the fail-open case). */
export function issueChallenge() {
  const key = signingKey();
  if (!key) return null;

  const bits = difficultyBits();
  const salt = randomBytes(9).toString("base64url"); // 12 chars, all ASCII
  const exp = Math.floor(Date.now() / 1000) + CHALLENGE_TTL_SEC;
  const payload = `${VERSION}.${salt}.${exp}.${bits}`;
  return { token: `${payload}.${sign(key, payload)}`, salt, bits, ttl: CHALLENGE_TTL_SEC };
}

// ── Verify ──────────────────────────────────────────────────────────────────

async function check(token, nonce) {
  const key = signingKey();
  if (!key) return { ok: true, skipped: true };

  if (typeof token !== "string" || !token || token.length > 200) {
    return { ok: false, reason: "missing" };
  }

  const parts = token.split(".");
  if (parts.length !== 5 || parts[0] !== VERSION) return { ok: false, reason: "malformed" };
  const [, salt, expRaw, bitsRaw, sig] = parts;

  const exp = Number(expRaw);
  const bits = Number(bitsRaw);
  if (!Number.isInteger(exp) || !Number.isInteger(bits) || bits < 4 || bits > 24) {
    return { ok: false, reason: "malformed" };
  }

  // Signature before anything else: until this passes, every other field in the
  // token is just something the caller typed.
  const expected = Buffer.from(sign(key, `${VERSION}.${salt}.${expRaw}.${bitsRaw}`));
  const given = Buffer.from(sig);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    return { ok: false, reason: "signature" };
  }

  const now = Math.floor(Date.now() / 1000);
  if (exp < now) return { ok: false, reason: "expired" };
  if (exp > now + CHALLENGE_TTL_SEC + FUTURE_SKEW_SEC) return { ok: false, reason: "malformed" };

  if (!Number.isInteger(nonce) || nonce < 0 || nonce > 0xffffffff) {
    return { ok: false, reason: "work" };
  }
  // Math.clz32 counts leading zero bits of the first word, which is exactly the
  // difficulty measure the browser searched against.
  const digest = createHash("sha256").update(`${salt}.${nonce}`).digest();
  if (Math.clz32(digest.readUInt32BE(0)) < bits) return { ok: false, reason: "work" };

  // Replay ceiling. Keyed on the signature, so one token cannot be farmed out
  // across a botnet — and, like every counter here, it only truly bounds
  // anything once a shared store is configured (see _guard.js).
  const uses = await limit([
    {
      key: `cap:${sig}`,
      windowSec: CHALLENGE_TTL_SEC,
      max: envInt("MAX_CAPTCHA_USES", 8),
    },
  ]);
  if (!uses.ok) return { ok: false, reason: "reused" };

  return { ok: true };
}

let warned = false;
function warnUnconfigured() {
  if (warned) return;
  warned = true;
  console.warn(
    "[captcha] no secret derivable (CAPTCHA_SECRET / SUPABASE_SERVICE_KEY / LEAD_WEBHOOK_TOKEN / ANTHROPIC_API_KEY) - the spam check is not being enforced",
  );
}

/**
 * Gate a route. Returns true to continue; on false it has already answered.
 *
 * `body.cap` is `{ t: <token>, n: <nonce> }`, written by src/lib/captcha.js.
 */
export async function captchaOk(req, res, body) {
  if (disabled()) return true;

  const cap = body?.cap;
  const result = await check(cap?.t, typeof cap?.n === "number" ? cap.n : NaN);

  if (result.ok) {
    if (result.skipped) warnUnconfigured();
    return true;
  }

  console.warn(`[captcha] rejected (${result.reason}) from`, clientIp(req));
  // The header is what lets the client retry a streamed request without having
  // to consume the body to find out why it failed.
  res.setHeader("X-Captcha", "retry");
  res.status(403).json({
    error:
      "Your browser did not complete the automated spam check. Please reload the page and try again.",
    captcha: "retry",
  });
  return false;
}
