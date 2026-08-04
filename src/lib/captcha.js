// ─────────────────────────────────────────────────────────────────────────────
// Browser half of the invisible captcha. See api/_captcha.js for the scheme.
//
// The prospect never sees this. On boot we ask /api/challenge for a salt and a
// difficulty, then search for a nonce whose sha256 starts with that many zero
// bits — tens of milliseconds at the default 16 — and hold the answer for the
// session. By the time anyone finishes typing their email it has been ready for
// minutes.
//
// SHA-256 is implemented here rather than called through crypto.subtle for one
// reason: subtle.digest is async, and 65,000 awaited promises cost far more
// than 65,000 hashes. This version is synchronous, allocates nothing per hash,
// and yields to the event loop every few thousand tries so the page never
// janks. It is also cut down to the only thing the search needs — the first 32
// bits of the digest, which is where every zero bit we are counting lives.
//
// Nothing here may block the flow. A failed fetch, a browser that cannot manage
// it, a search that runs long: all of them return null and the request goes out
// without a token. The server decides what to do about that, and when it is not
// configured to enforce the check it lets the lead through.
// ─────────────────────────────────────────────────────────────────────────────

const K = new Uint32Array([
  0x428a2f98, 0x71374491, 0xb5c0fbcf, 0xe9b5dba5, 0x3956c25b, 0x59f111f1,
  0x923f82a4, 0xab1c5ed5, 0xd807aa98, 0x12835b01, 0x243185be, 0x550c7dc3,
  0x72be5d74, 0x80deb1fe, 0x9bdc06a7, 0xc19bf174, 0xe49b69c1, 0xefbe4786,
  0x0fc19dc6, 0x240ca1cc, 0x2de92c6f, 0x4a7484aa, 0x5cb0a9dc, 0x76f988da,
  0x983e5152, 0xa831c66d, 0xb00327c8, 0xbf597fc7, 0xc6e00bf3, 0xd5a79147,
  0x06ca6351, 0x14292967, 0x27b70a85, 0x2e1b2138, 0x4d2c6dfc, 0x53380d13,
  0x650a7354, 0x766a0abb, 0x81c2c92e, 0x92722c85, 0xa2bfe8a1, 0xa81a664b,
  0xc24b8b70, 0xc76c51a3, 0xd192e819, 0xd6990624, 0xf40e3585, 0x106aa070,
  0x19a4c116, 0x1e376c08, 0x2748774c, 0x34b0bcb5, 0x391c0cb3, 0x4ed8aa4a,
  0x5b9cca4f, 0x682e6ff3, 0x748f82ee, 0x78a5636f, 0x84c87814, 0x8cc70208,
  0x90befffa, 0xa4506ceb, 0xbef9a3f7, 0xc67178f2,
]);

// Reused across every call — the hot loop must not allocate.
const BLOCK = new Uint8Array(64);
const VIEW = new DataView(BLOCK.buffer);
const W = new Uint32Array(64);

const rotr = (x, n) => ((x >>> n) | (x << (32 - n))) >>> 0;

/**
 * First 32 bits of SHA-256 over an ASCII string of at most 55 characters —
 * one block, so there is no loop over blocks and no padding arithmetic beyond
 * the single length word. Inputs here are "<12-char salt>.<digits>", so the
 * limit cannot be reached; anything longer is rejected rather than silently
 * hashed wrong.
 */
function sha256Head(str) {
  const len = str.length;
  if (len > 55) throw new RangeError("captcha: message too long for one block");

  BLOCK.fill(0);
  for (let i = 0; i < len; i++) BLOCK[i] = str.charCodeAt(i) & 0xff;
  BLOCK[len] = 0x80;
  VIEW.setUint32(60, len * 8);

  for (let i = 0; i < 16; i++) W[i] = VIEW.getUint32(i * 4);
  for (let i = 16; i < 64; i++) {
    const x = W[i - 15];
    const y = W[i - 2];
    const s0 = (rotr(x, 7) ^ rotr(x, 18) ^ (x >>> 3)) >>> 0;
    const s1 = (rotr(y, 17) ^ rotr(y, 19) ^ (y >>> 10)) >>> 0;
    W[i] = (W[i - 16] + s0 + W[i - 7] + s1) >>> 0;
  }

  let a = 0x6a09e667;
  let b = 0xbb67ae85;
  let c = 0x3c6ef372;
  let d = 0xa54ff53a;
  let e = 0x510e527f;
  let f = 0x9b05688c;
  let g = 0x1f83d9ab;
  let h = 0x5be0cd19;

  for (let i = 0; i < 64; i++) {
    const S1 = (rotr(e, 6) ^ rotr(e, 11) ^ rotr(e, 25)) >>> 0;
    const ch = ((e & f) ^ (~e & g)) >>> 0;
    const t1 = (h + S1 + ch + K[i] + W[i]) >>> 0;
    const S0 = (rotr(a, 2) ^ rotr(a, 13) ^ rotr(a, 22)) >>> 0;
    const maj = ((a & b) ^ (a & c) ^ (b & c)) >>> 0;
    const t2 = (S0 + maj) >>> 0;
    h = g;
    g = f;
    f = e;
    e = (d + t1) >>> 0;
    d = c;
    c = b;
    b = a;
    a = (t1 + t2) >>> 0;
  }

  // Only the first word is added back: the caller counts leading zero bits, and
  // at any sane difficulty they all live here.
  return (0x6a09e667 + a) >>> 0;
}

const MAX_NONCE = 1 << 25; // 33M — far past any difficulty the server may set
const YIELD_EVERY = 4096; // must stay a power of two for the mask below
const DEADLINE_MS = 15000;

/** The nonce that satisfies the challenge, or null if it could not be found. */
async function solve(salt, bits) {
  const started = Date.now();
  for (let n = 0; n < MAX_NONCE; n++) {
    if (Math.clz32(sha256Head(`${salt}.${n}`)) >= bits) return n;
    if ((n & (YIELD_EVERY - 1)) === YIELD_EVERY - 1) {
      if (Date.now() - started > DEADLINE_MS) return null;
      // Hand the main thread back, so a slow device scrolls and types normally
      // while this runs.
      await new Promise((resolve) => setTimeout(resolve, 0));
    }
  }
  return null;
}

// One solved token per session, reused across the lead, enrich and report
// posts. `pending` is the in-flight solve, so ten simultaneous callers share
// one search rather than starting ten.
let solved = null;
let pending = null;

async function mint() {
  try {
    const res = await fetch("/api/challenge", { headers: { Accept: "application/json" } });
    if (!res.ok) return null;
    const challenge = await res.json();
    // No token means the server is not enforcing the check — nothing to solve.
    if (!challenge?.token || !challenge?.salt) return null;

    const nonce = await solve(String(challenge.salt), Number(challenge.bits) || 16);
    if (nonce === null) return null;

    solved = { t: challenge.token, n: nonce };
    return solved;
  } catch {
    return null; // never block the assessment on the spam check
  }
}

/**
 * Start solving now, so the answer is waiting when the first post happens.
 * Called once from App boot; safe to call again.
 */
export function warmCaptcha() {
  if (!pending) pending = mint();
  return pending;
}

/** The solved token, waiting on the in-flight search if there is one. */
export function getCaptcha() {
  if (solved) return Promise.resolve(solved);
  return warmCaptcha();
}

/**
 * Throw the current token away and start again. Called when a route answers
 * `X-Captcha: retry` — the token has expired or been used its allowance of
 * times, both of which an honest long session will eventually do.
 */
export function resetCaptcha() {
  solved = null;
  pending = null;
}
