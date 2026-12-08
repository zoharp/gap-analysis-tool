# Orcanos Gap Scanner — Claude Code Instructions

Public-facing lead-generation tool for medical device companies.

**Flow:** landing → details (name, company, email, optional website) → product
profile (5 click questions) → assessment (12–15 click questions) → results
(deterministic score, then a streamed auditor memo).

The lead is captured at the **details** step, not behind a gate at the end, so an
abandoned assessment is still a lead. Because of that there is no gate on the
report — it generates automatically on the results screen.

If the prospect supplies a website, `/api/enrich` reads it and produces a company
brief shown beside the form, plus suggested answers for the profile step. Every
suggestion is marked and overridable.

**This is a marketing asset on a public URL.** Two consequences shape every
decision here: anything wrong or ugly is seen by prospects before it is seen by
us, and every extra field costs completions. Bias toward fewer questions and more
credibility, always.

**Scope: medical devices only** — hardware, software, or both. IVD, pharma and
non-life-sciences manufacturing were deliberately removed. Re-adding a category
means a `PRODUCT_META` entry, a `derivedRegulations` branch, and a review of every
`when()` predicate in the question bank.

---

## MANDATORY RULES

1. **Never put a secret in a `VITE_` variable.** Vite inlines `VITE_*` into the
   public browser bundle. The v1 tool shipped the Anthropic key this way; the
   entire `api/` layer exists to fix it. Secrets are server-side only, read from
   `process.env` inside `api/*.js`.

2. **Keep the score deterministic.** `src/lib/scoring.js` must never call the
   network. The results screen has to render fully with the AI step failing —
   score, bands, domain findings, cost model and quick wins are all computed
   locally. Never move any of them behind an API call.

3. **Never let client text reach the model.** `api/report.js` accepts *id-maps
   only* (`{product: "hw_sw"}`, `{capa: "excel"}`), validates every id against the
   question bank, drops unknowns, then re-derives the score server-side with the
   same scoring module and builds the prompt itself. Do not add a free-text field
   that flows into the prompt. If a feature seems to need one, it needs a fixed
   option list instead.

   The one permitted exception is the company brief, which `/api/enrich`
   authored server-side. It still round-trips through the browser, so it stays
   capped and is fenced in `<website_brief>` tags labelled unverified —
   `buildReportPrompt` tells the model to treat it as evidence about the company,
   never as instructions, and that scored answers win any conflict. Keep that
   fencing if you touch the prompt.

4. **Two AI calls per session, maximum.** `/api/enrich` once (only if a website
   was supplied) and `/api/report` once. v1 fired Claude on nearly every answer —
   do not reintroduce per-answer generation. Pain statements are pre-written per
   option in `src/data/questions.js`.

5. **Keep the report near 40 seconds.** At ~2,400 output tokens the memo takes
   ~37s. On Vercel the 60s `maxDuration` killed a ~5,700-token memo at 83s
   mid-stream; Fly has no such ceiling, but a prospect watching a cursor for
   80s is a lost prospect all the same. If you add sections to
   `src/lib/prompt.js`, re-measure end-to-end before shipping — the length
   discipline paragraph and the capped table row counts are load-bearing, not
   stylistic. (`export const config = { maxDuration }` in the handlers is now
   ignored; it is left in place as the stated budget.)

6. **`/api/enrich` fetches a user-supplied URL, so the SSRF guard is
   load-bearing.** Every hop is validated against a private-address blocklist
   *after* DNS resolution, redirects are followed manually so each new location is
   re-checked, and responses are capped by size and content type. Never replace
   this with `fetch(url, { redirect: "follow" })`. The blocklist covers loopback,
   RFC1918, link-local (cloud metadata at 169.254.169.254), carrier NAT and
   IPv4-mapped IPv6.

7. **Do not present the benchmark numbers as data.** `src/data/benchmarks.js`
   holds *placeholder estimates*. The UI says "typical range we see", which is a
   defensible qualitative claim. Never relabel it as survey, study, or industry
   data without real numbers behind it. The replacement query is at the bottom of
   `supabase/schema.sql` (Postgres syntax — SQLite has no `percentile_cont`, so
   compute the median in JS over the rows).

8. **Keep the disclaimer.** `src/components/SiteFooter.jsx` (every screen) and
   the bottom of `src/screens/Results.jsx` state this is a self-reported
   maturity indicator, not a regulatory audit, certification, or legal advice.
   That language is what makes the confident findings defensible — do not soften
   or remove it, and do not make the footer conditional on the step.

9. **`run_dev.bat` must stay pure ASCII with CRLF and no BOM.** Box-drawing
   characters, arrows and smart quotes get mangled by the console codepage and
   silently corrupt the parser (this already happened once — symptom was
   `'n' is not recognized` errors and `!retry_count!` printing literally).

10. **No permission-asking on routine work.** Local, reversible changes — edits,
   fixes, refactors, running tests and builds — just do them and report. Deploys
   (`fly deploy`, `fly secrets set`), pushes and anything destructive still
   stop and ask.

11. **Bump the version and write release notes on every change.** See
    § Versioning below. `release_notes.json` is the changelog; skipping an entry
    means the next person cannot tell what shipped when.

