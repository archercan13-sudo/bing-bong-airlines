create table public.trainings (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 120),
  description text not null default '' check (char_length(description) <= 1000),
  trainer text not null default '' check (char_length(trainer) <= 80),
  location text not null default '' check (char_length(location) <= 120),
  starts_at timestamptz,
  status text not null default 'draft'
    check (status in ('draft', 'scheduled', 'in_progress', 'completed', 'cancelled')),
  created_by uuid not null default auth.uid(),
  created_at timestamptz not null default now()
);

alter table public.trainings enable row level security;
revoke all on public.trainings from anon, authenticated;
grant select on public.trainings to anon, authenticated;
grant insert (title, description, trainer, location, starts_at, status) on public.trainings to authenticated;
grant update (title, description, trainer, location, starts_at, status) on public.trainings to authenticated;

create policy "Anyone can see published trainings" on public.trainings
  for select to anon, authenticated using (status <> 'draft');
create policy "Staff see every training" on public.trainings
  for select to authenticated using (public.is_staff());
create policy "Staff add trainings" on public.trainings
  for insert to authenticated with check (public.is_staff());
create policy "Staff change trainings" on public.trainings
  for update to authenticated using (public.is_staff()) with check (public.is_staff());
