create table public.workspace_developers (user_id uuid primary key references auth.users on delete cascade);
alter table public.workspace_developers enable row level security;

create function public.is_workspace_dev() returns boolean
language sql stable security definer set search_path = '' as $$
  select public.is_staff() and exists (select 1 from public.workspace_developers where user_id = auth.uid());
$$;

create table public.suggestions (
  id bigint generated always as identity primary key,
  author_id uuid not null default auth.uid() references auth.users on delete cascade,
  author_name text not null default '',
  title text not null check (char_length(title) between 5 and 100),
  description text not null check (char_length(description) between 10 and 1500),
  status text not null default 'pending' check (status in ('pending','accepted','working','denied')),
  created_at timestamptz not null default now()
);
create function public.set_suggestion_author() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  new.author_id := auth.uid();
  select full_name into new.author_name from public.profiles where user_id = auth.uid();
  return new;
end $$;
create trigger set_suggestion_author before insert on public.suggestions
  for each row execute function public.set_suggestion_author();

create table public.suggestion_votes (
  suggestion_id bigint references public.suggestions on delete cascade,
  user_id uuid default auth.uid() references auth.users on delete cascade,
  value smallint not null check (value in (-1, 1)),
  primary key (suggestion_id, user_id)
);
create table public.suggestion_comments (
  id bigint generated always as identity primary key,
  suggestion_id bigint not null references public.suggestions on delete cascade,
  body text not null check (char_length(body) between 1 and 1500),
  created_at timestamptz not null default now()
);

alter table public.suggestions enable row level security;
alter table public.suggestion_votes enable row level security;
alter table public.suggestion_comments enable row level security;

create policy read on public.suggestions for select to authenticated using (public.is_staff());
create policy post on public.suggestions for insert to authenticated with check (public.is_staff());
create policy manage on public.suggestions for update to authenticated using (public.is_workspace_dev()) with check (public.is_workspace_dev());
create policy read on public.suggestion_votes for select to authenticated using (public.is_staff());
create policy own on public.suggestion_votes for all to authenticated
  using (public.is_staff() and user_id = auth.uid()) with check (public.is_staff() and user_id = auth.uid());
create policy read on public.suggestion_comments for select to authenticated using (public.is_staff());
create policy write on public.suggestion_comments for insert to authenticated with check (public.is_workspace_dev());

revoke all on public.workspace_developers, public.suggestions, public.suggestion_votes, public.suggestion_comments from anon, authenticated;
grant select on public.suggestions, public.suggestion_votes, public.suggestion_comments to authenticated;
grant insert (title, description), update (status) on public.suggestions to authenticated;
grant insert, update, delete on public.suggestion_votes to authenticated;
grant insert (suggestion_id, body) on public.suggestion_comments to authenticated;

-- The web developer. Change the email if this is not your account.
insert into public.workspace_developers
  select id from auth.users where email = 'cody.bingbongairlines@gmail.com';