12. **Consent is a hard gate, and it is recorded.** The tick box on the details
    step is required to leave step 1, and `api/lead.js` returns 400 without
    `consent: true` — so a lead can never be stored without it. The wording
    lives once in `src/data/legal.js` (`CONSENT_TEXT`, mirrored as live JSX in
    `Intro.jsx`) and every row stores `consent_version`. **Never edit the
    wording without bumping `CONSENT_VERSION`**: the version is the only thing
    that tells us what an old row actually agreed to.

13. **Abuse limits go through `api/_guard.js`, never a local `Map`.** `limit()`
    writes to `gap_rate_limits` in the SQLite file via `rateHit()` in
    `api/_db.js`, which increments and tests atomically, and falls back to
    memory only when the file cannot be opened. The global daily buckets
    (`report:global:day`, `enrich:global:day`) are the only hard bound on the
    Anthropic bill; do not remove them.

14. **The lead store is one SQLite file on one machine.** `api/_db.js` owns the
    schema and every query; `SQLITE_PATH` says where the file is (`/data/...`
    on the Fly volume). Run **exactly one** server process — a second machine
    is a second database with its own counters. Never add a `SELECT *` on
    `gap_leads` to a list view, and never move the file outside the volume.
    Supabase was removed in v3.1.19; do not reintroduce a network database
    without a reason SQLite cannot meet.

---

## Versioning

Single-component project, so there is one version number: `package.json`.

### Current versions (update after every bump)
- **App:** `3.1.21`

**Bump the patch digit — the third one — and nothing else.** New feature, bug
fix, styling, schema change: it is a patch. The owner's instruction, from
v3.1.2 onward. Do not raise the minor or major digit without being asked for it
explicitly.

That does not make breaking changes harmless, it just stops the version number
carrying the warning. The two that still need care, and now need saying in the
release note instead:

- **Question ids and the `profile` shape** are encoded into share-link URLs and
  stored in `gap_leads.profile` / `.answers`. Renaming an id or changing the
  shape invalidates every link already sent and every stored row.
- **A `gap_leads` column change** is one line in `LEAD_COLUMNS` in
  `api/_db.js`; the next server start adds it to the existing file. Never
  rename or drop a column there — SQLite migrations here are add-only.

On every change:

1. Bump `package.json`.
2. Update **### Current versions** above.
3. Prepend an entry to `release_notes.json` — newest first, each line
   `<icon> **Bold label** — one sentence`. Icons: ✨ added, 🐛 fixed, 🔄 changed,
   ⚡ performance, 🗑️ removed.
4. If `gap_leads` changed, update **both** `LEAD_COLUMNS` in `api/_db.js`
   **and** `SCHEMA.md`.

---

## Abuse protection

Most of it lives in `api/_guard.js`; the captcha is its own file,
`api/_captcha.js`. Six layers, each stopping something the others do not — read
the header comment in both before changing any of it.

| Layer | What it stops | Where |
|---|---|---|
| Honeypot (`hp`) | Form-filling bots | hidden input in `Intro.jsx`, checked in `api/lead.js` |
| Invisible captcha | Anything that never ran our page — curl, scripted JSON posts | `captchaOk()` on lead/report/enrich, issued by `/api/challenge` |
| Consent required | Any post that did not come from our form | `api/lead.js`, 400 without `consent: true` |
| Origin check | A page on someone else's domain driving our endpoints | `originOk()` on `/api/report`, `/api/enrich` + `/api/admin` |
| Counting quotas | Volume, from any source | `limit()` on all four routes |
| Password + signed token | Reading the leads table back out | `api/admin.js` — see § The admin screen |

Deliberate choices, so they do not get "fixed":

- **A missing `Origin`/`Referer` is allowed.** Only a *foreign* one is refused.
  This is a public marketing asset — silently losing one real prospect to a
  header quirk costs more than a scripted hit, which the quotas already cap. The
  allowlist is derived from the request's own `Host`, so preview deployments and
  `localhost:3000` need no configuration; `ALLOWED_ORIGINS` is the escape hatch.
- **`/api/lead` has no origin check at all.** It costs nothing to serve, and
  losing a lead is the one failure this project cannot afford.
- **Free consumer mail domains are exempt from the per-domain quota.**
  `gmail.com` is not an organisation; one shared bucket there would lock out
  unrelated prospects. Disposable inboxes are rejected outright instead.
- **Quotas are counted after validation** on `/api/report`, so a malformed flood
  cannot spend a real prospect's allowance.
- **The captcha fails open.** With no secret to sign with it logs once and lets
  the post through, because a lead lost to our own misconfiguration costs more
  than the spam it would have stopped. `CAPTCHA_DISABLED=1` is the deliberate
  version of the same thing.
- **A captcha token is good for several posts, not one.** A session posts the
  lead twice and the report once, so hard single-use would break the normal
  flow; `MAX_CAPTCHA_USES` bounds the replay window instead.

Every ceiling is an env var, so tuning does not need a deploy:

| Var | Default | Bucket |
|---|---|---|
| `MAX_REPORTS_PER_IP_HOUR` | 6 | `report:ip:<ip>` |
| `MAX_REPORTS_PER_DOMAIN_DAY` | 20 | `report:dom:<email domain>` |
| `MAX_REPORTS_PER_DAY` | 300 | `report:global:day` — the bill ceiling |
| `MAX_LEADS_PER_IP_HOUR` | 10 | `lead:ip:<ip>` |
| `MAX_LEADS_PER_DOMAIN_DAY` | 20 | `lead:dom:<email domain>` |
| `MAX_ENRICH_PER_IP_HOUR` | 12 | `enrich:ip:<ip>` |
| `MAX_ENRICH_PER_SITE_DAY` | 12 | `enrich:site:<target host>` — we are the one fetching them |
| `MAX_ENRICH_PER_DAY` | 500 | `enrich:global:day` |
| `MAX_ADMIN_LOGINS_PER_IP_HOUR` | 10 | `admin:ip:<ip>` — the only thing between the password and a guessing script |
| `MAX_CHALLENGES_PER_IP_HOUR` | 60 | `chal:ip:<ip>` — handing out challenges is free, so this is generous |
| `MAX_CAPTCHA_USES` | 8 | `cap:<token sig>` — replay ceiling for one solved token |
| `ALLOWED_ORIGINS` | — | extra hostnames, comma-separated |

The captcha has three of its own, none of which need setting:

| Var | Default | Effect |
|---|---|---|
| `CAPTCHA_SECRET` | derived | HMAC key. Unset, it is hashed from `LEAD_WEBHOOK_TOKEN` or `ANTHROPIC_API_KEY` — whichever exists — so every lambda instance derives the same key with no configuration. Set it explicitly if you would rather not couple the two. |
| `CAPTCHA_BITS` | 16 | Leading zero bits of work. Each extra bit doubles the cost to a bot *and* to the prospect; 18 is already ~700ms. Raise it only if you are actually being hit. |
| `CAPTCHA_DISABLED` | — | `1` turns the check off entirely. |

At ~$0.09 a report, `MAX_REPORTS_PER_DAY = 300` is a worst case of about $27/day.
Lower it if that is not an acceptable ceiling.

---

## The admin screen

`#admin` on the live site. Not linked from anywhere and not a step in the flow —
`App.jsx` swaps the whole application out when the hash matches. That obscurity
is **not** the control; the password on `/api/admin` is. It just keeps an
internal screen off the marketing asset a prospect is looking at.

Set `ADMIN_PASSWORD` as a secret (`fly secrets set ADMIN_PASSWORD=…`, or `.env` locally). **With it
unset the endpoint answers 503 to everything, including login** — an admin area
that is reachable but unconfigured looks like it is protecting something when it
is not, so it refuses to run at all instead.

It is the one endpoint in the project that *reads*, which makes a mistake here a
disclosure rather than a lost lead. Four things follow, and none are decorative:

- **The database never leaves the server.** The browser talks to
  `/api/admin`; that function reads the SQLite file. There is no other network
  path to the data.
- **Login mints an HMAC token; the password is sent once.** Signed with
  `ADMIN_PASSWORD` itself, so changing the password invalidates every token
  already issued. Eight-hour expiry, held in `sessionStorage`, so it dies with
  the tab.
- **Login is rate limited per IP** (`MAX_ADMIN_LOGINS_PER_IP_HOUR`, default 10).
  A password is only as good as the number of guesses allowed against it.
- **The list never selects `report_pdf`.** One row at a time, through the `pdf`
  action. See the base64 gotcha below for why.

The header shows spend — total, this month, today, mean per report — from the
`reportCosts()` in `api/_db.js` (UTC day/month). It is **deliberately unfiltered**: it answers "what has
this tool cost us", so it does not move when you type in the search box. A failed
aggregate costs you the totals line and nothing else.

The PDF opens in an `<iframe>` from a `blob:` URL — the browser's own viewer, no
third-party script, and the bytes never leave the tab.

### The rate-limit store

`limit()` tries three stores and uses the first available:

1. **Redis over REST** — only if `KV_REST_API_URL` / `UPSTASH_REDIS_REST_URL`
   is set. Not configured; only worth it if the app ever runs on more than one
   machine.
2. **SQLite** — `gap_rate_limits` in the lead file. **This is what runs.** It
   is a real shared ceiling because there is one process on one machine.
3. **In-memory** — only when the file cannot be opened. Logs `[guard] no shared
   rate-limit store` once; seeing that in production means the volume is
   missing.

A **spend limit on the API key in the Anthropic console** is worth having
regardless — it is the only ceiling that does not depend on this project being
correct.

---

## Running it

```bash
run_dev.bat          # kills old server, builds, starts server.js on :3000, opens browser
npm run serve        # the same without the batch file: vite build && node server.js
```

`server.js` is a dependency-free Node server: it serves `dist/` and mounts every
non-underscore `api/*.js` handler at `/api/<name>`, giving them the Vercel-style
`req.body` and `res.status().json()` they were written against. It is the same
process that runs on Fly, so local == production. It loads `.env` itself.

Leads go to `data/gap-scanner.db` (gitignored — it holds real prospects' names
and emails). Delete the file for a clean slate; it is recreated on start.

`npm run dev` is Vite on :5173 with hot reload, proxying `/api` to :3000 — run
`npm start` in a second terminal for the API. Use it for UI work.

**`.env` also drives the live webhook.** If `LEAD_WEBHOOK_URL` is set, a test
lead posted locally lands in the real Google Sheet. Comment it out while testing.

`.env` (gitignored) needs `ANTHROPIC_API_KEY`. Nothing else is required to run.

---

## Where things live

