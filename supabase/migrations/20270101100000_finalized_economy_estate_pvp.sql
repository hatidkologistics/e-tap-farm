alter table public.wallets
  add column if not exists b_tokens numeric(14, 2) not null default 0
    check (b_tokens >= 0);

alter table public.admin_audit_logs
  add column if not exists details jsonb not null default '{}'::jsonb;

create table if not exists public.estate_objects (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  object_key text not null,
  item_key text not null,
  x smallint not null check (x between 0 and 15),
  y smallint not null check (y between 0 and 15),
  effective_paid_b numeric(14, 2) not null default 0 check (effective_paid_b >= 0),
  purchased_at timestamptz not null default now(),
  sold_at timestamptz,
  unique (user_id, object_key)
);
create unique index if not exists estate_objects_live_tile_key
  on public.estate_objects (user_id, x, y) where sold_at is null;

alter table public.estate_objects enable row level security;
revoke all on public.estate_objects from anon, authenticated;
grant select on public.estate_objects to authenticated;
drop policy if exists estate_objects_read_owner on public.estate_objects;
create policy estate_objects_read_owner on public.estate_objects
  for select to authenticated using (user_id = auth.uid());

create table if not exists public.economy_daily_caps (
  user_id uuid not null references auth.users(id) on delete cascade,
  utc_day date not null,
  rc_converted numeric(14, 2) not null default 0 check (rc_converted >= 0),
  rc_shards numeric(14, 2) not null default 0 check (rc_shards >= 0),
  primary key (user_id, utc_day)
);
alter table public.economy_daily_caps enable row level security;
revoke all on public.economy_daily_caps from anon, authenticated;
create table if not exists public.economy_action_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  action text not null,
  created_at timestamptz not null default now(),
  primary key (user_id, idempotency_key)
);
alter table public.economy_action_keys enable row level security;
revoke all on public.economy_action_keys from anon, authenticated;
create table if not exists public.estate_purchase_keys (
  user_id uuid not null references auth.users(id) on delete cascade,
  idempotency_key text not null,
  object_id uuid not null references public.estate_objects(id),
  primary key (user_id, idempotency_key)
);
alter table public.estate_purchase_keys enable row level security;
revoke all on public.estate_purchase_keys from anon, authenticated;

create table if not exists public.economy_vouchers (
  id uuid primary key default gen_random_uuid(),
  idempotency_key text not null unique,
  item_ids text[] not null,
  discount_pct numeric(5, 2) not null check (discount_pct between 0 and 25),
  expires_at timestamptz not null,
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now()
);
alter table public.economy_vouchers enable row level security;
revoke all on public.economy_vouchers from anon, authenticated;

