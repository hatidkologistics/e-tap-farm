alter table public.wallets
  add column if not exists soft_points numeric(14, 2) not null default 0,
  add column if not exists withdrawable_php numeric(14, 2) not null default 0,
  add column if not exists held_php numeric(14, 2) not null default 0,
  add column if not exists cycle_started_at timestamptz not null default now(),
  add column if not exists last_harvest_at timestamptz default null;

update public.wallets
set soft_points = coalesce(soft_points, 0),
    withdrawable_php = coalesce(withdrawable_php, 0),
    held_php = coalesce(held_php, 0),
    cycle_started_at = coalesce(cycle_started_at, now());

alter table public.wallets
  alter column soft_points set default 0,
  alter column soft_points set not null,
  alter column withdrawable_php set default 0,
  alter column withdrawable_php set not null,
  alter column held_php set default 0,
  alter column held_php set not null,
  alter column cycle_started_at set default now(),
  alter column cycle_started_at set not null,
  alter column last_harvest_at set default null;

create or replace function public.is_etap_super_admin()
returns boolean
language sql
stable
set search_path = public, pg_temp
as $$
  select lower(coalesce(auth.jwt() ->> 'email', '')) = 'hatidkologistics@gmail.com';
$$;
revoke all on function public.is_etap_super_admin() from public, anon;
grant execute on function public.is_etap_super_admin() to authenticated;

alter table public.wallets enable row level security;
revoke all on public.wallets from anon, authenticated;
grant select on public.wallets to authenticated;
drop policy if exists wallets_read_own on public.wallets;
create policy wallets_read_own on public.wallets for select to authenticated
  using (user_id = auth.uid());
drop policy if exists wallets_read_super_admin on public.wallets;
create policy wallets_read_super_admin on public.wallets for select to authenticated
  using (public.is_etap_super_admin());

alter table public.treasury_ledger enable row level security;
revoke all on public.treasury_ledger from anon, authenticated;
grant select on public.treasury_ledger to authenticated;
drop policy if exists treasury_ledger_read_super_admin on public.treasury_ledger;
create policy treasury_ledger_read_super_admin on public.treasury_ledger for select to authenticated
  using (public.is_etap_super_admin());

alter table public.admin_audit_logs enable row level security;
revoke all on public.admin_audit_logs from anon, authenticated;
grant select on public.admin_audit_logs to authenticated;
drop policy if exists admin_audit_logs_read_super_admin on public.admin_audit_logs;
create policy admin_audit_logs_read_super_admin on public.admin_audit_logs for select to authenticated
  using (public.is_etap_super_admin());

create or replace function public.ensure_wallet()
returns public.wallets
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_wallet public.wallets%rowtype;
begin
  if auth.uid() is null then raise exception 'Authentication required'; end if;
  insert into public.wallets (user_id) values (auth.uid())
  on conflict (user_id) do nothing;
  select * into v_wallet from public.wallets where user_id = auth.uid();
  return v_wallet;
end;
$$;
revoke all on function public.ensure_wallet() from public, anon;
grant execute on function public.ensure_wallet() to authenticated;

create table if not exists public.etap_offline_farm_actions (
  user_id uuid not null references auth.users(id) on delete cascade,
  client_tx_id uuid not null,
  action text not null check (action in ('plant_farm_slot', 'care_farm_slot')),
  slot_index integer not null check (slot_index between 0 and 8),
  item_key text,
  queued_at timestamptz not null,
  result jsonb,
  created_at timestamptz not null default now(),
  primary key (user_id, client_tx_id)
);
alter table public.etap_offline_farm_actions enable row level security;
revoke all on public.etap_offline_farm_actions from anon, authenticated;

create or replace function public.farm_offline_eligible()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null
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