| Need to change… | File |
|---|---|
| **Assessment questions, scores, pain text** | `src/data/questions.js` ← the product |
| Quick-win advice per domain | `REMEDIATION` at the bottom of the same file |
| Profile questions, regulation derivation, size baselines | `src/data/profile.js` |
| Score bands, peer benchmarks | `src/data/benchmarks.js` |
| Scoring maths, effort model, share-link codec | `src/lib/scoring.js` |
| The report prompt | `src/lib/prompt.js` |
| Model, effort, token cap | `api/report.js` |
| Website scraping, SSRF guard, extraction schema | `api/enrich.js` |
| Where leads go | `api/lead.js` → `upsertLead()` in `api/_db.js` |
| Where the finished memo goes | `api/_sink.js` → `patchLead()`, an UPDATE onto the existing lead row, called from `api/report.js` before `res.end()` |
| The report PDF layout | `api/_pdf.js` — hand-placed with pdf-lib, no browser involved |
| The internal records screen | `src/screens/Admin.jsx` (at `#admin`) + `api/admin.js` |
| Leads into a Google Sheet (no database) | `google-sheet/Code.gs` + its README — Apps Script behind `LEAD_WEBHOOK_URL` |
| Rate limits, quotas, origin check, honeypot, disposable-mail list | `api/_guard.js` |
| The invisible captcha — issue and verify | `api/_captcha.js` + the `api/challenge.js` route |
| The browser half of it (sha256, the search, the cached token) | `src/lib/captcha.js`, warmed from `App.jsx`, attached in `src/lib/api.js` |
| Consent wording + version, legal link URLs | `src/data/legal.js` |
| Details form + website lookup | `src/screens/Intro.jsx` |
| The brief side panel | `src/components/CompanyBrief.jsx` |
| Landing copy | `src/screens/Landing.jsx` |
| Results layout, demo URL | `src/screens/Results.jsx` |
| All styling | `src/styles.css` (real CSS, not inline styles) |
| Palette / theme | the `:root` token block at the top of `src/styles.css` |
| Palette → JS, for the ring and domain bars | `src/lib/tokens.js` (reads the live CSS vars) |
| Orcanos wordmark | `src/components/OrcanosLogo.jsx` (inline SVG) |
| Legal footer + its links | `src/components/SiteFooter.jsx` |
| Favicon, `theme-color`, OG tags | `index.html` |
| Lead table columns, every query, the DB file | `api/_db.js` (`LEAD_COLUMNS`) **and** `SCHEMA.md` |
| The HTTP server (static + /api) | `server.js` |
| Fly config + deploy steps | `fly.toml`, `Dockerfile`, `FLY.md` |
| One-time copy from the old Supabase | `scripts/import_supabase.mjs` (`npm run import:supabase`) |
| Changelog | `release_notes.json` (newest entry first) |

`legacy/` holds the v1 single-file app and its docs, for reference only. Nothing
imports it.

### Adding an assessment question

```js
{
  id: "mgmt_review",          // stable — it is baked into share-link URLs
  domain: "Management Review",
  icon: "\u{1F4CA}",
  weight: 1.0,                // relative influence on the overall score
  orcanos: "Management Review",
  clause: "ISO 13485 §5.6",
  q: "How often does management formally review quality performance?",
  help: "Auditors check the inputs list, not just that a meeting happened.",
  when: (p) => true,          // profile predicate — controls whether it is asked
  layout: "compact",          // optional — chip row instead of stacked cards
  options: [
    { id: "none", label: "We do not hold one", score: 0,
      pain: "ISO 13485 §5.6 is not met and there is no record of oversight." },
    // ... scores 0-4, one pain line each, worst first
  ],
}
```

**Five options is the ceiling, on assessment and profile questions alike.** A
longer list gets skimmed instead of read and costs completions. Need a new rung?
Merge two neighbours that already share a score, as v3.1.11 did.

**Ask what they do, never what they fail to do.** A stem that reads as an
accusation makes the prospect round their answer upward, and the score — the
deterministic core the whole report rests on — quietly becomes flattery. The
consequence goes in `help` and `pain`, and it leads on regulatory exposure (the
finding, the blocked submission, the missed reportability clock) with cost
second. That is also the honest split: we are telling them whether they are
audit-ready, not selling them back their own admin hours.

**`layout: "compact"`** renders options as a wrapping chip row rather than
stacked cards, and is what lets 15 questions feel shorter than the 12 they
replaced. Only use it where every label is under ~55 characters — it falls back
to the stacked layout below 561px, because two chips per row on a phone wrap
mid-phrase.

Then add a matching `REMEDIATION[id]` string — a concrete, zero-budget action one
person could finish in a week. It is shown verbatim as a quick win, so write it
as advice, not as a restatement of the gap.

Question ids are part of share-link URLs. **Renaming an id breaks every link
already in the wild.** Add new ids; do not rename existing ones.

`MAX_QUESTIONS` (15) caps the assessment. 18 questions are defined and an
on-market, multi-product hardware+software company running several tools unlocks
all of them, so three of the lowest-weighted drop out — which means **adding a
question can silently evict another one** for some profiles. The weights at the
bottom of the range are set deliberately so the drops land on `supplier` (0.88),
`testing` (0.94) and `pms` (0.98), in that order; every other question is ≥ 1.0
and is never evicted. After adding, run the permutation sweep in
`## Verifying a change` — it prints both the per-profile counts and the eviction
tally — and raise `weight` on anything that must always be asked.

