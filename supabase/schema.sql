-- ═════════════════════════════════════════════════════════════════════════════
-- RETIRED in v3.1.19. The lead store is now a SQLite file; its schema lives in
-- api/_db.js (LEAD_COLUMNS) and is created automatically. Nothing runs this
-- file. It is kept as the record of the old Supabase table and for
-- scripts/import_supabase.mjs, which reads that table one last time.
-- ═════════════════════════════════════════════════════════════════════════════

-- ─────────────────────────────────────────────────────────────────────────────
-- Lead store for the Orcanos Gap Scanner.
--
-- Run once in the Supabase SQL editor, then set SUPABASE_URL and
-- SUPABASE_SERVICE_KEY in Vercel. Safe to re-run: every statement is guarded.
--
-- Kept in sync with the column list in api/lead.js → toSupabase(). If you add a
-- field there, add it here and to SCHEMA.md in the same change — a column that
-- exists in the code but not the table makes Supabase reject the whole insert,
-- and the lead is lost silently apart from a line in the function log.
-- ─────────────────────────────────────────────────────────────────────────────

create table if not exists public.gap_leads (
  id               bigint generated always as identity primary key,
  created_at       timestamptz not null default now(),
  updated_at       timestamptz not null default now(),

  -- One row per assessment. The scanner posts twice against the same id:
  -- once at the details step ("started") and again at the results screen
  -- ("completed", with the score). api/lead.js upserts on this column, so the
  -- UNIQUE constraint below is required — without it the second post either
  -- errors or silently creates a duplicate row.
  session_id       text not null unique,
  stage            text,                    -- 'started' | 'completed'

  email            text not null,
  name             text,
  company          text,
  role             text,                    -- unused by the current form; kept nullable
  website          text,                    -- prospect's URL, if they supplied one

  -- Output of /api/enrich for that website: the markdown brief shown beside the
  -- form, and how much the model trusted its own reading of the site.
  company_brief    text,
  brief_confidence text,                    -- 'high' | 'medium' | 'low'

  -- Consent, captured by the tick box on the details step. api/lead.js rejects
  -- a post without it, so on any row written by the app `consent` is true; the
  -- column exists to record WHEN it was given and WHICH wording was shown
  -- (src/data/legal.js → CONSENT_VERSION), which is the part that has to
  -- survive a later change to the text.
  consent          boolean not null default false,
  consent_at       timestamptz,
  consent_version  text,

  score            integer,                 -- 0–100 readiness
  band             text,                    -- e.g. 'Significant gaps'
  audit_risk       integer,                 -- 1–10
  annual_cost      integer,                 -- modelled $/year of manual admin

  profile          jsonb,                   -- the 5 profile answers (system is an array)
  answers          jsonb,                   -- { questionId: optionId }
  weakest          jsonb,                   -- 3 weakest domain names
  share_url        text,
  source           text,                    -- document.referrer at capture

  -- Clicked through to book a demo from the results screen. The strongest
  -- buying signal the tool produces, and the reason it lives on the lead rather
  -- than only in the marketing site's analytics: the UTMs say a booking came
  -- from the scanner, this says who clicked even when they never booked.
  demo_clicked     boolean not null default false,
  demo_clicked_at  timestamptz,
  demo_placement   text,                    -- 'quick_wins' | 'footer_cta'

  -- The written memo, as markdown, PATCHed in by api/report.js once the model
  -- has finished streaming it (api/_sink.js). Not written by api/lead.js — the
  -- text does not exist yet at either of its posts.
  --
  -- It is the one artefact here that is NOT regenerable from profile + answers:
  -- a second run of the same answers writes different prose. That is why it is
  -- stored rather than recomputed.
  report           text,

  -- The PDF rendered from that memo, base64, written in the same PATCH.
  --
  -- Base64 in `text` rather than `bytea` on purpose: PostgREST speaks JSON, and
  -- a bytea round-trips as a hex string that is LONGER than base64 and has to be
  -- decoded by hand at both ends. The admin screen wants base64 anyway — that is
  -- what turns into a Blob in the browser.
  --
  -- Roughly 30-55KB a row after encoding. Postgres TOASTs it out of line, so it
  -- costs nothing on a query that does not select it; api/admin.js deliberately
  -- never selects it in the list, only one row at a time (see LIST_COLUMNS).
  report_pdf       text,
  report_pdf_name  text,                    -- suggested download filename
  report_pdf_bytes integer,                 -- size before base64, for the UI

  -- What this report cost to generate, from the usage the Anthropic API
  -- reported for the turn. Computed in api/report.js against the price table
  -- next to MODEL — there is no API that returns a dollar figure, so the rates
  -- are held by hand and must move whenever MODEL does.
  --
  -- NULL means "not known" (an old row, or a stream that produced no usage) and
  -- is deliberately different from 0.00. The admin totals ignore NULLs rather
  -- than counting them as free.
  report_cost_usd     numeric(10,6),
  report_input_tokens  integer,             -- includes cache reads and writes
  report_output_tokens integer
);

