insert into public.airports (icao, name) values
  ('KAVL', 'Asheville Regional Airport'),
  ('KGSP', 'Greenville-Spartanburg International Airport'),
  ('KCAE', 'Columbia Metropolitan Airport'),
  ('KRDU', 'Raleigh-Durham International Airport'),
  ('KILM', 'Wilmington International Airport'),
  ('KCHS', 'Charleston International Airport'),
  ('KMYR', 'Myrtle Beach International Airport'),
  ('KTYS', 'McGhee Tyson Airport'),
  ('KGSO', 'Piedmont Triad International Airport'),
  ('KORF', 'Norfolk International Airport'),
  ('KATL', 'Hartsfield-Jackson Atlanta International Airport'),
  ('KBNA', 'Nashville International Airport'),
  ('KJAX', 'Jacksonville International Airport'),
  ('KBWI', 'Baltimore/Washington International Airport'),
  ('KDCA', 'Ronald Reagan Washington National Airport'),
  ('KPIT', 'Pittsburgh International Airport'),
  ('KCVG', 'Cincinnati/Northern Kentucky International Airport'),
  ('KEWR', 'Newark Liberty International Airport'),
  ('KPHL', 'Philadelphia International Airport'),
  ('KMCO', 'Orlando International Airport'),
  ('KTPA', 'Tampa International Airport'),
  ('KORD', 'Chicago O''Hare International Airport'),
  ('KDTW', 'Detroit Metropolitan Wayne County Airport'),
  ('KIND', 'Indianapolis International Airport'),
  ('KSTL', 'St. Louis Lambert International Airport'),
  ('KMSY', 'Louis Armstrong New Orleans International Airport'),
  ('KIAH', 'George Bush Intercontinental Airport'),
  ('KDFW', 'Dallas/Fort Worth International Airport'),
  ('KAUS', 'Austin-Bergstrom International Airport'),
  ('KMSP', 'Minneapolis-Saint Paul International Airport'),
  ('MYNN', 'Lynden Pindling International Airport'),
  ('CYYZ', 'Toronto Pearson International Airport'),
  ('CYUL', 'Montréal-Trudeau International Airport'),
  ('KPHX', 'Phoenix Sky Harbor International Airport'),
  ('KLAS', 'Harry Reid International Airport'),
  ('KSLC', 'Salt Lake City International Airport'),
  ('KSEA', 'Seattle-Tacoma International Airport'),
  ('KSFO', 'San Francisco International Airport'),
  ('KLAX', 'Los Angeles International Airport'),
  ('MMUN', 'Cancún International Airport'),
  ('MMMX', 'Mexico City International Airport'),
  ('TJSJ', 'Luis Muñoz Marín International Airport'),
  ('MDPC', 'Punta Cana International Airport'),
  ('EGLL', 'London Heathrow Airport'),
  ('LFPG', 'Paris Charles de Gaulle Airport'),
  ('EDDF', 'Frankfurt Airport')
on conflict (icao) do nothing;

create table public.route_catalog (
  departure_icao text not null references public.airports (icao),
  arrival_icao text not null references public.airports (icao),
  destination_name text not null,
  category text not null check (category in ('Short-haul', 'Medium-haul', 'Long-haul', 'Ultra-long-haul')),
  minimum_rank_level integer not null check (minimum_rank_level between 1 and 4),
  primary key (departure_icao, arrival_icao)
);

insert into public.route_catalog
  (departure_icao, arrival_icao, destination_name, category, minimum_rank_level)