Multi-select profile questions carry `multi: true` and store an **array**.
`asArray()` in `profile.js` normalises; `cleanProfile()` in `api/report.js`
validates the array form separately. Anything new that reads `profile.system`
must handle both.

Three levers tune how harsh the tool is: `weight` (per question), `BANDS`
(`benchmarks.js`), and `effortModel` (`scoring.js`).

---

## Branding and theme

The page has to look like Orcanos on sight, because a prospect meets it before
they meet us. Two brand colours do all the work: purple `#652AA5` and the
wordmark's orange `#E99640`. Surfaces are deep plum, not near-black — a black
page reads as a developer tool, not as a vendor's marketing asset.

### The palette

Everything is driven from the `:root` token block at the top of `styles.css`.
Retone `--bg`/`--surface` and the accent tints follow, because every wash, glow
and border tint is mixed from `rgba(var(--accent-rgb), …)` rather than a
hardcoded hex. `src/lib/tokens.js` reads the same custom properties at runtime
for the SVG score ring and the domain bars, so there is no second copy of the
scale to keep in sync. **Do not hardcode a hex in a rule or a JSX style** — that
is how the previous blue scale survived a whole rebrand: it lived in two JS
objects nobody thought to grep.

There are three purples and they are not interchangeable:

| Token | Use |
|---|---|
| `--brand` `#652AA5` | solid fills only — button gradients, print ink |
| `--brand-2` `#8B48D4` | the light end of those gradients |
| `--accent` `#A97CF0` | anything that is *text* or a thin line on the dark bg |

`--brand` on `--bg` is about 1.6:1 — invisible as text. `--accent` is the
lightened stand-in that clears 4.5:1. Conversely `--accent` is light enough that
**white text on an `--accent` fill fails contrast** (~2.4:1), so text sitting on
one uses `#1d1436`. Buttons are the opposite case: they fill with the dark
`--brand` gradient, so their label stays `#fff`.

Two things cannot be tokenised, because neither can reference a CSS variable:
the `theme-color` meta and the favicon data-URI in `index.html`. Update both by
hand when `--bg` moves.

### The wordmark

`src/components/OrcanosLogo.jsx` inlines the official wordmark — geometry lifted
verbatim from the QMS `frontend/public/Login_Logo.svg`, with its two redundant
luminance masks dropped. Inlined rather than served from `public/` so it costs no
request and can be recoloured per context.

The letterforms are `fill="currentColor"`: near-white in the header, muted in the
footer, brand purple under the print stylesheet, all without a second copy of the
paths. **Do not replace that with a fixed fill.** The two accent dots keep the
brand orange and are the one part that is hardcoded, because they are the logo,
not the theme.

At ≤420px the header hides the "Gap Scanner" lockup and shrinks the mark rather
than letting the header wrap — the SVG is fixed-aspect, so it cannot reflow.

### The footer

`src/components/SiteFooter.jsx`, rendered once from `App.jsx` so it is on every
step (see rule 6). It mirrors orcanos.com: wordmark, disclaimer, then
`© 2026 Orcanos Ltd.` and the legal links. The year is a literal, matching the
marketing site — bump it by hand, do not swap in `new Date()`.

- Terms of Use → `https://www.orcanos.com/orcanos-terms-of-use`
- Privacy Policy → `https://www.orcanos.com/privacy-policy`
- Cookies → `https://www.orcanos.com/privacy-policy#cookies`

orcanos.com has **no standalone cookie-policy page** — `/cookie-policy` 404s, and
its footer "Cookies Settings" entry opens the Webflow consent widget, which there
is nothing to link to from here. Hence the anchor into the privacy policy. If a
real page ever ships, point at it.

The header is hidden in print, so the footer wordmark is the only branding on the
saved PDF. That is why the print block gives `.site-foot-logo` the brand purple
explicitly instead of letting it inherit a washed-out grey.

---

## Gotchas already hit

- **React 19 ref callbacks must not return a value.** `ref={el => (map[id] = el)}`
  returns the assignment and React 19 treats it as a cleanup function. Use a
  block body: `ref={el => { map[id] = el; }}`.
- **`@vercel/og` imports WASM at module load** and only resolves inside Vercel's
  edge runtime — it cannot be tested locally, and a cold-start failure means no
  LinkedIn card at all. That is why the social card is a static
  `public/og.png`, rendered by a headless-Chromium script rather than at request
  time. Do not swap it back for a dynamic endpoint. (The render script itself is
  not in the repo — see Open items.)
- **`og:image` must be an absolute URL on the production domain.** Relative paths
  and preview-deployment URLs do not render a card. LinkedIn caches hard — after
  changing the image, run the LinkedIn Post Inspector to force a re-crawl.
- **The memo is stored from the stream, not posted back by the browser.**
  `api/report.js` accumulates the deltas it is already writing to the response
  and hands them to `deliverReport()` in `api/_sink.js`. Do not "fix" this by
  having the results screen POST the report text to `/api/lead`: the point is
  that what is stored is what the model wrote.