-- ── Migration for installs created before the enrichment release ────────────
-- No-ops on a fresh database. Run it if you created gap_leads from an earlier
-- copy of this file, which had none of these columns.
alter table public.gap_leads add column if not exists updated_at       timestamptz not null default now();
alter table public.gap_leads add column if not exists session_id       text;
alter table public.gap_leads add column if not exists stage            text;
alter table public.gap_leads add column if not exists website          text;
alter table public.gap_leads add column if not exists company_brief    text;
alter table public.gap_leads add column if not exists brief_confidence text;

-- v3.1.2 — consent record.
alter table public.gap_leads add column if not exists consent         boolean not null default false;
alter table public.gap_leads add column if not exists consent_at      timestamptz;
alter table public.gap_leads add column if not exists consent_version text;

-- v3.1.10 — demo click tracking.
alter table public.gap_leads add column if not exists demo_clicked    boolean not null default false;
alter table public.gap_leads add column if not exists demo_clicked_at timestamptz;
alter table public.gap_leads add column if not exists demo_placement  text;

-- v3.1.12 — the written memo, stored rather than discarded.
alter table public.gap_leads add column if not exists report           text;

-- v3.1.13 — the rendered PDF, in the database rather than in Drive.
alter table public.gap_leads add column if not exists report_pdf       text;
alter table public.gap_leads add column if not exists report_pdf_name  text;
alter table public.gap_leads add column if not exists report_pdf_bytes integer;

-- v3.1.18 — what each report cost.
alter table public.gap_leads add column if not exists report_cost_usd      numeric(10,6);
alter table public.gap_leads add column if not exists report_input_tokens  integer;
alter table public.gap_leads add column if not exists report_output_tokens integer;

-- Backfill session_id on any pre-existing rows, then enforce the constraint the
-- upsert depends on. Both statements are safe to re-run.
update public.gap_leads
   set session_id = 'legacy_' || id::text
 where session_id is null;

do $$
begin
  alter table public.gap_leads alter column session_id set not null;
exception when others then null;
end $$;

do $$
begin
  alter table public.gap_leads add constraint gap_leads_session_id_key unique (session_id);
exception when duplicate_table then null;
     when duplicate_object then null;
end $$;

-- ── Indexes ─────────────────────────────────────────────────────────────────
create index if not exists gap_leads_created_at_idx on public.gap_leads (created_at desc);
create index if not exists gap_leads_email_idx      on public.gap_leads (email);
create index if not exists gap_leads_score_idx      on public.gap_leads (score);
create index if not exists gap_leads_stage_idx      on public.gap_leads (stage);

-- The admin screen's "has a report" filter. Partial, because the rows without
-- one are exactly the rows this index does not need to describe.
create index if not exists gap_leads_has_pdf_idx
  on public.gap_leads (created_at desc) where report_pdf_name is not null;

-- ── Spend totals for the admin screen ───────────────────────────────────────
-- One round trip for the figures at the top of #admin. An RPC rather than a
-- PostgREST aggregate because it is the whole table every time and the answer
-- is four numbers — summing client-side would mean paging every row back just
-- to add up one column.
--
-- Deliberately unfiltered: this is "what has this tool cost us", not "what do
-- the rows on screen cost". A total that moved when you typed in the search box
-- would not be the number anyone wants.
create or replace function public.gap_report_costs()
returns table (
  reports    bigint,
  total_usd  numeric,
  today_usd  numeric,
  month_usd  numeric
)
language sql
stable
as $$
  select
    count(*) filter (where report_cost_usd is not null),
    coalesce(sum(report_cost_usd), 0),
    coalesce(sum(report_cost_usd) filter (where created_at >= date_trunc('day', now())), 0),
    coalesce(sum(report_cost_usd) filter (where created_at >= date_trunc('month', now())), 0)
  from public.gap_leads;
$$;

-- ── Keep updated_at honest across the started → completed upsert ─────────────
create or replace function public.gap_leads_touch()
returns trigger language plpgsql as $$
begin
  new.updated_at = now();
  return new;
