create table if not exists public.payment_rails_config (
  rail text primary key check (rail in ('gcash', 'maya')),
  qr_image_url text,
  hide_account_details boolean not null default true,
  is_active boolean not null default true
);

alter table public.payment_rails_config
  add column if not exists qr_image_url text,
  add column if not exists hide_account_details boolean not null default true,
  add column if not exists is_active boolean not null default true;

update public.payment_rails_config
set hide_account_details = true
where hide_account_details is distinct from true;

alter table public.payment_rails_config
  alter column hide_account_details set default true,
  alter column hide_account_details set not null;

alter table public.payment_rails_config enable row level security;
revoke all on public.payment_rails_config from anon, authenticated;
grant select (rail, qr_image_url, hide_account_details, is_active)
  on public.payment_rails_config to authenticated;

drop policy if exists payment_rails_config_read_active on public.payment_rails_config;
create policy payment_rails_config_read_active on public.payment_rails_config
  for select to authenticated using (is_active);

notify pgrst, 'reload schema';