values
  ('KCLT', 'KAVL', 'Asheville', 'Short-haul', 1),
  ('KCLT', 'KGSP', 'Greenville', 'Short-haul', 1),
  ('KCLT', 'KCAE', 'Columbia', 'Short-haul', 1),
  ('KCLT', 'KRDU', 'Raleigh-Durham', 'Short-haul', 1),
  ('KCLT', 'KILM', 'Wilmington', 'Short-haul', 1),
  ('KCLT', 'KCHS', 'Charleston', 'Short-haul', 1),
  ('KCLT', 'KMYR', 'Myrtle Beach', 'Short-haul', 1),
  ('KCLT', 'KTYS', 'Knoxville', 'Short-haul', 1),
  ('KCLT', 'KGSO', 'Greensboro', 'Short-haul', 1),
  ('KCLT', 'KORF', 'Norfolk', 'Short-haul', 1),
  ('KCLT', 'KATL', 'Atlanta', 'Short-haul', 1),
  ('KCLT', 'KBNA', 'Nashville', 'Short-haul', 1),
  ('KCLT', 'KJAX', 'Jacksonville', 'Short-haul', 1),
  ('KCLT', 'KBWI', 'Baltimore', 'Short-haul', 1),
  ('KCLT', 'KDCA', 'Washington National', 'Short-haul', 1),
  ('KCLT', 'KPIT', 'Pittsburgh', 'Short-haul', 1),
  ('KCLT', 'KCVG', 'Cincinnati', 'Short-haul', 1),
  ('KCLT', 'KJFK', 'New York JFK', 'Short-haul', 1),
  ('KCLT', 'KEWR', 'Newark', 'Short-haul', 1),
  ('KCLT', 'KPHL', 'Philadelphia', 'Short-haul', 1),
  ('KCLT', 'KMCO', 'Orlando', 'Medium-haul', 2),
  ('KCLT', 'KTPA', 'Tampa', 'Medium-haul', 2),
  ('KCLT', 'KMIA', 'Miami', 'Medium-haul', 2),
  ('KCLT', 'KBOS', 'Boston', 'Medium-haul', 2),
  ('KCLT', 'KORD', 'Chicago O''Hare', 'Medium-haul', 2),
  ('KCLT', 'KDTW', 'Detroit', 'Medium-haul', 2),
  ('KCLT', 'KIND', 'Indianapolis', 'Medium-haul', 2),
  ('KCLT', 'KSTL', 'St. Louis', 'Medium-haul', 2),
  ('KCLT', 'KMSY', 'New Orleans', 'Medium-haul', 2),
  ('KCLT', 'KIAH', 'Houston', 'Medium-haul', 2),
  ('KCLT', 'KDFW', 'Dallas/Fort Worth', 'Medium-haul', 2),
  ('KCLT', 'KAUS', 'Austin', 'Medium-haul', 2),
  ('KCLT', 'KMSP', 'Minneapolis', 'Medium-haul', 2),
  ('KCLT', 'MYNN', 'Nassau', 'Medium-haul', 2),
  ('KCLT', 'CYYZ', 'Toronto', 'Medium-haul', 2),
  ('KCLT', 'CYUL', 'Montréal', 'Medium-haul', 2),
  ('KCLT', 'KDEN', 'Denver', 'Long-haul', 3),
  ('KCLT', 'KPHX', 'Phoenix', 'Long-haul', 3),
  ('KCLT', 'KLAS', 'Las Vegas', 'Long-haul', 3),
  ('KCLT', 'KSLC', 'Salt Lake City', 'Long-haul', 3),
  ('KCLT', 'KSEA', 'Seattle', 'Long-haul', 3),
  ('KCLT', 'KSFO', 'San Francisco', 'Long-haul', 3),
  ('KCLT', 'KLAX', 'Los Angeles', 'Long-haul', 3),
  ('KCLT', 'MMUN', 'Cancún', 'Long-haul', 3),
  ('KCLT', 'MMMX', 'Mexico City', 'Long-haul', 3),
  ('KCLT', 'TJSJ', 'San Juan', 'Long-haul', 3),
  ('KCLT', 'MDPC', 'Punta Cana', 'Long-haul', 3),
  ('KCLT', 'EGLL', 'London Heathrow', 'Ultra-long-haul', 4),
  ('KCLT', 'LFPG', 'Paris Charles de Gaulle', 'Ultra-long-haul', 4),
  ('KCLT', 'EDDF', 'Frankfurt', 'Ultra-long-haul', 4);

