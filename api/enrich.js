// ─────────────────────────────────────────────────────────────────────────────
// POST /api/enrich — { url } → company brief + suggested profile answers.
//
// Fetches the prospect's own website, extracts readable text, and asks Claude to
// produce (a) a short markdown brief we show alongside the form, and (b) best
// guesses for the fields the user would otherwise type. Guesses are returned as
// SUGGESTIONS — the UI marks them as prefilled and the user can override any of
// them.
//
// ⚠️ SECURITY: this endpoint fetches an arbitrary user-supplied URL from inside
// our infrastructure, which is a textbook SSRF vector. Every hop is validated
// against a private-address blocklist AFTER DNS resolution, redirects are
// followed manually so each new location is re-checked, and the response is
// capped by size and content type. Do not refactor this to a plain
// fetch(url, { redirect: "follow" }).
// ─────────────────────────────────────────────────────────────────────────────

import Anthropic from "@anthropic-ai/sdk";
import dns from "node:dns/promises";
import { captchaOk } from "./_captcha.js";
import {
  DAY,
  HOUR,
  clientIp,
  envInt,
  limit,
  originOk,
  tooMany,
  wrongOrigin,
} from "./_guard.js";

export const config = { maxDuration: 60 };

const MODEL = "claude-opus-5";
const MAX_BYTES = 400 * 1024;
const FETCH_TIMEOUT_MS = 7000;
const MAX_REDIRECTS = 3;
const MAX_PAGES = 3;

// ── SSRF guard ──────────────────────────────────────────────────────────────
function ipIsPrivate(ip) {
  // IPv6 (including IPv4-mapped)
  if (ip.includes(":")) {
    const low = ip.toLowerCase();
    if (low === "::1" || low === "::") return true;
    if (low.startsWith("fe80") || low.startsWith("fc") || low.startsWith("fd")) return true;
    const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return ipIsPrivate(mapped[1]);
    return false;
  }
  const p = ip.split(".").map(Number);
  if (p.length !== 4 || p.some((n) => !Number.isInteger(n) || n < 0 || n > 255)) return true;
  const [a, b] = p;
  if (a === 0 || a === 10 || a === 127) return true; // this-host, private, loopback
  if (a === 169 && b === 254) return true; // link-local (cloud metadata)
  if (a === 172 && b >= 16 && b <= 31) return true; // private
  if (a === 192 && b === 168) return true; // private
  if (a === 100 && b >= 64 && b <= 127) return true; // carrier NAT
  if (a === 192 && b === 0) return true; // protocol assignments
  if (a === 198 && (b === 18 || b === 19)) return true; // benchmarking
  if (a >= 224) return true; // multicast + reserved
  return false;
}

async function assertPublicUrl(raw) {
  let u;
  try {
    u = new URL(raw);
  } catch {
    throw new Error("That does not look like a valid URL.");
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") {
    throw new Error("Only http and https addresses are supported.");
  }
  if (u.username || u.password) throw new Error("URLs with credentials are not accepted.");

  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (/^(localhost|.*\.localhost|.*\.local|.*\.internal|.*\.home\.arpa)$/i.test(host)) {
    throw new Error("That address is not publicly reachable.");
  }

  let addrs;
  try {
    addrs = await dns.lookup(host, { all: true });
  } catch {
    throw new Error("We could not resolve that domain.");
  }
  if (!addrs.length || addrs.some((a) => ipIsPrivate(a.address))) {
    throw new Error("That address is not publicly reachable.");
  }
  return u;
}

/** Fetch one page, re-validating the target on every redirect hop. */
async function safeFetch(startUrl) {
  let current = await assertPublicUrl(startUrl);

  for (let hop = 0; hop <= MAX_REDIRECTS; hop++) {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), FETCH_TIMEOUT_MS);
    let res;
    try {
      res = await fetch(current.href, {
        redirect: "manual",
        signal: ctl.signal,
        headers: {
          // Identify ourselves honestly; some sites block unknown agents.
          "User-Agent":
            "OrcanosGapScanner/1.0 (+https://www.orcanos.com; compliance self-assessment)",
          Accept: "text/html,application/xhtml+xml",
        },
      });
    } finally {
      clearTimeout(timer);
    }

    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc) throw new Error("The site returned a redirect with no destination.");
      current = await assertPublicUrl(new URL(loc, current).href); // re-validate
      continue;
    }
    if (!res.ok) throw new Error(`The site responded with ${res.status}.`);

    const type = (res.headers.get("content-type") || "").toLowerCase();
    if (!type.includes("html") && !type.includes("text/plain")) {
      throw new Error("That URL did not return a web page.");
    }

    // Read with a hard byte cap so a huge/streaming response cannot exhaust us.
    const reader = res.body.getReader();
    const chunks = [];
    let total = 0;
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      total += value.length;
      chunks.push(value);
      if (total >= MAX_BYTES) {
        try {
          await reader.cancel();
        } catch {
          /* already closed */
        }
        break;
      }
    }
    const buf = Buffer.concat(chunks.map((c) => Buffer.from(c)));
    return { html: buf.toString("utf8"), finalUrl: current.href };
  }
  throw new Error("Too many redirects.");
}

