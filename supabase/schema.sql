-- Lead store for the Gap Scanner.
-- Run once in the Supabase SQL editor, then set SUPABASE_URL and
-- SUPABASE_SERVICE_KEY in Vercel.

create table if not exists public.gap_leads (
  id           bigint generated always as identity primary key,
  created_at   timestamptz not null default now(),
  email        text        not null,
  name         text,
  company      text,
  role         text,
  score        integer,
  band         text,
  audit_risk   integer,
  annual_cost  integer,
  profile      jsonb,
  answers      jsonb,
  weakest      jsonb,
  share_url    text,
  source       text
);

create index if not exists gap_leads_created_at_idx on public.gap_leads (created_at desc);
create index if not exists gap_leads_email_idx      on public.gap_leads (email);
create index if not exists gap_leads_score_idx      on public.gap_leads (score);

-- RLS on with NO policies: the anon key can do nothing at all. Writes happen
-- exclusively through the serverless function using the service_role key, which
-- bypasses RLS. Never put the service_role key anywhere the browser can see it.
alter table public.gap_leads enable row level security;

-- Once you have real submissions, this is the query that replaces the
-- placeholder numbers in src/data/benchmarks.js with your actual medians:
--
--   select profile->>'size'  as size_band,
--          profile->>'stage' as stage,
--          count(*)          as n,
--          percentile_cont(0.5) within group (order by score) as median_score
--   from public.gap_leads
--   where score is not null
--   group by 1, 2
--   having count(*) >= 20
--   order by 1, 2;
