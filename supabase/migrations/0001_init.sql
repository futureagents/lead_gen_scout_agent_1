-- 0001_init.sql
-- Creates the whole Scout database: 15 tables, their Row Level Security
-- policies, grants, indexes, the sign-up trigger that creates a profile,
-- and the claim_jobs() function for the work queue.
--
-- NOT safe to run twice. It runs inside one transaction, so if any part
-- fails, nothing is created and it can be run again after the fix.
--
-- Not in this file (later migrations): the cron job and its Vault secrets,
-- the Reddit age anchor table, and the Telegram one-time link code.

begin;

-- ---------------------------------------------------------------------------
-- Shared trigger functions
-- ---------------------------------------------------------------------------

create function public.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 1. profiles: one row per user, created by a trigger at sign-up
-- ---------------------------------------------------------------------------

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  services text not null default '',
  target_niches text[] not null default '{}',
  target_countries text[] not null default '{}',
  demand_keywords text[] not null default '{}',
  booking_link text,
  min_budget_usd numeric(12, 2) not null default 0 check (min_budget_usd >= 0),
  pagespeed_enabled boolean not null default false,
  alert_threshold integer not null default 70 check (alert_threshold between 0 and 100),
  daily_alert_cap integer not null default 10 check (daily_alert_cap >= 0),
  daily_cost_cap_usd numeric(10, 2) not null default 2.00 check (daily_cost_cap_usd >= 0),
  email_alerts_on boolean not null default true,
  telegram_chat_id text,
  whatsapp_number text check (whatsapp_number ~ '^\+[1-9][0-9]{6,14}$'),
  whatsapp_consent_at timestamptz,
  display_currency text not null default 'USD'
    check (display_currency in ('USD', 'INR', 'EUR', 'GBP', 'AUD', 'CAD', 'AED', 'SGD')),
  demand_watch_interval_minutes integer not null default 60
    check (demand_watch_interval_minutes in (15, 30, 60)),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (user_id)
  values (new.id)
  on conflict (user_id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- Users who signed up before this migration also get a profile.
insert into public.profiles (user_id)
select id from auth.users
on conflict (user_id) do nothing;

-- ---------------------------------------------------------------------------
-- 2. leads: businesses
-- ---------------------------------------------------------------------------

create table public.leads (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  name text not null,
  website text not null,
  domain text not null check (domain <> '' and domain = lower(domain)),
  country text not null check (country ~ '^[A-Z]{2}$'),
  city text,
  niche text,
  source text not null check (source in ('google_maps', 'firecrawl_search', 'list_page')),
  source_url text,
  phones text[] not null default '{}',
  emails text[] not null default '{}',
  linkedin_url text,
  instagram_url text,
  founder_name text,
  founder_linkedin_url text,
  notes text,
  directory_code text,
  status text not null default 'new' check (status in ('new', 'enriched', 'scored')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, domain),
  unique (id, user_id)
);

create index leads_user_status_idx on public.leads (user_id, status, created_at desc);
create index leads_phones_idx on public.leads using gin (phones);
create index leads_linkedin_idx on public.leads (user_id, linkedin_url) where linkedin_url is not null;
create index leads_directory_code_idx on public.leads (user_id, directory_code) where directory_code is not null;

-- ---------------------------------------------------------------------------
-- 3. jobs: the work queue (server writes, user reads)
-- ---------------------------------------------------------------------------

create table public.jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('demand_watch', 'prospect', 'enrich', 'assess')),
  payload jsonb not null default '{}',
  lead_id uuid,
  status text not null default 'queued' check (status in ('queued', 'running', 'done', 'failed')),
  run_after timestamptz not null default now(),
  attempts integer not null default 0,
  max_attempts integer not null default 3,
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade
);

create index jobs_pick_idx on public.jobs (status, run_after);
create index jobs_user_idx on public.jobs (user_id, created_at desc);
-- A lead cannot have two open jobs of the same kind.
create unique index jobs_one_open_per_lead_idx on public.jobs (user_id, kind, lead_id)
  where lead_id is not null and status in ('queued', 'running');

-- ---------------------------------------------------------------------------
-- 4. runs: one row per mission run (server writes, user reads)
-- ---------------------------------------------------------------------------

