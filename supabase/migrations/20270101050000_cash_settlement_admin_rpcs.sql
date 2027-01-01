alter table public.cash_out_requests
  add column if not exists resolution_note text;

create or replace function public.etap_audit_payout_decision()
returns trigger
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_old jsonb := to_jsonb(old);
  v_new jsonb := to_jsonb(new);
  v_old_status text := v_old ->> 'status';
  v_new_status text := v_new ->> 'status';
begin
  if v_old_status is distinct from v_new_status
     and v_new_status in ('approved', 'rejected', 'paid') then
    insert into public.admin_audit_logs (
      actor_id, action, entity_table, entity_id, old_status, new_status
    )
    values (
      auth.uid(),
      'cash_request_' || v_new_status,
      tg_table_name,
      v_new ->> 'id',
      v_old_status,
      v_new_status
    );
  end if;
  return new;
end;
$$;

create or replace function public.approve_cash_in(request_id bigint)
returns jsonb
language plpgsql
security definer
set search_path = public, pg_temp
as $$
declare
  v_request public.cash_in_requests%rowtype;
begin
  if auth.uid() is null or not public.is_etap_super_admin() then
    raise exception 'Only the settlement super admin can approve cash-ins';
  end if;

  select r.* into v_request
  from public.cash_in_requests r
  where r.id = request_id
  for update;
  if not found then
    raise exception 'Cash-in request not found';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Cash-in request is no longer pending';
  end if;

  update public.wallets
  set withdrawable_php = coalesce(withdrawable_php, 0) + v_request.amount
  where user_id = v_request.user_id;
  if not found then
    raise exception 'Wallet not found for cash-in request';
  end if;

  update public.cash_in_requests
  set status = 'approved'
  where id = request_id;

  return jsonb_build_object(
    'request_id', v_request.id,
    'status', 'approved',
    'amount_php', v_request.amount
  );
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

  select r.* into v_request
  from public.cash_out_requests r
  where r.id = request_id
  for update;
  if not found then
    raise exception 'Cash-out request not found';
  end if;
  if v_request.status <> 'pending' then
    raise exception 'Cash-out request is no longer pending';
  end if;

  if decision = 'paid' then
    update public.wallets
    set withdrawable_php = withdrawable_php - v_request.amount_php
    where user_id = v_request.user_id
      and withdrawable_php >= v_request.amount_php;
    if not found then
      raise exception 'Eligible balance is insufficient to mark this cash-out paid';
    end if;
  end if;

  update public.cash_out_requests
  set status = decision,
      resolution_note = nullif(btrim(note), '')
  where id = request_id;

  return jsonb_build_object(
    'request_id', v_request.id,
    'status', decision,
    'amount_php', v_request.amount_php,
    'net_php', v_request.net_php
  );
end;
$$;

revoke all on function public.approve_cash_in(bigint) from public, anon;
revoke all on function public.resolve_cash_out(bigint, text, text) from public, anon;
grant execute on function public.approve_cash_in(bigint) to authenticated;
grant execute on function public.resolve_cash_out(bigint, text, text) to authenticated;

notify pgrst, 'reload schema';
