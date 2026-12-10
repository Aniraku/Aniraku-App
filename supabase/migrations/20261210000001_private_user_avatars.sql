-- Private per-user avatars. Uploads live in a PRIVATE Supabase Storage bucket
-- and are readable only by their owner (signed URLs are minted client-side).
-- `profiles.avatar_url` stays reserved for the public preset library, so an
-- uploaded avatar can never be reused or hot-linked by another account.

create table if not exists public.user_avatars (
  user_id uuid primary key references auth.users(id) on delete cascade,
  storage_path text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.user_avatars enable row level security;

drop policy if exists "user avatars select own" on public.user_avatars;
create policy "user avatars select own"
  on public.user_avatars for select
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "user avatars insert own" on public.user_avatars;
create policy "user avatars insert own"
  on public.user_avatars for insert
  to authenticated
  with check (auth.uid() = user_id);

drop policy if exists "user avatars update own" on public.user_avatars;
create policy "user avatars update own"
  on public.user_avatars for update
  to authenticated
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

drop policy if exists "user avatars delete own" on public.user_avatars;
create policy "user avatars delete own"
  on public.user_avatars for delete
  to authenticated
  using (auth.uid() = user_id);

drop policy if exists "service role manages user avatars" on public.user_avatars;
create policy "service role manages user avatars"
  on public.user_avatars for all
  to service_role
  using (true)
  with check (true);

grant select, insert, update, delete on public.user_avatars to authenticated;

-- Private bucket with a hard 2 MB ceiling. The app compresses to a 512px
-- JPEG before upload, so normal avatars land far below this.
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'User Avatars',
  'User Avatars',
  false,
  2097152,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = false,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

-- Storage RLS: each user may only write under their own <uid>/ prefix.
drop policy if exists "user avatars storage read own" on storage.objects;
create policy "user avatars storage read own"
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'User Avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user avatars storage insert own" on storage.objects;
create policy "user avatars storage insert own"
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'User Avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user avatars storage update own" on storage.objects;
create policy "user avatars storage update own"
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'User Avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  )
  with check (
    bucket_id = 'User Avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

drop policy if exists "user avatars storage delete own" on storage.objects;
create policy "user avatars storage delete own"
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'User Avatars'
    and (storage.foldername(name))[1] = auth.uid()::text
  );

create index if not exists idx_user_avatars_updated_at on public.user_avatars(updated_at desc);
