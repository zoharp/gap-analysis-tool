import { getCaptcha, resetCaptcha } from "./captcha.js";

/**
 * POST with the invisible spam-check token attached.
 *
 * A token is minted once at boot and reused, so this normally costs nothing. It
 * does expire, and a session that sits on the assessment for half an hour will
 * outlive it — hence the single retry on `X-Captcha: retry`, which the server
 * sets on exactly that rejection. The header rather than the body, because a
 * streamed response must not have its body read to find out whether it failed.
 *
 * If no token can be produced the request still goes out. The server is the one
 * that decides whether to insist, and it declines to insist when it is not
 * configured to check (api/_captcha.js) — a lead lost to our own misconfigured
 * spam filter would cost more than the spam.
 */
async function postGuarded(url, payload, signal) {
  const send = async () => {
    const cap = await getCaptcha();
    return fetch(url, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(cap ? { ...payload, cap } : payload),
      signal,
    });
  };

  const res = await send();
  if (res.status === 403 && res.headers.get("X-Captcha") === "retry") {
    resetCaptcha();
    return send();
  }
  return res;
}

export async function submitLead(payload) {
  const res = await postGuarded("/api/lead", payload);
  if (!res.ok) {
    let msg = "We could not save that. Please check the email and try again.";
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch {
      /* keep the default */
    }
    throw new Error(msg);
  }
  return res.json();
}

/**
 * Reads the prospect's website and returns a brief plus suggested profile
 * answers. Never throws for "we couldn't read the site" — that comes back as
 * { ok: false, reason }, because it is an optional enhancement and must not
 * block the assessment.
 */
export async function enrichCompany(url, signal) {
  const res = await postGuarded("/api/enrich", { url }, signal);
  if (!res.ok) {
    let reason = "We could not read that website.";
    try {
      const j = await res.json();
      if (j?.error) reason = j.error;
    } catch {
      /* keep the default */
    }
    return { ok: false, reason };
  }
  return res.json();
}

/**
 * The admin area. Every call goes through one endpoint and carries either the
 * password (login, once) or the token it returned. Nothing here reaches the database
 * directly — the service key is server-side only, and the anon key would read
 * nothing anyway, since RLS is on with no policies.
 */
export async function adminCall(payload) {
  const res = await fetch("/api/admin", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });

  let data = null;
  try {
    data = await res.json();
  } catch {
    /* fall through to the status-based message */
  }

  if (!res.ok) {
    const err = new Error(data?.error || "That did not work.");
    // 401 means the token has expired or the password was wrong; the screen
    // needs to tell those apart from a genuine failure so it can log out.
    err.status = res.status;
    throw err;
  }
  return data;
}

/**
 * Streams the written report. `onChunk` is called with each text delta so the
 * page fills in as the model writes, instead of showing a spinner for a minute.
 */
export async function streamReport(payload, onChunk, signal) {
  const res = await postGuarded("/api/report", payload, signal);

  if (!res.ok) {
    let msg = "The written assessment could not be generated.";
    try {
      const j = await res.json();
      if (j?.error) msg = j.error;
    } catch {
      /* keep the default */
    }
    throw new Error(msg);
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder();
  let full = "";
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    full += decoder.decode(value, { stream: true });
    onChunk(full);
  }
  return full;
}