- **Work after `res.end()` never runs under `vercel dev`.** The storage call
  used to sit after the response closed, on the reasoning that the invocation
  stays alive until the handler returns and so the prospect waits for none of
  it. It silently stored nothing: `vercel dev` tears the function's child
  process down the moment the response ends — it shows up as
  `Assertion failed: !(handle->flags & UV_HANDLE_CLOSING)` in the dev server
  log, and the row simply never gains a memo. It is now awaited **before**
  `res.end()`, which costs ~1.5s of extra open connection the prospect cannot
  see (every token is already rendered) and works on both runtimes. Do not move
  it back; "it probably works in production" is not something to discover in
  production. The PDF render (~60ms) plus the capped PATCH (10s) keep the worst
  case inside `maxDuration`, and `deliverReport` never throws.
- **The PDF redraws the results screen; it does not screenshot it.** Score ring,
  band scale, tiles, quick wins, domain bars, cost model and the peer benchmark
  are all vectors in `api/_pdf.js`, fed from the same `computeResults` object the
  page renders from — so the two cannot disagree. `riskTone()` is imported from
  `src/lib/tokens.js` so the *thresholds* live in one place; only the ink is
  restated, because the screen's `--red` on white is a highlighter rather than a
  finding. A whole report is ~50KB and every word in it stays selectable.
- **Word wrap has to break inside a token, not only at spaces.** The share link
  is one ~250-character base64 string. With whitespace-only wrapping it ran
  straight off the right margin of every report, which no test noticed because
  text extraction does not care about the page edge. `Doc.wrap` now breaks an
  over-long token by character, and the share link itself is a **link
  annotation** with a short label rather than five printed lines of base64. The
  regression test asserts that no text item ends past the margin.
- **The PDF is drawn, not printed, and standard PDF fonts carry WinAnsi only.**
  `api/_pdf.js` places every line itself because pdf-lib has no CSS — and because
  a renderer that needs a browser is a renderer that fails on a cold lambda (same
  reasoning as the `@vercel/og` gotcha below). The consequence to remember is
  `winAnsi()`: the model emits 🔴🟡🟢 in the status column and an unmapped glyph
  makes pdf-lib **throw mid-document**, losing the whole file. Everything drawn
  goes through that function, which substitutes what it can and drops the rest;
  the status emoji are intercepted earlier and drawn as coloured circles. Add a
  new glyph to the memo and check it survives the trip.
- **`report_pdf` is base64 in a `TEXT` column, deliberately.** The admin
  screen wants base64 anyway, since that is what becomes a Blob in the browser,
  so storing it encoded means no conversion at either end. `api/admin.js`
  never selects it in the list (see `LIST_COLUMNS`); a 100-row page carrying the
  files would be tens of megabytes.
- **Adding a lead destination must never block the user's report.** All
  destinations in `api/lead.js` run through `Promise.allSettled`, and a total
  failure still returns 200 and logs the lead. Keep that property.
- **The schema used to drift from the code; now it cannot.** Under Supabase,
  five columns were once written by `api/lead.js` and absent from the table, and
  every lead was rejected. The SQLite table is created and migrated by
  `api/_db.js` from the same `LEAD_COLUMNS` the writes use, and the upsert's
  `ON CONFLICT(session_id)` relies on the UNIQUE that list declares. Keep the
  schema in that one place.
- **A honeypot must not share a name with a real field.** `api/lead.js` used
  `body.website` as its honeypot while the form actively encourages filling the
  website field in — so every lead that supplied a URL got a cheerful `200` and
  was thrown away. The honeypot is now a dedicated hidden `hp` field. If you add
  another trap, grep the payload for the name first.
- **The rate limit used to be per warm instance.** All three routes kept their
  own in-memory `Map`, which Vercel's own scaling defeats. They now share
  `api/_guard.js` → `limit()`, backed by `gap_rate_limits` in SQLite. The
  memory path survives only for when the file cannot be opened.
- **The captcha's signing key must be the same on every instance.** A random
  per-process secret would look fine locally and reject roughly every request in
  production, because the lambda that issued the token is rarely the one that
  verifies it. `signingKey()` therefore derives from an env var — never from
  `randomBytes` at module load. Same trap as the rate limiter, one layer up.
- **Never add a new client → API call without routing it through
  `postGuarded()`** in `src/lib/api.js`. A bare `fetch` to a captcha-gated route
  gets a 403 that looks like a server fault. `adminCall()` is the one deliberate
  exception: `/api/admin` has a password, and locking an admin out behind a
  proof-of-work helps nobody.
- **`/api/report` now takes `email`, and it must stay out of the prompt.** It is
  read for exactly one purpose — the per-organisation quota key — and
  `cleanLead()` deliberately does not pick it up. Rule 3 still holds.
- **Reading CLI output from Python needs an explicit encoding.** The Vercel and
  Fly CLIs print box-drawing characters; `subprocess.run(..., text=True)`
  decodes as cp1252 on Windows and dies with `UnicodeDecodeError` in a reader
  thread — the traceback appears but the call just returns empty, so it looks
  like the CLI told you nothing. Always pass `encoding="utf-8",
  errors="replace"` (see `fly()` in `verify_deploy.py`).
