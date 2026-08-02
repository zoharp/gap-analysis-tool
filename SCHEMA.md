# Schema

The Gap Scanner is **stateless by design** — score, findings and cost model are
computed in the browser, shared results are encoded in the URL hash, and no
database is required to run the tool. Storage exists for exactly one purpose:
keeping the leads.

Source of truth: [`supabase/schema.sql`](supabase/schema.sql). This file is the
human-readable companion; the two must be updated together.

> **The column list here, in `schema.sql`, and in `api/lead.js` → `toSupabase()`
> must agree.** A column that exists in the code but not the table makes Supabase
> reject the *entire* insert, so the lead is lost with nothing but a
> `[lead] NOT DELIVERED` line in the Vercel function log to show for it. This has
> already happened once.

---

## `public.gap_leads`

One row per assessment. The app posts **twice** against the same `session_id` —
once when the details step is submitted, and again from the results screen with
the score attached — and `api/lead.js` upserts on `on_conflict=session_id`, so
the two posts collapse into a single row.

That is why the lead survives an abandoned assessment: the first post has already
landed by the time the questions start.

| Column | Type | Notes |
|---|---|---|
| `id` | `bigint` identity | Primary key. |
| `created_at` | `timestamptz` | Defaults to `now()`. |
| `updated_at` | `timestamptz` | Maintained by the `gap_leads_touch_trg` trigger. |
| `session_id` | `text` **not null unique** | Client-generated (`crypto.randomUUID()`). **The UNIQUE constraint is load-bearing** — the upsert targets it. |
| `stage` | `text` | `started` (details submitted) or `completed` (score attached). |
| `email` | `text` not null | Validated server-side; the only genuinely required field. |
| `name` | `text` | May have been prefilled from the website. |
| `company` | `text` | May have been prefilled from the website. |
| `role` | `text` | Not collected by the current form. Kept nullable for compatibility. |
| `website` | `text` | The URL the prospect supplied, if any. |
| `company_brief` | `text` | Markdown brief produced by `/api/enrich` from that website. |
| `brief_confidence` | `text` | `high` / `medium` / `low` — the model's confidence in its own reading. |
| `consent` | `boolean` not null, default `false` | Terms + privacy accepted on the details step. `api/lead.js` **rejects a post without it**, so every app-written row is `true`. |
| `consent_at` | `timestamptz` | When the box was ticked, from the client clock. `created_at` is the server's own record. |
| `consent_version` | `text` | Which wording was shown — `CONSENT_VERSION` in [`src/data/legal.js`](src/data/legal.js). This is the column that matters if the text ever changes. |
| `score` | `integer` | 0–100 readiness. Null until `stage = 'completed'`. |
| `band` | `text` | e.g. `Significant gaps`. |
| `audit_risk` | `integer` | 1–10. |
| `annual_cost` | `integer` | Modelled $/year of manual quality admin. |
| `profile` | `jsonb` | The five profile answers. **`system` is an array** (multi-select). |
| `answers` | `jsonb` | `{ questionId: optionId }`. |
| `weakest` | `jsonb` | The three weakest domain names. |
| `share_url` | `text` | Rebuilds the full result with no DB lookup. |
| `source` | `text` | `document.referrer` at capture — useful for attributing LinkedIn traffic. |
| `demo_clicked` | `boolean` | Clicked through to book a demo from the results screen. Only ever turns on. |
| `demo_clicked_at` | `timestamptz` | When they clicked. |
| `demo_placement` | `text` | Which button: `quick_wins` (under the quick wins) or `footer_cta` (foot of the page). Validated against that fixed list server-side. |

### Indexes

`created_at desc`, `email`, `score`, `stage`.

### Row level security

RLS is **enabled with no policies**, so the anon key can do nothing at all.
All writes go through the serverless function using the `service_role` key, which
bypasses RLS.

> `SUPABASE_SERVICE_KEY` must never be exposed to the browser, and must never be
> given a `VITE_` prefix — Vite inlines those into the public bundle.

### Trigger / function

`public.gap_leads_touch()` + `gap_leads_touch_trg` — sets `updated_at = now()`
on update, so you can tell when an assessment was finished versus started.

---

## `public.gap_rate_limits`

The shared abuse counter behind `limit()` in [`api/_guard.js`](api/_guard.js).
It exists because Vercel runs **several instances** of each function, so the
in-memory maps this replaced were one bucket per warm lambda — scaling alone
defeated them.

| Column | Type | Notes |
|---|---|---|
| `key` | `text` primary key | Namespaced by caller: `report:ip:…`, `report:dom:acme.com`, `report:global:day`, `lead:ip:…`, `lead:dom:…`, `enrich:site:…`. |
| `window_start` | `timestamptz` | Start of the current fixed window. Reset when the window lapses. |
| `count` | `integer` | Hits so far in this window. |

`public.gap_rate_hit(p_buckets jsonb) returns text` takes
`[{ "key": …, "window": <seconds>, "max": <n> }, …]`, increments every bucket and
returns the **first key over its ceiling** (`null` means allow). The
increment-and-test is one statement per bucket inside the function, so two
concurrent requests cannot both read "5 of 6". Rows older than two days are
swept on roughly one call in a hundred, which is cheaper than a cron job.

RLS is enabled with no policies, same as `gap_leads`.

**This table is only one of three possible backends.** `limit()` prefers Redis
over REST (Upstash / Vercel KV) if `KV_REST_API_URL` or
`UPSTASH_REDIS_REST_URL` is set, falls back to this table if Supabase is
configured, and to an in-memory map otherwise — which is what runs today, since
this project has no store configured at all. The memory path is per instance, so
the ceilings are weak and the global daily buckets do not bound the Anthropic
bill; put a spend limit on the API key for that. Cold starts log
`[guard] no shared rate-limit store configured` when it happens.

Ceilings are env-tunable without a deploy: `MAX_REPORTS_PER_IP_HOUR`,
`MAX_REPORTS_PER_DOMAIN_DAY`, `MAX_REPORTS_PER_DAY`, `MAX_LEADS_PER_IP_HOUR`,
`MAX_LEADS_PER_DOMAIN_DAY`, `MAX_ENRICH_PER_IP_HOUR`, `MAX_ENRICH_PER_SITE_DAY`,
`MAX_ENRICH_PER_DAY`.

---

## Migrating an existing install

`schema.sql` is safe to re-run. It contains an `alter table ... add column if not
exists` block plus a `session_id` backfill and constraint guard, so a table
created from the pre-enrichment version of the file upgrades in place. The five
columns added in v3.0.0 were `session_id`, `stage`, `website`, `company_brief`,
`brief_confidence` (plus `updated_at`).

v3.1.2 adds `consent`, `consent_at`, `consent_version` to `gap_leads` and the
new `gap_rate_limits` table with its `gap_rate_hit()` function. **Re-run
`schema.sql` before deploying it** — `api/lead.js` writes the three consent
columns on every post, and Supabase rejects the whole insert on an unknown
column, so an un-migrated table loses every lead.

---

## Not stored anywhere

Worth stating explicitly, because it is a design decision and not an omission:

| Data | Where it lives instead |
|---|---|
| In-progress answers | `localStorage`, 7-day expiry (`src/lib/storage.js`) |
| Score, findings, cost model | Recomputed on demand from profile + answers |
| Shared results | Encoded in the URL hash — no server lookup |
| The written report | Streamed once, never persisted |

If you later want reports retained, add a `report_markdown text` column and post
it from the results screen — but note the report is regenerable from
`profile` + `answers` alone, which is cheaper than storing it.
