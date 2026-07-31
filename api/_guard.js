// ─────────────────────────────────────────────────────────────────────────────
// Shared abuse guard for the three API routes. Underscore prefix = not a route.
//
// Three independent layers, because each stops a different thing:
//
//   1. originOk()   — a browser POST carries an Origin (or at least a Referer).
//                     If it is present and is not us, the caller is a page on
//                     someone else's domain driving our endpoints. Absent
//                     entirely (curl, a stripped-header browser) is ALLOWED on
//                     purpose: this is a public marketing asset and silently
//                     losing a real prospect costs more than a scripted hit,
//                     which the quotas below already cap.
//
//   2. limit()      — counting quotas per IP, per email domain, per target
//                     website, and one global daily ceiling that bounds the
//                     Anthropic bill no matter how the traffic is shaped.
//
//   3. email shape  — disposable-inbox domains are rejected outright; free
//                     consumer providers are allowed but EXEMPT from the
//                     per-domain quota, since gmail.com is thousands of
//                     unrelated people and one shared bucket would block them.
//
// The counters need somewhere SHARED to live, because Vercel runs several
// instances of each function and a per-process map is one bucket per warm
// lambda — its own scaling defeats it. `limit()` therefore tries three stores in
// order and uses the first one configured:
//
//   1. Redis over REST — Upstash or Vercel KV. `KV_REST_API_URL` +
//      `KV_REST_API_TOKEN`, or `UPSTASH_REDIS_REST_URL` + `..._TOKEN`. All the
//      buckets go in one pipelined round trip. This is the cheapest thing to
//      turn on and the one to prefer: free tier, no schema, no card.
//   2. Supabase — `public.gap_rate_limits` + `gap_rate_hit()`. Use this if the
//      project already has Supabase for the leads; no reason to add Redis too.
//   3. In-memory — the fallback when neither is set. It still works, but it is
//      per instance, so treat every ceiling as "roughly N× this number" and do
//      NOT rely on the global daily bucket to bound the Anthropic bill. Put a
//      spend limit on the API key in the Anthropic console instead; that is the
//      only ceiling that holds with no shared store.
// ─────────────────────────────────────────────────────────────────────────────

const RPC_TIMEOUT_MS = 2500;

// ── Email domain classification ─────────────────────────────────────────────

// Consumer mailboxes. Not blocked — plenty of real founders use one — but they
// share a domain with the whole world, so they skip the per-domain quota.
const FREE_MAIL = new Set([
  "gmail.com", "googlemail.com", "yahoo.com", "yahoo.co.uk", "ymail.com",
  "hotmail.com", "hotmail.co.uk", "outlook.com", "live.com", "msn.com",
  "icloud.com", "me.com", "mac.com", "aol.com", "gmx.com", "gmx.de",
  "web.de", "mail.com", "protonmail.com", "proton.me", "zoho.com",
  "yandex.com", "yandex.ru", "qq.com", "163.com", "126.com", "naver.com",
  "walla.com", "walla.co.il",
]);

// Throwaway inboxes. A prospect who wants their report emailed does not use
// one, so rejecting these costs no real lead and stops scripted signups.
const DISPOSABLE = new Set([
  "mailinator.com", "guerrillamail.com", "guerrillamail.net", "sharklasers.com",
  "grr.la", "10minutemail.com", "10minutemail.net", "tempmail.com",
  "temp-mail.org", "tempmailo.com", "throwawaymail.com", "yopmail.com",
  "yopmail.fr", "trashmail.com", "dispostable.com", "getnada.com", "nada.email",
  "maildrop.cc", "fakeinbox.com", "mailnesia.com", "mytemp.email",
  "emailondeck.com", "spam4.me", "moakt.com", "tmail.ws", "mohmal.com",
  "discard.email", "inboxbear.com", "harakirimail.com", "mailcatch.com",
  "1secmail.com", "1secmail.net", "1secmail.org", "burnermail.io",
  "email-temp.com", "linshiyouxiang.net", "byom.de",
]);

/** Lowercased domain part of an email, or "" if it does not look like one. */
export function emailDomain(email) {
  const at = String(email ?? "").lastIndexOf("@");
  if (at < 1) return "";
  return String(email).slice(at + 1).trim().toLowerCase();
}

export const isDisposableDomain = (d) => DISPOSABLE.has(d);
export const isFreeMailDomain = (d) => FREE_MAIL.has(d);

// ── Request identity ────────────────────────────────────────────────────────

export function clientIp(req) {
  return (
    (req.headers["x-forwarded-for"] || "").toString().split(",")[0].trim() ||
    req.socket?.remoteAddress ||
    "unknown"
  );
}

function hostOf(value) {
  try {
    return new URL(value).host.toLowerCase();
  } catch {
    return "";
  }
}

/**
 * True unless the request declares an origin that is not ours.
 *
 * The allowlist is derived from the request's own Host header, so every Vercel
 * preview URL and `localhost:3000` work with no configuration. ALLOWED_ORIGINS
 * (comma-separated hostnames) is the escape hatch for anything else.
 */
export function originOk(req) {
  const declared =
    hostOf(req.headers.origin || "") || hostOf(req.headers.referer || "");
  if (!declared) return true; // no claim made — see the note at the top

  const self = String(req.headers.host || "").toLowerCase();
  if (declared === self) return true;

  const extra = (process.env.ALLOWED_ORIGINS || "")
    .split(",")
    .map((s) => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, ""))
    .filter(Boolean);
  return extra.includes(declared);
}