alter table public.route_catalog enable row level security;
create policy "Route catalog is public reference data"
  on public.route_catalog for select to anon, authenticated using (true);
revoke all on public.route_catalog from public;
grant select on public.route_catalog to anon, authenticated;
grant select on public.route_catalog to service_role;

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
    else null
  end;
$$;

update public.profiles
   set rank_level = case lower(trim(coalesce(rank, '')))
     when 'training fo' then 1
     when 'first officer' then 2
     when 'captain' then 3
     when 'senior captain' then 4
     else case when rank_level between 1 and 4 then rank_level else 0 end
   end;

update public.profiles
   set rank = public.rank_name_for_level(rank_level);

alter table public.profiles
  add constraint profiles_training_rank_check
  check (
    (rank_level = 0 and rank = 'New Hire')
    or (rank_level = 1 and rank = 'Training FO')
    or (rank_level = 2 and rank = 'First Officer')
    or (rank_level = 3 and rank = 'Captain')
    or (rank_level = 4 and rank = 'Senior Captain')
  );

alter table public.bookings
  add column assigned_rank text not null default 'Training FO',
  add column approved_by uuid references public.profiles (user_id) on delete set null,
  add column approved_at timestamptz;

update public.bookings b
   set assigned_rank = public.rank_name_for_level(p.rank_level),
       approved_at = b.created_at
  from public.profiles p
 where p.user_id = b.pilot_id
   and p.rank_level between 1 and 4;

alter table public.bookings
  add constraint bookings_assigned_rank_check
  check (assigned_rank in ('Training FO', 'First Officer', 'Captain', 'Senior Captain'));

create or replace function public.protect_profile_privileges()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if coalesce(current_setting('request.jwt.claim.role', true), '') = 'service_role' then
    return new;
  end if;
  if new.role is distinct from old.role
     and not exists (
       select 1 from public.profiles actor
        where actor.user_id = auth.uid()
          and actor.role = 'admin'
          and actor.status = 'active'
     ) then
    raise exception 'Only an airline administrator may change staff roles';
  end if;
  if new.status is distinct from old.status
     and not exists (
       select 1 from public.profiles actor
        where actor.user_id = auth.uid()
          and actor.role in ('staff', 'admin')
          and actor.status = 'active'
     ) then
    raise exception 'Only active staff may change pilot approval status';
  end if;
  if (new.rank is distinct from old.rank or new.rank_level is distinct from old.rank_level)
     and not public.is_staff() then
    raise exception 'Only training staff may change pilot qualifications';
  end if;
  if new.rank is distinct from public.rank_name_for_level(new.rank_level) then
    raise exception 'Pilot rank and rank level must match';
  end if;
  if new.rank_level < old.rank_level and exists (
    select 1
      from public.bookings b
     where b.pilot_id = old.user_id
        and b.status in ('booked', 'in_progress')
       and public.rank_level_for(b.assigned_rank) > new.rank_level
  ) then
    raise exception 'Reassign or cancel this pilot''s bookings before lowering their rank';
  end if;
  if new.status <> 'active' and exists (
    select 1 from public.bookings b
     where b.pilot_id = old.user_id and b.status in ('booked', 'in_progress')
  ) then
    raise exception 'Reassign or cancel this pilot''s bookings before suspending them';
  end if;
  return new;
end;
$$;