create table if not exists public.pvp_matches (
  id uuid primary key default gen_random_uuid(),
  entry_fee_b numeric(14, 2) not null check (entry_fee_b between 10 and 100),
  status text not null default 'waiting' check (status in ('waiting', 'active', 'settled', 'forfeit', 'cancelled')),
  started_at timestamptz,
  ends_at timestamptz,
  settled_at timestamptz,
  created_at timestamptz not null default now()
);
create table if not exists public.pvp_match_players (
  match_id uuid not null references public.pvp_matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  score numeric(7, 2) not null default 0 check (score between 0 and 100),
  action_count integer not null default 0 check (action_count between 0 and 30),
  last_action_at timestamptz,
  last_action_type text,
  forfeited_at timestamptz,
  primary key (match_id, user_id)
);
create table if not exists public.pvp_action_keys (
  idempotency_key text primary key,
  match_id uuid not null references public.pvp_matches(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
create table if not exists public.pvp_settlements (
  idempotency_key text primary key,
  match_id uuid not null unique references public.pvp_matches(id),
  result jsonb not null,
  created_at timestamptz not null default now()
);
create table if not exists public.pvp_pair_history (
  player_one uuid not null references auth.users(id) on delete cascade,
  player_two uuid not null references auth.users(id) on delete cascade,
  last_match_at timestamptz not null,
  primary key (player_one, player_two),
  check (player_one < player_two)
);
create table if not exists public.pvp_gameplay_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null check (action in ('plant', 'craft', 'harvest')),
  completion_pct numeric(5, 2) not null check (completion_pct between 0 and 100),
  created_at timestamptz not null default now(),
  consumed_by_match uuid references public.pvp_matches(id),
  rc_claimed_at timestamptz
);
alter table public.pvp_gameplay_events enable row level security;
revoke all on public.pvp_gameplay_events from anon, authenticated;

alter table public.farm_slots
  add column if not exists durability smallint not null default 100
    check (durability between 0 and 100);

create table if not exists public.farm_seed_catalog (
  item_key text primary key,
  growth_tier text not null check (growth_tier in ('Quick', 'Medium', 'Long')),
  growth_minutes integer not null check (growth_minutes > 0),
  care_interval_minutes integer not null check (care_interval_minutes > 0),
  care_reduction_minutes integer not null check (care_reduction_minutes > 0),
  care_cost_multiplier numeric(5, 2) not null check (care_cost_multiplier >= 1),
  durability_decay smallint not null check (durability_decay > 0)
);
insert into public.farm_seed_catalog
  (item_key, growth_tier, growth_minutes, care_interval_minutes, care_reduction_minutes, care_cost_multiplier, durability_decay)
values
  ('palay', 'Quick', 20, 10, 5, 1, 4),
  ('kamote', 'Quick', 15, 8, 4, 1, 4),
  ('mais', 'Quick', 30, 15, 8, 1, 4),
  ('kamatis', 'Medium', 60, 30, 15, 2, 8),
  ('sibuyas', 'Medium', 120, 45, 30, 2, 8),
  ('kape', 'Medium', 180, 60, 45, 2, 8),
  ('mangga', 'Long', 360, 120, 90, 3, 12),
  ('cacao', 'Long', 720, 240, 180, 3, 12),
  ('manok', 'Long', 720, 480, 180, 3, 12),
  ('pato', 'Long', 840, 480, 210, 3, 12),
  ('kambing', 'Long', 1080, 600, 270, 3, 12),
  ('baboy', 'Long', 1200, 600, 300, 3, 12),
  ('baka', 'Long', 1440, 720, 360, 3, 12),
  ('kalabaw', 'Long', 1560, 720, 390, 3, 12),
  ('pugo', 'Long', 480, 360, 120, 3, 12)
on conflict (item_key) do update set
  growth_tier = excluded.growth_tier,
  growth_minutes = excluded.growth_minutes,
  care_interval_minutes = excluded.care_interval_minutes,
  care_reduction_minutes = excluded.care_reduction_minutes,
  care_cost_multiplier = excluded.care_cost_multiplier,
  durability_decay = excluded.durability_decay;
alter table public.farm_seed_catalog enable row level security;
revoke all on public.farm_seed_catalog from anon, authenticated;
grant select on public.farm_seed_catalog to authenticated;

create or replace function public.etap_apply_seed_timer()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_growth_minutes integer;
begin
  if tg_op = 'INSERT' then
    select growth_minutes into v_growth_minutes from public.farm_seed_catalog where item_key = new.item_key;
    if v_growth_minutes is null then raise exception 'Seed is missing from the server catalog'; end if;
    new.ready_at := new.planted_at + v_growth_minutes * interval '1 minute';
  else
    if new.item_key is distinct from old.item_key or new.planted_at is distinct from old.planted_at then
      select growth_minutes into v_growth_minutes from public.farm_seed_catalog where item_key = new.item_key;
      if v_growth_minutes is null then raise exception 'Seed is missing from the server catalog'; end if;
      new.ready_at := new.planted_at + v_growth_minutes * interval '1 minute';
    end if;
    if new.cycle_expires_at is distinct from old.cycle_expires_at then new.durability := 100; end if;
  end if;
  return new;
end;
$$;
drop trigger if exists etap_apply_seed_timer on public.farm_slots;
create trigger etap_apply_seed_timer before insert or update on public.farm_slots
for each row execute function public.etap_apply_seed_timer();

create or replace function public.etap_log_farm_plant_for_sprint()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  if tg_op = 'INSERT' then
    insert into public.pvp_gameplay_events (user_id, action, completion_pct)
    values (new.user_id, 'plant', least(100, round(new.item_count * 100.0 / 6, 2)));
  elsif new.planted_at is distinct from old.planted_at then
    insert into public.pvp_gameplay_events (user_id, action, completion_pct)
    values (new.user_id, 'plant', least(100, round(new.item_count * 100.0 / 6, 2)));
  end if;
  return new;
end;
$$;
drop trigger if exists etap_log_farm_plant_for_sprint on public.farm_slots;
create trigger etap_log_farm_plant_for_sprint after insert or update on public.farm_slots
for each row execute function public.etap_log_farm_plant_for_sprint();

create or replace function public.etap_log_inventory_for_sprint()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_delta integer;
  v_action text;
begin
  if new.inventory_type <> 'produce' then return new; end if;
  if tg_op = 'INSERT' then v_delta := new.quantity;
  else v_delta := new.quantity - old.quantity; end if;
  if v_delta <= 0 then return new; end if;
  v_action := case when new.item_key in (
    'palay', 'kamote', 'mais', 'kamatis', 'sibuyas', 'kape', 'mangga', 'cacao',
    'manok', 'pato', 'kambing', 'baboy', 'baka', 'kalabaw', 'pugo'
  ) then 'harvest' else 'craft' end;
  insert into public.pvp_gameplay_events (user_id, action, completion_pct)
  values (new.user_id, v_action, least(100, v_delta * 10));
  return new;
end;
$$;
drop trigger if exists etap_log_inventory_for_sprint on public.farm_inventory;
create trigger etap_log_inventory_for_sprint after insert or update on public.farm_inventory
for each row execute function public.etap_log_inventory_for_sprint();

create or replace function public.care_farm_slot(p_slot_index integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_slot public.farm_slots%rowtype;
  v_seed public.farm_seed_catalog%rowtype;
  v_level integer;
  v_cost numeric(14, 2);
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_slot_index is null or p_slot_index not between 0 and 8 then raise exception 'Invalid farm slot'; end if;
  select * into v_slot from public.farm_slots where user_id = v_user_id and slot_index = p_slot_index for update;
  if not found then raise exception 'Farm slot not found'; end if;
  if not exists (select 1 from public.farm_slot_entitlements a where a.user_id = v_user_id
    and a.slot_index = p_slot_index and (a.access_type = 'owned' or a.lease_expires_at > v_now)) then
    raise exception 'Farm slot rent expired; renew the slot first';
  end if;
  select * into v_seed from public.farm_seed_catalog where item_key = v_slot.item_key;
  if not found then raise exception 'Unknown farm item'; end if;
  if v_slot.care_count >= 3 then raise exception 'Care limit reached for this cycle'; end if;
  if v_slot.durability <= 0 then raise exception 'This plot is worn out; renew the farm cycle to restore it'; end if;
  if v_slot.last_cared_at is not null and v_slot.last_cared_at + v_seed.care_interval_minutes * interval '1 minute' > v_now then
    raise exception 'Care interval has not elapsed';
  end if;
  select greatest(1, coalesce(character_level, 1)) into v_level from public.character_profiles where user_id = v_user_id;
  v_cost := greatest(1, coalesce(v_level, 1)) * v_slot.item_count * v_seed.care_cost_multiplier;
  update public.wallets set soft_points = soft_points - v_cost
    where user_id = v_user_id and soft_points >= v_cost;
  if not found then raise exception 'Insufficient soft points for proportional water or feed cost'; end if;
  update public.farm_slots set
    ready_at = greatest(v_now, ready_at) - v_seed.care_reduction_minutes * interval '1 minute',
    care_count = care_count + 1,
    last_cared_at = v_now,
    durability = greatest(0, durability - v_seed.durability_decay),
    updated_at = v_now
  where user_id = v_user_id and slot_index = p_slot_index returning * into v_slot;
  return to_jsonb(v_slot);
end;
$$;
revoke all on function public.care_farm_slot(integer) from public, anon;
grant execute on function public.care_farm_slot(integer) to authenticated;
alter table public.pvp_matches enable row level security;
alter table public.pvp_match_players enable row level security;
alter table public.pvp_action_keys enable row level security;
alter table public.pvp_settlements enable row level security;
alter table public.pvp_pair_history enable row level security;
revoke all on public.pvp_matches, public.pvp_match_players, public.pvp_action_keys,
  public.pvp_settlements, public.pvp_pair_history from anon, authenticated;
grant select on public.pvp_matches, public.pvp_match_players to authenticated;
drop policy if exists pvp_matches_read_player on public.pvp_matches;
create policy pvp_matches_read_player on public.pvp_matches for select to authenticated
  using (exists (select 1 from public.pvp_match_players p where p.match_id = id and p.user_id = auth.uid()));
drop policy if exists pvp_players_read_player on public.pvp_match_players;
create policy pvp_players_read_player on public.pvp_match_players for select to authenticated
  using (user_id = auth.uid());

create or replace function public.has_guild_house(p_user_id uuid default auth.uid())
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select p_user_id is not null and (p_user_id = auth.uid() or public.is_etap_super_admin()) and exists (
    select 1 from public.estate_objects
    where user_id = p_user_id and item_key = 'guild_house' and sold_at is null
  );
$$;
revoke all on function public.has_guild_house(uuid) from public, anon;
grant execute on function public.has_guild_house(uuid) to authenticated;

create or replace function public.get_estate()
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  insert into public.estate_objects (user_id, object_key, item_key, x, y)
  select v_user_id, 'farm:' || slot_number, 'farm_slot', (slot_number % 4)::smallint,
    (slot_number / 4)::smallint
  from generate_series(0, 8) as slots(slot_number)
  on conflict (user_id, object_key) do nothing;
  insert into public.estate_objects (user_id, object_key, item_key, x, y)
  values
    (v_user_id, 'city:mill', 'mill', 6, 1),
    (v_user_id, 'city:cannery', 'cannery', 8, 2),
    (v_user_id, 'city:kitchen', 'kitchen', 10, 4),
    (v_user_id, 'city:coop_barn', 'coop_barn', 7, 6),
    (v_user_id, 'city:cold_storage', 'cold_storage', 11, 7)
  on conflict (user_id, object_key) do nothing;
  return jsonb_build_object(
    'objects', coalesce((
      select jsonb_agg(to_jsonb(o) order by o.y, o.x)
      from public.estate_objects o where o.user_id = v_user_id and o.sold_at is null
    ), '[]'::jsonb),
    'parcels', jsonb_build_object('width', 16, 'height', 16),
    'has_guild_house', public.has_guild_house(v_user_id)
  );
end;
$$;
revoke all on function public.get_estate() from public, anon;
grant execute on function public.get_estate() to authenticated;

create or replace function public.move_estate_object(p_object_id uuid, p_x integer, p_y integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_object public.estate_objects%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_x is null or p_y is null or p_x not between 0 and 15 or p_y not between 0 and 15 then
    raise exception 'Estate tile is outside the expanded land parcel';
  end if;
  perform 1 from public.estate_objects where user_id = v_user_id for update;
  select * into v_object from public.estate_objects
    where id = p_object_id and user_id = v_user_id and sold_at is null for update;
  if not found then raise exception 'Estate object not found'; end if;
  if v_object.object_key like 'farm:%' or v_object.object_key like 'city:%' then
    raise exception 'Starter estate placements cannot be sold';
  end if;
  if exists (select 1 from public.estate_objects
    where user_id = v_user_id and id <> p_object_id and sold_at is null and x = p_x and y = p_y) then
    raise exception 'That estate tile is occupied';
  end if;
  update public.estate_objects set x = p_x, y = p_y
    where id = p_object_id and user_id = v_user_id returning * into v_object;
  return to_jsonb(v_object);
end;
$$;
revoke all on function public.move_estate_object(uuid, integer, integer) from public, anon;
grant execute on function public.move_estate_object(uuid, integer, integer) to authenticated;

create or replace function public.buy_estate_object(p_item_key text, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_price numeric(14, 2);
  v_object_key text;
  v_object public.estate_objects%rowtype;
  v_object_id uuid;
  v_x integer;
  v_y integer;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if nullif(btrim(p_idempotency_key), '') is null then raise exception 'Idempotency key is required'; end if;
  v_price := case
    when p_item_key = 'guild_house' then 750
    when p_item_key = 'mill' then 350
    when p_item_key = 'cannery' then 700
    when p_item_key = 'kitchen' then 500
    when p_item_key = 'coop_barn' then 400
    when p_item_key = 'cold_storage' then 2000
    when p_item_key = 'flower_bed' then 20
    when p_item_key = 'lamp' then 80
    when p_item_key = 'tree' then 150
    when p_item_key = 'fountain' then 500
    when p_item_key = 'statue' then 1000
    else null end;
  if v_price is null then raise exception 'Item is not available in the estate shop'; end if;
  select o.* into v_object from public.estate_purchase_keys k
  join public.estate_objects o on o.id = k.object_id
  where k.user_id = v_user_id and k.idempotency_key = p_idempotency_key;
  if found then
    if v_object.item_key <> p_item_key then raise exception 'Idempotency key was already used for a different estate item'; end if;
    return jsonb_build_object('id', v_object.id, 'item_key', v_object.item_key,
      'price_b', v_object.effective_paid_b, 'x', v_object.x, 'y', v_object.y);
  end if;
  v_object_key := 'shop:' || p_item_key || ':' || p_idempotency_key;
  if p_item_key = 'guild_house'
     and exists (select 1 from public.estate_objects where user_id = v_user_id and item_key = p_item_key and sold_at is null) then
    raise exception 'This building is already owned';
  end if;
  update public.wallets set b_tokens = b_tokens - v_price
    where user_id = v_user_id and b_tokens >= v_price;
  if not found then raise exception 'Insufficient B💎 balance'; end if;
  select candidate_x, candidate_y into v_x, v_y
  from (
    select xs.x as candidate_x, ys.y as candidate_y from generate_series(0, 15) as xs(x)
      cross join generate_series(0, 15) as ys(y)
    where not exists (select 1 from public.estate_objects o
      where o.user_id = v_user_id and o.sold_at is null and o.x = xs.x and o.y = ys.y)
    order by ys.y, xs.x
    limit 1
  ) free_tile;
  if v_x is null then raise exception 'No free estate tile is available'; end if;
  insert into public.estate_objects (user_id, object_key, item_key, x, y, effective_paid_b)
  values (v_user_id, v_object_key, p_item_key, v_x, v_y, v_price)
  returning id into v_object_id;
  insert into public.estate_purchase_keys (user_id, idempotency_key, object_id)
    values (v_user_id, p_idempotency_key, v_object_id);
  return jsonb_build_object('id', v_object_id, 'item_key', p_item_key, 'price_b', v_price, 'x', v_x, 'y', v_y);
end;
$$;
revoke all on function public.buy_estate_object(text, text) from public, anon;
grant execute on function public.buy_estate_object(text, text) to authenticated;

create or replace function public.sell_estate_object(p_object_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_object public.estate_objects%rowtype;
  v_refund numeric(14, 2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_object from public.estate_objects
    where id = p_object_id and user_id = v_user_id and sold_at is null for update;
  if not found then raise exception 'Estate object not found'; end if;
  if v_object.purchased_at + interval '24 hours' > clock_timestamp() then
    raise exception 'Estate items can be sold after a 24-hour cooldown';
  end if;
  v_refund := floor(v_object.effective_paid_b * 0.50);
  update public.wallets set b_tokens = b_tokens + v_refund where user_id = v_user_id;
  update public.estate_objects set sold_at = clock_timestamp() where id = p_object_id;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id, details)
  values (v_user_id, 'estate_object_sold', 'estate_objects', p_object_id::text,
    jsonb_build_object('item_key', v_object.item_key, 'refund_b', v_refund));
  return jsonb_build_object('sold', true, 'refund_b', v_refund, 'guild_house_eligibility', public.has_guild_house(v_user_id));
end;
$$;
revoke all on function public.sell_estate_object(uuid) from public, anon;
grant execute on function public.sell_estate_object(uuid) to authenticated;

create or replace function public.award_rc_quest(p_amount numeric, p_reason text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_day date := (clock_timestamp() at time zone 'UTC')::date;
  v_awarded numeric(14, 2);
  v_event public.pvp_gameplay_events%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not public.has_guild_house(v_user_id) then raise exception 'Guild House ownership is required for RC🪙 quests'; end if;
  if p_amount is null or p_amount <= 0 or p_amount > 5 then raise exception 'Quest shard award must be between 0 and 5'; end if;
  if p_reason not in ('plant', 'craft', 'harvest') then raise exception 'Invalid RC🪙 quest'; end if;
  select * into v_event from public.pvp_gameplay_events
    where user_id = v_user_id and action = p_reason and rc_claimed_at is null
      and created_at >= clock_timestamp() - interval '24 hours'
    order by created_at desc limit 1 for update skip locked;
  if not found then raise exception 'Complete an unclaimed server-recorded quest first'; end if;
  insert into public.economy_daily_caps (user_id, utc_day) values (v_user_id, v_day)
  on conflict (user_id, utc_day) do nothing;
  select least(p_amount, v_event.completion_pct / 20, greatest(0, 10 - rc_shards)) into v_awarded
    from public.economy_daily_caps where user_id = v_user_id and utc_day = v_day for update;
  update public.economy_daily_caps set rc_shards = rc_shards + v_awarded
    where user_id = v_user_id and utc_day = v_day;
  update public.pvp_gameplay_events set rc_claimed_at = clock_timestamp() where id = v_event.id;
  update public.wallets set reward_credits = reward_credits + v_awarded where user_id = v_user_id;
  if not found then raise exception 'Wallet not found'; end if;
  return jsonb_build_object('awarded_rc', v_awarded, 'daily_shard_cap', 10, 'reason', p_reason);
end;
$$;
revoke all on function public.award_rc_quest(numeric, text) from public, anon;
grant execute on function public.award_rc_quest(numeric, text) to authenticated;

create or replace function public.convert_rc_to_b(p_amount numeric, p_idempotency_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_day date := (clock_timestamp() at time zone 'UTC')::date;
  v_burn numeric(14, 2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if not public.has_guild_house(v_user_id) then raise exception 'Guild House ownership is required to convert RC🪙'; end if;
  if p_amount is null or p_amount < 1 or p_amount > 100 then raise exception 'Conversion amount must be between 1 and 100 RC🪙'; end if;
  if nullif(btrim(p_idempotency_key), '') is null then raise exception 'Idempotency key is required'; end if;
  insert into public.economy_action_keys (user_id, idempotency_key, action)
    values (v_user_id, p_idempotency_key, 'rc_to_b');
  insert into public.economy_daily_caps (user_id, utc_day) values (v_user_id, v_day)
    on conflict (user_id, utc_day) do nothing;
  perform 1 from public.economy_daily_caps where user_id = v_user_id and utc_day = v_day for update;
  if (select rc_converted from public.economy_daily_caps where user_id = v_user_id and utc_day = v_day) + p_amount > 100 then
    raise exception 'Daily RC🪙 conversion cap exceeded';
  end if;
  update public.wallets set reward_credits = reward_credits - p_amount, b_tokens = b_tokens + round(p_amount * 0.90, 2)
    where user_id = v_user_id and reward_credits >= p_amount;
  if not found then raise exception 'Insufficient RC🪙 balance'; end if;
  v_burn := p_amount - round(p_amount * 0.90, 2);
  update public.economy_daily_caps set rc_converted = rc_converted + p_amount
    where user_id = v_user_id and utc_day = v_day;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id, details)
  values (v_user_id, 'rc_to_b_conversion', 'wallets', v_user_id::text,
    jsonb_build_object('idempotency_key', p_idempotency_key, 'rc_spent', p_amount, 'b_credited', round(p_amount * 0.90, 2), 'burned_rc', v_burn));
  return jsonb_build_object('rc_spent', p_amount, 'b_credited', round(p_amount * 0.90, 2), 'burned_rc', v_burn);
end;
$$;
revoke all on function public.convert_rc_to_b(numeric, text) from public, anon;
grant execute on function public.convert_rc_to_b(numeric, text) to authenticated;

create or replace function public.admin_create_economy_voucher(
  p_item_ids text[], p_discount_pct numeric, p_expires_at timestamptz, p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_voucher public.economy_vouchers%rowtype;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  if nullif(btrim(p_idempotency_key), '') is null then raise exception 'Idempotency key is required'; end if;
  if p_discount_pct is null or p_discount_pct <= 0 or p_discount_pct > 25 then raise exception 'Voucher discount cannot exceed 25%'; end if;
  if p_expires_at is null or p_expires_at <= clock_timestamp() then raise exception 'Voucher expiry must be in the future'; end if;
  if coalesce(cardinality(p_item_ids), 0) = 0 or cardinality(p_item_ids) > 25 then raise exception 'Select between 1 and 25 decorations'; end if;
  if exists (select 1 from unnest(p_item_ids) item where item not in ('flower_bed', 'lamp', 'fountain', 'tree', 'statue')) then
    raise exception 'Voucher selection contains an unsupported decoration';
  end if;
  insert into public.economy_vouchers (idempotency_key, item_ids, discount_pct, expires_at, created_by)
  values (p_idempotency_key, p_item_ids, p_discount_pct, p_expires_at, auth.uid())
  on conflict (idempotency_key) do nothing
  returning * into v_voucher;
  if v_voucher.id is null then
    select * into v_voucher from public.economy_vouchers where idempotency_key = p_idempotency_key;
    if v_voucher.created_by <> auth.uid()
       or v_voucher.item_ids is distinct from p_item_ids
       or v_voucher.discount_pct is distinct from p_discount_pct
       or v_voucher.expires_at is distinct from p_expires_at then
      raise exception 'Idempotency key was already used with different voucher settings';
    end if;
  else
    insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id, details)
    values (auth.uid(), 'economy_voucher_created', 'economy_vouchers', v_voucher.id::text,
      jsonb_build_object('voucher_id', v_voucher.id, 'item_ids', v_voucher.item_ids,
        'discount_pct', v_voucher.discount_pct, 'expires_at', v_voucher.expires_at,
        'created_by', v_voucher.created_by, 'idempotency_key', v_voucher.idempotency_key));
  end if;
  return to_jsonb(v_voucher);
end;
$$;
revoke all on function public.admin_create_economy_voucher(text[], numeric, timestamptz, text) from public, anon;
grant execute on function public.admin_create_economy_voucher(text[], numeric, timestamptz, text) to authenticated;

create or replace function public.admin_get_treasury_health()
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_float numeric(14, 2);
  v_cap numeric(14, 2);
  v_pending numeric(14, 2);
  v_pending_today numeric(14, 2);
  v_queued bigint;
  v_color text;
  v_day_start timestamptz := date_trunc('day', clock_timestamp() at time zone 'UTC') at time zone 'UTC';
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Super admin access required'; end if;
  select coalesce(sum(amount_php), 0) into v_float from public.treasury_ledger;
  v_cap := round(v_float * 0.20, 2);
  select coalesce(sum(amount_php), 0), count(*) into v_pending, v_queued
    from public.cash_out_requests where status = 'pending';
  select coalesce(sum(amount_php), 0) into v_pending_today from public.cash_out_requests
    where status = 'pending' and created_at >= v_day_start;
  v_color := case when v_pending > v_float or v_pending_today > v_cap then 'Red'
    when v_queued > 0 or v_pending_today > v_cap * 0.80 then 'Yellow'
    else 'Green' end;
  return jsonb_build_object('color', v_color, 'float_php', v_float, 'daily_cap_php', v_cap,
    'pending_php', v_pending, 'today_pending_php', v_pending_today,
    'pending_count', v_queued, 'utc_day', (clock_timestamp() at time zone 'UTC')::date);
end;
$$;
revoke all on function public.admin_get_treasury_health() from public, anon;
grant execute on function public.admin_get_treasury_health() to authenticated;

create or replace function public.start_pvp_match(p_entry_fee_b numeric)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.pvp_matches%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_entry_fee_b is null or p_entry_fee_b not between 10 and 100 then raise exception 'Sprint entry is 10–100 B💎'; end if;
  perform 1 from public.wallets where user_id = v_user_id for update;
  if not found then raise exception 'Wallet not found'; end if;
  if exists (select 1 from public.pvp_match_players p join public.pvp_matches m on m.id = p.match_id
    where p.user_id = v_user_id and m.status in ('waiting', 'active')) then
    raise exception 'Finish or close your existing match before creating another';
  end if;
  update public.wallets set b_tokens = b_tokens - p_entry_fee_b where user_id = v_user_id and b_tokens >= p_entry_fee_b;
  if not found then raise exception 'Insufficient B💎 for the match entry'; end if;
  insert into public.pvp_matches (entry_fee_b) values (p_entry_fee_b) returning * into v_match;
  insert into public.pvp_match_players (match_id, user_id) values (v_match.id, v_user_id);
  return jsonb_build_object('match_id', v_match.id, 'status', v_match.status, 'entry_fee_b', v_match.entry_fee_b);
end;
$$;
revoke all on function public.start_pvp_match(numeric) from public, anon;
grant execute on function public.start_pvp_match(numeric) to authenticated;

create or replace function public.cancel_pvp_match(p_match_id uuid)
returns void
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.pvp_matches%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select m.* into v_match from public.pvp_matches m
  join public.pvp_match_players p on p.match_id = m.id and p.user_id = v_user_id
  where m.id = p_match_id for update of m;
  if not found or v_match.status <> 'waiting' then raise exception 'Only your waiting room can be cancelled'; end if;
  update public.wallets set b_tokens = b_tokens + v_match.entry_fee_b where user_id = v_user_id;
  update public.pvp_matches set status = 'cancelled', settled_at = clock_timestamp() where id = p_match_id;
end;
$$;
revoke all on function public.cancel_pvp_match(uuid) from public, anon;
grant execute on function public.cancel_pvp_match(uuid) to authenticated;

create or replace function public.join_pvp_match(p_match_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.pvp_matches%rowtype;
  v_opponent uuid;
  v_now timestamptz := clock_timestamp();
  v_one uuid;
  v_two uuid;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  perform 1 from public.wallets where user_id = v_user_id for update;
  if not found then raise exception 'Wallet not found'; end if;
  select * into v_match from public.pvp_matches where id = p_match_id for update;
  if not found or v_match.status <> 'waiting' then raise exception 'Match is not accepting a player'; end if;
  select user_id into v_opponent from public.pvp_match_players where match_id = p_match_id;
  if v_opponent = v_user_id then raise exception 'A second player is required'; end if;
  if exists (select 1 from public.pvp_match_players p join public.pvp_matches m on m.id = p.match_id
    where p.user_id = v_user_id and m.status in ('waiting', 'active')) then
    raise exception 'Finish or close your existing match before joining another';
  end if;
  if exists (select 1 from public.pvp_match_players where match_id = p_match_id and user_id = v_user_id) then
    raise exception 'Player already joined this match';
  end if;
  v_one := least(v_opponent, v_user_id);
  v_two := greatest(v_opponent, v_user_id);
  if exists (select 1 from public.pvp_pair_history
    where player_one = v_one and player_two = v_two and last_match_at > v_now - interval '24 hours') then
    raise exception 'This opponent pair is cooling down to prevent win trading';
  end if;
  update public.wallets set b_tokens = b_tokens - v_match.entry_fee_b
    where user_id = v_user_id and b_tokens >= v_match.entry_fee_b;
  if not found then raise exception 'Insufficient B💎 for the match entry'; end if;
  insert into public.pvp_match_players (match_id, user_id) values (p_match_id, v_user_id);
  update public.pvp_matches set status = 'active', started_at = v_now, ends_at = v_now + interval '60 seconds'
    where id = p_match_id returning * into v_match;
  return jsonb_build_object('match_id', v_match.id, 'status', v_match.status,
    'started_at', v_match.started_at, 'ends_at', v_match.ends_at, 'entry_fee_b', v_match.entry_fee_b);
end;
$$;
revoke all on function public.join_pvp_match(uuid) from public, anon;
grant execute on function public.join_pvp_match(uuid) to authenticated;

create or replace function public.list_waiting_pvp_matches()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(jsonb_build_object(
    'match_id', m.id, 'entry_fee_b', m.entry_fee_b, 'created_at', m.created_at
  ) order by m.created_at), '[]'::jsonb)
  from public.pvp_matches m
  where m.status = 'waiting' and not exists (
    select 1 from public.pvp_match_players p where p.match_id = m.id and p.user_id = auth.uid()
  );
$$;
revoke all on function public.list_waiting_pvp_matches() from public, anon;
grant execute on function public.list_waiting_pvp_matches() to authenticated;

create or replace function public.get_pvp_match_status(p_match_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public, pg_temp
as $$
declare
  v_match public.pvp_matches%rowtype;
  v_players jsonb;
begin
  if auth.uid() is null or not exists (
    select 1 from public.pvp_match_players where match_id = p_match_id and user_id = auth.uid()
  ) then raise exception 'Match participation required'; end if;
  select * into v_match from public.pvp_matches where id = p_match_id;
  select coalesce(jsonb_agg(jsonb_build_object('user_id', user_id, 'score', score,
    'action_count', action_count, 'forfeited', forfeited_at is not null)), '[]'::jsonb)
    into v_players from public.pvp_match_players where match_id = p_match_id;
  return jsonb_build_object('match_id', v_match.id, 'status', v_match.status,
    'entry_fee_b', v_match.entry_fee_b, 'started_at', v_match.started_at,
    'ends_at', v_match.ends_at, 'players', v_players);
end;
$$;
revoke all on function public.get_pvp_match_status(uuid) from public, anon;
grant execute on function public.get_pvp_match_status(uuid) to authenticated;

create or replace function public.list_my_pvp_matches()
returns jsonb
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select coalesce(jsonb_agg(public.get_pvp_match_status(m.id) order by m.created_at desc), '[]'::jsonb)
  from public.pvp_matches m
  join public.pvp_match_players p on p.match_id = m.id
  where p.user_id = auth.uid()
    and (m.status in ('waiting', 'active') or m.settled_at > now() - interval '24 hours');
$$;
revoke all on function public.list_my_pvp_matches() from public, anon;
grant execute on function public.list_my_pvp_matches() to authenticated;

create or replace function public.record_pvp_quest(
  p_match_id uuid, p_action text, p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.pvp_matches%rowtype;
  v_player public.pvp_match_players%rowtype;
  v_event public.pvp_gameplay_events%rowtype;
  v_now timestamptz := clock_timestamp();
  v_points numeric(7, 2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_action not in ('plant', 'craft', 'harvest') then raise exception 'Unsupported sprint quest'; end if;
  if nullif(btrim(p_idempotency_key), '') is null then raise exception 'Idempotency key is required'; end if;
  select * into v_match from public.pvp_matches where id = p_match_id for update;
  if not found or v_match.status <> 'active' or v_now < v_match.started_at or v_now >= v_match.ends_at then
    raise exception 'Sprint is not active';
  end if;
  select * into v_player from public.pvp_match_players where match_id = p_match_id and user_id = v_user_id for update;
  if not found or v_player.forfeited_at is not null then raise exception 'Active match participation required'; end if;
  if v_player.last_action_at is not null and v_now < v_player.last_action_at + interval '1 second' then
    raise exception 'Quest cadence is limited to one action per second';
  end if;
  if v_player.action_count >= 30 then raise exception 'Sprint action limit reached'; end if;
  if v_player.last_action_type = p_action and v_player.action_count >= 3 then
    raise exception 'Vary quest actions to pass the anti-macro check';
  end if;
  select * into v_event from public.pvp_gameplay_events
    where user_id = v_user_id and action = p_action and consumed_by_match is null
      and created_at >= v_match.started_at and created_at <= v_now
    order by created_at desc limit 1 for update skip locked;
  if not found then raise exception 'Complete this server-tracked game quest during the sprint first'; end if;
  update public.pvp_gameplay_events set consumed_by_match = p_match_id where id = v_event.id;
  insert into public.pvp_action_keys (idempotency_key, match_id, user_id)
    values (p_idempotency_key, p_match_id, v_user_id);
  v_points := v_event.completion_pct;
  update public.pvp_match_players set score = least(100, score + v_points),
    action_count = action_count + 1, last_action_at = v_now, last_action_type = p_action
    where match_id = p_match_id and user_id = v_user_id returning * into v_player;
  return jsonb_build_object('score', v_player.score, 'completion_pct', v_event.completion_pct,
    'action_count', v_player.action_count, 'ends_at', v_match.ends_at);
exception when unique_violation then
  raise exception 'This sprint quest was already recorded';
end;
$$;
revoke all on function public.record_pvp_quest(uuid, text, text) from public, anon;
grant execute on function public.record_pvp_quest(uuid, text, text) to authenticated;

create or replace function public.settle_pvp_match(p_match_id uuid, p_forfeit boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_match public.pvp_matches%rowtype;
  v_one public.pvp_match_players%rowtype;
  v_two public.pvp_match_players%rowtype;
  v_pot numeric(14, 2);
  v_winner uuid;
  v_payout numeric(14, 2);
  v_result jsonb;
  v_settlement_key text;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_match from public.pvp_matches where id = p_match_id for update;
  if not found then raise exception 'Match not found'; end if;
  v_settlement_key := 'pvp_settle:' || p_match_id::text;
  select result into v_result from public.pvp_settlements where idempotency_key = v_settlement_key;
  if found then return v_result; end if;
  if v_match.status <> 'active' then raise exception 'Match is not active'; end if;
  if p_forfeit then
    select * into v_one from public.pvp_match_players
      where match_id = p_match_id and user_id = v_user_id for update;
    if not found then raise exception 'Only a match player can forfeit'; end if;
    select * into v_two from public.pvp_match_players
      where match_id = p_match_id and user_id <> v_user_id for update;
    if not found then raise exception 'Opponent not found'; end if;
    update public.pvp_match_players set forfeited_at = clock_timestamp()
      where match_id = p_match_id and user_id = v_user_id;
    v_winner := v_two.user_id;
    v_pot := v_match.entry_fee_b * 2;
    v_payout := floor(v_pot * 0.95 * 100) / 100;
    update public.wallets set b_tokens = b_tokens + v_payout where user_id = v_winner;
    update public.pvp_matches set status = 'forfeit', settled_at = clock_timestamp() where id = p_match_id;
    v_result := jsonb_build_object('match_id', p_match_id, 'winner_id', v_winner, 'payout_b', v_payout, 'rake_b', v_pot - v_payout);
  else
    if clock_timestamp() < v_match.ends_at then raise exception 'Sprint settles after the 60-second timer ends'; end if;
    select * into v_one from public.pvp_match_players where match_id = p_match_id order by user_id limit 1 for update;
    select * into v_two from public.pvp_match_players where match_id = p_match_id and user_id <> v_one.user_id limit 1 for update;
    if v_one.user_id is null or v_two.user_id is null then raise exception 'Both players are required to settle'; end if;
    v_pot := v_match.entry_fee_b * 2;
    if v_one.score = v_two.score then
      v_payout := floor(v_pot * 0.475 * 100) / 100;
      update public.wallets set b_tokens = b_tokens + v_payout where user_id in (v_one.user_id, v_two.user_id);
      v_result := jsonb_build_object('match_id', p_match_id, 'tie', true, 'payout_each_b', v_payout, 'rake_b', v_pot - (v_payout * 2));
    else
      v_winner := case when v_one.score > v_two.score then v_one.user_id else v_two.user_id end;
      v_payout := floor(v_pot * 0.95 * 100) / 100;
      update public.wallets set b_tokens = b_tokens + v_payout where user_id = v_winner;
      v_result := jsonb_build_object('match_id', p_match_id, 'winner_id', v_winner, 'payout_b', v_payout, 'rake_b', v_pot - v_payout);
    end if;
    update public.pvp_matches set status = 'settled', settled_at = clock_timestamp() where id = p_match_id;
  end if;
  insert into public.pvp_settlements (idempotency_key, match_id, result) values (v_settlement_key, p_match_id, v_result);
  insert into public.pvp_pair_history (player_one, player_two, last_match_at)
  values (least(v_one.user_id, v_two.user_id), greatest(v_one.user_id, v_two.user_id), clock_timestamp())
  on conflict (player_one, player_two) do update set last_match_at = excluded.last_match_at;
  insert into public.admin_audit_logs (actor_id, action, entity_table, entity_id, details)
  values (v_user_id, 'pvp_match_settled', 'pvp_matches', p_match_id::text,
    jsonb_build_object('idempotency_key', v_settlement_key, 'settlement', v_result));
  return v_result;
end;
$$;
revoke all on function public.settle_pvp_match(uuid, boolean) from public, anon;
grant execute on function public.settle_pvp_match(uuid, boolean) to authenticated;

create or replace function public.request_cash_out(
  p_amount numeric, p_payment_rail text, p_payout_destination text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_now timestamptz := clock_timestamp();
  v_day_start timestamptz;
  v_wallet public.wallets%rowtype;
  v_is_pure_f2p boolean;
  v_is_eligible boolean;
  v_requested_today numeric(14, 2);
  v_daily_cap numeric(14, 2);
  v_fee numeric(14, 2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_amount is null or p_amount < 100 then raise exception 'Minimum cash-out is PHP 100'; end if;
  if nullif(trim(p_payment_rail), '') is null or nullif(trim(p_payout_destination), '') is null then raise exception 'Payout method and destination are required'; end if;
  if lower(trim(p_payment_rail)) not in ('gcash', 'maya') then raise exception 'Unsupported payout method'; end if;
  if not exists (select 1 from auth.users where id = v_user_id and email_confirmed_at is not null) then raise exception 'Verify your email before requesting a cash-out'; end if;
  select is_pure_f2p, cash_out_eligible into v_is_pure_f2p, v_is_eligible
  from public.etap_account_eligibility where user_id = v_user_id;
  if not found or not coalesce(v_is_eligible, false) then raise exception 'Cash-out is available only to verified and eligible accounts'; end if;
  if coalesce(v_is_pure_f2p, true) then raise exception 'Pure F2P credits are not withdrawable; cash-out requires eligible account status'; end if;
  if not public.has_guild_house(v_user_id) then raise exception 'Guild House ownership is required for cash-out requests'; end if;
  select * into v_wallet from public.wallets where user_id = v_user_id for update;
  if not found then raise exception 'Wallet not found'; end if;
  if p_amount > coalesce(v_wallet.withdrawable_php, 0) then raise exception 'Insufficient eligible withdrawable balance'; end if;
  v_day_start := date_trunc('day', v_now at time zone 'UTC') at time zone 'UTC';
  select coalesce(sum(amount_php), 0) into v_requested_today from public.cash_out_requests
  where user_id = v_user_id and created_at >= v_day_start and coalesce(status, 'pending') not in ('rejected', 'cancelled');
  v_daily_cap := round(coalesce(v_wallet.withdrawable_php, 0) * 0.20, 2);
  if v_requested_today + p_amount > v_daily_cap then raise exception 'Daily payout cap exceeded'; end if;
  v_fee := round(p_amount * 0.05, 2);
  insert into public.cash_out_requests (user_id, amount_php, payment_rail, payout_destination, fee_php, net_php, status)
  values (v_user_id, p_amount, trim(p_payment_rail), trim(p_payout_destination), v_fee, p_amount - v_fee, 'pending');
  return jsonb_build_object('accepted', true, 'amount_php', p_amount, 'fee_php', v_fee, 'net_php', p_amount - v_fee, 'daily_cap_php', v_daily_cap);
end;
$$;
revoke all on function public.request_cash_out(numeric, text, text) from public, anon;
grant execute on function public.request_cash_out(numeric, text, text) to authenticated;

notify pgrst, 'reload schema';
