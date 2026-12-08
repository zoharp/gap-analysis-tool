# Schema

The Gap Scanner is **stateless by design** — score, findings and cost model are
computed in the browser, shared results are encoded in the URL hash, and no
database is required to run the tool. Storage exists for exactly one purpose:
keeping the leads.

Storage is **one SQLite file** — `data/gap-scanner.db` locally,
`/data/gap-scanner.db` on the Fly volume (`SQLITE_PATH`). Supabase was dropped in
v3.1.19.

Source of truth: [`api/_db.js`](api/_db.js). The table definition, the
migration, and every query live in that one module — `LEAD_COLUMNS` is the
column list. This file is the human-readable companion.

> **Adding a column** is one line in `LEAD_COLUMNS` (the next server start adds
> it to an existing file via `ALTER TABLE … ADD COLUMN`), the value in
> `api/lead.js` → `toSqlite()` or the memo patch, and a row in the table below.
> There is no separate schema script to re-run any more, so the "column in the
> code but not the table" failure that used to lose every lead cannot happen.

---

## `gap_leads`

One row per assessment. The app posts **three times** against the same
`session_id`:

1. `stage: "started"` when the details step is submitted — `api/lead.js`, insert.
2. `stage: "completed"` from the results screen with the score attached —
   `api/lead.js` again, `INSERT … ON CONFLICT(session_id) DO UPDATE`.
3. The written memo, once `/api/report` has finished streaming it — an
   **UPDATE** from `api/_sink.js` → `patchLead()`, touching only the report
   columns.

That is why the lead survives an abandoned assessment: the first post has already
landed by the time the questions start.

The third is an UPDATE rather than an upsert on purpose. An upsert would insert a
bare row when no lead exists (a share-link visitor), and that row would violate
`email not null`; an UPDATE that matches nothing is a harmless no-op.

| Column | Type | Notes |
|---|---|---|
| `id` | `INTEGER` autoincrement | Primary key. |
| `created_at` | `TEXT` | ISO-8601 UTC (`2026-12-07T20:04:38.868Z`), set on insert. Plain string comparison orders it correctly. |
| `updated_at` | `TEXT` | Same format; bumped by every upsert and memo update in `_db.js`. |
| `session_id` | `TEXT` **not null unique** | Client-generated (`crypto.randomUUID()`). **The UNIQUE constraint is load-bearing** — the upsert targets it. |
| `stage` | `TEXT` | `started` (details submitted) or `completed` (score attached). |
| `email` | `TEXT` not null | Validated server-side; the only genuinely required field. |
| `name` | `TEXT` | May have been prefilled from the website. |
| `company` | `TEXT` | May have been prefilled from the website. |
| `role` | `TEXT` | Not collected by the current form. Kept nullable for compatibility. |
| `website` | `TEXT` | The URL the prospect supplied, if any. |
| `company_brief` | `TEXT` | Markdown brief produced by `/api/enrich` from that website. |
| `brief_confidence` | `TEXT` | `high` / `medium` / `low` — the model's confidence in its own reading. |
| `consent` | `INTEGER` 0/1, not null, default 0 | Terms + privacy accepted on the details step. `api/lead.js` **rejects a post without it**, so every app-written row is `true`. |
| `consent_at` | `TEXT` (ISO) | When the box was ticked, from the client clock. `created_at` is the server's own record. |
| `consent_version` | `TEXT` | Which wording was shown — `CONSENT_VERSION` in [`src/data/legal.js`](src/data/legal.js). This is the column that matters if the text ever changes. |
| `score` | `INTEGER` | 0–100 readiness. Null until `stage = 'completed'`. |
| `band` | `TEXT` | e.g. `Significant gaps`. |
| `audit_risk` | `INTEGER` | 1–10. |
| `annual_cost` | `INTEGER` | Modelled $/year of manual quality admin. |
| `profile` | `TEXT` (JSON) | The five profile answers. **`system` is an array** (multi-select). |
| `answers` | `TEXT` (JSON) | `{ questionId: optionId }`. |
| `weakest` | `TEXT` (JSON) | The three weakest domain names. |
| `share_url` | `TEXT` | Rebuilds the full result with no DB lookup. |
| `source` | `TEXT` | `document.referrer` at capture — useful for attributing LinkedIn traffic. |
| `demo_clicked` | `INTEGER` 0/1 | Clicked through to book a demo from the results screen. Only ever turns on. |
| `demo_clicked_at` | `TEXT` (ISO) | When they clicked. |
| `demo_placement` | `TEXT` | Which button: `quick_wins` (under the quick wins) or `footer_cta` (foot of the page). Validated against that fixed list server-side. |
| `report` | `TEXT` | The written memo as markdown. **Not written by `api/lead.js`** — it does not exist yet at either of its posts. `api/report.js` writes it after the stream closes, via [`api/_sink.js`](api/_sink.js). The only field here that is not regenerable from `profile` + `answers`. |
| `report_pdf` | `TEXT` | The rendered PDF, **base64**, written in the same update. ~30-55KB a row encoded. See the note below on why it is not a BLOB. |
| `report_pdf_name` | `TEXT` | Suggested download filename. Doubles as the "has a report" flag — it is cheap to select, `report_pdf` is not. |
| `report_pdf_bytes` | `INTEGER` | Size before base64, shown in the admin list. |
| `report_cost_usd` | `REAL` | What the Anthropic call cost, priced in `api/report.js` from the usage the API reported. **NULL means "not known"** (an old row, or a stream with no usage) and is not the same as `0.00` — the totals ignore NULLs rather than counting them free. Six decimals because a report is ~$0.075 and cents would round the signal away. |
| `report_input_tokens` | `INTEGER` | Input tokens, cache reads and cache writes summed. The rate difference between them is already reflected in the cost. |
| `report_output_tokens` | `INTEGER` | Output tokens for the turn. |

