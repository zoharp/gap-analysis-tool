# Orcanos Gap Scanner — Claude Code Instructions

Public-facing lead-generation tool. A prospect answers 11 click-only questions
and gets a scored compliance-readiness assessment; the AI-written auditor memo is
gated behind an email address, which is the lead.

**This is a marketing asset on a public URL.** Two consequences shape every
decision here: anything wrong or ugly is seen by prospects before it is seen by
us, and every extra field costs completions. Bias toward fewer questions and more
credibility, always.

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
   only* (`{product: "samd"}`, `{capa: "excel"}`), validates every id against the
   question bank, drops unknowns, then re-derives the score server-side with the
   same scoring module and builds the prompt itself. Do not add a free-text field
   that flows into the prompt. If a feature seems to need one, it needs a fixed
   option list instead.

4. **One AI call per session, after the gate.** v1 fired Claude on nearly every
   answer. Do not reintroduce per-answer generation. Pain statements are
   pre-written per option in `src/data/questions.js`.

5. **Do not present the benchmark numbers as data.** `src/data/benchmarks.js`
   holds *placeholder estimates*. The UI says "typical range we see", which is a
   defensible qualitative claim. Never relabel it as survey, study, or industry
   data without real numbers behind it. The replacement query is at the bottom of
   `supabase/schema.sql`.

6. **Keep the disclaimer.** The footer and results page state this is a
   self-reported maturity indicator, not a regulatory audit, certification, or
   legal advice. That language is what makes the confident findings defensible —
   do not soften or remove it.

7. **`run_dev.bat` must stay pure ASCII with CRLF and no BOM.** Box-drawing
   characters, arrows and smart quotes get mangled by the console codepage and
   silently corrupt the parser (this already happened once — symptom was
   `'n' is not recognized` errors and `!retry_count!` printing literally).

8. **No permission-asking on routine work.** Local, reversible changes — edits,
   fixes, refactors, running tests and builds — just do them and report. Deploys
   (`vercel --prod`), pushes and anything destructive still stop and ask.

---

## Running it

```bash
run_dev.bat          # kills old server, starts vercel dev on :3000, opens browser
```

`vercel dev` serves the Vite UI **and** the `/api` routes together on port 3000.
`npm run dev` is Vite-only on :5173 — the UI and scoring work, but `/api/report`
and `/api/lead` 404, so there is no written report. Only use it for pure CSS work.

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
| Model, effort, token cap, rate limit | `api/report.js` |
| Where leads go | `api/lead.js` |
| Landing copy | `src/screens/Landing.jsx` |
| Results layout, demo URL | `src/screens/Results.jsx` |
| All styling | `src/styles.css` (real CSS, not inline styles) |
| Palette / theme | the `:root` token block at the top of `src/styles.css` |
| Orcanos wordmark | `src/components/OrcanosLogo.jsx` (inline SVG) |
| Legal footer + its links | `src/components/SiteFooter.jsx` |

`legacy/` holds the v1 single-file app and its docs, for reference only. Nothing
imports it.

### The palette

Brand purple `#652AA5` with the wordmark's orange `#E99640` as the one warm
accent. Everything is driven from the `:root` tokens — retone `--bg`/`--surface`
and the accent tints follow, because every wash and glow is mixed from
`rgba(var(--accent-rgb), …)` rather than a hardcoded hex. `src/lib/tokens.js`
reads the same custom properties at runtime for the SVG score ring and domain
bars, so there is no second copy of the scale to keep in sync.

Two things are deliberately not tokenised: the `theme-color` meta and the
favicon data-URI in `index.html`, which cannot reference CSS variables. Update
them by hand when `--bg` moves.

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
  options: [
    { id: "none", label: "We do not hold one", score: 0,
      pain: "ISO 13485 §5.6 is not met and there is no record of oversight." },
    // ... scores 0-4, one pain line each, worst first
  ],
}
```

Then add a matching `REMEDIATION[id]` string — a concrete, zero-budget action one
person could finish in a week. It is shown verbatim as a quick win, so write it
as advice, not as a restatement of the gap.

Question ids are part of share-link URLs. **Renaming an id breaks every link
already in the wild.** Add new ids; do not rename existing ones.

Three levers tune how harsh the tool is: `weight` (per question), `BANDS`
(`benchmarks.js`), and `effortModel` (`scoring.js`).

---

## Gotchas already hit

- **React 19 ref callbacks must not return a value.** `ref={el => (map[id] = el)}`
  returns the assignment and React 19 treats it as a cleanup function. Use a
  block body: `ref={el => { map[id] = el; }}`.
- **`@vercel/og` imports WASM at module load** and only resolves inside Vercel's
  edge runtime — it cannot be tested locally, and a cold-start failure means no
  LinkedIn card at all. That is why the social card is a static
  `public/og.png`, rendered by a headless-Chromium script rather than at request
  time. Do not swap it back for a dynamic endpoint.
- **`og:image` must be an absolute URL on the production domain.** Relative paths
  and preview-deployment URLs do not render a card. LinkedIn caches hard — after
  changing the image, run the LinkedIn Post Inspector to force a re-crawl.
- **Adding a lead destination must never block the user's report.** All
  destinations in `api/lead.js` run through `Promise.allSettled`, and a total
  failure still returns 200 and logs the lead. Keep that property.
- **The rate limit is per warm instance.** The in-memory limiter in
  `api/report.js` is friction, not a quota — Vercel runs multiple instances. Move
  the counter to Supabase or Upstash if abuse becomes real.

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

---

## Deploying

```bash
deploy.bat           # build -> commit -> push -> vercel --prod -> verify live
vercel --prod        # deploy only, no commit and no verification
```

`deploy.bat` gates on a clean `npm run build` before it touches git, so a broken
build never reaches GitHub. After deploying it runs `verify_deploy.py`, which
compares the Vite entry-bundle hash production serves against the one just built
— a green `vercel --prod` is not proof the domain serves the new code. It also
checks `/api/report`, `/api/lead` and `/api/enrich` answer 405 to a GET (proving
the functions exist without spending an Anthropic call) and that `/og.png` is a
200 PNG. Non-zero exit means the deploy did not land; the batch file says so
instead of reporting success.

The verifier targets `gapscanner.orcanos.com` when it resolves and falls back to
the latest ready production URL from `vercel ls`. The custom domain is **not
wired up yet**, so today it verifies the `*.vercel.app` URL. Pass
`--url <base>` to check a specific deployment.

Note the entry-bundle hash only covers client code. A change confined to
`api/*.js` produces an identical hash, so there the `vercel --prod` exit code is
the real signal.

`ANTHROPIC_API_KEY` must be set in Vercel → Settings → Environment Variables
(`.env` is local only and is never uploaded). Lead destinations are optional env
vars; with none set, leads only appear in the function log as
`[lead] NOT DELIVERED TO ANY DESTINATION`.

Cost is roughly **$0.09 per report** on `claude-opus-5` at `effort: "medium"`.
To reduce it, drop effort to `"low"` or switch the model to `claude-sonnet-5` in
`api/report.js`.

---

## Open items

- Nothing emails the report, though the gate copy promises it. Either wire it
  into the webhook destination or soften the copy.
- `DEMO_URL` in `src/screens/Results.jsx` points at the generic Orcanos demo
  page. Should carry UTM parameters for attribution.
- Benchmarks are placeholders (see rule 5).
