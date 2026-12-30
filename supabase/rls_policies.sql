create or replace function public.is_super_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.profiles
    where id = (select auth.uid())
      and role = 'super_admin'
      and status = 'active'
  );
$$;

grant execute on function public.is_super_admin() to anon, authenticated;

alter table public.profiles enable row level security;
alter table public.wallets enable row level security;
alter table public.user_bindings enable row level security;
alter table public.audio_assets enable row level security;
alter table public.app_updates enable row level security;
alter table public.system_errors enable row level security;
alter table public.chat_messages enable row level security;
alter table public.friend_visits enable row level security;
alter table public.cash_in_requests enable row level security;
alter table public.recovery_requests enable row level security;
alter table public.system_settings enable row level security;

grant select on public.profiles, public.wallets, public.user_bindings,
  public.audio_assets, public.app_updates, public.system_errors,
  public.chat_messages, public.friend_visits, public.cash_in_requests,
  public.recovery_requests, public.system_settings to authenticated;
grant select on public.audio_assets, public.app_updates to anon;
grant select on public.system_settings to anon;
grant insert on public.user_bindings, public.chat_messages, public.friend_visits,
  public.cash_in_requests, public.recovery_requests to authenticated;
grant insert on public.system_errors to anon, authenticated;
grant insert, update on public.audio_assets, public.app_updates,
  public.system_errors, public.wallets, public.user_bindings,
  public.cash_in_requests, public.recovery_requests, public.profiles,
  public.system_settings, public.chat_messages, public.friend_visits to authenticated;

drop policy if exists "profiles read self or admin" on public.profiles;
create policy "profiles read self or admin" on public.profiles
  for select to authenticated using (id = (select auth.uid()) or public.is_super_admin());
drop policy if exists "profiles update admin" on public.profiles;
create policy "profiles update admin" on public.profiles
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "wallets read self or admin" on public.wallets;
create policy "wallets read self or admin" on public.wallets
  for select to authenticated using (user_id = (select auth.uid()) or public.is_super_admin());
drop policy if exists "wallets update admin" on public.wallets;
create policy "wallets update admin" on public.wallets
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "bindings read own or admin" on public.user_bindings;
create policy "bindings read own or admin" on public.user_bindings
  for select to authenticated using (user_id = (select auth.uid()) or public.is_super_admin());
drop policy if exists "bindings insert own" on public.user_bindings;
create policy "bindings insert own" on public.user_bindings
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "bindings update admin" on public.user_bindings;
create policy "bindings update admin" on public.user_bindings
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "audio assets active read" on public.audio_assets;
create policy "audio assets active read" on public.audio_assets
  for select to anon, authenticated using (is_active or public.is_super_admin());
drop policy if exists "audio assets admin insert" on public.audio_assets;
create policy "audio assets admin insert" on public.audio_assets
  for insert to authenticated with check (public.is_super_admin());
drop policy if exists "audio assets admin update" on public.audio_assets;
create policy "audio assets admin update" on public.audio_assets
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "app updates public read" on public.app_updates;
create policy "app updates public read" on public.app_updates
  for select to anon, authenticated using (true);
drop policy if exists "app updates admin write" on public.app_updates;
create policy "app updates admin write" on public.app_updates
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "system errors authenticated insert" on public.system_errors;
create policy "system errors authenticated insert" on public.system_errors
  for insert to anon, authenticated with check (user_id is null or user_id = (select auth.uid()));
drop policy if exists "system errors admin read" on public.system_errors;
create policy "system errors admin read" on public.system_errors
  for select to authenticated using (public.is_super_admin());
drop policy if exists "system errors admin update" on public.system_errors;
create policy "system errors admin update" on public.system_errors
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "chat read nondeleted" on public.chat_messages;
create policy "chat read nondeleted" on public.chat_messages
  for select to authenticated using (not is_deleted or public.is_super_admin());
drop policy if exists "chat insert own" on public.chat_messages;
create policy "chat insert own" on public.chat_messages
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "chat update admin" on public.chat_messages;
create policy "chat update admin" on public.chat_messages
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "friend visits participant read" on public.friend_visits;
create policy "friend visits participant read" on public.friend_visits
  for select to authenticated using (visitor_id = (select auth.uid()) or host_id = (select auth.uid()) or public.is_super_admin());
drop policy if exists "friend visits insert own" on public.friend_visits;
create policy "friend visits insert own" on public.friend_visits
  for insert to authenticated with check (visitor_id = (select auth.uid()));

drop policy if exists "cash in requests read own or admin" on public.cash_in_requests;
create policy "cash in requests read own or admin" on public.cash_in_requests
  for select to authenticated using (user_id = (select auth.uid()) or public.is_super_admin());
drop policy if exists "cash in requests insert own" on public.cash_in_requests;
create policy "cash in requests insert own" on public.cash_in_requests
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "cash in requests update admin" on public.cash_in_requests;
create policy "cash in requests update admin" on public.cash_in_requests
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "recovery requests read own or admin" on public.recovery_requests;
create policy "recovery requests read own or admin" on public.recovery_requests
  for select to authenticated using (user_id = (select auth.uid()) or public.is_super_admin());
drop policy if exists "recovery requests insert own" on public.recovery_requests;
create policy "recovery requests insert own" on public.recovery_requests
  for insert to authenticated with check (user_id = (select auth.uid()));
drop policy if exists "recovery requests update admin" on public.recovery_requests;
create policy "recovery requests update admin" on public.recovery_requests
  for update to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

drop policy if exists "system settings authenticated read" on public.system_settings;
create policy "system settings public read" on public.system_settings
  for select to anon, authenticated using (true);
drop policy if exists "system settings admin write" on public.system_settings;
create policy "system settings admin write" on public.system_settings
  for all to authenticated using (public.is_super_admin()) with check (public.is_super_admin());

insert into storage.buckets (id, name, public)
values ('audio-assets', 'audio-assets', true), ('proofs', 'proofs', false)
on conflict (id) do update set public = excluded.public;

drop policy if exists "audio assets public read" on storage.objects;
create policy "audio assets public read" on storage.objects
  for select to anon, authenticated using (bucket_id = 'audio-assets');
drop policy if exists "audio assets admin upload" on storage.objects;
create policy "audio assets admin upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'audio-assets' and public.is_super_admin());
drop policy if exists "audio assets admin update" on storage.objects;
create policy "audio assets admin update" on storage.objects
  for update to authenticated using (bucket_id = 'audio-assets' and public.is_super_admin())
  with check (bucket_id = 'audio-assets' and public.is_super_admin());
drop policy if exists "audio assets admin delete" on storage.objects;
create policy "audio assets admin delete" on storage.objects
  for delete to authenticated using (bucket_id = 'audio-assets' and public.is_super_admin());

drop policy if exists "proofs owner read" on storage.objects;
create policy "proofs owner read" on storage.objects
  for select to authenticated using (
    bucket_id = 'proofs'
    and ((storage.foldername(name))[1] = (select auth.uid())::text or public.is_super_admin())
  );
drop policy if exists "proofs owner upload" on storage.objects;
create policy "proofs owner upload" on storage.objects
  for insert to authenticated with check (bucket_id = 'proofs' and (storage.foldername(name))[1] = (select auth.uid())::text);