create table public.runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  mission text not null check (mission in ('demand_watch', 'prospect', 'enrich', 'assess', 'health')),
  triggered_by text not null check (triggered_by in ('schedule', 'queue', 'button')),
  status text not null default 'running'
    check (status in ('running', 'done', 'failed', 'step_limit', 'cost_cap')),
  job_id uuid,
  lead_id uuid,
  model text,
  input jsonb,
  output jsonb,
  step_count integer not null default 0,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  error text,
  started_at timestamptz not null default now(),
  finished_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (id, user_id),
  foreign key (job_id, user_id) references public.jobs (id, user_id) on delete set null (job_id),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete set null (lead_id)
);

create index runs_user_started_idx on public.runs (user_id, started_at desc);
create index runs_lead_idx on public.runs (lead_id) where lead_id is not null;

-- ---------------------------------------------------------------------------
-- 5. run_steps: one row per agent step (server writes, user reads)
-- ---------------------------------------------------------------------------

create table public.run_steps (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  run_id uuid not null,
  step_no integer not null,
  tool_name text,
  tool_input jsonb,
  tool_result jsonb,
  status text not null default 'ok' check (status in ('ok', 'refused', 'error')),
  error text,
  input_tokens integer not null default 0,
  output_tokens integer not null default 0,
  cost_usd numeric(12, 6) not null default 0,
  duration_ms integer,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (run_id, step_no),
  foreign key (run_id, user_id) references public.runs (id, user_id) on delete cascade
);

create index run_steps_user_idx on public.run_steps (user_id);

-- ---------------------------------------------------------------------------
-- 6. opportunities: Freelancer projects and Reddit posts
-- ---------------------------------------------------------------------------

create table public.opportunities (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null check (source in ('freelancer', 'reddit')),
  external_id text not null,
  url text not null,
  title text not null,
  description text,
  project_type text check (project_type in ('fixed', 'hourly')),
  budget_min_amount numeric(14, 2),
  budget_max_amount numeric(14, 2),
  budget_currency text,
  budget_min_usd_equivalent numeric(14, 2),
  budget_max_usd_equivalent numeric(14, 2),
  bid_count integer,
  posted_at timestamptz,
  posted_at_estimated boolean not null default false,
  verdict text not null check (verdict in ('match', 'not_a_buyer', 'off_topic')),
  fit_score integer not null default 0 check (fit_score between 0 and 40),
  budget_score integer not null default 0 check (budget_score between 0 and 20),
  freshness_score integer not null default 0 check (freshness_score between 0 and 15),
  competition_score integer not null default 0 check (competition_score between 0 and 15),
  clarity_score integer not null default 0 check (clarity_score between 0 and 10),
  score_total integer not null default 0 check (score_total between 0 and 100),
  why_it_fits text,
  suggested_opening text,
  red_flags text[] not null default '{}',
  status text not null default 'new' check (status in ('new', 'saved', 'dismissed')),
  run_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, external_id),
  unique (id, user_id),
  foreign key (run_id, user_id) references public.runs (id, user_id) on delete set null (run_id)
);

create index opportunities_list_idx on public.opportunities (user_id, verdict, score_total desc);

-- ---------------------------------------------------------------------------
-- 7. contacts: people at a lead
-- ---------------------------------------------------------------------------

create table public.contacts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid not null,
  full_name text,
  role text,
  email text check (email = lower(email)),
  phone text,
  linkedin_url text,
  source text not null check (source in ('website', 'hunter')),
  hunter_score integer check (hunter_score between 0 and 100),
  verify_status text check (
    verify_status in ('valid', 'invalid', 'catch-all', 'unknown', 'spamtrap', 'abuse', 'do_not_mail')
  ),
  verify_sub_status text,
  verified_at timestamptz,
  -- Only a ZeroBounce "valid" email is usable.
  is_usable boolean generated always as (coalesce(verify_status = 'valid', false)) stored,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (lead_id, email),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade
);

create index contacts_user_idx on public.contacts (user_id);

-- ---------------------------------------------------------------------------
-- 8. signals: signs a lead needs automation, each with a proof link
-- ---------------------------------------------------------------------------

create table public.signals (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid not null,
  run_id uuid,
  kind text not null,
  detail text not null,
  evidence_url text not null check (btrim(evidence_url) <> ''),
  seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade,
  foreign key (run_id, user_id) references public.runs (id, user_id) on delete set null (run_id)
);

create index signals_lead_seen_idx on public.signals (lead_id, seen_at desc);
create index signals_user_idx on public.signals (user_id);

-- ---------------------------------------------------------------------------
-- 9. scores: the 4-check score, one per lead
-- ---------------------------------------------------------------------------

