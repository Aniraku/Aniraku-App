-- Cross-instance rate limiting for the PUBLIC verify-email endpoint.
-- The edge function's in-memory limiter only caps per-instance: Supabase
-- scales functions out, so an abuser hits 60/min on EVERY instance. This
-- table is the shared, authoritative counter (service_role only).
--
-- claim_email_verify_slot(p_ip, p_limit, p_window):
--   one atomic upsert per check — resets the window when expired, otherwise
--   increments, and returns whether the caller is still under the limit.
--   The edge function fails OPEN if this errors (the per-instance in-memory
--   cap still applies), so availability never depends on this table.

create table if not exists public.email_verify_rate_limits (
  ip text primary key,
  window_start timestamptz not null default now(),
  count integer not null default 0
);

alter table public.email_verify_rate_limits enable row level security;

-- No anon/authenticated policies: the table is reachable only through the
-- SECURITY DEFINER function below (service_role bypasses RLS).

create or replace function public.claim_email_verify_slot(
  p_ip text,
  p_limit integer default 60,
  p_window interval default interval '60 seconds'
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_count integer;
begin
  if p_ip is null or length(trim(p_ip)) = 0 then
    return true; -- unknown caller: let the per-instance limiter decide
  end if;

  -- Housekeeping: drop stale windows opportunistically (indexed by PK).
  delete from public.email_verify_rate_limits
  where window_start < now() - interval '1 day';

  insert into public.email_verify_rate_limits as r (ip, window_start, count)
  values (trim(p_ip), now(), 1)
  on conflict (ip) do update set
    window_start = case
      when r.window_start < now() - p_window then now()
      else r.window_start
    end,
    count = case
      when r.window_start < now() - p_window then 1
      else r.count + 1
    end
  returning count into v_count;

  return v_count <= p_limit;
end;
$$;

revoke all on function public.claim_email_verify_slot(text, integer, interval)
  from public, anon, authenticated;
grant execute on function public.claim_email_verify_slot(text, integer, interval)
  to service_role;

comment on function public.claim_email_verify_slot(text, integer, interval) is
  'Atomic sliding-window rate limiter for the public verify-email endpoint. service_role only.';