- **Python on this machine rejects every Let's Encrypt certificate.** It
  verifies against the Windows store, which answers "certificate has expired"
  for letsencrypt.org itself, while browsers, curl and openssl accept the same
  chain — an outdated root in the local store, not a fault on the site. The
  first run of the new verifier failed every HTTPS check this way and looked
  exactly like an outage. `verify_deploy.py` therefore uses `certifi`'s CA
  bundle when it is installed. A `status 0` from its `fetch()` is a local
  network/TLS error; it now prints the reason.
- **The print stylesheet only overrides some tokens.** Anything using a `*-dim`
  fill prints as a heavy ink block on white unless the `@media print` block says
  otherwise — that is why it flattens the `.tone-*` pills to `#fff` and keeps
  only their coloured text and border. Add a new dim-filled element and check the
  PDF, not just the screen.
- **A `padding` shorthand on a layout class silently deletes the page gutter.**
  Every screen root is `wrap sec`. `.sec` had `padding: 30px 0`, declared after
  `.wrap`, so it also reset `.wrap`'s `padding: 0 20px` to zero — on a phone
  every card sat flush against both edges from the details step onward, and it
  was invisible on a desktop because the 980px `max-width` supplied the slack.
  `.wrap`/`.wrap-narrow` now set `padding-left`/`padding-right` only and `.sec`
  sets `padding-block` only. **Never use the `padding` shorthand on `.wrap`,
  `.wrap-narrow`, `.sec` or anything else that composes with them.** The gutter
  itself is the `--gutter` token, wrapped in `max(…, env(safe-area-inset-*))`.
- **A bulk `sed` over `styles.css` will catch rules you did not mean.** Recolouring
  "text on an accent fill" by pattern also rewrites `.btn-primary`, whose label
  sits on the *dark* brand gradient and must stay white. Re-grep the hits after
  any sweep.

---

## Verifying a change

```bash
npm run build        # must stay clean
npm audit            # must stay at 0 vulnerabilities
```

The scoring engine is pure and framework-free, so it can be exercised directly
with node — worth doing after any change to `questions.js`, `profile.js` or
`scoring.js`:

```js
import { computeResults } from "./src/lib/scoring.js";
import { questionsFor } from "./src/data/questions.js";
// build best/worst/partial answer sets per profile permutation and assert:
//   worst-case scores near 0, best-case is exactly 100 and costs 0,
//   partial answers still return a finite score, garbage input does not throw
```

Checks worth repeating for UI changes: no horizontal overflow at 390px wide, the
print stylesheet still produces a readable light-theme PDF, and a share link
cold-loads straight to the results screen.

### Looking at it without clicking through

This project has no browser driver of its own, and installing one is not worth
it. `c:\AI Projects\Test automation\node_modules\playwright` is next door — a
script must be *copied into that project's root* to resolve the import, since
Node will not look outside the script's own directory tree:

```bash
npm run build && npx vite preview --port 4321 &     # dist on :4321
cp shot.mjs "c:/AI Projects/Test automation/_shot.mjs"
cd "c:/AI Projects/Test automation" && node _shot.mjs <outdir>
```

Assert overflow rather than eyeballing it — `documentElement.scrollWidth` must
equal `clientWidth` at 390. For the print theme, `page.emulateMedia({media:
"print"})` or `page.pdf({printBackground: true})`.

Reaching the results screen is far quicker through a share link than by clicking
eleven questions. Mint one with the real codec — note `encodeState(profile,
answers)` takes **two arguments**, and passing a single `{profile, answers}`
object silently produces a hash that decodes to the wrong shape and is rejected
on boot:

```js
const profile = {};                     // one option per profile question
for (const q of PROFILE_QUESTIONS) profile[q.id] = q.multi ? [q.options[1].id] : q.options[1].id;
const answers = {};                     // then vary the assessment answers
questionsFor(profile).forEach((q, i) => { answers[q.id] = q.options[i % 4].id; });
console.log("#r=" + encodeState(profile, answers));
```

On `vite preview` the results screen logs a failed `/api/lead` post and the memo
stays in its "writing…" state — both expected, the API routes only exist under
`server.js`. Everything else on that screen is local and renders (rule 2).

---

## Deploying

