create or replace function public.is_etap_super_admin()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'hatidkologistics@gmail.com';
$$;
revoke all on function public.is_etap_super_admin() from public, anon;
grant execute on function public.is_etap_super_admin() to authenticated;

create or replace function public.farm_offline_eligible()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and lower(coalesce(auth.jwt() ->> 'email', '')) <> 'monskiealala@gmail.com'
    and exists (
      select 1
      from auth.users u
      join public.etap_account_eligibility e on e.user_id = u.id
      where u.id = auth.uid()
        and u.email_confirmed_at is not null
        and e.is_pure_f2p = false
        and e.cash_out_eligible = true
    );
$$;
revoke all on function public.farm_offline_eligible() from public, anon;
grant execute on function public.farm_offline_eligible() to authenticated;
update public.etap_account_eligibility e
set is_pure_f2p = true, cash_out_eligible = false, updated_at = now()
from auth.users u
where u.id = e.user_id and lower(coalesce(u.email, '')) = 'monskiealala@gmail.com';

create table if not exists public.etap_runtime_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.etap_runtime_settings enable row level security;
revoke all on public.etap_runtime_settings from anon, authenticated;
grant all on public.etap_runtime_settings to service_role;

create or replace function public.etap_qa_timer_enabled()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
    and lower(coalesce(auth.jwt() ->> 'email', '')) = 'monskiealala@gmail.com'
    and exists (
      select 1 from public.etap_runtime_settings
      where key = 'runtime'
        and lower(coalesce(value_json ->> 'environment', '')) in ('qa', 'staging')
        and lower(coalesce(value_json ->> 'qa_timer_override', 'false')) = 'true'
    );
$$;
revoke all on function public.etap_qa_timer_enabled() from public, anon;
grant execute on function public.etap_qa_timer_enabled() to authenticated;

