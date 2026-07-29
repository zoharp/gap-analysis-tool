# Orcanos Gap Scanner v2

A public lead-generation tool. A prospect answers 11 click-only questions and
gets a scored compliance-readiness assessment; the full auditor-style memo is
gated behind an email address, which is the lead.

**Live flow:** landing → 5 profile questions → 6–13 assessment questions →
score, benchmark, findings and cost model (instant, no AI) → email gate →
streamed written assessment.

```bash
npm install
cp .env.example .env          # add ANTHROPIC_API_KEY
npx vercel dev                # full stack incl. /api  →  http://localhost:3000
```

`npm run dev` runs the UI alone on :5173 and proxies `/api` to :3000, so run
`vercel dev` alongside it if you want the report endpoint while doing UI work.

---

## Why it is built this way

The v1 tool (archived in [`legacy/`](legacy/)) was an internal sales instrument:
~60 questions across 16 sections, two document uploads, per-section criticality
sliders, and a Claude call fired on almost every answer. As a public asset it had
three fatal problems — nobody finishes a 60-question form, there was no lead
capture at all, and the Anthropic API key shipped inside the browser bundle.

v2 inverts the design around four rules.

**1. The score is deterministic.** Every answer option carries a fixed maturity
score of 0–4 in [`src/data/questions.js`](src/data/questions.js). The whole
result — score, band, audit risk, cost model, quick wins — is computed by
[`src/lib/scoring.js`](src/lib/scoring.js) with no network call. The page is
useful even if the AI step fails, results are comparable between prospects, and
sales can reproduce any number.

**2. Exactly one AI call, server-side.** It happens after the email gate, in
[`api/report.js`](api/report.js). The browser never sees the key. v1's
per-answer `getAIPains()` calls are gone: pain statements are now pre-written
per option, so they are fast, free, and on-brand every time.

**3. The AI cannot contradict the numbers.** The client posts only id-maps
(`{product: "samd", …}`, `{capa: "excel", …}`). The server validates every id
against the question bank, drops anything unrecognised, re-runs the same scoring
module, and builds the prompt itself. There is no free-text path from the browser
to the model — a prompt-injection attempt in the payload is simply not a valid
option id, so it is discarded.

**4. Defaults instead of data entry.** v1 asked for eight separate
hours-per-week figures. v2 derives the manual-effort baseline from company size
and scales each domain's contribution by how immature that domain's answer was —
a domain scoring 4/4 contributes zero hours. The user adjusts one slider (blended
hourly rate) if they disagree.

---

## Project layout

```
api/
  report.js         one streamed Claude call; validates payload, re-scores, prompts
  lead.js           lead capture → Supabase / webhook / HubSpot (all optional)
public/
  og.png            static 1200×630 social card for LinkedIn / Slack previews
src/
  data/
    profile.js      the 5 profile questions + regulation/size/stage derivation
    questions.js    THE QUESTION BANK — scored options, pain text, remediation
    benchmarks.js   peer benchmark numbers + score bands  ⚠️ placeholders
  lib/
    scoring.js      deterministic scoring, effort model, share-link codec
    prompt.js       report prompt, built from the scored result
    api.js          fetch wrappers (lead POST, report stream reader)
    storage.js      localStorage resume
  screens/          Landing, Profile, Assessment, Results
  components/       Header, ScoreRing, Markdown
supabase/schema.sql lead table + the query that replaces the placeholder benchmarks
legacy/             v1 single-file app and its docs, for reference
```

---

## Deploying to Vercel

```bash
npx vercel            # first deploy (links the project)
npx vercel --prod
```

Then set environment variables in **Project → Settings → Environment
Variables**. `ANTHROPIC_API_KEY` is the only required one.

> Never prefix a secret with `VITE_`. Vite inlines `VITE_*` variables into the
> public bundle — that is precisely the v1 bug this rewrite exists to fix.

Add a custom domain under **Settings → Domains** (e.g.
`gapscanner.orcanos.com`), then update the three absolute URLs in
[`index.html`](index.html) (`og:url`, `og:image`, `canonical`) so LinkedIn
previews resolve. `og:image` must be an absolute URL on your real domain —
relative paths and preview-deployment URLs will not render a card.

The preview image is a static file, [`public/og.png`](public/og.png), rather
than a rendered endpoint: LinkedIn and Slack cache it hard and a cold-start
failure on a dynamic route means no card at all. After changing it, run the
[LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/) to force a
re-crawl, or the old image will keep appearing for weeks.