create table public.scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid not null unique,
  run_id uuid,
  fit integer not null check (fit between 0 and 25),
  need integer not null check (need between 0 and 25),
  can_pay integer not null check (can_pay between 0 and 25),
  reachable integer not null check (reachable between 0 and 25),
  fit_reason text not null,
  need_reason text not null,
  can_pay_reason text not null,
  reachable_reason text not null,
  total integer generated always as (fit + need + can_pay + reachable) stored,
  -- The band limits (Hot 70+, Warm 40-69, Cold under 40) live in code.
  band text not null check (band in ('hot', 'warm', 'cold')),
  evidence_urls text[] not null check (cardinality(evidence_urls) >= 1),
  needs_review boolean not null default false,
  next_best_step text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade,
  foreign key (run_id, user_id) references public.runs (id, user_id) on delete set null (run_id)
);

create index scores_user_total_idx on public.scores (user_id, total desc);

-- ---------------------------------------------------------------------------
-- 10. drafts: message drafts (not used in version 1)
-- ---------------------------------------------------------------------------

create table public.drafts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid,
  opportunity_id uuid,
  channel text not null,
  subject text,
  body text not null,
  status text not null default 'draft' check (status in ('draft', 'used', 'discarded')),
  run_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(lead_id, opportunity_id) = 1),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade,
  foreign key (opportunity_id, user_id) references public.opportunities (id, user_id) on delete cascade,
  foreign key (run_id, user_id) references public.runs (id, user_id) on delete set null (run_id)
);

create index drafts_user_idx on public.drafts (user_id, created_at desc);

-- ---------------------------------------------------------------------------
-- 11. feedback: thumbs up and thumbs down, one vote per item
-- ---------------------------------------------------------------------------

create table public.feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid,
  opportunity_id uuid,
  vote smallint not null check (vote in (1, -1)),
  source text not null default 'app' check (source in ('app', 'telegram')),
  note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(lead_id, opportunity_id) = 1),
  unique (user_id, lead_id),
  unique (user_id, opportunity_id),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade,
  foreign key (opportunity_id, user_id) references public.opportunities (id, user_id) on delete cascade
);

create index feedback_recent_idx on public.feedback (user_id, updated_at desc);

-- ---------------------------------------------------------------------------
-- 12. alerts: what was sent to the user (server writes, user reads)
-- ---------------------------------------------------------------------------

create table public.alerts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  lead_id uuid,
  opportunity_id uuid,
  channel text not null check (channel in ('email', 'telegram', 'whatsapp')),
  status text not null check (status in ('sent', 'failed')),
  score integer,
  reason text,
  provider_message_id text,
  error text,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (num_nonnulls(lead_id, opportunity_id) = 1),
  -- One alert per item per channel: the same item never alerts twice.
  unique (user_id, lead_id, channel),
  unique (user_id, opportunity_id, channel),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete cascade,
  foreign key (opportunity_id, user_id) references public.opportunities (id, user_id) on delete cascade
);

create index alerts_user_sent_idx on public.alerts (user_id, sent_at desc);

-- ---------------------------------------------------------------------------
-- 13. do_not_contact
-- ---------------------------------------------------------------------------

create table public.do_not_contact (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('email', 'phone', 'domain')),
  value text not null check (value <> '' and value = lower(value)),
  reason text not null default 'user'
    check (reason in ('user', 'invalid', 'spamtrap', 'abuse', 'do_not_mail')),
  lead_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, kind, value),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete set null (lead_id)
);

-- ---------------------------------------------------------------------------
-- 14. seen_items: what Scout has already looked at (server writes, user reads)
-- ---------------------------------------------------------------------------

create table public.seen_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  source text not null,
  external_id text not null,
  url text,
  first_seen_at timestamptz not null default now(),
  last_seen_at timestamptz not null default now(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, source, external_id)
);

-- ---------------------------------------------------------------------------
-- 15. review_items: outputs that failed checks, and failed jobs
-- ---------------------------------------------------------------------------

create table public.review_items (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users (id) on delete cascade,
  kind text not null check (kind in ('invalid_output', 'failed_job', 'needs_review')),
  mission text,
  run_id uuid,
  job_id uuid,
  lead_id uuid,
  opportunity_id uuid,
  reason text not null,
  payload jsonb,
  status text not null default 'open' check (status in ('open', 'resolved', 'dismissed')),
  resolved_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (run_id, user_id) references public.runs (id, user_id) on delete set null (run_id),
  foreign key (job_id, user_id) references public.jobs (id, user_id) on delete set null (job_id),
  foreign key (lead_id, user_id) references public.leads (id, user_id) on delete set null (lead_id),
  foreign key (opportunity_id, user_id) references public.opportunities (id, user_id)
    on delete set null (opportunity_id)
);

