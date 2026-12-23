-- 0002_missions_and_alerts.sql
-- Adds what the four mission screens need:
--   1. alerts: record-only alerts ("would_send"), at most one per item
--   2. runs: a stats column for counts worked out by code
--   3. leads: a "do not contact" date that hides a lead everywhere
--   4. contacts: the link where the person was found
--   5. scores: one proof link per part of the score
--   6. opportunities: an index for the New, Saved and Dismissed tabs
--
-- Run 0001_init.sql first. Safe to run twice. It runs inside one transaction,
-- so if any part fails, nothing is changed. No existing rows are changed or
-- deleted.
--
-- Row Level Security: no new tables, so no new policies. The policies from
-- 0001 work on whole rows (user_id = the signed-in user), so they already
-- cover the new columns.

begin;

-- ---------------------------------------------------------------------------
-- 1. alerts: record-only alerts
-- ---------------------------------------------------------------------------

-- alerts_status_check is the name Postgres gave the unnamed check in 0001.
alter table public.alerts drop constraint if exists alerts_status_check;
alter table public.alerts add constraint alerts_status_check
  check (status in ('sent', 'failed', 'would_send'));

-- A record-only alert has no channel. A real one must still have one.
-- The list of allowed channels (alerts_channel_check in 0001) stays as it is.
alter table public.alerts alter column channel drop not null;
alter table public.alerts drop constraint if exists alerts_channel_required_check;
alter table public.alerts add constraint alerts_channel_required_check
  check (channel is not null or status = 'would_send');

-- One record-only alert per item. The unique rules in 0001 include the
-- channel, and Postgres never treats two empty channels as equal, so they
-- would not stop duplicates here.
create unique index if not exists alerts_one_would_send_per_lead_idx
  on public.alerts (user_id, lead_id)
  where status = 'would_send';
create unique index if not exists alerts_one_would_send_per_opportunity_idx
  on public.alerts (user_id, opportunity_id)
  where status = 'would_send';

-- ---------------------------------------------------------------------------
-- 2. runs: counts worked out by code, not by the model
-- ---------------------------------------------------------------------------

-- For example: how many posts were found, and how many were filtered out and why.
alter table public.runs add column if not exists stats jsonb;

-- ---------------------------------------------------------------------------
-- 3. leads: do not contact
-- ---------------------------------------------------------------------------

-- Set = hidden everywhere. Empty = a normal lead.
alter table public.leads add column if not exists do_not_contact_at timestamptz;

create index if not exists leads_visible_idx
  on public.leads (user_id, created_at desc)
  where do_not_contact_at is null;

-- ---------------------------------------------------------------------------
-- 4. contacts: where the person was found
-- ---------------------------------------------------------------------------

alter table public.contacts add column if not exists source_url text;

-- ---------------------------------------------------------------------------
-- 5. scores: a proof link for each part
-- ---------------------------------------------------------------------------

-- Empty only when that part was skipped. The code that saves scores checks this.
alter table public.scores
  add column if not exists fit_evidence_url text,
  add column if not exists need_evidence_url text,
  add column if not exists can_pay_evidence_url text,
  add column if not exists reachable_evidence_url text;

-- ---------------------------------------------------------------------------
-- 6. opportunities: list by tab, newest first
-- ---------------------------------------------------------------------------

create index if not exists opportunities_user_status_idx
  on public.opportunities (user_id, status, created_at desc);

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------
-- The same table-level grants as 0001, repeated because every migration states
-- them. They cover the new columns and give nobody any new access. (Only
-- profiles has column-level grants, and it is not touched here.)

grant all on table
  public.alerts, public.runs, public.leads, public.contacts, public.scores,
  public.opportunities
  to service_role;

-- Only the server writes these. The user can only read their own rows.
grant select on table public.alerts, public.runs to authenticated;

grant select, insert, update, delete on table
  public.leads, public.contacts, public.scores, public.opportunities
  to authenticated;

commit;
