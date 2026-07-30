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

  score            integer,                 -- 0–100 readiness
  band             text,                    -- e.g. 'Significant gaps'
  audit_risk       integer,                 -- 1–10
  annual_cost      integer,                 -- modelled $/year of manual admin

  profile          jsonb,                   -- the 5 profile answers (system is an array)
  answers          jsonb,                   -- { questionId: optionId }
  weakest          jsonb,                   -- 3 weakest domain names
  share_url        text,
  source           text                     -- document.referrer at capture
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