create index review_items_user_status_idx on public.review_items (user_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- Work queue: claim the next jobs under a lock
-- ---------------------------------------------------------------------------
-- 1. Jobs still locked after 10 minutes with no tries left are marked failed
--    and put on the Review list.
-- 2. The next due jobs are locked and returned. Jobs still locked after
--    10 minutes with tries left count as due again. "skip locked" means two
--    calls at the same moment never take the same job.

create function public.claim_jobs(p_limit integer default 10)
returns setof public.jobs
language sql
set search_path = ''
as $$
  with timed_out as (
    update public.jobs j
    set status = 'failed',
        locked_at = null,
        last_error = coalesce(j.last_error, 'Timed out and no tries left')
    where j.status = 'running'
      and j.locked_at < now() - interval '10 minutes'
      and j.attempts >= j.max_attempts
    returning j.*
  )
  insert into public.review_items (user_id, kind, mission, job_id, lead_id, reason, payload)
  select t.user_id, 'failed_job', t.kind, t.id, t.lead_id, t.last_error, t.payload
  from timed_out t;

  update public.jobs j
  set status = 'running',
      locked_at = now(),
      attempts = j.attempts + 1
  where j.id in (
    select c.id
    from public.jobs c
    where c.run_after <= now()
      and c.attempts < c.max_attempts
      and (
        c.status = 'queued'
        or (c.status = 'running' and c.locked_at < now() - interval '10 minutes')
      )
    order by c.run_after, c.created_at
    limit greatest(p_limit, 0)
    for update skip locked
  )
  returning j.*;
$$;

-- Only the server may call the functions.
revoke all on function public.claim_jobs(integer) from public, anon, authenticated;
grant execute on function public.claim_jobs(integer) to service_role;
revoke all on function public.handle_new_user() from public, anon, authenticated;
revoke all on function public.set_updated_at() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- updated_at triggers, Row Level Security, policies and grants
-- ---------------------------------------------------------------------------

do $$
declare
  t text;
  all_tables text[] := array[
    'profiles', 'leads', 'jobs', 'runs', 'run_steps', 'opportunities', 'contacts',
    'signals', 'scores', 'drafts', 'feedback', 'alerts', 'do_not_contact',
    'seen_items', 'review_items'
  ];
  -- The user can read, add, change and delete their own rows.
  own_rows_tables text[] := array[
    'leads', 'opportunities', 'contacts', 'signals', 'scores', 'drafts', 'feedback',
    'do_not_contact', 'review_items'
  ];
  -- The user can only read their own rows. Only the server writes.
  read_only_tables text[] := array['runs', 'run_steps', 'jobs', 'alerts', 'seen_items'];
begin
  foreach t in array all_tables loop
    execute format(
      'create trigger set_updated_at before update on public.%I
         for each row execute function public.set_updated_at()', t);
    execute format('alter table public.%I enable row level security', t);
    -- Start from nothing, then grant exactly what is needed.
    execute format('revoke all on table public.%I from public, anon, authenticated', t);
    execute format('grant all on table public.%I to service_role', t);
  end loop;

  foreach t in array own_rows_tables loop
    execute format('grant select, insert, update, delete on table public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for all to authenticated
         using ((select auth.uid()) = user_id)
         with check ((select auth.uid()) = user_id)', t || '_own_rows', t);
  end loop;

  foreach t in array read_only_tables loop
    execute format('grant select on table public.%I to authenticated', t);
    execute format(
      'create policy %I on public.%I for select to authenticated
         using ((select auth.uid()) = user_id)', t || '_read_own', t);
  end loop;
end;
$$;

-- profiles: the user reads and changes their own row. No insert (the sign-up
-- trigger does it) and no delete (the row goes with the account).
-- telegram_chat_id is left out of the update grant: only the server sets it.
grant select on table public.profiles to authenticated;
grant update (
  services, target_niches, target_countries, demand_keywords, booking_link,
  min_budget_usd, pagespeed_enabled, alert_threshold, daily_alert_cap,
  daily_cost_cap_usd, email_alerts_on, whatsapp_number, whatsapp_consent_at,
  display_currency, demand_watch_interval_minutes
) on table public.profiles to authenticated;

create policy profiles_read_own on public.profiles
  for select to authenticated
  using ((select auth.uid()) = user_id);

create policy profiles_update_own on public.profiles
  for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

commit;
