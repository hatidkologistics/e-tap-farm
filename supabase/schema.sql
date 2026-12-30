create extension if not exists pgcrypto;

create table if not exists public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  username text not null unique,
  role text not null default 'player' check (role in ('player', 'moderator', 'super_admin')),
  status text not null default 'active' check (status in ('active', 'soft_hold', 'hard_lock', 'banned')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.wallets (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  coins bigint not null default 0,
  reward_credits bigint not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.user_bindings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  binding_type text not null check (binding_type in ('gmail', 'sim', 'payout')),
  value text not null,
  is_verified boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id, binding_type)
);

create table if not exists public.audio_assets (
  id uuid primary key default gen_random_uuid(),
  slot_key text,
  title text not null,
  category text not null check (category in ('bgm', 'playlist', 'sfx', 'notification')),
  file_url text not null,
  sort_order integer not null default 0,
  is_active boolean not null default true,
  uploaded_by uuid references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

create table if not exists public.app_updates (
  version_code text primary key,
  title text not null,
  summary text not null,
  is_mandatory boolean not null default false,
  published_at timestamptz not null default now()
);

create table if not exists public.system_errors (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references public.profiles (id) on delete set null,
  severity text not null default 'warn' check (severity in ('info', 'warn', 'critical')),
  module text not null,
  error_code text,
  message text not null,
  payload jsonb not null default '{}'::jsonb,
  is_resolved boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.chat_messages (
  id uuid primary key default gen_random_uuid(),
  channel text not null check (channel in ('global', 'guild', 'pinned')),
  user_id uuid not null references public.profiles (id) on delete cascade,
  message text not null check (char_length(message) between 1 and 180),
  is_deleted boolean not null default false,
  created_at timestamptz not null default now()
);

create table if not exists public.friend_visits (
  id uuid primary key default gen_random_uuid(),
  visitor_id uuid not null references public.profiles (id) on delete cascade,
  host_id uuid not null references public.profiles (id) on delete cascade,
  action_type text not null check (action_type in ('water_crop', 'check_machine', 'cargo_boost')),
  created_at timestamptz not null default now(),
  check (visitor_id <> host_id)
);

create table if not exists public.cash_in_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  amount numeric(12, 2) not null check (amount >= 50),
  payment_rail text not null check (payment_rail in ('gcash', 'maya')),
  reference_no text not null,
  proof_path text,
  status text not null default 'pending' check (status in ('pending', 'approved', 'rejected')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists public.recovery_requests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  request_type text not null check (request_type in ('change_gmail', 'change_sim', 'change_payout', 'full_recovery')),
  status text not null default 'cooling_off' check (status in ('cooling_off', 'pending', 'approved', 'rejected')),
  new_value_masked text not null,
  cooldown_until timestamptz not null,
  created_at timestamptz not null default now()
);

create table if not exists public.system_settings (
  key text primary key,
  value_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  base_username text;
begin
  base_username := coalesce(
    nullif(regexp_replace(split_part(coalesce(new.email, new.phone, 'farmer'), '@', 1), '[^a-zA-Z0-9_]', '', 'g'), ''),
    'farmer'
  );
  insert into public.profiles (id, username)
  values (new.id, left(base_username, 24) || '_' || left(replace(new.id::text, '-', ''), 8))
  on conflict (id) do nothing;
  insert into public.wallets (user_id) values (new.id) on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_auth_user();