end $$;

drop trigger if exists gap_leads_touch_trg on public.gap_leads;
create trigger gap_leads_touch_trg
  before update on public.gap_leads
  for each row execute function public.gap_leads_touch();

-- ─────────────────────────────────────────────────────────────────────────────
-- Rate limiting  (api/_guard.js → limit())
--
-- Vercel runs several instances of a function, so an in-memory counter is not a
-- ceiling: it is one bucket per warm lambda and scaling defeats it. These rows
-- are the shared counter. One row per key, one fixed window per row, and the
-- whole increment-and-test happens inside gap_rate_hit() so two concurrent
-- requests cannot both read "5 of 6".
--
-- Keys are namespaced by the caller: `report:ip:…`, `report:dom:acme.com`,
-- `report:global:day`, `lead:ip:…`, `enrich:site:…`.
-- ─────────────────────────────────────────────────────────────────────────────
create table if not exists public.gap_rate_limits (
  key          text        primary key,
  window_start timestamptz not null default now(),
  count        integer     not null default 0
);

create index if not exists gap_rate_limits_window_idx
  on public.gap_rate_limits (window_start);

-- Takes [{ "key": "...", "window": <seconds>, "max": <n> }, …], increments each
-- bucket, and returns the FIRST key that went over its ceiling (null = allow).
-- Buckets before the offending one are still incremented; a request that is
-- rejected has therefore consumed the cheaper quotas too, which is the correct
-- direction to fail in.
create or replace function public.gap_rate_hit(p_buckets jsonb)
returns text
language plpgsql
as $$
declare
  b        jsonb;
  v_key    text;
  v_window integer;
  v_max    integer;
  v_count  integer;
begin
  -- Anything but an array is a caller bug, and jsonb_array_elements would raise
  -- on it. Allow the request rather than 500-ing the endpoint over a counter.
  if p_buckets is null or jsonb_typeof(p_buckets) <> 'array' then
    return null;
  end if;

  -- Opportunistic housekeeping, on roughly one call in a hundred. Cheaper than
  -- a cron job for a table that is only ever a few thousand rows.
  if random() < 0.01 then
    delete from public.gap_rate_limits where window_start < now() - interval '2 days';
  end if;

  for b in select value from jsonb_array_elements(p_buckets) loop
    v_key    := b ->> 'key';
    v_window := coalesce((b ->> 'window')::integer, 3600);
    v_max    := coalesce((b ->> 'max')::integer, 10);
    continue when v_key is null or v_key = '' or v_max <= 0;

    insert into public.gap_rate_limits as t (key, window_start, count)
    values (v_key, now(), 1)
    on conflict (key) do update
       set count = case
                     when now() - t.window_start >= make_interval(secs => v_window) then 1
                     else t.count + 1
                   end,
           window_start = case
                     when now() - t.window_start >= make_interval(secs => v_window) then now()
                     else t.window_start
                   end
    returning t.count into v_count;

    if v_count > v_max then
      return v_key;
    end if;
  end loop;

  return null;
end $$;

-- Written only by the serverless functions with the service_role key, which
-- bypasses RLS. Enabled with no policies, exactly like gap_leads.
alter table public.gap_rate_limits enable row level security;

-- ── Row level security ──────────────────────────────────────────────────────
-- RLS on with NO policies: the anon key can do nothing at all. Writes happen
-- exclusively through the serverless function using the service_role key, which
-- bypasses RLS. Never put the service_role key anywhere the browser can see it.
alter table public.gap_leads enable row level security;

-- ── Useful queries ──────────────────────────────────────────────────────────

-- Completion rate: how many people who gave an email finished the assessment.
--   select stage, count(*) from public.gap_leads group by stage;

-- Hottest leads first — low score, imminent audit, real company.
--   select created_at, company, email, score, audit_risk, annual_cost,
--          profile->>'deadline' as deadline, weakest
--     from public.gap_leads
--    where stage = 'completed'
--    order by audit_risk desc, score asc
--    limit 50;

-- Replaces the placeholder numbers in src/data/benchmarks.js with real medians.
-- Wait for ~20 rows per segment before trusting a cell.
--   select profile->>'size'  as size_band,
--          profile->>'stage' as stage,
--          count(*)          as n,
--          percentile_cont(0.5) within group (order by score) as median_score
--     from public.gap_leads
--    where score is not null
--    group by 1, 2
--   having count(*) >= 20
--    order by 1, 2;