### Where leads go

Configure **at least one** destination before sending traffic, or leads land
only in the Vercel function log:

| Env vars | Destination |
|---|---|
| `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` | `public.gap_leads` — run [`supabase/schema.sql`](supabase/schema.sql) first |
| `LEAD_WEBHOOK_URL` | Any webhook: Zapier, Make, n8n, Slack, your own endpoint |
| `HUBSPOT_TOKEN` | HubSpot contact (creates or updates on duplicate email) |

All three run in parallel and independently; a failure in one does not block the
others, and no failure ever blocks the user from getting their report.

For HubSpot, create these custom contact properties first (single-line text):
`gap_scanner_score`, `gap_scanner_band`, `gap_scanner_audit_risk`,
`gap_scanner_annual_cost`, `gap_scanner_weakest`, `gap_scanner_report_url`.

---

## Things you should change before launch

1. **The benchmark numbers are placeholders.**
   [`src/data/benchmarks.js`](src/data/benchmarks.js) contains estimates, not
   measured data. The UI labels them honestly ("typical range we see") and the
   file says so in a comment — do not relabel them as survey or research data
   without real data behind them. Once you have ~20 submissions per segment in
   Supabase, the SQL at the bottom of `schema.sql` gives you the real medians.

2. **The demo URL.** `DEMO_URL` at the top of
   [`src/screens/Results.jsx`](src/screens/Results.jsx) points at
   `orcanos.com/request-a-demo/`. Point it wherever you actually want this
   traffic, and add UTM parameters so you can attribute it.

3. **Email delivery.** The gate copy says "we will email you the assessment".
   Nothing currently sends that email — wire it into your webhook or add a send
   step, or soften the copy.

4. **Cost per report.** One report is roughly 3k input / 3k output tokens on
   `claude-opus-5` — about **$0.09**. At 500 reports/month that is ~$45. To cut
   it, lower `output_config.effort` from `"medium"` to `"low"` in
   `api/report.js`, or switch the model to `claude-sonnet-5`.

5. **Rate limiting is per warm instance.** The in-memory limiter in
   `api/report.js` (6 reports/hour/IP) is friction against casual abuse, not a
   hard quota — Vercel runs multiple instances. If this gets attention, move the
   counter into Supabase or Upstash.

---

## Editing the assessment

The question bank is the product. Everything else is plumbing.

To add a question, append to `QUESTIONS` in
[`src/data/questions.js`](src/data/questions.js):

```js
{
  id: "mgmt_review",              // stable — it is part of share-link URLs
  domain: "Management Review",
  icon: "📊",
  weight: 1.0,                    // relative influence on the overall score
  orcanos: "Management Review",
  clause: "ISO 13485 §5.6",
  q: "How often does management formally review quality performance?",
  help: "Auditors check the inputs list, not just that a meeting happened.",
  when: (p) => true,              // profile predicate: controls whether it is asked
  options: [
    { id: "none", label: "We do not hold one", score: 0,
      pain: "ISO 13485 §5.6 is not met and there is no record of management oversight." },
    // … score 0–4, one pain line each
  ],
}
```

Then add a matching `REMEDIATION[id]` entry — a concrete, zero-budget action a
single person could finish in a week. That string is shown verbatim as a quick
win, so write it as advice, not as a description of a gap.

Scoring weights, band thresholds and the effort model are the three levers for
tuning how harsh the tool is. They live in `questions.js` (`weight`),
`benchmarks.js` (`BANDS`) and `scoring.js` (`effortModel`) respectively.

---

## Verification status

- `npm run build` — clean, 77 kB gzipped JS
- `npm audit` — 0 vulnerabilities
- Scoring engine — 5 profile permutations × best/worst/partial answers; share
  links round-trip; garbage input degrades to 0 rather than throwing
- `api/report.js` — rejects GET, missing profile, forged profile ids, too-few
  answers and malformed JSON; drops injected answer values; rate limit engages
- Browser (Chromium, 1280×900 and 390×844) — full walkthrough on both
  viewports, zero console errors, no horizontal overflow, print stylesheet
  verified, share-link cold load restores to results

## Disclaimer

The tool describes itself in the UI as a self-reported maturity indicator, not a
regulatory audit, certification, or legal advice. Keep that language — it is
what makes the confident findings defensible.
