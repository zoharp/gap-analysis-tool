// ─────────────────────────────────────────────────────────────────────────────
// GET /api/challenge — hands out one invisible captcha challenge.
//
// Nothing is stored: the token carries its own salt, expiry, difficulty and an
// HMAC over all three, so this endpoint is stateless and the verifying route
// needs no lookup. See api/_captcha.js for the whole scheme.
//
// No origin check. Handing out a challenge costs nothing and reveals nothing —
// solving one is the expensive half, and that expense is the point.
// ─────────────────────────────────────────────────────────────────────────────

import { issueChallenge } from "./_captcha.js";
import { HOUR, clientIp, envInt, limit, tooMany } from "./_guard.js";

export const config = { maxDuration: 10 };

export default async function handler(req, res) {
  if (req.method !== "GET" && req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }

  // A cached challenge would be a challenge everyone shares, which is no
  // challenge at all.
  res.setHeader("Cache-Control", "no-store");

  const quota = await limit([
    {
      key: `chal:ip:${clientIp(req)}`,
      windowSec: HOUR,
      max: envInt("MAX_CHALLENGES_PER_IP_HOUR", 60),
    },
  ]);
  if (!quota.ok) {
    tooMany(res, "Too many requests from this connection. Try again later.");
    return;
  }

  const challenge = issueChallenge();
  if (!challenge) {
    // No secret to sign with. The verifying routes fail open in exactly the
    // same case, so tell the client there is nothing to solve rather than
    // sending it away to fail a check that is not being enforced.
    res.status(200).json({ ok: true, disabled: true });
    return;
  }

  res.status(200).json({
    ok: true,
    token: challenge.token,
    salt: challenge.salt,
    bits: challenge.bits,
    ttl: challenge.ttl,
  });
}