create or replace function public.staff_update_profile(
  p_user_id uuid,
  p_full_name text,
  p_callsign text,
  p_simulator text,
  p_status text,
  p_rank text,
  p_rank_level integer
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff access is required';
  end if;
  if p_status not in ('pending', 'active', 'suspended') then
    raise exception 'Invalid pilot status';
  end if;
  if p_rank is distinct from public.rank_name_for_level(p_rank_level) then
    raise exception 'Choose a valid training rank';
  end if;
  update public.profiles
     set full_name = p_full_name,
         callsign = upper(p_callsign),
         simulator = p_simulator,
         status = p_status,
         rank = p_rank,
         rank_level = p_rank_level
   where user_id = p_user_id;
  if not found then
    raise exception 'Pilot not found';
  end if;
end;
$$;

create or replace function public.validate_booking_qualification()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_minimum_rank integer;
  v_pilot_rank integer;
  v_pilot_status text;
  v_assigned_rank integer;
  v_aircraft_rank integer;
  v_aircraft_active boolean;
begin
  if tg_op = 'UPDATE' and new.status = 'cancelled' then
    return new;
  end if;
  if tg_op = 'INSERT' and new.status <> 'booked' then
    raise exception 'New schedules must be approved and booked by staff';
  end if;
  if new.status in ('booked', 'in_progress') and new.departure_time is null then
    raise exception 'A scheduled departure time is required';
  end if;
  if new.departure_icao <> 'KCLT' then
    raise exception 'Scheduled routes must depart from KCLT';
  end if;
  select minimum_rank_level into v_minimum_rank
    from public.route_catalog
   where departure_icao = new.departure_icao
     and arrival_icao = new.arrival_icao;
  if not found then
    raise exception 'This destination is not in the approved KCLT route catalog';
  end if;
  select rank_level, status into v_pilot_rank, v_pilot_status
    from public.profiles where user_id = new.pilot_id;
  if not found or v_pilot_status <> 'active' then
    raise exception 'Only active pilots can be assigned to a flight';
  end if;
  v_assigned_rank := public.rank_level_for(new.assigned_rank);
  if v_assigned_rank is null then
    raise exception 'Choose a valid assigned pilot rank';
  end if;
  if v_assigned_rank < v_minimum_rank then
    raise exception 'The assigned rank does not meet this route''s minimum qualification';
  end if;
  if v_pilot_rank < v_assigned_rank then
    raise exception 'The assigned pilot has not earned this rank';
  end if;
  if new.aircraft_id is null then
    raise exception 'An aircraft must be assigned before scheduling';
  end if;
  select minimum_rank, active into v_aircraft_rank, v_aircraft_active
    from public.aircraft where id = new.aircraft_id;
  if not found or not v_aircraft_active then
    raise exception 'Choose an active aircraft';
  end if;
  if v_aircraft_rank > v_pilot_rank then
    raise exception 'The assigned pilot does not meet this aircraft''s minimum rank';
  end if;
  if tg_op = 'INSERT'
     or new.pilot_id is distinct from old.pilot_id
     or new.departure_icao is distinct from old.departure_icao
     or new.arrival_icao is distinct from old.arrival_icao
     or new.assigned_rank is distinct from old.assigned_rank
     or new.departure_time is distinct from old.departure_time then
    if auth.uid() is null then
      raise exception 'A staff member must approve the schedule';
    end if;
    new.approved_by := auth.uid();
    new.approved_at := now();
  elsif new.aircraft_id is distinct from old.aircraft_id then
    if auth.uid() is null
       and coalesce(current_setting('request.jwt.claim.role', true), '') <> 'service_role' then
      raise exception 'Only staff or the pilot ACARS service may change the assigned aircraft';
    end if;
    if auth.uid() is not null then
      new.approved_by := auth.uid();
      new.approved_at := now();
    end if;
  end if;
  return new;
end;
$$;

create trigger bookings_validate_qualification
  before insert or update on public.bookings
  for each row execute function public.validate_booking_qualification();

revoke all on function public.rank_level_for(text) from public, anon, authenticated;
revoke all on function public.rank_name_for_level(integer) from public, anon, authenticated;
revoke all on function public.validate_booking_qualification() from public, anon, authenticated;
revoke all on function public.staff_update_profile(uuid, text, text, text, text, text, integer) from public, anon;
grant execute on function public.staff_update_profile(uuid, text, text, text, text, text, integer) to authenticated;

grant select on public.route_catalog to anon, authenticated;
