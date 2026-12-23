-- rls_check.sql
-- A read-only check of the Scout database security. It changes nothing and
-- is safe to run as often as you like.
--
-- It returns one table with three parts:
--   1. Tables without Row Level Security (there should be none)
--   2. Every security rule (policy)
--   3. The trigger that creates a profile at sign-up
--
-- Any row whose result is PROBLEM needs fixing.

with public_tables as (
  select c.relname as table_name, c.relrowsecurity as rls_on
  from pg_class c
  join pg_namespace n on n.oid = c.relnamespace
  where n.nspname = 'public'
    and c.relkind in ('r', 'p')
),

part_1 as (
  select
    1 as part,
    '1. Tables without Row Level Security' as check_name,
    table_name::text as item,
    'PROBLEM' as result,
    'Row Level Security is off' as detail
  from public_tables
  where not rls_on

  union all

  select
    1,
    '1. Tables without Row Level Security',
    '(none)',
    'OK',
    (select count(*) from public_tables)::text || ' tables, all with Row Level Security on'
  where not exists (select 1 from public_tables where not rls_on)
),

part_2 as (
  select
    2 as part,
    '2. Security rules' as check_name,
    p.tablename || ' / ' || p.policyname as item,
    p.cmd || ' for ' || array_to_string(p.roles, ', ') as result,
    'using: ' || coalesce(p.qual, '-') || '  |  check: ' || coalesce(p.with_check, '-') as detail
  from pg_policies p
  where p.schemaname = 'public'
),

profile_trigger as (
  select t.tgenabled, pg_get_triggerdef(t.oid) as definition
  from pg_trigger t
  where t.tgrelid = 'auth.users'::regclass
    and t.tgname = 'on_auth_user_created'
    and not t.tgisinternal
),

part_3 as (
  select
    3 as part,
    '3. Profile trigger' as check_name,
    'on_auth_user_created' as item,
    case when tgenabled = 'D' then 'PROBLEM' else 'OK' end as result,
    case when tgenabled = 'D' then 'The trigger exists but is switched off. ' else '' end
      || definition as detail
  from profile_trigger

  union all

  select
    3,
    '3. Profile trigger',
    'on_auth_user_created',
    'PROBLEM',
    'The trigger is missing on auth.users'
  where not exists (select 1 from profile_trigger)
)

select check_name, item, result, detail
from (
  select * from part_1
  union all
  select * from part_2
  union all
  select * from part_3
) all_parts
order by part, item;
