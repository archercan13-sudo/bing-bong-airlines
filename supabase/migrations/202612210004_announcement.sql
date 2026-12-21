alter table public.site_settings
  add column announcement text not null default '' check (char_length(announcement) <= 200);
grant update (announcement) on public.site_settings to authenticated;