create or replace function public.plant_farm_slot(p_slot_index integer, p_item_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_hours integer;
  v_type text;
  v_now timestamptz := clock_timestamp();
  v_slot public.farm_slots%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_slot_index is null or p_slot_index not between 0 and 8 then raise exception 'Invalid farm slot'; end if;
  v_hours := case p_item_key
    when 'palay' then 18 when 'kamote' then 12 when 'mais' then 15 when 'kamatis' then 10
    when 'sibuyas' then 14 when 'kape' then 24 when 'mangga' then 28 when 'cacao' then 32
    when 'manok' then 12 when 'pato' then 14 when 'kambing' then 18 when 'baboy' then 20
    when 'baka' then 24 when 'kalabaw' then 26 when 'pugo' then 8 else null end;
  if v_hours is null then raise exception 'Unknown crop or livestock'; end if;
  if public.etap_qa_timer_enabled() then v_hours := 0; end if;
  v_type := case when p_item_key in ('manok', 'pato', 'kambing', 'baboy', 'baka', 'kalabaw', 'pugo') then 'livestock' else 'crop' end;
  if not exists (select 1 from public.farm_inventory where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed' and quantity > 0 for update) then
    raise exception 'Buy this seed or pen start first';
  end if;
  if exists (select 1 from public.farm_slots where user_id = v_user_id and slot_index = p_slot_index) then
    raise exception 'Farm slot is already occupied';
  end if;
  update public.farm_inventory set quantity = quantity - 1, updated_at = v_now
  where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed';
  delete from public.farm_inventory where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed' and quantity = 0;
  insert into public.farm_slots (user_id, slot_index, slot_type, item_key, planted_at, ready_at, cycle_expires_at)
  values (v_user_id, p_slot_index, v_type, p_item_key, v_now, v_now + (case when v_hours = 0 then interval '1 second' else v_hours * interval '1 hour' end), v_now + interval '7 days')
  returning * into v_slot;
  return to_jsonb(v_slot);
end;
$$;

create or replace function public.renew_farm_slot(p_slot_index integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_slot public.farm_slots%rowtype;
  v_hours integer;
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_slot from public.farm_slots
  where user_id = v_user_id and slot_index = p_slot_index for update;
  if not found then raise exception 'Farm slot not found'; end if;
  if v_slot.cycle_expires_at > v_now then raise exception 'This farm cycle has not expired'; end if;
  if not exists (select 1 from public.farm_inventory where user_id = v_user_id and item_key = v_slot.item_key and inventory_type = 'seed' and quantity > 0 for update) then
    raise exception 'Buy a replacement seed or pen start before renewing';
  end if;
  v_hours := case v_slot.item_key
    when 'palay' then 18 when 'kamote' then 12 when 'mais' then 15 when 'kamatis' then 10
    when 'sibuyas' then 14 when 'kape' then 24 when 'mangga' then 28 when 'cacao' then 32
    when 'manok' then 12 when 'pato' then 14 when 'kambing' then 18 when 'baboy' then 20
    when 'baka' then 24 when 'kalabaw' then 26 when 'pugo' then 8 else null end;
  if v_hours is null then raise exception 'Unknown farm item'; end if;
  if public.etap_qa_timer_enabled() then v_hours := 0; end if;
  update public.farm_inventory set quantity = quantity - 1, updated_at = v_now
  where user_id = v_user_id and item_key = v_slot.item_key and inventory_type = 'seed';
  delete from public.farm_inventory where user_id = v_user_id and item_key = v_slot.item_key and inventory_type = 'seed' and quantity = 0;
  update public.farm_slots
  set planted_at = v_now,
      ready_at = v_now + (case when v_hours = 0 then interval '1 second' else v_hours * interval '1 hour' end),
      cycle_expires_at = v_now + interval '7 days', care_count = 0, last_cared_at = null, updated_at = v_now
  where user_id = v_user_id and slot_index = p_slot_index
  returning * into v_slot;
  return to_jsonb(v_slot);
end;
$$;

create or replace function public.request_cash_out(
  p_amount numeric,
  p_payment_rail text,
  p_payout_destination text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_day_start timestamptz;
  v_wallet public.wallets%rowtype;
  v_is_pure_f2p boolean;
  v_is_eligible boolean;
  v_requested_today numeric(14, 2);
  v_daily_cap numeric(14, 2);
  v_fee numeric(14, 2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if lower(coalesce(auth.jwt() ->> 'email', '')) = 'monskiealala@gmail.com' then
    raise exception 'QA accounts are never eligible for payouts';
  end if;
  if p_amount is null or p_amount < 100 then raise exception 'Minimum cash-out is PHP 100'; end if;
  if nullif(trim(p_payment_rail), '') is null or nullif(trim(p_payout_destination), '') is null then
    raise exception 'Payout method and destination are required';
  end if;
  if lower(trim(p_payment_rail)) not in ('gcash', 'maya') then raise exception 'Unsupported payout method'; end if;
  if not exists (select 1 from auth.users where id = v_user_id and email_confirmed_at is not null) then
    raise exception 'Verify your email before requesting a cash-out';
  end if;
  select is_pure_f2p, cash_out_eligible into v_is_pure_f2p, v_is_eligible
  from public.etap_account_eligibility where user_id = v_user_id;
  if not found or not coalesce(v_is_eligible, false) then
    raise exception 'Cash-out is available only to verified and eligible accounts';
  end if;
  if coalesce(v_is_pure_f2p, true) then
    raise exception 'Pure F2P credits are not withdrawable; cash-out requires eligible account status';
  end if;
  select * into v_wallet from public.wallets where user_id = v_user_id for update;
  if not found then raise exception 'Wallet not found'; end if;
  if p_amount > coalesce(v_wallet.withdrawable_php, 0) then raise exception 'Insufficient eligible withdrawable balance'; end if;
  v_day_start := date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC';
  select coalesce(sum(amount_php), 0) into v_requested_today
  from public.cash_out_requests
  where user_id = v_user_id and created_at >= v_day_start
    and coalesce(status, 'pending') not in ('rejected', 'cancelled');
  v_daily_cap := round(coalesce(v_wallet.withdrawable_php, 0) * 0.20, 2);
  if v_requested_today + p_amount > v_daily_cap then raise exception 'Daily payout cap exceeded'; end if;
  v_fee := round(p_amount * 0.05, 2);
  insert into public.cash_out_requests
    (user_id, amount_php, payment_rail, payout_destination, fee_php, net_php, status)
  values
    (v_user_id, p_amount, trim(p_payment_rail), trim(p_payout_destination), v_fee, p_amount - v_fee, 'pending');
  return jsonb_build_object(
    'accepted', true, 'amount_php', p_amount, 'fee_php', v_fee,
    'net_php', p_amount - v_fee, 'daily_cap_php', v_daily_cap
  );
end;
$$;

create table if not exists public.etap_admin_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.etap_admin_settings enable row level security;
revoke all on public.etap_admin_settings from anon, authenticated;
grant all on public.etap_admin_settings to service_role;

create table if not exists public.audio_assets (
  id uuid primary key default gen_random_uuid(),
  slot_key text,
  title text not null,
  category text not null check (category in ('bgm', 'playlist', 'sfx', 'notification')),
  file_url text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  uploaded_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now()
);
alter table public.audio_assets
  add column if not exists slot_key text,
  add column if not exists title text,
  add column if not exists category text,
  add column if not exists file_url text,
  add column if not exists sort_order integer not null default 0,
  add column if not exists is_active boolean not null default true,
  add column if not exists uploaded_by uuid references auth.users(id) on delete set null,
  add column if not exists created_at timestamptz not null default now();
alter table public.audio_assets enable row level security;
revoke all on public.audio_assets from anon, authenticated;
grant select on public.audio_assets to anon, authenticated;
drop policy if exists audio_assets_read_active on public.audio_assets;
create policy audio_assets_read_active on public.audio_assets for select to authenticated
  using (is_active or public.is_etap_super_admin());
drop policy if exists audio_assets_read_active_anon on public.audio_assets;
create policy audio_assets_read_active_anon on public.audio_assets for select to anon
  using (is_active);

create table if not exists public.system_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.system_settings
  add column if not exists value_json jsonb not null default '{}'::jsonb,
  add column if not exists updated_at timestamptz not null default now();
alter table public.system_settings enable row level security;
revoke all on public.system_settings from anon, authenticated;
grant select on public.system_settings to anon, authenticated;
drop policy if exists system_settings_read_audio on public.system_settings;
create policy system_settings_read_audio on public.system_settings for select to authenticated
  using (key = 'audio_global');
drop policy if exists system_settings_read_audio_anon on public.system_settings;
create policy system_settings_read_audio_anon on public.system_settings for select to anon
  using (key = 'audio_global');

create table if not exists public.system_errors (
  id uuid primary key default gen_random_uuid(),
  severity text not null,
  module text not null,
  error_code text,
  message text not null,
  payload jsonb not null default '{}'::jsonb,
  is_resolved boolean not null default false,
  created_at timestamptz not null default now()
);
alter table public.system_errors
  add column if not exists severity text,
  add column if not exists module text,
  add column if not exists error_code text,
  add column if not exists message text,
  add column if not exists payload jsonb not null default '{}'::jsonb,
  add column if not exists is_resolved boolean not null default false,
  add column if not exists created_at timestamptz not null default now();
alter table public.system_errors enable row level security;
revoke all on public.system_errors from anon, authenticated;
grant select, update, insert on public.system_errors to authenticated;
drop policy if exists system_errors_admin_read on public.system_errors;
create policy system_errors_admin_read on public.system_errors for select to authenticated
  using (public.is_etap_super_admin());
drop policy if exists system_errors_admin_update on public.system_errors;
create policy system_errors_admin_update on public.system_errors for update to authenticated
  using (public.is_etap_super_admin()) with check (public.is_etap_super_admin());
drop policy if exists system_errors_authenticated_insert on public.system_errors;
create policy system_errors_authenticated_insert on public.system_errors for insert to authenticated
  with check (auth.uid() is not null);

create table if not exists public.app_updates (
  version_code text primary key,
  title text not null,
  summary text not null,
  is_mandatory boolean not null default false,
  published_at timestamptz not null default now()
);
alter table public.app_updates
  add column if not exists title text,
  add column if not exists summary text,
  add column if not exists is_mandatory boolean not null default false,
  add column if not exists published_at timestamptz not null default now();
alter table public.app_updates enable row level security;
revoke all on public.app_updates from anon, authenticated;
grant select on public.app_updates to anon;
grant select, insert, update on public.app_updates to authenticated;
drop policy if exists app_updates_read_authenticated on public.app_updates;
create policy app_updates_read_authenticated on public.app_updates for select to authenticated
  using (true);
drop policy if exists app_updates_write_super_admin on public.app_updates;
create policy app_updates_write_super_admin on public.app_updates for insert to authenticated
  with check (public.is_etap_super_admin());
drop policy if exists app_updates_update_super_admin on public.app_updates;
create policy app_updates_update_super_admin on public.app_updates for update to authenticated
  using (public.is_etap_super_admin()) with check (public.is_etap_super_admin());

do $$
declare
  v_policy record;
begin
  for v_policy in
    select schemaname, tablename, policyname
    from pg_policies
    where schemaname = 'public'
      and tablename in ('audio_assets', 'system_settings', 'system_errors', 'app_updates')
  loop
    execute format('drop policy %I on %I.%I', v_policy.policyname, v_policy.schemaname, v_policy.tablename);
  end loop;
end;
$$;
create policy audio_assets_read_active on public.audio_assets for select to authenticated
  using (is_active or public.is_etap_super_admin());
create policy audio_assets_read_active_anon on public.audio_assets for select to anon
  using (is_active);
create policy system_settings_read_audio on public.system_settings for select to authenticated
  using (key = 'audio_global');
create policy system_settings_read_audio_anon on public.system_settings for select to anon
  using (key = 'audio_global');
create policy system_errors_admin_read on public.system_errors for select to authenticated
  using (public.is_etap_super_admin());
create policy system_errors_admin_update on public.system_errors for update to authenticated
  using (public.is_etap_super_admin()) with check (public.is_etap_super_admin());
create policy system_errors_authenticated_insert on public.system_errors for insert to authenticated
  with check (auth.uid() is not null);
create policy app_updates_read_authenticated on public.app_updates for select to authenticated
  using (true);
create policy app_updates_read_public on public.app_updates for select to anon
  using (true);
create policy app_updates_write_super_admin on public.app_updates for insert to authenticated
  with check (public.is_etap_super_admin());
create policy app_updates_update_super_admin on public.app_updates for update to authenticated
  using (public.is_etap_super_admin()) with check (public.is_etap_super_admin());

create table if not exists public.etap_ad_campaigns (
  id uuid primary key default gen_random_uuid(),
  submitted_by uuid not null references auth.users(id) on delete cascade,
  title text not null,
  creative_url text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected', 'paused')),
  starts_at timestamptz,
  ends_at timestamptz,
  impression_cap integer check (impression_cap is null or impression_cap >= 0),
  impressions bigint not null default 0 check (impressions >= 0),
  clicks bigint not null default 0 check (clicks >= 0),
  reports bigint not null default 0 check (reports >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.etap_ad_campaigns enable row level security;
revoke all on public.etap_ad_campaigns from anon, authenticated;
grant select on public.etap_ad_campaigns to authenticated;
drop policy if exists etap_ad_campaigns_admin_read on public.etap_ad_campaigns;
create policy etap_ad_campaigns_admin_read on public.etap_ad_campaigns for select to authenticated
  using (public.is_etap_super_admin());

create table if not exists public.etap_ad_event_dedup (
  campaign_id uuid not null references public.etap_ad_campaigns(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  event_type text not null check (event_type in ('impression', 'click', 'report')),
  event_day date not null,
  created_at timestamptz not null default now(),
  primary key (campaign_id, user_id, event_type, event_day)
);
alter table public.etap_ad_event_dedup enable row level security;
revoke all on public.etap_ad_event_dedup from anon, authenticated;
grant all on public.etap_ad_event_dedup to service_role;

insert into storage.buckets (id, name, public)
values ('audio-assets', 'audio-assets', true)
on conflict (id) do update set public = true;
drop policy if exists audio_assets_admin_upload on storage.objects;
create policy audio_assets_admin_upload on storage.objects for insert to authenticated
  with check (bucket_id = 'audio-assets' and public.is_etap_super_admin());
drop policy if exists audio_assets_admin_update on storage.objects;
create policy audio_assets_admin_update on storage.objects for update to authenticated
  using (bucket_id = 'audio-assets' and public.is_etap_super_admin())
  with check (bucket_id = 'audio-assets' and public.is_etap_super_admin());
drop policy if exists audio_assets_admin_delete on storage.objects;
create policy audio_assets_admin_delete on storage.objects for delete to authenticated
  using (bucket_id = 'audio-assets' and public.is_etap_super_admin());

create or replace function public.admin_get_dashboard()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, auth, pg_temp
as $$
declare
  v_active bigint;
  v_total bigint;
  v_reserve numeric(14, 2);
  v_treasury numeric(14, 2);
begin
  if auth.uid() is null or not public.is_etap_super_admin() then
    raise exception 'Super admin access required';
  end if;
  select count(*) into v_total from auth.users;
  select count(*) into v_active from auth.users
  where last_sign_in_at >= now() - interval '15 minutes';
  select coalesce(sum(amount_php), 0) into v_treasury from public.treasury_ledger;
  select coalesce((value_json ->> 'reserve_limit_php')::numeric, 0) into v_reserve
  from public.etap_admin_settings where key = 'treasury';
  return jsonb_build_object(
    'total_users', v_total, 'active_users', v_active,
    'offline_users', greatest(v_total - v_active, 0),
    'treasury_php', v_treasury, 'reserve_limit_php', coalesce(v_reserve, 0)
  );
end;
$$;

create or replace function public.admin_set_reserve_limit(p_limit numeric)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  if p_limit is null or p_limit < 0 then raise exception 'Reserve limit must be zero or greater'; end if;
  insert into public.etap_admin_settings (key, value_json, updated_at)
  values ('treasury', jsonb_build_object('reserve_limit_php', p_limit), now())
  on conflict (key) do update
  set value_json = jsonb_build_object('reserve_limit_php', p_limit), updated_at = now();
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id)
  values (auth.uid(), 'treasury_reserve_limit_updated', 'etap_admin_settings', 'treasury');
end;
$$;

create or replace function public.admin_set_audio_settings(p_default_volume numeric, p_global_mute boolean)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_settings jsonb;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  if p_default_volume is null or p_default_volume < 0 or p_default_volume > 1 then
    raise exception 'Default volume must be between 0 and 1';
  end if;
  v_settings := jsonb_build_object('default_volume', p_default_volume, 'global_mute', coalesce(p_global_mute, false));
  insert into public.system_settings (key, value_json, updated_at)
  values ('audio_global', v_settings, now())
  on conflict (key) do update set value_json = excluded.value_json, updated_at = now();
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id)
  values (auth.uid(), 'audio_settings_updated', 'system_settings', 'audio_global');
end;
$$;

create or replace function public.admin_register_audio_asset(
  p_slot_key text,
  p_title text,
  p_category text,
  p_file_url text
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_asset_id text;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  if nullif(btrim(p_title), '') is null or nullif(btrim(p_file_url), '') is null then
    raise exception 'Audio track title and URL are required';
  end if;
  if p_category not in ('bgm', 'playlist', 'sfx', 'notification') then raise exception 'Invalid audio category'; end if;
  insert into public.audio_assets (slot_key, title, category, file_url, sort_order, is_active, uploaded_by)
  values (
    nullif(btrim(p_slot_key), ''), btrim(p_title), p_category, btrim(p_file_url),
    coalesce((select max(sort_order) + 1 from public.audio_assets), 0), true, auth.uid()
  ) returning id::text into v_asset_id;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id)
  values (auth.uid(), 'audio_track_uploaded', 'audio_assets', v_asset_id);
end;
$$;

create or replace function public.admin_update_audio_asset(p_asset_id text, p_is_active boolean, p_sort_order integer)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  update public.audio_assets
  set is_active = p_is_active, sort_order = p_sort_order
  where id::text = p_asset_id;
  if not found then raise exception 'Audio track not found'; end if;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id)
  values (auth.uid(), 'audio_track_updated', 'audio_assets', p_asset_id);
end;
$$;

create or replace function public.submit_ad_campaign(p_title text, p_creative_url text default null)
returns uuid
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_id uuid;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if nullif(btrim(p_title), '') is null then raise exception 'Campaign title is required'; end if;
  if char_length(btrim(p_title)) > 120 then raise exception 'Campaign title must be 120 characters or fewer'; end if;
  if p_creative_url is not null and btrim(p_creative_url) !~* '^https?://' then
    raise exception 'Creative URL must use HTTP or HTTPS';
  end if;
  insert into public.etap_ad_campaigns (submitted_by, title, creative_url)
  values (auth.uid(), btrim(p_title), nullif(btrim(p_creative_url), ''))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_review_ad_campaign(p_campaign_id uuid, p_decision text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old_status text;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  if p_decision not in ('approved', 'rejected', 'paused') then raise exception 'Invalid campaign decision'; end if;
  update public.etap_ad_campaigns set status = p_decision, updated_at = now()
  where id = p_campaign_id returning status into v_old_status;
  if not found then raise exception 'Campaign not found'; end if;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id, new_status)
  values (auth.uid(), 'ad_campaign_' || p_decision, 'etap_ad_campaigns', p_campaign_id::text, p_decision);
end;
$$;

create or replace function public.resolve_cash_out(
  request_id bigint,
  decision text,
  note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.cash_out_requests%rowtype;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then
    raise exception 'Only the settlement super admin can resolve cash-outs';
  end if;
  if decision is null or decision not in ('paid', 'rejected') then
    raise exception 'Cash-out decision must be paid or rejected';
  end if;
  select r.* into v_request from public.cash_out_requests r where r.id = request_id for update;
  if not found then raise exception 'Cash-out request not found'; end if;
  if exists (
    select 1 from auth.users u
    where u.id = v_request.user_id and lower(coalesce(u.email, '')) = 'monskiealala@gmail.com'
  ) then raise exception 'QA accounts cannot receive payouts'; end if;
  if v_request.status <> 'pending' then raise exception 'Cash-out request is no longer pending'; end if;
  if decision = 'paid' then
    update public.wallets
    set withdrawable_php = withdrawable_php - v_request.amount_php
    where user_id = v_request.user_id and withdrawable_php >= v_request.amount_php;
    if not found then raise exception 'Eligible balance is insufficient to mark this cash-out paid'; end if;
  end if;
  update public.cash_out_requests
  set status = decision, resolution_note = nullif(btrim(note), '')
  where id = request_id;
  return jsonb_build_object(
    'request_id', v_request.id,
    'status', decision,
    'amount_php', v_request.amount_php,
    'net_php', v_request.net_php
  );
end;
$$;

create or replace function public.admin_schedule_ad_campaign(
  p_campaign_id uuid,
  p_starts_at timestamptz,
  p_ends_at timestamptz,
  p_impression_cap integer
)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  if p_starts_at is null or p_ends_at is null or p_ends_at <= p_starts_at then
    raise exception 'Campaign end must be later than campaign start';
  end if;
  if p_impression_cap is null or p_impression_cap < 0 then raise exception 'Impression cap must be zero or greater'; end if;
  update public.etap_ad_campaigns
  set starts_at = p_starts_at, ends_at = p_ends_at, impression_cap = p_impression_cap, updated_at = now()
  where id = p_campaign_id;
  if not found then raise exception 'Campaign not found'; end if;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id)
  values (auth.uid(), 'ad_campaign_schedule_updated', 'etap_ad_campaigns', p_campaign_id::text);
end;
$$;

create or replace function public.record_ad_event(p_campaign_id uuid, p_event text)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_campaign public.etap_ad_campaigns%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  if p_event is null or p_event not in ('impression', 'click', 'report') then raise exception 'Invalid ad event'; end if;
  select * into v_campaign from public.etap_ad_campaigns
  where id = p_campaign_id and status = 'approved'
    and starts_at <= now() and ends_at > now()
  for update;
  if not found then raise exception 'Campaign is not currently active'; end if;
  if p_event = 'impression' and v_campaign.impression_cap is not null
     and v_campaign.impressions >= v_campaign.impression_cap then
    raise exception 'Campaign impression cap reached';
  end if;
  insert into public.etap_ad_event_dedup (campaign_id, user_id, event_type, event_day)
  values (p_campaign_id, auth.uid(), p_event, (now() at time zone 'UTC')::date)
  on conflict do nothing;
  if not found then return; end if;
  update public.etap_ad_campaigns
  set impressions = impressions + case when p_event = 'impression' then 1 else 0 end,
      clicks = clicks + case when p_event = 'click' then 1 else 0 end,
      reports = reports + case when p_event = 'report' then 1 else 0 end,
      updated_at = now()
  where id = p_campaign_id;
end;
$$;

revoke all on function public.admin_get_dashboard() from public, anon;
revoke all on function public.admin_set_reserve_limit(numeric) from public, anon;
revoke all on function public.admin_set_audio_settings(numeric, boolean) from public, anon;
revoke all on function public.admin_register_audio_asset(text, text, text, text) from public, anon;
revoke all on function public.admin_update_audio_asset(text, boolean, integer) from public, anon;
revoke all on function public.submit_ad_campaign(text, text) from public, anon;
revoke all on function public.admin_review_ad_campaign(uuid, text) from public, anon;
revoke all on function public.admin_schedule_ad_campaign(uuid, timestamptz, timestamptz, integer) from public, anon;
revoke all on function public.record_ad_event(uuid, text) from public, anon;
revoke all on function public.resolve_cash_out(bigint, text, text) from public, anon;
grant execute on function public.admin_get_dashboard() to authenticated;
grant execute on function public.admin_set_reserve_limit(numeric) to authenticated;
grant execute on function public.admin_set_audio_settings(numeric, boolean) to authenticated;
grant execute on function public.admin_register_audio_asset(text, text, text, text) to authenticated;
grant execute on function public.admin_update_audio_asset(text, boolean, integer) to authenticated;
grant execute on function public.submit_ad_campaign(text, text) to authenticated;
grant execute on function public.admin_review_ad_campaign(uuid, text) to authenticated;
grant execute on function public.admin_schedule_ad_campaign(uuid, timestamptz, timestamptz, integer) to authenticated;
grant execute on function public.record_ad_event(uuid, text) to authenticated;
grant execute on function public.resolve_cash_out(bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