// ── Quotas ──────────────────────────────────────────────────────────────────

// In-memory fallback, used only when Supabase is not configured or unreachable.
// Per warm instance, so treat it as friction rather than a ceiling.
const local = new Map();

function localHit(buckets) {
  const now = Date.now();
  for (const b of buckets) {
    const list = (local.get(b.key) ?? []).filter((t) => now - t < b.windowSec * 1000);
    list.push(now);
    local.set(b.key, list);
    if (list.length > b.max) return { ok: false, key: b.key, store: "memory" };
  }
  if (local.size > 20000) local.clear();
  return { ok: true, store: "memory" };
}

/**
 * Redis over the Upstash/Vercel-KV REST API.
 *
 * `INCR` then `EXPIRE … NX` is the whole fixed-window algorithm: the first hit
 * creates the key and starts its clock, later hits in the window only increment,
 * and the key deletes itself when the window lapses — so there is nothing to
 * clean up. Both commands for every bucket go in a single pipelined request, so
 * the cost is one round trip regardless of how many buckets the caller passes.
 */
async function redisHit(buckets) {
  const url = process.env.KV_REST_API_URL || process.env.UPSTASH_REDIS_REST_URL;
  const token = process.env.KV_REST_API_TOKEN || process.env.UPSTASH_REDIS_REST_TOKEN;
  if (!url || !token) return null;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), RPC_TIMEOUT_MS);
  try {
    const commands = buckets.flatMap((b) => [
      ["INCR", `rl:${b.key}`],
      ["EXPIRE", `rl:${b.key}`, String(b.windowSec), "NX"],
    ]);
    const r = await fetch(`${url.replace(/\/$/, "")}/pipeline`, {
      method: "POST",
      signal: ctl.signal,
      headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
      body: JSON.stringify(commands),
    });
    if (!r.ok) throw new Error(`${r.status}: ${(await r.text()).slice(0, 200)}`);

    const out = await r.json();
    if (!Array.isArray(out) || out.length !== commands.length) {
      throw new Error("unexpected pipeline response");
    }
    for (let i = 0; i < buckets.length; i++) {
      const count = Number(out[i * 2]?.result);
      if (Number.isFinite(count) && count > buckets[i].max) {
        return { ok: false, key: buckets[i].key, store: "redis" };
      }
    }
    return { ok: true, store: "redis" };
  } finally {
    clearTimeout(timer);
  }
}

async function supabaseHit(buckets) {
  const url = process.env.SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_KEY;
  if (!url || !key) return null;

  const ctl = new AbortController();
  const timer = setTimeout(() => ctl.abort(), RPC_TIMEOUT_MS);
  try {
    const r = await fetch(`${url.replace(/\/$/, "")}/rest/v1/rpc/gap_rate_hit`, {
      method: "POST",
      signal: ctl.signal,
      headers: {
        "Content-Type": "application/json",
        apikey: key,
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        p_buckets: buckets.map((b) => ({ key: b.key, window: b.windowSec, max: b.max })),
      }),
    });
    if (!r.ok) throw new Error(`${r.status}: ${(await r.text()).slice(0, 200)}`);
    const blocked = await r.json(); // the offending key, or null
    return blocked
      ? { ok: false, key: String(blocked), store: "supabase" }
      : { ok: true, store: "supabase" };
  } finally {
    clearTimeout(timer);
  }
}

/**
 * Increment every bucket and report the first one over its ceiling.
 *
 * `buckets`: [{ key, windowSec, max }] — falsy keys are skipped, so a caller
 * can pass a conditional bucket inline without branching.
 *
 * A counter outage must never take the tool down, so a Supabase failure falls
 * back to the in-memory limiter rather than rejecting the request.
 */
export async function limit(buckets) {
  const usable = buckets.filter((b) => b && b.key && b.max > 0);
  if (!usable.length) return { ok: true, store: "none" };

  for (const store of [redisHit, supabaseHit]) {
    try {
      const result = await store(usable);
      if (result) return result; // null = that store is not configured
    } catch (err) {
      console.warn("[guard] rate store failed, trying next:", err?.message || err);
    }
  }

  warnOnce();
  return localHit(usable);
}

// Said once per cold start, not once per request: with no shared store the
// ceilings are per instance, and that is the kind of thing you want to notice in
// the log rather than discover from a bill.
let warned = false;
function warnOnce() {
  if (warned) return;
  warned = true;
  console.warn(
    "[guard] no shared rate-limit store configured (KV_REST_API_URL / UPSTASH_REDIS_REST_URL / SUPABASE_URL) - limits are per instance only",
  );
}

// ── Canned responses ────────────────────────────────────────────────────────

export function tooMany(res, message, retryAfterSec = 3600) {
  res.setHeader("Retry-After", String(retryAfterSec));
  res.status(429).json({ error: message });
}

export function wrongOrigin(res) {
  res.status(403).json({ error: "This endpoint may only be called from the Gap Scanner." });
}

// Windows, in seconds, named so the call sites read as English.
export const HOUR = 3600;
export const DAY = 86400;

/** Integer env override with a default, for tuning without a deploy. */
export function envInt(name, fallback) {
  const n = Number(process.env[name]);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : fallback;
}
