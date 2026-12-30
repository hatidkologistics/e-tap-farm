-- Replace this value with the email of an account that has already signed up.
do $$
declare
  admin_email text := 'replace-with-admin-email@example.com';
  admin_user_id uuid;
begin
  select id into admin_user_id
  from auth.users
  where lower(email) = lower(admin_email)
  limit 1;

  if admin_user_id is null then
    raise exception 'No Supabase Auth user found for %. Sign up first and update admin_email in this script.', admin_email;
  end if;

  update public.profiles
  set role = 'super_admin', status = 'active', updated_at = now()
  where id = admin_user_id;

  if not found then
    raise exception 'Profile missing for %. Run schema.sql and ensure the auth profile trigger is installed.', admin_email;
  end if;
end;
$$;
