alter table public.farm_slots
  add column if not exists item_count integer not null default 1;

alter table public.farm_slots
  drop constraint if exists farm_slots_item_count_check;
alter table public.farm_slots
  add constraint farm_slots_item_count_check check (
    (slot_type = 'crop' and item_count between 1 and 6)
    or (slot_type = 'livestock' and item_count between 1 and 3)
  );

create table if not exists public.farm_slot_entitlements (
  user_id uuid not null references auth.users(id) on delete cascade,
  slot_index smallint not null check (slot_index between 0 and 8),
  slot_type text not null check (slot_type in ('crop', 'livestock')),
  access_type text not null check (access_type in ('owned', 'rented')),
  lease_expires_at timestamptz,
  updated_at timestamptz not null default now(),
  primary key (user_id, slot_index),
  check ((access_type = 'owned' and lease_expires_at is null)
    or (access_type = 'rented' and lease_expires_at is not null))
);
alter table public.farm_slot_entitlements enable row level security;
revoke all on public.farm_slot_entitlements from anon, authenticated;
grant select on public.farm_slot_entitlements to authenticated;
drop policy if exists farm_slot_entitlements_read_owner on public.farm_slot_entitlements;
create policy farm_slot_entitlements_read_owner on public.farm_slot_entitlements
  for select to authenticated using (user_id = auth.uid());

insert into public.farm_slot_entitlements (user_id, slot_index, slot_type, access_type)
select u.id, starter.slot_index, starter.slot_type, 'owned'
from auth.users u
cross join (values (0::smallint, 'crop'::text), (6::smallint, 'livestock'::text)) starter(slot_index, slot_type)
where not exists (
  select 1 from public.farm_slots s where s.user_id = u.id and s.slot_index = starter.slot_index
)
on conflict (user_id, slot_index) do nothing;

insert into public.farm_slot_entitlements (user_id, slot_index, slot_type, access_type)
select user_id, slot_index, slot_type, 'owned' from public.farm_slots
on conflict (user_id, slot_index) do update
set slot_type = excluded.slot_type, access_type = 'owned', lease_expires_at = null, updated_at = now();

create or replace function public.etap_seed_farm_slots()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
begin
  insert into public.farm_slot_entitlements (user_id, slot_index, slot_type, access_type)
  values (new.id, 0, 'crop', 'owned'), (new.id, 6, 'livestock', 'owned')
  on conflict (user_id, slot_index) do nothing;
  return new;
end;
$$;
drop trigger if exists etap_seed_farm_slots on auth.users;
create trigger etap_seed_farm_slots after insert on auth.users
for each row execute function public.etap_seed_farm_slots();

create or replace function public.purchase_farm_slot(
  p_slot_index integer,
  p_slot_type text,
  p_access_type text
)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_level integer;
  v_cost numeric(14, 2);
  v_balance numeric(14, 2);
  v_existing public.farm_slot_entitlements%rowtype;
  v_result public.farm_slot_entitlements%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_slot_index is null or p_slot_index not between 0 and 8
     or p_slot_type is null or p_access_type is null
     or p_slot_type not in ('crop', 'livestock')
     or (p_slot_index < 6 and p_slot_type <> 'crop')
     or (p_slot_index >= 6 and p_slot_type <> 'livestock')
     or p_access_type not in ('owned', 'rented') then
    raise exception 'Invalid farm slot purchase';
  end if;
  select * into v_existing from public.farm_slot_entitlements
  where user_id = v_user_id and slot_index = p_slot_index for update;
  if found and v_existing.access_type = 'owned' then raise exception 'Farm slot is already owned'; end if;
  if found and v_existing.access_type = 'rented'
     and v_existing.lease_expires_at > now() and p_access_type = 'rented' then
    raise exception 'Farm slot rent is still active';
  end if;
  select coalesce(character_level, 1) into v_level from public.character_profiles where user_id = v_user_id;
  v_level := greatest(1, coalesce(v_level, 1));
  v_cost := case when p_access_type = 'owned'
    then 10 + p_slot_index * 5 + v_level * 2
    else 3 + p_slot_index * 2 + v_level end;
  update public.wallets set soft_points = soft_points - v_cost
  where user_id = v_user_id and soft_points >= v_cost returning soft_points into v_balance;
  if not found then raise exception 'Insufficient soft points for farm slot'; end if;
  insert into public.farm_slot_entitlements
    (user_id, slot_index, slot_type, access_type, lease_expires_at, updated_at)
  values (v_user_id, p_slot_index, p_slot_type, p_access_type,
    case when p_access_type = 'rented' then now() + interval '7 days' else null end, now())
  on conflict (user_id, slot_index) do update
    set slot_type = excluded.slot_type, access_type = excluded.access_type,
        lease_expires_at = excluded.lease_expires_at, updated_at = now()
  returning * into v_result;
  return jsonb_build_object(
    'slot_index', v_result.slot_index, 'slot_type', v_result.slot_type,
    'access_type', v_result.access_type, 'lease_expires_at', v_result.lease_expires_at,
    'cost', v_cost, 'soft_points', v_balance
  );
