-- Leadership ranks sit above Senior Captain, so they can fly every route and aircraft.
-- Bookings still use the four pilot ranks (see bookings_assigned_rank_check).
create or replace function public.rank_level_for(p_rank text)
returns integer
language sql
immutable
set search_path = ''
as $$
  select case p_rank
    when 'New Hire' then 0
    when 'Training FO' then 1
    when 'First Officer' then 2
    when 'Captain' then 3
    when 'Senior Captain' then 4
    when 'Mentor' then 5
    when 'Head of Training' then 6
    when 'COO' then 7
    when 'CEO' then 8
    when 'Founder' then 9
    else null
  end;
$$;

create or replace function public.rank_name_for_level(p_level integer)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_level
    when 0 then 'New Hire'
    when 1 then 'Training FO'
    when 2 then 'First Officer'
    when 3 then 'Captain'
    when 4 then 'Senior Captain'
    when 5 then 'Mentor'
    when 6 then 'Head of Training'
    when 7 then 'COO'
    when 8 then 'CEO'
    when 9 then 'Founder'
    else null
  end;
$$;

alter table public.profiles drop constraint profiles_training_rank_check;
alter table public.profiles
  add constraint profiles_training_rank_check
  check (rank = public.rank_name_for_level(rank_level));

-- Only admins may give or take away a leadership rank.
create or replace function public.guard_leadership_ranks()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.rank_level is distinct from old.rank_level
     and (new.rank_level >= 5 or old.rank_level >= 5)
     and auth.uid() is not null
     and not public.is_admin() then
    raise exception 'Only an airline administrator may change leadership ranks';
  end if;
  return new;
end;
$$;

create trigger guard_leadership_ranks
  before update on public.profiles
  for each row execute function public.guard_leadership_ranks();