JSON and boolean columns are converted on the way out (`hydrate()` in
`_db.js`), so the admin screen receives the same shapes PostgREST used to send:
`weakest` as an array, `consent` / `demo_clicked` as `true`/`false`.

### Why the PDF is base64 in a `TEXT` column

Kept from the Supabase design: the admin screen wants base64 anyway, because
that is what becomes a `Blob`, so storing it encoded means no conversion at
either end. **Never `SELECT *` on this table from a list view** — a 100-row page
carrying the files would be megabytes. `api/admin.js` names its columns
(`LIST_COLUMNS`) and fetches the PDF one row at a time.

Regenerating the PDF on demand was rejected: the file a prospect may have been
sent and the file we hold could then differ after any change to `_pdf.js`.

### Indexes

`created_at desc`, `email`, `stage`.

### Access

There is no network path to the database at all. The file is on the server's
disk (the Fly volume) and the only reader is `api/admin.js`, behind
`ADMIN_PASSWORD`. Back it up with `fly ssh sftp get /data/gap-scanner.db` — see
`FLY.md`.

### Spend totals

`reportCosts()` returns one row of `(reports, total_usd, today_usd, month_usd)`
for the admin header. Day and month boundaries are **UTC**. It takes no filters
on purpose: the totals answer "what has this tool cost us", not "what do the
rows currently on screen cost".

---

## `gap_rate_limits`

The abuse counter behind `limit()` in [`api/_guard.js`](api/_guard.js), in the
same file as the leads.

| Column | Type | Notes |
|---|---|---|
| `key` | `TEXT` primary key | Namespaced by caller: `report:ip:…`, `report:dom:acme.com`, `report:global:day`, `lead:ip:…`, `lead:dom:…`, `enrich:site:…`. |
| `window_start` | `INTEGER` | Start of the current fixed window, unix ms. Reset when the window lapses. |
| `count` | `INTEGER` | Hits so far in this window. |

`rateHit(buckets)` increments every bucket and returns the **first key over its
ceiling** (`null` = allow). It is atomic because `node:sqlite` is synchronous
and there is one server process — which is also why `fly.toml` pins **exactly
one machine**. Rows older than two days are swept on roughly one call in a
hundred.

`limit()` still prefers Redis over REST if `KV_REST_API_URL` /
`UPSTASH_REDIS_REST_URL` is set; otherwise SQLite; in-memory only if the file
cannot be opened.

---

## Moving the old Supabase data

`npm run import:supabase` (reads `SUPABASE_URL` + `SUPABASE_SERVICE_KEY` from
`.env`) copies every `gap_leads` row into the SQLite file, keeping the original
`created_at` / `updated_at`. Safe to re-run — it upserts on `session_id`. Done
on 2026-12-07/08: 13 rows, uploaded to the Fly volume at cutover (see the
cutover record in `FLY.md`). Production writes only to SQLite since then. `supabase/schema.sql` is kept only as the record of
the old table; nothing runs it.

---

## Not stored anywhere

Worth stating explicitly, because it is a design decision and not an omission:

| Data | Where it lives instead |
|---|---|
| In-progress answers | `localStorage`, 7-day expiry (`src/lib/storage.js`) |
| Score, findings, cost model | Recomputed on demand from profile + answers |
| Shared results | Encoded in the URL hash — no server lookup |

The written report **is** now persisted, in `gap_leads.report` — see above. It is
taken from the stream inside `api/report.js`, not posted back by the browser, so
the stored text is what the model wrote rather than what a client later claimed
it wrote.
