# Orcanos Gap Scanner

A public lead-generation tool for medical device companies, live at
**https://gap-analysis.orcanos.ai**. A prospect answers click-only questions and
gets a scored compliance-readiness assessment plus a streamed auditor-style memo.

**Live flow:** landing → details (the lead is captured here) → 5 profile
questions → 12–15 assessment questions → score, benchmark, findings and cost
model (instant, no AI) → streamed written assessment, stored with its PDF.

```bash
npm install
cp .env.example .env          # add ANTHROPIC_API_KEY (+ ADMIN_PASSWORD for #admin)
npm run serve                 # build + server.js: UI, /api and SQLite → http://localhost:3000
```

`run_dev.bat` does the same on Windows and opens the browser. `npm run dev` runs
the UI alone on :5173 with hot reload and proxies `/api` to :3000, so run
`npm start` alongside it for the API while doing UI work.

Leads are stored in a SQLite file, `data/gap-scanner.db` (gitignored). The app
runs on **Fly.io** — see [`FLY.md`](FLY.md). The authoritative developer guide
is [`CLAUDE.md`](CLAUDE.md); the table is described in [`SCHEMA.md`](SCHEMA.md).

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
server.js           Node server: serves dist/ and mounts every api/*.js at /api/<name>
api/
  report.js         one streamed Claude call; validates payload, re-scores, prompts
  lead.js           lead capture → SQLite, plus webhook / HubSpot (optional)
  enrich.js         reads the prospect's website (SSRF-guarded) into a brief
  admin.js          password-protected read of the leads for #admin
  _db.js            the SQLite store: schema, migrations and every query
  _sink.js / _pdf.js  stores the finished memo and the PDF drawn from it
  _guard.js / _captcha.js  quotas, origin check, invisible proof-of-work captcha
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
scripts/            import_supabase.mjs — the one-time copy from the retired Supabase
supabase/schema.sql retired Postgres schema, kept as a record
Dockerfile, fly.toml  the Fly.io image and app config
legacy/             v1 single-file app and its docs, for reference
```

---

## Deploying (Fly.io)

```bash
deploy.bat            # build -> commit -> push -> fly deploy -> verify the live domain
fly deploy            # deploy only (remote Docker build, replaces the one machine)
```

Secrets are set with `fly secrets set NAME=value`; `ANTHROPIC_API_KEY` is the
only one required for the tool to work, `ADMIN_PASSWORD` for `#admin`. First-time
setup, data upload, backups and the cutover record are in [`FLY.md`](FLY.md).

> Never prefix a secret with `VITE_`. Vite inlines `VITE_*` variables into the
> public bundle — that is precisely the v1 bug this rewrite exists to fix.

> `vercel --prod` is retired: SQLite cannot run on Vercel, and a Vercel deploy
> would store no leads.

The canonical URLs in [`index.html`](index.html) (`og:url`, `og:image`,
`canonical`) must be absolute URLs on the real domain for LinkedIn previews to
resolve.

The preview image is a static file, [`public/og.png`](public/og.png), rather
than a rendered endpoint: LinkedIn and Slack cache it hard and a cold-start
failure on a dynamic route means no card at all. After changing it, run the
[LinkedIn Post Inspector](https://www.linkedin.com/post-inspector/) to force a
re-crawl, or the old image will keep appearing for weeks.

### Where leads go

Every lead is written to the SQLite file. Two optional mirrors run alongside it:

| Env vars | Destination |
|---|---|
| — (always on) | `gap_leads` in SQLite (`SQLITE_PATH`, `/data/gap-scanner.db` on Fly) — also holds the memo, PDF and cost |
| `LEAD_WEBHOOK_URL` | Any webhook: Zapier, Make, n8n, Slack, your own endpoint |
| `HUBSPOT_TOKEN` | HubSpot contact (creates or updates on duplicate email) |

All of them run in parallel and independently; a failure in one does not block the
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
   without real data behind them. Once you have ~20 submissions per segment,
   compute the medians from `gap_leads` (the Postgres query at the bottom of
   `supabase/schema.sql` shows the grouping).

2. **The demo URL.** `DEMO_URL` at the top of
   [`src/screens/Results.jsx`](src/screens/Results.jsx) points at
   `orcanos.com/request-a-demo/`. Point it wherever you actually want this
   traffic, and add UTM parameters so you can attribute it.

3. **Email delivery.** The gate copy says "we will email you the assessment".
   Nothing currently sends that email — wire it into your webhook or add a send
   step, or soften the copy.

4. **Cost per report.** Measured per report and shown on `#admin` — about
   **$0.075** on `claude-opus-5`. At 500 reports/month that is ~$38. To cut
   it, lower `output_config.effort` from `"medium"` to `"low"` in
   `api/report.js`, or switch the model to `claude-sonnet-5`.

5. **Rate limits are real only on one machine.** The counters live in the
   SQLite file, so they are a true ceiling while Fly runs exactly one machine
   (as configured). Scale out and you need Redis (`KV_REST_API_URL`) instead.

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
