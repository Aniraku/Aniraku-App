-- Housekeeping: unverified accounts are dead weight — they cannot start a
-- session (the app and server both require email_confirmed_at) and only hold
-- a profiles + auth.identities row.
--
-- purge_unverified_users() deletes auth.users rows that never confirmed their
-- email. Every app table has ON DELETE CASCADE to auth.users, so profiles,
-- bookmarks, history, comments, ratings, notifications, push tokens, avatars
-- and group rows go with them. Auth sessions/identities/tokens cascade too.
--
-- The function is SECURITY DEFINER (owner: postgres) and executable only by
-- service_role; anon/authenticated callers cannot purge accounts.

create or replace function public.purge_unverified_users(
  p_grace interval default interval '24 hours'
)
returns integer
language plpgsql
security definer
set search_path = public, auth
as $$
declare
  removed integer;
begin
  if p_grace < interval '0' then
    raise exception 'grace period cannot be negative';
  end if;

  with candidates as (
    select u.id
    from auth.users u
    where u.email_confirmed_at is null
      and u.created_at < now() - p_grace
  ),
  deleted as (
    delete from auth.users u
    using candidates c
    where u.id = c.id
    returning u.id
  )
  select count(*) into removed from deleted;

  return removed;
end;
$$;

revoke all on function public.purge_unverified_users(interval) from public;
revoke all on function public.purge_unverified_users(interval) from anon;
revoke all on function public.purge_unverified_users(interval) from authenticated;
grant execute on function public.purge_unverified_users(interval) to service_role;

comment on function public.purge_unverified_users(interval) is
  'Deletes accounts whose email was never confirmed and that are older than p_grace. Cascades all app data. service_role only.';

-- Daily at 03:17 UTC. Unverified signups younger than 24h are kept so a
-- delayed confirmation email never costs someone their account.
do $$
begin
  if exists (select 1 from cron.job where jobname = 'purge-unverified-users-daily') then
    perform cron.unschedule('purge-unverified-users-daily');
  end if;
end;
$$;

select cron.schedule(
  'purge-unverified-users-daily',
  '17 3 * * *',
  $cron$ select public.purge_unverified_users(interval '24 hours'); $cron$
);