create or replace function public.reconcile_farm_action(
  p_client_tx_id uuid,
  p_queued_at timestamptz,
  p_action text,
  p_slot_index integer,
  p_item_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_queued_at timestamptz;
  v_existing public.etap_offline_farm_actions%rowtype;
  v_result jsonb;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not public.farm_offline_eligible() then
    raise exception 'Offline farm actions require a verified, eligible non-F2P account';
  end if;
  if p_client_tx_id is null or p_slot_index is null or p_slot_index not between 0 and 8 then
    raise exception 'Invalid offline farm action';
  end if;
  if p_action is null or p_action not in ('plant_farm_slot', 'care_farm_slot') then
    raise exception 'This farm action cannot be queued offline';
  end if;
  if p_action = 'plant_farm_slot' and p_item_key is null then
    raise exception 'An item is required to plant offline';
  end if;
  v_queued_at := least(
    v_now,
    greatest(v_now - interval '24 hours', coalesce(p_queued_at, v_now))
  );

  insert into public.etap_offline_farm_actions
    (user_id, client_tx_id, action, slot_index, item_key, queued_at)
  values
    (v_user_id, p_client_tx_id, p_action, p_slot_index, p_item_key, v_queued_at)
  on conflict (user_id, client_tx_id) do nothing;

  select * into v_existing
  from public.etap_offline_farm_actions
  where user_id = v_user_id and client_tx_id = p_client_tx_id
  for update;
  if v_existing.action <> p_action
     or v_existing.slot_index <> p_slot_index
     or v_existing.item_key is distinct from p_item_key then
    raise exception 'Offline transaction ID was reused for a different action';
  end if;
  if v_existing.result is not null then return v_existing.result; end if;

  if p_action = 'plant_farm_slot' then
    v_result := public.plant_farm_slot(p_slot_index, p_item_key);
  else
    v_result := public.care_farm_slot(p_slot_index);
  end if;
  update public.etap_offline_farm_actions
  set result = v_result
  where user_id = v_user_id and client_tx_id = p_client_tx_id;
  return v_result;
end;
$$;
revoke all on function public.farm_offline_eligible() from public, anon;
grant execute on function public.farm_offline_eligible() to authenticated;
revoke all on function public.reconcile_farm_action(uuid, timestamptz, text, integer, text) from public, anon;
grant execute on function public.reconcile_farm_action(uuid, timestamptz, text, integer, text) to authenticated;

alter table public.character_profiles
  add column if not exists character_xp integer not null default 0;

create table if not exists public.game_mission_claims (
  user_id uuid not null references auth.users(id) on delete cascade,
  mission_key text not null,
  period_start timestamptz not null,
  claimed_at timestamptz not null default now(),
  primary key (user_id, mission_key, period_start)
);
alter table public.game_mission_claims enable row level security;
revoke all on public.game_mission_claims from anon, authenticated;

create or replace function public.get_game_missions()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_day_start timestamptz;
  v_week_start timestamptz;
  v_daily_sales integer;
  v_city_sales integer;
  v_weekly_units integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  v_day_start := date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC';
  v_week_start := date_trunc('week', v_now at time zone 'UTC') at time zone 'UTC';
  select count(*) into v_daily_sales from public.market_sales
  where seller_id = v_user_id and created_at >= v_day_start;
  select count(*) into v_city_sales from public.market_sales
  where seller_id = v_user_id and created_at >= v_day_start
    and item_key in ('rice', 'cornmeal', 'tomato_tin', 'preserves', 'eggs', 'milk', 'meal', 'chilled_milk', 'chilled_tin');
  select coalesce(sum(quantity), 0)::integer into v_weekly_units from public.market_sales
  where seller_id = v_user_id and created_at >= v_week_start;
  return jsonb_build_array(
    jsonb_build_object('key', 'daily_market', 'title', 'Daily harvest sale', 'period_start', v_day_start,
      'progress', least(v_daily_sales, 1), 'target', 1, 'reward_soft_points', 3, 'reward_xp', 10, 'reward_energy', 2,
      'claimed', exists(select 1 from public.game_mission_claims where user_id = v_user_id and mission_key = 'daily_market' and period_start = v_day_start)),
    jsonb_build_object('key', 'city_processor', 'title', 'City-made goods', 'period_start', v_day_start,
      'progress', least(v_city_sales, 1), 'target', 1, 'reward_soft_points', 5, 'reward_xp', 15, 'reward_energy', 3,
      'claimed', exists(select 1 from public.game_mission_claims where user_id = v_user_id and mission_key = 'city_processor' and period_start = v_day_start)),
    jsonb_build_object('key', 'cycle_trader', 'title', '7-day market cycle', 'period_start', v_week_start,
      'progress', least(v_weekly_units, 5), 'target', 5, 'reward_soft_points', 12, 'reward_xp', 35, 'reward_energy', 5,
      'claimed', exists(select 1 from public.game_mission_claims where user_id = v_user_id and mission_key = 'cycle_trader' and period_start = v_week_start))
  );
end;
$$;

create or replace function public.claim_game_mission(p_mission_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := now();
  v_period_start timestamptz;
  v_progress integer;
  v_target integer;
  v_soft_points numeric(14, 2);
  v_xp integer;
  v_energy integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_mission_key in ('daily_market', 'city_processor') then
    v_period_start := date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC';
  elsif p_mission_key = 'cycle_trader' then
    v_period_start := date_trunc('week', v_now at time zone 'UTC') at time zone 'UTC';
  else
    raise exception 'Unknown mission';
  end if;
  if p_mission_key = 'daily_market' then
    select count(*) into v_progress from public.market_sales
    where seller_id = v_user_id and created_at >= v_period_start;
    v_target := 1; v_soft_points := 3; v_xp := 10; v_energy := 2;
  elsif p_mission_key = 'city_processor' then
    select count(*) into v_progress from public.market_sales
    where seller_id = v_user_id and created_at >= v_period_start
      and item_key in ('rice', 'cornmeal', 'tomato_tin', 'preserves', 'eggs', 'milk', 'meal', 'chilled_milk', 'chilled_tin');
    v_target := 1; v_soft_points := 5; v_xp := 15; v_energy := 3;
  else
    select coalesce(sum(quantity), 0)::integer into v_progress from public.market_sales
    where seller_id = v_user_id and created_at >= v_period_start;
    v_target := 5; v_soft_points := 12; v_xp := 35; v_energy := 5;
  end if;
  if v_progress < v_target then raise exception 'Mission objective is not complete'; end if;
  insert into public.game_mission_claims (user_id, mission_key, period_start)
  values (v_user_id, p_mission_key, v_period_start)
  on conflict do nothing;
  if not found then raise exception 'Mission reward already claimed'; end if;
  insert into public.wallets (user_id) values (v_user_id) on conflict (user_id) do nothing;
  update public.wallets set soft_points = coalesce(soft_points, 0) + v_soft_points where user_id = v_user_id;
  insert into public.character_profiles (user_id) values (v_user_id) on conflict (user_id) do nothing;
  update public.character_profiles
  set character_xp = character_xp + v_xp,
      character_level = greatest(character_level, 1 + ((character_xp + v_xp) / 100)),
      stamina = least(100, stamina + v_energy),
      updated_at = v_now
  where user_id = v_user_id;
  return jsonb_build_object('soft_points', v_soft_points, 'character_xp', v_xp, 'energy', v_energy);
end;
$$;
revoke all on function public.get_game_missions() from public, anon;
grant execute on function public.get_game_missions() to authenticated;
revoke all on function public.claim_game_mission(text) from public, anon;
grant execute on function public.claim_game_mission(text) to authenticated;

create table if not exists public.game_chat_messages (
  id bigint generated by default as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  channel text not null check (channel in ('global', 'guild', 'pinned')),
  body text not null check (char_length(btrim(body)) between 1 and 180),
  created_at timestamptz not null default now()
);
create index if not exists game_chat_messages_channel_created_idx
  on public.game_chat_messages (channel, created_at desc);
alter table public.game_chat_messages enable row level security;
revoke all on public.game_chat_messages from anon, authenticated;
grant select, insert on public.game_chat_messages to authenticated;
grant update (channel) on public.game_chat_messages to authenticated;
grant delete on public.game_chat_messages to authenticated;
drop policy if exists game_chat_read_authenticated on public.game_chat_messages;
create policy game_chat_read_authenticated on public.game_chat_messages for select to authenticated using (true);
drop policy if exists game_chat_insert_own on public.game_chat_messages;
create policy game_chat_insert_own on public.game_chat_messages for insert to authenticated
  with check (user_id = auth.uid() and channel in ('global', 'guild') and char_length(btrim(body)) between 1 and 180);
drop policy if exists game_chat_pin_super_admin on public.game_chat_messages;
create policy game_chat_pin_super_admin on public.game_chat_messages for update to authenticated
  using (public.is_etap_super_admin())
  with check (public.is_etap_super_admin() and channel = 'pinned');
drop policy if exists game_chat_delete_super_admin on public.game_chat_messages;
create policy game_chat_delete_super_admin on public.game_chat_messages for delete to authenticated
  using (public.is_etap_super_admin());

create or replace function public.enforce_game_chat_rate_limit()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  new.created_at := now();
  if char_length(btrim(new.body)) not between 1 and 180 then
    raise exception 'Chat messages must be 1 to 180 characters';
  end if;
  perform pg_advisory_xact_lock(hashtextextended(new.user_id::text, 0));
  if (select count(*) from public.game_chat_messages
      where user_id = new.user_id and created_at > now() - interval '1 minute') >= 6 then
    raise exception 'Chat cooldown: maximum 6 messages per minute';
  end if;
  return new;
end;
$$;
drop trigger if exists game_chat_rate_limit on public.game_chat_messages;
create trigger game_chat_rate_limit before insert on public.game_chat_messages
for each row execute function public.enforce_game_chat_rate_limit();

do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'game_chat_messages'
     ) then
    alter publication supabase_realtime add table public.game_chat_messages;
  end if;
end;
$$;

notify pgrst, 'reload schema';