end;
$$;
revoke all on function public.purchase_farm_slot(integer, text, text) from public, anon;
grant execute on function public.purchase_farm_slot(integer, text, text) to authenticated;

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
  v_level integer;
  v_capacity integer;
  v_slot public.farm_slots%rowtype;
  v_access public.farm_slot_entitlements%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_slot_index is null or p_slot_index not between 0 and 8 then raise exception 'Invalid farm slot'; end if;
  v_hours := case p_item_key
    when 'palay' then 18 when 'kamote' then 12 when 'mais' then 15 when 'kamatis' then 10
    when 'sibuyas' then 14 when 'kape' then 24 when 'mangga' then 28 when 'cacao' then 32
    when 'manok' then 12 when 'pato' then 14 when 'kambing' then 18 when 'baboy' then 20
    when 'baka' then 24 when 'kalabaw' then 26 when 'pugo' then 8 else null end;
  if v_hours is null then raise exception 'Unknown crop or livestock'; end if;
  v_type := case when p_item_key in ('manok', 'pato', 'kambing', 'baboy', 'baka', 'kalabaw', 'pugo') then 'livestock' else 'crop' end;
  select * into v_access from public.farm_slot_entitlements
  where user_id = v_user_id and slot_index = p_slot_index for update;
  if not found or v_access.slot_type <> v_type
     or (v_access.access_type = 'rented' and v_access.lease_expires_at <= v_now) then
    raise exception 'Buy or rent this farm slot first';
  end if;
  select greatest(1, coalesce(character_level, 1)) into v_level
  from public.character_profiles where user_id = v_user_id;
  v_level := greatest(1, coalesce(v_level, 1));
  v_capacity := case when v_type = 'crop'
    then 4 + least(2, floor((v_level - 1)::numeric / 2)::integer)
    else 1 + least(2, floor((v_level - 1)::numeric / 2)::integer) end;
  if not exists (select 1 from public.farm_inventory
    where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed' and quantity > 0 for update) then
    raise exception 'Buy this seed or pen start first';
  end if;
  select * into v_slot from public.farm_slots
  where user_id = v_user_id and slot_index = p_slot_index for update;
  if found then
    if v_slot.slot_type <> v_type or v_slot.item_key <> p_item_key then
      raise exception 'This slot already contains a different crop or animal';
    end if;
    if v_slot.item_count >= v_capacity then raise exception 'Farm slot capacity reached'; end if;
    update public.farm_inventory set quantity = quantity - 1, updated_at = v_now
    where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed';
    delete from public.farm_inventory where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed' and quantity = 0;
    update public.farm_slots set item_count = item_count + 1,
      planted_at = v_now, ready_at = v_now + v_hours * interval '1 hour',
      cycle_expires_at = v_now + interval '7 days', care_count = 0, last_cared_at = null, updated_at = v_now
    where user_id = v_user_id and slot_index = p_slot_index returning * into v_slot;
  else
    update public.farm_inventory set quantity = quantity - 1, updated_at = v_now
    where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed';
    delete from public.farm_inventory where user_id = v_user_id and item_key = p_item_key and inventory_type = 'seed' and quantity = 0;
    insert into public.farm_slots (user_id, slot_index, slot_type, item_key, planted_at, ready_at, cycle_expires_at, item_count)
    values (v_user_id, p_slot_index, v_type, p_item_key, v_now, v_now + v_hours * interval '1 hour', v_now + interval '7 days', 1)
    returning * into v_slot;
  end if;
  return to_jsonb(v_slot);
end;
$$;

create or replace function public.care_farm_slot(p_slot_index integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_slot public.farm_slots%rowtype;
  v_interval integer;
  v_level integer;
  v_cost numeric(14, 2);
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_slot from public.farm_slots where user_id = v_user_id and slot_index = p_slot_index for update;
  if not found then raise exception 'Farm slot not found'; end if;
  if not exists (select 1 from public.farm_slot_entitlements a where a.user_id = v_user_id
    and a.slot_index = p_slot_index and (a.access_type = 'owned' or a.lease_expires_at > now())) then
    raise exception 'Farm slot rent expired; renew the slot first';
  end if;
  v_interval := case v_slot.item_key
    when 'palay' then 6 when 'kamote' then 4 when 'mais' then 5 when 'kamatis' then 4
    when 'sibuyas' then 5 when 'kape' then 8 when 'mangga' then 8 when 'cacao' then 8
    when 'manok' then 8 when 'pato' then 8 when 'kambing' then 10 when 'baboy' then 10
    when 'baka' then 12 when 'kalabaw' then 12 when 'pugo' then 6 else null end;
  if v_interval is null then raise exception 'Unknown farm item'; end if;
  if v_slot.care_count >= 3 then raise exception 'Care limit reached for this cycle'; end if;
  if v_slot.last_cared_at is not null and v_slot.last_cared_at + v_interval * interval '1 hour' > v_now then raise exception 'Care interval has not elapsed'; end if;
  select greatest(1, coalesce(character_level, 1)) into v_level from public.character_profiles where user_id = v_user_id;
  v_level := greatest(1, coalesce(v_level, 1));
  v_cost := v_level * v_slot.item_count;
  update public.wallets set soft_points = soft_points - v_cost
  where user_id = v_user_id and soft_points >= v_cost;
  if not found then raise exception 'Insufficient soft points for water or feed'; end if;
  update public.farm_slots set ready_at = greatest(v_now, ready_at) - interval '30 minutes',
    care_count = care_count + 1, last_cared_at = v_now, updated_at = v_now
  where user_id = v_user_id and slot_index = p_slot_index returning * into v_slot;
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
  select * into v_slot from public.farm_slots where user_id = v_user_id and slot_index = p_slot_index for update;
  if not found then raise exception 'Farm slot not found'; end if;
  if not exists (select 1 from public.farm_slot_entitlements a where a.user_id = v_user_id
    and a.slot_index = p_slot_index and (a.access_type = 'owned' or a.lease_expires_at > v_now)) then
    raise exception 'Farm slot rent expired; renew the slot first';
  end if;
  if v_slot.cycle_expires_at > v_now then raise exception 'This farm cycle has not expired'; end if;
  if not exists (select 1 from public.farm_inventory where user_id = v_user_id and item_key = v_slot.item_key and inventory_type = 'seed' and quantity >= v_slot.item_count for update) then
    raise exception 'Buy a replacement seed or pen start before renewing';
  end if;
  v_hours := case v_slot.item_key
    when 'palay' then 18 when 'kamote' then 12 when 'mais' then 15 when 'kamatis' then 10
    when 'sibuyas' then 14 when 'kape' then 24 when 'mangga' then 28 when 'cacao' then 32
    when 'manok' then 12 when 'pato' then 14 when 'kambing' then 18 when 'baboy' then 20
    when 'baka' then 24 when 'kalabaw' then 26 when 'pugo' then 8 else null end;
  if v_hours is null then raise exception 'Unknown farm item'; end if;
  update public.farm_inventory set quantity = quantity - v_slot.item_count, updated_at = v_now
  where user_id = v_user_id and item_key = v_slot.item_key and inventory_type = 'seed';
  delete from public.farm_inventory where user_id = v_user_id and item_key = v_slot.item_key and inventory_type = 'seed' and quantity = 0;
  update public.farm_slots set planted_at = v_now, ready_at = v_now + v_hours * interval '1 hour',
    cycle_expires_at = v_now + interval '7 days', care_count = 0, last_cared_at = null,
    item_count = v_slot.item_count, updated_at = v_now
  where user_id = v_user_id and slot_index = p_slot_index returning * into v_slot;
  return to_jsonb(v_slot);
end;
$$;

create or replace function public.claim_harvest(p_slot_index integer)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_slot public.farm_slots%rowtype;
  v_yield integer;
  v_level integer;
  v_now timestamptz := clock_timestamp();
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  select * into v_slot from public.farm_slots where user_id = v_user_id and slot_index = p_slot_index for update;
  if not found then raise exception 'Farm slot not found'; end if;
  if not exists (select 1 from public.farm_slot_entitlements a where a.user_id = v_user_id
    and a.slot_index = p_slot_index and (a.access_type = 'owned' or a.lease_expires_at > v_now)) then
    raise exception 'Farm slot rent expired; renew the slot first';
  end if;
  if v_slot.ready_at > v_now then raise exception 'This plot or pen is not ready yet'; end if;
  if v_slot.cycle_expires_at <= v_now then raise exception 'This farm cycle expired; renew the slot'; end if;
  select greatest(1, coalesce(character_level, 1)) into v_level from public.character_profiles where user_id = v_user_id;
  v_level := greatest(1, coalesce(v_level, 1));
  v_yield := case v_slot.item_key
    when 'palay' then 5 when 'kamote' then 4 when 'mais' then 4 when 'kamatis' then 3
    when 'sibuyas' then 3 when 'kape' then 3 when 'mangga' then 2 when 'cacao' then 3
    when 'manok' then 1 when 'pato' then 1 when 'kambing' then 1 when 'baboy' then 1
    when 'baka' then 1 when 'kalabaw' then 1 when 'pugo' then 1 else null end;
  if v_yield is null then raise exception 'Unknown farm item in this slot'; end if;
  v_yield := case when v_slot.slot_type = 'livestock'
    then v_yield * v_slot.item_count * v_level
    else (v_yield + v_level - 1) * v_slot.item_count end;
  insert into public.farm_inventory (user_id, item_key, inventory_type, quantity)
  values (v_user_id, v_slot.item_key, 'produce', v_yield)
  on conflict (user_id, item_key, inventory_type)
  do update set quantity = farm_inventory.quantity + excluded.quantity, updated_at = v_now;
  delete from public.farm_slots where user_id = v_user_id and slot_index = p_slot_index;
  return jsonb_build_object('claimed', true, 'item_key', v_slot.item_key, 'produce_quantity', v_yield);
end;
$$;

create or replace function public.farm_offline_eligible()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$
  select auth.uid() is not null and exists (
    select 1 from auth.users u
    join public.etap_account_eligibility e on e.user_id = u.id
    where u.id = auth.uid() and u.email_confirmed_at is not null
      and e.is_pure_f2p = false and e.cash_out_eligible = true
  );
$$;
revoke all on function public.farm_offline_eligible() from public, anon;
grant execute on function public.farm_offline_eligible() to authenticated;

create or replace function public.process_city_recipe(p_building_key text, p_recipe_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_input_key text;
  v_input2_key text;
  v_product text;
  v_stock integer;
  v_input_count integer;
  v_output_quantity integer;
  v_building public.city_buildings%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  case p_recipe_key
    when 'mill_rice' then v_input_key := 'palay'; v_product := 'rice';
    when 'mill_cornmeal' then v_input_key := 'mais'; v_product := 'cornmeal';
    when 'can_tomato' then v_input_key := 'kamatis'; v_product := 'tomato_tin';
    when 'can_mango' then v_input_key := 'mangga'; v_product := 'preserves';
    when 'kitchen_meal' then v_input_key := 'rice'; v_input2_key := 'eggs'; v_product := 'meal';
    when 'coop_eggs' then v_input_key := 'manok'; v_product := 'eggs';
    when 'barn_milk' then v_input_key := 'baka'; v_product := 'milk';
    when 'cold_milk' then v_input_key := 'milk'; v_product := 'chilled_milk';
    when 'cold_tomato' then v_input_key := 'tomato_tin'; v_product := 'chilled_tin';
    else raise exception 'Unknown city recipe';
  end case;
  if (p_building_key = 'mill' and p_recipe_key not in ('mill_rice', 'mill_cornmeal'))
     or (p_building_key = 'cannery' and p_recipe_key not in ('can_tomato', 'can_mango'))
     or (p_building_key = 'kitchen' and p_recipe_key <> 'kitchen_meal')
     or (p_building_key = 'coop_barn' and p_recipe_key not in ('coop_eggs', 'barn_milk'))
     or (p_building_key = 'cold_storage' and p_recipe_key not in ('cold_milk', 'cold_tomato'))
     or p_building_key not in ('mill', 'cannery', 'kitchen', 'coop_barn', 'cold_storage') then
    raise exception 'Recipe does not belong to this building';
  end if;
  insert into public.city_buildings (user_id, building_key)
  values (v_user_id, p_building_key) on conflict (user_id, building_key) do nothing;
  select * into v_building from public.city_buildings
  where user_id = v_user_id and building_key = p_building_key for update;
  if v_building.durability <= 0 then raise exception 'Building needs repair before processing'; end if;
  v_input_count := greatest(1, v_building.level);
  select quantity into v_stock from public.farm_inventory
  where user_id = v_user_id and item_key = v_input_key and inventory_type = 'produce' for update;
  if coalesce(v_stock, 0) < v_input_count then raise exception 'Missing recipe input: % (requires %)', v_input_key, v_input_count; end if;
  if v_input2_key is not null then
    select quantity into v_stock from public.farm_inventory
    where user_id = v_user_id and item_key = v_input2_key and inventory_type = 'produce' for update;
    if coalesce(v_stock, 0) < v_input_count then raise exception 'Missing recipe input: % (requires %)', v_input2_key, v_input_count; end if;
  end if;
  v_output_quantity := case when v_building.durability < 50
    then greatest(1, v_building.level) else 2 * greatest(1, v_building.level) end;
  update public.farm_inventory set quantity = quantity - v_input_count, updated_at = now()
  where user_id = v_user_id and item_key = v_input_key and inventory_type = 'produce';
  delete from public.farm_inventory where user_id = v_user_id and item_key = v_input_key and inventory_type = 'produce' and quantity = 0;
  if v_input2_key is not null then
    update public.farm_inventory set quantity = quantity - v_input_count, updated_at = now()
    where user_id = v_user_id and item_key = v_input2_key and inventory_type = 'produce';
    delete from public.farm_inventory where user_id = v_user_id and item_key = v_input2_key and inventory_type = 'produce' and quantity = 0;
  end if;
  update public.city_buildings set durability = greatest(0, durability - 8 * v_building.level), updated_at = now()
  where user_id = v_user_id and building_key = p_building_key returning * into v_building;
  insert into public.farm_inventory (user_id, item_key, inventory_type, quantity)
  values (v_user_id, v_product, 'produce', v_output_quantity)
  on conflict (user_id, item_key, inventory_type)
  do update set quantity = farm_inventory.quantity + excluded.quantity, updated_at = now();
  return jsonb_build_object('building', to_jsonb(v_building), 'product', v_product, 'quantity', v_output_quantity);
end;
$$;

create or replace function public.repair_city_building(p_building_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_base_cost numeric(14, 2);
  v_cost numeric(14, 2);
  v_balance numeric(14, 2);
  v_building public.city_buildings%rowtype;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  v_base_cost := case p_building_key when 'mill' then 3 when 'cannery' then 4 when 'kitchen' then 3
    when 'coop_barn' then 3 when 'cold_storage' then 5 else null end;
  if v_base_cost is null then raise exception 'Unknown city building'; end if;
  insert into public.city_buildings (user_id, building_key) values (v_user_id, p_building_key)
  on conflict (user_id, building_key) do nothing;
  select * into v_building from public.city_buildings where user_id = v_user_id and building_key = p_building_key for update;
  if v_building.durability >= 100 then raise exception 'Building is already fully repaired'; end if;
  v_cost := v_base_cost * v_building.level;
  update public.wallets set soft_points = soft_points - v_cost
  where user_id = v_user_id and soft_points >= v_cost returning soft_points into v_balance;
  if not found then raise exception 'Insufficient soft points for repair'; end if;
  update public.city_buildings set durability = 100, updated_at = now()
  where user_id = v_user_id and building_key = p_building_key returning * into v_building;
  return jsonb_build_object('building', to_jsonb(v_building), 'building_key', p_building_key, 'cost', v_cost, 'soft_points', v_balance);
end;
$$;

create or replace function public.upgrade_city_building(p_building_key text)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_user_id uuid := auth.uid();
  v_building public.city_buildings%rowtype;
  v_cost numeric(14, 2);
  v_balance numeric(14, 2);
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_building_key not in ('mill', 'cannery', 'kitchen', 'coop_barn', 'cold_storage') then raise exception 'Unknown city building'; end if;
  insert into public.city_buildings (user_id, building_key) values (v_user_id, p_building_key)
  on conflict (user_id, building_key) do nothing;
  select * into v_building from public.city_buildings where user_id = v_user_id and building_key = p_building_key for update;
  v_cost := 10 * v_building.level * v_building.level;
  update public.wallets set soft_points = soft_points - v_cost
  where user_id = v_user_id and soft_points >= v_cost returning soft_points into v_balance;
  if not found then raise exception 'Insufficient soft points for building upgrade'; end if;
  update public.city_buildings set level = level + 1, updated_at = now()
  where user_id = v_user_id and building_key = p_building_key returning * into v_building;
  return jsonb_build_object('building', to_jsonb(v_building), 'cost', v_cost, 'soft_points', v_balance);
end;
$$;
revoke all on function public.upgrade_city_building(text) from public, anon;
grant execute on function public.upgrade_city_building(text) to authenticated;

create or replace function public.etap_qa_timer_enabled()
returns boolean
language sql
stable
security definer
set search_path = public, pg_temp
as $$ select false; $$;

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
  if p_amount is null or p_amount < 100 then raise exception 'Minimum cash-out is PHP 100'; end if;
  if nullif(trim(p_payment_rail), '') is null or nullif(trim(p_payout_destination), '') is null then raise exception 'Payout method and destination are required'; end if;
  if lower(trim(p_payment_rail)) not in ('gcash', 'maya') then raise exception 'Unsupported payout method'; end if;
  if not exists (select 1 from auth.users where id = v_user_id and email_confirmed_at is not null) then raise exception 'Verify your email before requesting a cash-out'; end if;
  select is_pure_f2p, cash_out_eligible into v_is_pure_f2p, v_is_eligible
  from public.etap_account_eligibility where user_id = v_user_id;
  if not found or not coalesce(v_is_eligible, false) then raise exception 'Cash-out is available only to verified and eligible accounts'; end if;
  if coalesce(v_is_pure_f2p, true) then raise exception 'Pure F2P credits are not withdrawable; cash-out requires eligible account status'; end if;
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

create or replace function public.resolve_cash_out(request_id bigint, decision text, note text default null)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.cash_out_requests%rowtype;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then raise exception 'Only the settlement super admin can resolve cash-outs'; end if;
  if decision is null or decision not in ('paid', 'rejected') then raise exception 'Cash-out decision must be paid or rejected'; end if;
  select * into v_request from public.cash_out_requests where id = request_id for update;
  if not found then raise exception 'Cash-out request not found'; end if;
  if v_request.status <> 'pending' then raise exception 'Cash-out request is no longer pending'; end if;
  if decision = 'paid' then
    update public.wallets set withdrawable_php = withdrawable_php - v_request.amount_php
    where user_id = v_request.user_id and withdrawable_php >= v_request.amount_php;
    if not found then raise exception 'Eligible balance is insufficient to mark this cash-out paid'; end if;
  end if;
  update public.cash_out_requests set status = decision, resolution_note = nullif(btrim(note), '') where id = request_id;
  return jsonb_build_object('request_id', v_request.id, 'status', decision, 'amount_php', v_request.amount_php, 'net_php', v_request.net_php);
end;
$$;

notify pgrst, 'reload schema';
