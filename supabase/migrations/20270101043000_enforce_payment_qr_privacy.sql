update public.payment_rails_config
set hide_account_details = true
where hide_account_details is distinct from true;

alter table public.payment_rails_config
  alter column hide_account_details set default true,
  alter column hide_account_details set not null;

alter table public.payment_rails_config
  drop constraint if exists payment_rails_config_hide_account_details_true;

alter table public.payment_rails_config
  add constraint payment_rails_config_hide_account_details_true
  check (hide_account_details is true);
