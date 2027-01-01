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
  v_now timestamptz;
begin
  if v_user_id is null then raise exception 'Authentication required'; end if;
  if p_slot_index is null or p_slot_index not between 0 and 8 then
    raise exception 'Invalid farm slot';
  end if;

  select * into v_slot
  from public.farm_slots
  where user_id = v_user_id and slot_index = p_slot_index
  for update;
  if not found then raise exception 'Farm slot not found'; end if;
  v_now := clock_timestamp();
  if v_slot.ready_at > v_now then raise exception 'This plot or pen is not ready yet'; end if;
  if v_slot.cycle_expires_at <= v_now then
    raise exception 'This farm cycle expired; renew the slot';
  end if;

  v_yield := case v_slot.item_key
    when 'palay' then 5 when 'kamote' then 4 when 'mais' then 4 when 'kamatis' then 3
    when 'sibuyas' then 3 when 'kape' then 3 when 'mangga' then 2 when 'cacao' then 3
    when 'manok' then 4 when 'pato' then 3 when 'kambing' then 3 when 'baboy' then 3
    when 'baka' then 2 when 'kalabaw' then 2 when 'pugo' then 5 else null end;
  if v_yield is null then raise exception 'Unknown farm item in this slot'; end if;

  insert into public.farm_inventory (user_id, item_key, inventory_type, quantity)
  values (v_user_id, v_slot.item_key, 'produce', v_yield)
  on conflict (user_id, item_key, inventory_type)
  do update set quantity = farm_inventory.quantity + excluded.quantity, updated_at = v_now;

  delete from public.farm_slots
  where user_id = v_user_id and slot_index = p_slot_index;

  return jsonb_build_object(
    'claimed', true,
    'item_key', v_slot.item_key,
    'produce_quantity', v_yield
  );
end;
$$;