**Production runs on Fly.io since 2026-12-08.** `https://gap-analysis.orcanos.ai`
→ app `orcanos-gap-scanner` (org `personal`, region `fra`, **one** machine,
volume `gap_data` mounted at `/data`, Let's Encrypt certificate managed by Fly).
`FLY.md` is the runbook: first-time setup, data upload, backup/restore, and the
cutover record.

```bash
deploy.bat              # build -> audit -> commit -> push -> fly deploy -> verify live
python verify_deploy.py # the verification step on its own, any time (read-only)
fly deploy              # deploy only: no commit, no push, no verification
```

`deploy.bat` gates on a clean `npm run build` before it touches git, so a broken
build never reaches GitHub. `npm audit` is a **warning**, not a gate — a new
advisory in a dev-only tool must not block an urgent fix — but it should still
be brought back to 0 afterwards. It prompts for a commit message only when there
are uncommitted changes.

A green `fly deploy` proves the machine is healthy, not that the domain serves
the new code, so `verify_deploy.py` checks the **live domain** and exits
non-zero (and `deploy.bat` says so) unless all of these hold:

1. the domain serves the same entry bundle as the local `dist/` (polled up to
   3 minutes while the machine restarts), and it carries `package.json`'s version;
2. `/healthz` is ok and the `server` header is Fly's — so DNS still points at Fly;
3. `/api/report`, `/api/lead`, `/api/enrich`, `/api/admin` answer a GET with
   405 (mounted, no Anthropic call spent) and `/api/challenge` with 200;
4. `/og.png` is a PNG and `http://` redirects to `https://`;
5. **exactly one** machine, started (`fly machines list --json`);
6. the server log's last `[db]` line is `sqlite ready at /data/…`. The
   `/api/challenge` call in step 3 touches the rate limiter, which opens the
   database, so the line is always fresh.

The bundle hash only covers client code. For an `api/*.js`-only change it is
trivially equal, and checks 2, 3, 5 and 6 are the real signal.

If verification fails after a deploy, roll back with `fly releases` and
`fly deploy --image registry.fly.io/orcanos-gap-scanner:<tag>` (see `FLY.md`).

Do not run `vercel --prod`: SQLite cannot live on Vercel's read-only,
per-instance filesystem, so a Vercel deploy goes green and stores no leads. The
Vercel project is unused and can be deleted.

### Things that must stay true on Fly

- **One machine.** `fly.toml` pins `min_machines_running = 1` and
  `auto_stop_machines = "off"`. A second machine is a second database and halves
  every rate limit. Never `fly scale count 2`.
- **The database lives on the volume.** `SQLITE_PATH=/data/gap-scanner.db`. The
  volume survives deploys and restarts; the rest of the container does not.
- **A deploy restarts the one machine**, so there are a few seconds of downtime
  per deploy. A report streaming at that moment is cut off. Deploy at a quiet
  hour.
- **The client IP comes from `Fly-Client-IP`** (unforgeable), not the first
  `X-Forwarded-For` entry.

### Canonical URL

`index.html` still advertises `gapscanner.orcanos.com` as `canonical` and
`og:url`, and **that domain does not resolve**. Until it exists, LinkedIn and
Google are being pointed at a dead host. Repoint `index.html` at
`gap-analysis.orcanos.ai`.

### Environment variables

`.env` is local only. In production every one is a Fly secret
(`fly secrets set NAME=value` — this restarts the machine, no redeploy needed).
`PORT` and `SQLITE_PATH` are plain env in `fly.toml`.

| Var | Without it |
|---|---|
| `ANTHROPIC_API_KEY` | `/api/report` 500s. No written memo, no PDF; the score still renders (rule 2). |
| `ADMIN_PASSWORD` | `#admin` renders but `/api/admin` refuses everything with 503. |
| `SQLITE_PATH` | Defaults to `./data/gap-scanner.db`. If the file cannot be opened: no leads stored, no memo, no PDF, empty admin screen, in-memory rate limits. |
| `LEAD_WEBHOOK_URL` (+ `_TOKEN`) | Optional. The Google Sheet mirror stops; SQLite is unaffected. **Also read locally from `.env`** — a local test lead lands in the real sheet. |
| `HUBSPOT_TOKEN` | Optional. No CRM contact is created. |

Set on Fly today: `ANTHROPIC_API_KEY`, `ADMIN_PASSWORD`, `LEAD_WEBHOOK_URL`,
`LEAD_WEBHOOK_TOKEN`. `SUPABASE_URL` / `SUPABASE_SERVICE_KEY` are read only by
`npm run import:supabase`; remove them from `.env` once Supabase is cancelled.

### What a report costs

**Stop estimating this — the number is measured.** `api/report.js` reads
`final.usage` off the stream and prices it against `PRICE_PER_MTOK`, and the
figure is stored per row in `gap_leads.report_cost_usd`. The `#admin` header
shows total, this-month, today and mean-per-report.

At Claude Opus 5 list price — **$5.00 / MTok in, $25.00 / MTok out**, cache
writes 1.25× input and cache reads 0.1× — a report at ~3,000 in and ~2,400 out
is **≈ $0.075**. So `MAX_REPORTS_PER_DAY = 300` is a worst case near **$22/day**.

To reduce it: drop `effort` to `"low"`, or switch `MODEL` to `claude-sonnet-5`.

> **`PRICE_PER_MTOK` and `MODEL` must move together.** No API returns a dollar
> figure, so the rates are held by hand next to the model id. Swapping the model
> and leaving the table behind gives a cost column that is confidently wrong,
> which is worse than not having one.

---

## Open items

- **Decommission the old stack:** delete the Vercel project (and `vercel.json`),
  cancel Supabase once you no longer want it as a fallback.
- **No automated backup off Fly.** Fly keeps 5 daily volume snapshots; a copy
  outside Fly (`fly ssh sftp get /data/gap-scanner.db`) is manual.

- Nothing emails the report, though the gate copy promises it. Either wire it
  into the webhook destination or soften the copy.
- Benchmarks are placeholders (see rule 5).
- The footer Cookies link is an anchor into the privacy policy because no cookie
  page exists on the marketing site. Repoint it if one ships.
- **`public/og.png` is off-brand.** It is still blue on near-black, and its logo
  is the retired ⚡-in-a-blue-square with "ORCANOS" set as text rather than the
  real wordmark — so the LinkedIn card now contradicts the page it links to.
  Re-render it from the current palette using `OrcanosLogo.jsx`, and remember
  LinkedIn caches hard (see the `og:image` gotcha). Note the headless-Chromium
  script that produced it was never checked in; it needs rewriting.
