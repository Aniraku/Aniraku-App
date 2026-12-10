-- Push precision: store the episode a new-episode notification refers to, so
-- the app can open /watch/{anime}?ep={episode} instead of the anime page.
-- Existing backend rows predate the column; the relay parses the episode from
-- the message as a fallback.

alter table public.notifications
  add column if not exists episode integer;

alter table public.notifications
  drop constraint if exists notifications_episode_positive;

alter table public.notifications
  add constraint notifications_episode_positive
  check (episode is null or episode > 0);

-- Device freshness for token hygiene and for keeping multi-device sessions
-- addressable. Registration upserts these on every launch.
alter table public.push_tokens
  add column if not exists last_seen_at timestamptz not null default now();

alter table public.push_tokens
  add column if not exists app_version text;

create index if not exists notifications_episode_relay_idx
  on public.notifications (created_at)
  where type = 'new_episode' and pushed_at is null;
