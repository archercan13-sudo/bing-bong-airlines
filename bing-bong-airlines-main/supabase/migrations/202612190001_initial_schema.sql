create extension if not exists pgcrypto;

create table public.profiles (
  user_id uuid primary key references auth.users (id) on delete cascade,
  pilot_number bigint generated always as identity unique,
  full_name text not null check (char_length(full_name) between 2 and 80),
  callsign text not null unique check (callsign ~ '^[A-Z0-9-]{2,12}$'),
  simulator text not null default 'Multiple simulators',
  role text not null default 'pilot' check (role in ('pilot', 'staff', 'admin')),
  status text not null default 'pending' check (status in ('pending', 'active', 'suspended')),
  rank text not null default 'New Hire',
  rank_level integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.privacy_consents (
  user_id uuid primary key references auth.users (id) on delete cascade,
  policy_version text not null,
  consented_at timestamptz not null default now()
);

create table public.airports (
  icao text primary key check (icao ~ '^[A-Z]{4}$'),
  name text not null,
  latitude double precision,
  longitude double precision,
  active boolean not null default true
);

create table public.aircraft (
  id bigint generated always as identity primary key,
  icao text not null,
  name text not null,
  registration text,
  minimum_rank integer not null default 0,
  active boolean not null default true
);

create table public.bookings (
  id bigint generated always as identity primary key,
  pilot_id uuid not null references public.profiles (user_id) on delete cascade,
  flight_number text not null,
  departure_icao text not null references public.airports (icao),
  arrival_icao text not null references public.airports (icao),
  route text not null default '',
  flight_level integer,
  distance_nmi double precision,
  flight_time_hours double precision,
  aircraft_id bigint references public.aircraft (id),
  status text not null default 'booked'
    check (status in ('booked', 'in_progress', 'completed', 'cancelled')),
  departure_time timestamptz,
  created_at timestamptz not null default now()
);

create table public.flight_logs (
  id uuid primary key default gen_random_uuid(),
  booking_id bigint references public.bookings (id) on delete set null,
  pilot_id uuid references public.profiles (user_id) on delete set null,
  callsign text not null,
  departure_icao text not null,
  arrival_icao text not null,
  flight_date date not null default current_date,
  on_vatsim boolean not null default false,
  aircraft text not null default '',
  simulator text not null default '',
  source text not null default 'manual',
  status text not null default 'submitted'
    check (status in ('in_progress', 'submitted', 'needs_review', 'accepted', 'rejected', 'cancelled')),
  flight_time_hours double precision,
  landing_rate_fpm integer,
  fuel_used double precision,
  block_fuel double precision,
  zfw double precision,
  block_off_time timestamptz,
  block_on_time timestamptz,
  comments text not null default '',
  retention_expires_at timestamptz,
  acars_payload jsonb not null default '{}'::jsonb,
  last_latitude double precision,
  last_longitude double precision,
  last_altitude integer,
  last_ground_speed integer,
  last_phase text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.flight_positions (
  id bigint generated always as identity primary key,
  flight_id uuid not null references public.flight_logs (id) on delete cascade,
  recorded_at timestamptz not null default now(),
  phase text,
  latitude double precision not null,
  longitude double precision not null,
  heading double precision,
  altitude integer,
  ground_speed integer
);

create table public.support_tickets (
  id uuid primary key default gen_random_uuid(),
  pilot_id uuid not null references public.profiles (user_id) on delete cascade,
  kind text not null check (kind in ('support', 'training')),
  subject text not null check (char_length(subject) between 3 and 120),
  status text not null default 'open'
    check (status in ('open', 'in_progress', 'waiting_on_pilot', 'resolved', 'closed')),
  assigned_to uuid references public.profiles (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.ticket_messages (
  id bigint generated always as identity primary key,
  ticket_id uuid not null references public.support_tickets (id) on delete cascade,
  author_id uuid references public.profiles (user_id) on delete set null,
  body text not null check (char_length(body) between 1 and 4000),
  created_at timestamptz not null default now()
);

create table public.issue_reports (
  id uuid primary key default gen_random_uuid(),
  reporter_id uuid not null references public.profiles (user_id) on delete cascade,
  target_type text not null check (target_type in ('flight', 'pilot')),
  target_id uuid,
  reference text not null default '',
  details text not null check (char_length(details) between 5 and 2000),
  status text not null default 'open' check (status in ('open', 'reviewing', 'resolved', 'dismissed')),
  staff_note text not null default '',
  reviewed_by uuid references public.profiles (user_id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.acars_sessions (
  token_hash text primary key,
  user_id uuid not null references public.profiles (user_id) on delete cascade,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create table public.acars_login_attempts (
  bucket text primary key,
  attempts integer not null default 0,
  window_started_at timestamptz not null default now()
);

create index bookings_pilot_status_idx on public.bookings (pilot_id, status);
create index flights_pilot_created_idx on public.flight_logs (pilot_id, created_at desc);
create index flights_status_created_idx on public.flight_logs (status, created_at desc);
create index tickets_pilot_created_idx on public.support_tickets (pilot_id, created_at desc);
create index tickets_status_updated_idx on public.support_tickets (status, updated_at desc);
create index reports_status_created_idx on public.issue_reports (status, created_at desc);
create index positions_flight_time_idx on public.flight_positions (flight_id, recorded_at);
create index expired_pireps_idx on public.flight_logs (retention_expires_at)
  where retention_expires_at is not null;

insert into public.airports (icao, name) values
  ('KCLT', 'Charlotte Douglas International Airport'),
  ('KBOS', 'Boston Logan International Airport'),
  ('KMIA', 'Miami International Airport'),
  ('KDEN', 'Denver International Airport'),
  ('KJFK', 'John F. Kennedy International Airport')
on conflict (icao) do nothing;

create or replace function public.acars_login_allowed(p_bucket text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_attempts integer;
  v_window_started_at timestamptz;
begin
  insert into public.acars_login_attempts (bucket)
  values (p_bucket)
  on conflict (bucket) do nothing;

  select attempts, window_started_at
    into v_attempts, v_window_started_at
    from public.acars_login_attempts
   where bucket = p_bucket
   for update;
  if v_window_started_at < now() - interval '1 minute' then
    update public.acars_login_attempts
       set attempts = 0, window_started_at = now()
     where bucket = p_bucket;
    v_attempts := 0;
  end if;
  return v_attempts < 5;
end;
$$;

create or replace function public.record_acars_login_failure(p_bucket text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.acars_login_attempts (bucket, attempts, window_started_at)
  values (p_bucket, 1, now())
  on conflict (bucket) do update
    set attempts = case
      when public.acars_login_attempts.window_started_at < now() - interval '1 minute' then 1
      else public.acars_login_attempts.attempts + 1
    end,
    window_started_at = case
      when public.acars_login_attempts.window_started_at < now() - interval '1 minute' then now()
      else public.acars_login_attempts.window_started_at
    end;
end;
$$;

create or replace function public.clear_acars_login_attempt(p_bucket text)
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.acars_login_attempts where bucket = p_bucket;
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
      from public.profiles p
     where p.user_id = auth.uid()
       and p.role in ('staff', 'admin')
       and p.status = 'active'
  );
$$;

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.raw_user_meta_data ->> 'privacy_consent' is distinct from 'true'
     or nullif(trim(new.raw_user_meta_data ->> 'privacy_policy_version'), '') is null then
    raise exception 'Privacy policy consent is required';
  end if;
  insert into public.profiles (user_id, full_name, callsign, simulator)
  values (
    new.id,
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'full_name'), ''), 'New Pilot'),
    upper(coalesce(
      nullif(trim(new.raw_user_meta_data ->> 'callsign'), ''),
      'P' || upper(substr(replace(new.id::text, '-', ''), 1, 8))
    )),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'simulator'), ''), 'Multiple simulators')
  );
  insert into public.privacy_consents (user_id, policy_version)
  values (new.id, new.raw_user_meta_data ->> 'privacy_policy_version');
  return new;
end;
$$;

create or replace function public.handle_profile_deletion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  delete from public.flight_positions
   where flight_id in (
     select id from public.flight_logs
      where pilot_id = old.user_id and status = 'accepted'
   );
  update public.flight_logs
     set pilot_id = null,
         booking_id = null,
         acars_payload = '{}'::jsonb,
         comments = '',
         last_latitude = null,
         last_longitude = null,
         last_altitude = null,
         last_ground_speed = null,
         last_phase = null,
         retention_expires_at = now() + interval '12 months'
   where pilot_id = old.user_id
     and status = 'accepted';
  delete from public.flight_logs where pilot_id = old.user_id;
  return old;
end;
$$;

create or replace function public.purge_expired_pireps()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  removed_count integer;
begin
  delete from public.flight_logs
   where pilot_id is null
     and retention_expires_at <= now();
  get diagnostics removed_count = row_count;
  return removed_count;
end;
$$;

create or replace function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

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
    raise exception 'Only an airline administrator may change pilot roles';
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
  return new;
end;
$$;

create or replace function public.staff_update_profile(
  p_user_id uuid,
  p_full_name text,
  p_callsign text,
  p_simulator text,
  p_status text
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
  update public.profiles
     set full_name = p_full_name,
         callsign = upper(p_callsign),
         simulator = p_simulator,
         status = p_status
   where user_id = p_user_id;
  if not found then
    raise exception 'Pilot not found';
  end if;
end;
$$;

create trigger auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

create trigger profiles_before_delete
  before delete on public.profiles
  for each row execute function public.handle_profile_deletion();

create trigger protect_profile_privileges
  before update on public.profiles
  for each row execute function public.protect_profile_privileges();

create trigger profiles_touch_updated_at
  before update on public.profiles
  for each row execute function public.touch_updated_at();

create trigger flight_logs_touch_updated_at
  before update on public.flight_logs
  for each row execute function public.touch_updated_at();

create trigger tickets_touch_updated_at
  before update on public.support_tickets
  for each row execute function public.touch_updated_at();

create trigger reports_touch_updated_at
  before update on public.issue_reports
  for each row execute function public.touch_updated_at();

alter table public.profiles enable row level security;
alter table public.privacy_consents enable row level security;
alter table public.airports enable row level security;
alter table public.aircraft enable row level security;
alter table public.bookings enable row level security;
alter table public.flight_logs enable row level security;
alter table public.flight_positions enable row level security;
alter table public.support_tickets enable row level security;
alter table public.ticket_messages enable row level security;
alter table public.issue_reports enable row level security;
alter table public.acars_sessions enable row level security;
alter table public.acars_login_attempts enable row level security;

create policy "Public roster shows active pilots"
  on public.profiles for select to anon, authenticated
  using (status = 'active' or user_id = auth.uid() or public.is_staff());

create policy "Pilots can update their public profile fields"
  on public.profiles for update to authenticated
  using (user_id = auth.uid() or public.is_staff())
  with check (user_id = auth.uid() or public.is_staff());

grant update (full_name, callsign, simulator) on public.profiles to authenticated;

create policy "Airports are public reference data"
  on public.airports for select to anon, authenticated using (active);
create policy "Staff manage airports"
  on public.airports for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Aircraft are public reference data"
  on public.aircraft for select to anon, authenticated using (active);
create policy "Staff manage aircraft"
  on public.aircraft for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Pilots and staff view bookings"
  on public.bookings for select to authenticated
  using (pilot_id = auth.uid() or public.is_staff());
create policy "Staff manage bookings"
  on public.bookings for all to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Pilots see own and public accepted flights"
  on public.flight_logs for select to anon, authenticated
  using (
    status = 'accepted'
    or pilot_id = auth.uid()
    or public.is_staff()
  );
create policy "Pilots submit manual flight records"
  on public.flight_logs for insert to authenticated
  with check (pilot_id = auth.uid() and source = 'manual' and status = 'submitted');
create policy "Staff review and correct flight records"
  on public.flight_logs for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Pilots and staff view flight positions"
  on public.flight_positions for select to authenticated
  using (
    exists (
      select 1 from public.flight_logs f
       where f.id = flight_id
         and (f.pilot_id = auth.uid() or public.is_staff())
    )
  );

create policy "Pilots view own tickets and staff view all"
  on public.support_tickets for select to authenticated
  using (pilot_id = auth.uid() or public.is_staff());
create policy "Pilots open own tickets"
  on public.support_tickets for insert to authenticated
  with check (
    pilot_id = auth.uid()
    and status = 'open'
    and assigned_to is null
  );
create policy "Staff manage ticket status and assignment"
  on public.support_tickets for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy "Ticket participants can read messages"
  on public.ticket_messages for select to authenticated
  using (
    exists (
      select 1 from public.support_tickets t
       where t.id = ticket_id and (t.pilot_id = auth.uid() or public.is_staff())
    )
  );
create policy "Ticket owners and staff can reply"
  on public.ticket_messages for insert to authenticated
  with check (
    author_id = auth.uid()
    and exists (
      select 1 from public.support_tickets t
       where t.id = ticket_id and (t.pilot_id = auth.uid() or public.is_staff())
    )
  );

create policy "Reporters and staff view correction reports"
  on public.issue_reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_staff());
create policy "Pilots report incorrect roster or flight data"
  on public.issue_reports for insert to authenticated
  with check (
    reporter_id = auth.uid()
    and status = 'open'
    and staff_note = ''
    and reviewed_by is null
  );
create policy "Staff resolve correction reports"
  on public.issue_reports for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

revoke all on public.acars_sessions from anon, authenticated;
revoke all on public.acars_login_attempts from anon, authenticated;
revoke all on public.privacy_consents from public, anon, authenticated;
revoke all on function public.acars_login_allowed(text) from public, anon, authenticated;
revoke all on function public.record_acars_login_failure(text) from public, anon, authenticated;
revoke all on function public.clear_acars_login_attempt(text) from public, anon, authenticated;
grant execute on function public.acars_login_allowed(text) to service_role;
grant execute on function public.record_acars_login_failure(text) to service_role;
grant execute on function public.clear_acars_login_attempt(text) to service_role;
revoke all on function public.purge_expired_pireps() from public, anon, authenticated;
grant execute on function public.purge_expired_pireps() to service_role;
revoke all on function public.staff_update_profile(uuid, text, text, text, text) from public, anon;
grant execute on function public.staff_update_profile(uuid, text, text, text, text) to authenticated;
revoke all on function public.is_staff() from public;
grant execute on function public.is_staff() to anon, authenticated;

grant select on public.profiles, public.airports, public.aircraft, public.flight_logs to anon, authenticated;
grant insert, update, delete on public.airports, public.aircraft to authenticated;
grant select, insert, update on public.bookings to authenticated;
grant select on public.flight_logs to anon, authenticated;
grant insert (pilot_id, callsign, departure_icao, arrival_icao, flight_date,
  on_vatsim, aircraft, simulator, source, status)
  on public.flight_logs to authenticated;
grant update (callsign, departure_icao, arrival_icao, aircraft, on_vatsim, status)
  on public.flight_logs to authenticated;
grant select on public.flight_positions to authenticated;
grant select, insert on public.support_tickets to authenticated;
grant update (status, assigned_to) on public.support_tickets to authenticated;
grant select on public.ticket_messages to authenticated;
grant insert (ticket_id, author_id, body) on public.ticket_messages to authenticated;
grant select, insert on public.issue_reports to authenticated;
grant update (status, staff_note, reviewed_by) on public.issue_reports to authenticated;
grant usage, select on sequence public.aircraft_id_seq, public.bookings_id_seq,
  public.ticket_messages_id_seq to authenticated;

grant all on public.profiles, public.airports, public.aircraft, public.bookings,
  public.flight_logs, public.flight_positions, public.support_tickets,
  public.ticket_messages, public.issue_reports, public.acars_sessions,
  public.acars_login_attempts, public.privacy_consents to service_role;
