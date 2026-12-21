create table public.site_settings (
  id integer primary key check (id = 1),
  maintenance boolean not null default false
);
insert into public.site_settings (id) values (1);

create function public.is_admin() returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.profiles
    where user_id = auth.uid() and role = 'admin' and status = 'active');
$$;
revoke all on function public.is_admin() from public;
grant execute on function public.is_admin() to authenticated;

alter table public.site_settings enable row level security;
revoke all on public.site_settings from anon, authenticated;
grant select on public.site_settings to anon, authenticated;
grant update (maintenance) on public.site_settings to authenticated;
create policy "Anyone can read site settings" on public.site_settings
  for select to anon, authenticated using (true);
create policy "Admins change site settings" on public.site_settings
  for update to authenticated using (public.is_admin()) with check (public.is_admin());
