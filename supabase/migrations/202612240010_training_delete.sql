grant delete on public.trainings to authenticated;
create policy "Staff delete trainings" on public.trainings
  for delete to authenticated using (public.is_staff());