// ── HTML → text ─────────────────────────────────────────────────────────────
function stripHtml(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, " ")
    .replace(/<style[\s\S]*?<\/style>/gi, " ")
    .replace(/<noscript[\s\S]*?<\/noscript>/gi, " ")
    .replace(/<svg[\s\S]*?<\/svg>/gi, " ")
    .replace(/<!--[\s\S]*?-->/g, " ")
    .replace(/<\/(p|div|li|h[1-6]|tr|section|article)>/gi, "\n")
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/[ \t ]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

function meta(html) {
  const grab = (re) => (html.match(re)?.[1] ?? "").trim().slice(0, 400);
  return {
    title: grab(/<title[^>]*>([\s\S]*?)<\/title>/i),
    description: grab(
      /<meta[^>]+name=["']description["'][^>]+content=["']([^"']*)["']/i,
    ),
    ogSite: grab(
      /<meta[^>]+property=["']og:site_name["'][^>]+content=["']([^"']*)["']/i,
    ),
    ogTitle: grab(
      /<meta[^>]+property=["']og:title["'][^>]+content=["']([^"']*)["']/i,
    ),
  };
}

/** Same-origin links that usually carry the company/product story. */
function interestingLinks(html, baseUrl) {
  const base = new URL(baseUrl);
  const wanted =
    /(about|company|who-we-are|product|products|solution|solutions|technology|platform|pipeline|devices?)/i;
  const found = new Map();
  const re = /<a\b[^>]*href=["']([^"'#]+)["']/gi;
  let m;
  while ((m = re.exec(html)) !== null && found.size < 12) {
    let abs;
    try {
      abs = new URL(m[1], base);
    } catch {
      continue;
    }
    if (abs.origin !== base.origin) continue;
    if (abs.href.replace(/\/$/, "") === base.href.replace(/\/$/, "")) continue;
    if (!wanted.test(abs.pathname)) continue;
    if (/\.(pdf|jpg|jpeg|png|gif|svg|zip|mp4|webp)$/i.test(abs.pathname)) continue;
    found.set(abs.href.split("#")[0], true);
  }
  return [...found.keys()].slice(0, MAX_PAGES - 1);
}

// ── Extraction schema ───────────────────────────────────────────────────────
const SCHEMA = {
  type: "object",
  properties: {
    readable: {
      type: "boolean",
      description: "False if the page content was too thin to say anything useful.",
    },
    companyName: { type: "string", description: "Legal or trading name. Empty string if unclear." },
    contactName: {
      type: "string",
      description:
        "A named individual only if the page clearly identifies a quality/regulatory or executive contact. Otherwise empty string.",
    },
    productSummary: { type: "string", description: "One sentence on what they make." },
    product: {
      type: "string",
      enum: ["hw", "sw", "hw_sw", "unknown"],
    },
    stage: {
      type: "string",
      enum: [
        "predev",
        "development",
        "submission",
        "market_one",
        "market_many",
        "unknown",
      ],
    },
    size: { type: "string", enum: ["s1", "s2", "s3", "s4", "s5", "unknown"] },
    confidence: { type: "string", enum: ["high", "medium", "low"] },
    markdown: {
      type: "string",
      description:
        "The company brief in markdown, using the exact section headings requested.",
    },
  },
  required: [
    "readable",
    "companyName",
    "contactName",
    "productSummary",
    "product",
    "stage",
    "size",
    "confidence",
    "markdown",
  ],
  additionalProperties: false,
};

function buildPrompt(pages, host) {
  const body = pages
    .map((p) => `### Page: ${p.url}\nTitle: ${p.title}\nMeta: ${p.description}\n\n${p.text}`)
    .join("\n\n---\n\n")
    .slice(0, 26000);

  return `You are a regulatory-affairs analyst preparing a briefing note before a compliance conversation. Below is the readable text of ${host}'s own website.

${body}

Produce two things.

**1. Structured fields.** Infer them from the text only. Where the site does not support a conclusion, use "unknown" (or an empty string for the text fields) rather than guessing - a wrong prefill is worse than a blank one, because the user may not correct it.

- product: what kind of medical device THEY THEMSELVES MANUFACTURE. hw = physical device with no software of its own; sw = software only, i.e. SaMD, digital health, a mobile or cloud application that is itself the regulated device; hw_sw = a physical device containing firmware or shipping with a companion app. Use "unknown" if they are not a device manufacturer - a software vendor, consultancy, CRO, contract manufacturer, distributor or service provider selling *to* medical device companies is "unknown", however much regulatory language their site uses. Selling software to regulated companies is not the same as your product being a regulated device. Also use "unknown" if you cannot tell whether software is part of their device.
- stage: predev = concept or pre-seed; development = actively designing, no clearance yet; submission = explicitly preparing or awaiting 510(k)/CE/PMA/certification; market_one = selling one product family; market_many = several product families or multiple sites.
- size: s1 = 1-20 people, s2 = 21-50, s3 = 51-200, s4 = 201-500, s5 = 500+. Infer from team pages, office counts, funding stage or explicit statements. unknown if there is no signal.
- contactName: only if the site clearly names a quality, regulatory or executive contact. Do not use a generic "info@" or a blog author.
- confidence: high only if the site states its product category and market status plainly.

**2. A markdown brief** in the "markdown" field, for a human to read next to a form.

**Voice - this matters.** The person reading it works at ${host}. You are talking *to* them about their own company, so write in the second person: "you", "your device", "your submission". Never "they", "the company", or the company name in the third person. It should read like an analyst summarising back what they understood, not like a dossier written about someone who is not in the room. Be direct and factual, never flattering.

**Punctuation:** never use an em dash or en dash. Use a plain hyphen, a comma or a full stop.

Use exactly these headings and keep the whole thing under 320 words:

## What you do
Two or three sentences, plain language.

## Your regulatory footprint
Which frameworks your product category and stated markets imply - ISO 13485, FDA 21 CFR 820 / QMSR, 21 CFR Part 11, EU MDR, IEC 62304, IEC 62366, ISO 14971. Say which are implied by evidence on your site versus which are likely but unconfirmed. Do not assert a certification unless the site claims it.

## What we picked up
Three to five bullets, each tied to something actually on the site - claimed certifications, clearances, target markets, hiring, product lines, quality-system mentions. Address the reader: "Your site states…", "You are hiring…".

## What we could not tell
Two or three bullets naming the gaps that matter for a compliance assessment, so the reader knows what to confirm about their own setup - "we could not tell whether you…".

Write it for the company's own quality lead to read. Do not include marketing adjectives from the site, do not speculate beyond the evidence, and never state a regulatory status the site does not support. If something is unclear, say you could not tell - do not soften it into a compliment.`;
}

// ── Handler ─────────────────────────────────────────────────────────────────
export default async function handler(req, res) {
  if (req.method !== "POST") {
    res.status(405).json({ error: "Method not allowed" });
    return;
  }
  if (!process.env.ANTHROPIC_API_KEY) {
    res.status(500).json({ error: "ANTHROPIC_API_KEY is not configured on the server." });
    return;
  }

  if (!originOk(req)) {
    wrongOrigin(res);
    return;
  }

  const ip = clientIp(req);

  let body = req.body;
  if (typeof body === "string") {
    try {
      body = JSON.parse(body);
    } catch {
      res.status(400).json({ error: "Malformed request body." });
      return;
    }
  }

  // Costs an Anthropic call AND makes us fetch a third-party site on the
  // caller's say-so, so it gets the same proof-of-a-real-browser as the rest.
  if (!(await captchaOk(req, res, body))) return;

  let raw = typeof body?.url === "string" ? body.url.trim().slice(0, 400) : "";
  if (!raw) {
    res.status(400).json({ error: "No URL supplied." });
    return;
  }
  // Only add a scheme when there is none at all. Prepending to "file:///…"
  // would turn it into a bogus host and mask the real protocol rejection.
  if (!/^[a-z][a-z0-9+.-]*:/i.test(raw)) raw = `https://${raw}`;

  // ── Quotas ────────────────────────────────────────────────────────────────
  // Three ceilings: per caller, per *target* site — this endpoint makes us the
  // one fetching someone else's server, so repeatedly pointing it at the same
  // host would make us the abuser — and an absolute daily cap on the spend.
  let target = "";
  try {
    target = new URL(raw).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    /* assertPublicUrl below produces the real error message */
  }
  const quota = await limit([
    { key: `enrich:ip:${ip}`, windowSec: HOUR, max: envInt("MAX_ENRICH_PER_IP_HOUR", 12) },
    target && {
      key: `enrich:site:${target}`,
      windowSec: DAY,
      max: envInt("MAX_ENRICH_PER_SITE_DAY", 12),
    },
    { key: "enrich:global:day", windowSec: DAY, max: envInt("MAX_ENRICH_PER_DAY", 500) },
  ]);
  if (!quota.ok) {
    console.warn("[enrich] rate limited:", quota.key);
    tooMany(res, "Too many website lookups just now. Skip this field and continue - it is optional.");
    return;
  }

  // ── Fetch ────────────────────────────────────────────────────────────────
  const pages = [];
  let host = "";
  try {
    const first = await safeFetch(raw);
    host = new URL(first.finalUrl).host;
    const m = meta(first.html);
    pages.push({
      url: first.finalUrl,
      title: m.ogTitle || m.title || host,
      description: m.description,
      text: stripHtml(first.html).slice(0, 14000),
    });

    // Best-effort extra pages, fetched in parallel — three sequential requests
    // added several seconds to a call the user is waiting on. A failure here
    // must never fail the request.
    const extra = await Promise.all(
      interestingLinks(first.html, first.finalUrl).map(async (link) => {
        try {
          const p = await safeFetch(link);
          const pm = meta(p.html);
          return {
            url: p.finalUrl,
            title: pm.ogTitle || pm.title || "",
            description: pm.description,
            text: stripHtml(p.html).slice(0, 7000),
          };
        } catch {
          return null;
        }
      }),
    );
    pages.push(...extra.filter(Boolean));
  } catch (err) {
    // A soft failure: the assessment continues perfectly well without this.
    res.status(200).json({
      ok: false,
      reason: err.message || "We could not read that website.",
    });
    return;
  }

  const totalText = pages.reduce((a, p) => a + p.text.length, 0);
  if (totalText < 350) {
    res.status(200).json({
      ok: false,
      reason:
        "There was not enough readable text on that site to build a brief - it may be script-rendered.",
    });
    return;
  }

  // ── Extract ──────────────────────────────────────────────────────────────
  const client = new Anthropic();
  try {
    const msg = await client.messages.create({
      model: MODEL,
      max_tokens: 4000,
      // Extraction, not deep reasoning — low effort keeps this fast and cheap.
      output_config: {
        effort: "low",
        format: { type: "json_schema", schema: SCHEMA },
      },
      messages: [{ role: "user", content: buildPrompt(pages, host) }],
    });

    if (msg.stop_reason === "refusal") {
      res.status(200).json({ ok: false, reason: "We could not analyse that website." });
      return;
    }

    const text = msg.content.find((b) => b.type === "text")?.text ?? "";
    let data;
    try {
      data = JSON.parse(text);
    } catch {
      res.status(200).json({ ok: false, reason: "We could not analyse that website." });
      return;
    }

    if (!data.readable) {
      res.status(200).json({
        ok: false,
        reason: "That site did not say enough about the product to be useful.",
      });
      return;
    }

    const clean = (v) => (typeof v === "string" ? v.trim().slice(0, 200) : "");
    const pick = (v) => (v && v !== "unknown" ? v : null);

    res.status(200).json({
      ok: true,
      host,
      pagesRead: pages.map((p) => p.url),
      company: clean(data.companyName),
      contactName: clean(data.contactName),
      productSummary: clean(data.productSummary),
      confidence: data.confidence ?? "low",
      // Suggested profile answers — the UI presents these as changeable.
      suggested: {
        product: pick(data.product),
        stage: pick(data.stage),
        size: pick(data.size),
      },
      markdown: typeof data.markdown === "string" ? data.markdown.slice(0, 6000) : "",
    });
  } catch (err) {
    console.error("[enrich] failed:", err?.message || err);
    res.status(200).json({ ok: false, reason: "We could not analyse that website." });
  }
}
