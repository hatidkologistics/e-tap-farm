drop policy if exists cash_in_requests_read_super_admin on public.cash_in_requests;
create policy cash_in_requests_read_super_admin on public.cash_in_requests
  for select to authenticated
  using (public.is_etap_super_admin());

drop policy if exists cash_out_requests_read_super_admin on public.cash_out_requests;
create policy cash_out_requests_read_super_admin on public.cash_out_requests
  for select to authenticated
  using (public.is_etap_super_admin());
