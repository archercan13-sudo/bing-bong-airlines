alter table public.profiles add column if not exists checkride_passed_at timestamptz;
alter table public.profiles add column if not exists checkride_by uuid references public.profiles (user_id) on delete set null;

create table public.training_signups (
  training_id uuid not null references public.trainings (id) on delete cascade,
  pilot_id uuid not null default auth.uid() references public.profiles (user_id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (training_id, pilot_id)
);
alter table public.training_signups enable row level security;
revoke all on public.training_signups from anon, authenticated;
grant select, delete on public.training_signups to authenticated;
grant insert (training_id) on public.training_signups to authenticated;
create policy "See own signups, staff see all" on public.training_signups for select to authenticated
  using (pilot_id = auth.uid() or public.is_staff());
create policy "Sign up for scheduled sessions" on public.training_signups for insert to authenticated
  with check (pilot_id = auth.uid()
    and exists (select 1 from public.profiles p where p.user_id = auth.uid() and p.status = 'active')
    and exists (select 1 from public.trainings t where t.id = training_id and t.status = 'scheduled'));
create policy "Withdraw own signup" on public.training_signups for delete to authenticated
  using (pilot_id = auth.uid() or public.is_staff());

-- Scheduled flights can be deleted by staff, only while still 'booked'.
grant delete on public.bookings to authenticated;
create policy "Delete only unflown bookings" on public.bookings as restrictive for delete to authenticated
  using (status = 'booked' and public.is_staff());
grant update (flight_time_hours) on public.flight_logs to authenticated;

-- Promote automatically. Never demotes, never touches leadership ranks.
create function public.promote_pilot(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
declare flights int; hours float; ride boolean; target int := 0;
begin
  select count(*), coalesce(sum(flight_time_hours), 0) into flights, hours
    from public.flight_logs where pilot_id = p_user and status = 'accepted';
  select checkride_passed_at is not null into ride from public.profiles where user_id = p_user;
  if flights >= 1 then target := 1; end if;
  if flights >= 5 and hours >= 10 then target := 2; end if;
  if ride and hours >= 75 then target := 3; end if;
  if ride and hours >= 100 then target := 4; end if;
  update public.profiles set rank_level = target, rank = public.rank_name_for_level(target)
    where user_id = p_user and status = 'active' and rank_level < target;
end; $$;
revoke all on function public.promote_pilot(uuid) from public, anon, authenticated;

create function public.promote_after_flight() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if new.status = 'accepted' and new.pilot_id is not null then perform public.promote_pilot(new.pilot_id); end if;
  return new;
end; $$;
create trigger promote_after_flight after insert or update of status, flight_time_hours on public.flight_logs
  for each row execute function public.promote_after_flight();

create function public.record_checkride(p_user uuid) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if p_user = auth.uid() or not exists (select 1 from public.profiles where user_id = auth.uid()
      and status = 'active' and (role = 'admin' or (role = 'staff' and rank in ('Mentor', 'Head of Training')))) then
    raise exception 'Only a Training Mentor or admin can record another pilot''s checkride';
  end if;
  update public.profiles set checkride_passed_at = now(), checkride_by = auth.uid() where user_id = p_user;
  perform public.promote_pilot(p_user);
end; $$;

create function public.set_pilot_role(p_user uuid, p_role text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if not public.is_admin() then raise exception 'Administrators only'; end if;
  if p_user = auth.uid() then raise exception 'You cannot change your own role'; end if;
  if p_role not in ('pilot', 'staff', 'admin') then raise exception 'Unknown role'; end if;
  update public.profiles set role = p_role where user_id = p_user;
end; $$;

create function public.my_progress() returns json
language sql stable security definer set search_path = '' as $$
  select json_build_object('flights', count(f.id), 'hours', coalesce(sum(f.flight_time_hours), 0),
    'checkride', bool_or(p.checkride_passed_at is not null))
  from public.profiles p
  left join public.flight_logs f on f.pilot_id = p.user_id and f.status = 'accepted'
  where p.user_id = auth.uid();
$$;

create function public.live_flights() returns table (callsign text, departure_icao text, arrival_icao text,
  latitude float, longitude float, altitude int, ground_speed int)
language sql stable security definer set search_path = '' as $$
  select f.callsign, f.departure_icao, f.arrival_icao, f.last_latitude, f.last_longitude, f.last_altitude, f.last_ground_speed
  from public.flight_logs f
  where f.status = 'in_progress' and f.last_latitude is not null and f.updated_at > now() - interval '15 minutes'
    and exists (select 1 from public.profiles where user_id = auth.uid() and status = 'active');
$$;

revoke all on function public.record_checkride(uuid), public.set_pilot_role(uuid, text),
  public.my_progress(), public.live_flights() from public, anon;
grant execute on function public.record_checkride(uuid), public.set_pilot_role(uuid, text),
  public.my_progress(), public.live_flights() to authenticated;
