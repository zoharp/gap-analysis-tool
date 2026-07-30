export async function submitLead(payload) {
  const res = await fetch("/api/lead", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
  });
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
  const res = await fetch("/api/enrich", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ url }),
    signal,
  });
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
 * Streams the written report. `onChunk` is called with each text delta so the
 * page fills in as the model writes, instead of showing a spinner for a minute.
 */
export async function streamReport(payload, onChunk, signal) {
  const res = await fetch("/api/report", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal,
  });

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
