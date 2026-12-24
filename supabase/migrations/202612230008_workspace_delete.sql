create policy remove on public.suggestions for delete to authenticated using (public.is_workspace_dev());
grant delete on public.suggestions to authenticated;
