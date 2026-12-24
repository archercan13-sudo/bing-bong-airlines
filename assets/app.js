const KEY = 'bba-site-preview-v1';
const PRIVACY_POLICY_VERSION = '1.0';
const emptyState = { pilots: [], flights: [], tickets: [], reports: [] };
const routeCategories = [
  {
    id: 'short-haul',
    name: 'Short-haul',
    range: '0–500 NM',
    rank: 'Training FO',
    rankLevel: 1,
    routes: [
      ['KAVL', 'Asheville'], ['KGSP', 'Greenville'], ['KCAE', 'Columbia'],
      ['KRDU', 'Raleigh-Durham'], ['KILM', 'Wilmington'], ['KCHS', 'Charleston'],
      ['KMYR', 'Myrtle Beach'], ['KTYS', 'Knoxville'], ['KGSO', 'Greensboro'],
      ['KORF', 'Norfolk'], ['KATL', 'Atlanta'], ['KBNA', 'Nashville'],
      ['KJAX', 'Jacksonville'], ['KBWI', 'Baltimore'], ['KDCA', 'Washington National'],
      ['KPIT', 'Pittsburgh'], ['KCVG', 'Cincinnati'], ['KJFK', 'New York JFK'],
      ['KEWR', 'Newark'], ['KPHL', 'Philadelphia']
    ]
  },
  {
    id: 'medium-haul',
    name: 'Medium-haul',
    range: '501–1,000 NM',
    rank: 'First Officer',
    rankLevel: 2,
    routes: [
      ['KMCO', 'Orlando'], ['KTPA', 'Tampa'], ['KMIA', 'Miami'], ['KBOS', 'Boston'],
      ['KORD', "Chicago O'Hare"], ['KDTW', 'Detroit'], ['KIND', 'Indianapolis'],
      ['KSTL', 'St. Louis'], ['KMSY', 'New Orleans'], ['KIAH', 'Houston'],
      ['KDFW', 'Dallas/Fort Worth'], ['KAUS', 'Austin'], ['KMSP', 'Minneapolis'],
      ['MYNN', 'Nassau'], ['CYYZ', 'Toronto'], ['CYUL', 'Montréal']
    ]
  },
  {
    id: 'long-haul',
    name: 'Long-haul',
    range: '1,001–2,000 NM',
    rank: 'Captain',
    rankLevel: 3,
    routes: [
      ['KDEN', 'Denver'], ['KPHX', 'Phoenix'], ['KLAS', 'Las Vegas'],
      ['KSLC', 'Salt Lake City'], ['KSEA', 'Seattle'], ['KSFO', 'San Francisco'],
      ['KLAX', 'Los Angeles'], ['MMUN', 'Cancún'], ['MMMX', 'Mexico City'],
      ['TJSJ', 'San Juan'], ['MDPC', 'Punta Cana']
    ]
  },
  {
    id: 'ultra-long-haul',
    name: 'Ultra-long-haul',
    range: '2,001+ NM',
    rank: 'Senior Captain',
    rankLevel: 4,
    routes: [
      ['EGLL', 'London Heathrow'], ['LFPG', 'Paris Charles de Gaulle'],
      ['EDDF', 'Frankfurt']
    ]
  }
];
const pilotRanks = [
  { name: 'New Hire', level: 0 },
  { name: 'Training FO', level: 1 },
  { name: 'First Officer', level: 2 },
  { name: 'Captain', level: 3 },
  { name: 'Senior Captain', level: 4 },
  { name: 'Mentor', level: 5, leadership: true },
  { name: 'Head of Training', level: 6, leadership: true },
  { name: 'COO', level: 7, leadership: true },
  { name: 'CEO', level: 8, leadership: true },
  { name: 'Founder', level: 9, leadership: true }
];
const config = window.BBA_SUPABASE_CONFIG || {};
let supabaseSdk = null;
let supabaseLoadError = null;
if (config.url && config.anonKey) {
  try {
    supabaseSdk = await import('https://esm.sh/@supabase/supabase-js@2');
  } catch (error) {
    supabaseLoadError = error;
  }
}
const supabaseClient = supabaseSdk && config.url && config.anonKey
  ? supabaseSdk.createClient(config.url, config.anonKey)
  : null;
const supabaseConfigured = Boolean(config.url && config.anonKey);
const isLocalHost = ['localhost', '127.0.0.1', '[::1]'].includes(location.hostname);
const allowStaffPreview = false;
const staffPreviewButton = document.getElementById('open-staff-preview');
const staffPreviewNotice = document.getElementById('staff-preview-notice');
if (staffPreviewButton) staffPreviewButton.hidden = !allowStaffPreview;
if (allowStaffPreview) {
  if (staffPreviewNotice) staffPreviewNotice.textContent = 'Local development preview only. Sample records are not real airline data; do not enter real pilot or support information.';
} else if (!supabaseConfigured) {
  if (staffPreviewNotice) staffPreviewNotice.textContent = 'Staff sign-in is unavailable until the airline database is configured. The sample staff console is disabled on this public site.';
} else {
  if (staffPreviewNotice) staffPreviewNotice.textContent = 'The live staff console is available only to approved, active staff accounts.';
}
const sampleDesk = { pilots: [], aircraft: [], bookings: [], flights: [], tickets: [], reports: [] };

function readState() {
  try { return { ...emptyState, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; }
  catch { return { ...emptyState }; }
}
let state = readState();
let staffPreviewOpen = false;
let currentUser = null;
let currentProfile = null;
let liveStaff = false;
let remoteRoster = null;
let remoteFlights = null;
let remoteTickets = null;
const esc = value => String(value).replace(/[&<>"']/g, char => ({
  '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
})[char]);
let toastTimer;

function rankName(level) {
  return pilotRanks.find(rank => rank.level === Number(level))?.name || 'New Hire';
}

function routeForArrival(arrival) {
  return routeCategories.find(category => category.routes.some(([icao]) => icao === arrival));
}

function rankOptions(route, pilotLevel, selectedRank) {
  if (!route || pilotLevel < route.rankLevel) return '<option value="">Pilot does not meet route minimum</option>';
  return pilotRanks
    .filter(rank => !rank.leadership && rank.level >= route.rankLevel && rank.level <= pilotLevel)
    .map(rank => `<option value="${esc(rank.name)}" ${rank.name === selectedRank ? 'selected' : ''}>${esc(rank.name)}</option>`)
    .join('');
}

function routeOptions(selectedArrival = '') {
  return `<option value="">Choose a KCLT route</option>${routeCategories.map(category => `
    <optgroup label="${esc(category.name)} · Minimum ${esc(category.rank)}">
      ${category.routes.map(([icao, destination]) => `<option value="${esc(icao)}" ${icao === selectedArrival ? 'selected' : ''}>KCLT → ${esc(icao)} · ${esc(destination)}</option>`).join('')}
    </optgroup>`).join('')}`;
}

let airportCoords = new Map();

// Great-circle distance from KCLT, at a 430 kt cruise plus 30 minutes for taxi, climb and approach.
function estimateHours(arrival) {
  const from = airportCoords.get('KCLT');
  const to = airportCoords.get(arrival);
  if (from?.latitude == null || to?.latitude == null) return null;
  const rad = Math.PI / 180;
  const h = Math.sin((to.latitude - from.latitude) * rad / 2) ** 2
    + Math.cos(from.latitude * rad) * Math.cos(to.latitude * rad)
    * Math.sin((to.longitude - from.longitude) * rad / 2) ** 2;
  const nmi = 2 * 3440.065 * Math.asin(Math.sqrt(h));
  return Math.round((nmi / 430 + 0.5) * 10) / 10;
}

function fillPlannedHours() {
  const hours = estimateHours(document.getElementById('booking-route').value);
  document.getElementById('booking-hours').value = hours ?? '';
}

function refreshBookingEligibility(form) {
  const pilotSelect = form.querySelector('[name="pilot_id"]');
  const routeSelect = form.querySelector('[name="arrival_icao"]');
  const roleSelect = form.querySelector('[name="assigned_rank"]');
  const pilotOption = pilotSelect.selectedOptions[0];
  const route = routeForArrival(routeSelect.value);
  const pilotLevel = Number(pilotOption?.dataset.rankLevel || 0);
  const aircraftSelect = form.querySelector('[name="aircraft_id"]');
  const aircraftLevel = Number(aircraftSelect?.selectedOptions[0]?.dataset.minimumRank || 0);
  const previousRole = roleSelect.value;
  const eligible = Boolean(route && pilotOption?.value && pilotLevel >= route.rankLevel && pilotLevel >= aircraftLevel);
  roleSelect.innerHTML = rankOptions(route, pilotLevel, previousRole);
  if (eligible && !roleSelect.value) roleSelect.value = route.rank;
  roleSelect.disabled = !eligible;
  form.querySelector('button[type="submit"]').disabled = !eligible;
  const message = form.querySelector('[data-eligibility-message]');
  message.classList.toggle('notice-blocked', Boolean(route && pilotOption?.value && !eligible));
  if (!route || !pilotOption?.value) {
    message.textContent = 'Select a route and active pilot to check rank eligibility.';
  } else if (!eligible) {
    message.textContent = pilotLevel < route.rankLevel
      ? `Not eligible: ${pilotOption.textContent.split(' · ')[0]} is ${rankName(pilotLevel)}; this route requires ${route.rank} or higher.`
      : `Not eligible: this aircraft requires rank ${aircraftLevel}, above the pilot's ${rankName(pilotLevel)} qualification.`;
  } else {
    message.textContent = `Eligible: ${route.name} requires ${route.rank} or higher. Assigned rank cannot exceed the pilot's ${rankName(pilotLevel)} qualification.`;
  }
}

function routeRoleOptions(arrival, pilotLevel, selectedRank) {
  return rankOptions(routeForArrival(arrival), pilotLevel, selectedRank);
}

function toLocalDateTime(value) {
  if (!value) return '';
  const date = new Date(value);
  return new Date(date.getTime() - date.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
}

function toUtcIso(value) {
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function notify(message) {
  const toast = document.getElementById('toast');
  toast.textContent = message;
  toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove('show'), 2800);
}

function save() {
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
    render();
  } catch {
    notify('Could not save in this browser. Check storage settings.');
  }
}

function go(id) {
  // Short delay so any message on screen can be read first.
  setTimeout(() => { location.href = id === 'home' ? '/' : `/${id}/`; }, 1500);
}

function renderRoutes() {
  if (!document.getElementById('route-categories')) return;
  let routeNumber = 1;
  document.getElementById('route-categories').innerHTML = routeCategories.map(category => `
    <article class="content-card route-category" aria-labelledby="${category.id}-title">
      <div class="route-category-heading">
        <div><h2 id="${category.id}-title">${esc(category.name)}</h2><p>${esc(category.range)}</p></div>
        <span class="route-qualification">${esc(category.rank)}</span>
      </div>
      <p class="card-sub">${category.routes.length} routes · Minimum rank: ${esc(category.rank)}</p>
      <ol class="route-list">${category.routes.map(([icao, destination]) => `
        <li class="route-item">
          <span class="route-number">${String(routeNumber++).padStart(2, '0')}</span>
          <span class="route-destination"><strong>KCLT → ${esc(icao)}</strong><small>${esc(destination)}</small></span>
        </li>`).join('')}
      </ol>
    </article>`).join('');
}

function render() {
  const el = id => document.getElementById(id) || document.createElement('div');
  const visiblePilots = remoteRoster || state.pilots.filter(pilot => pilot.status !== 'pending' && pilot.status !== 'suspended');
  const flights = remoteFlights || state.flights;
  el('pilot-count').textContent = visiblePilots.length;
  el('flight-count').textContent = flights.length;
  el('roster-count').textContent = visiblePilots.length;
  const tickets = remoteTickets || state.tickets;
  const openTickets = tickets.filter(ticket => !['resolved', 'closed'].includes(String(ticket.status).toLowerCase())).length;
  el('ticket-count').textContent = `${openTickets} open`;
  el('roster-rows').innerHTML = visiblePilots.length
    ? visiblePilots.map(pilot => `<tr><td>${esc(pilot.name)}</td><td><strong>${esc(pilot.callsign)}</strong></td><td>${esc(pilot.simulator)}</td></tr>`).join('')
    : '<tr><td colspan="3" class="empty">The roster is ready for its first approved pilot.</td></tr>';
  el('flight-rows').innerHTML = flights.length
    ? [...flights].reverse().map(flight => `<tr><td><strong>${esc(flight.from || flight.departure_icao)} → ${esc(flight.to || flight.arrival_icao)}</strong></td><td>${esc(flight.callsign)}</td><td>${esc(flight.pilot || flight.full_name || 'Pilot')}</td><td>${esc(flight.aircraft)}</td><td>${esc(String(flight.flight_date || flight.created_at || '').slice(0, 10) || '—')}</td><td>${flight.on_vatsim ? 'Yes' : 'No'}</td></tr>`).join('')
    : '<tr><td colspan="6" class="empty">No accepted flights have been published yet.</td></tr>';
  el('ticket-list').innerHTML = tickets.length
    ? [...tickets].reverse().map(ticket => `<div class="ticket-item"><div class="ticket-title">${esc(ticket.subject)} <span class="pill">${esc(ticket.type || ticket.kind)}</span></div><div class="ticket-meta">${esc(ticket.name || currentProfile?.full_name || 'Pilot')} · ${esc(ticket.status)}</div><div class="ticket-body">${esc(ticket.message || '')}</div>${ticket.reply ? `<div class="ticket-body"><strong>Staff reply:</strong> ${esc(ticket.reply)}</div>` : ''}</div>`).join('')
    : '<div class="empty">Nothing in the queue. Open a ticket if you need a hand.</div>';
  el('report-list').innerHTML = state.reports.length
    ? state.reports.map(report => `<div class="ticket-item"><div class="ticket-title">${esc(report.kind)} · ${esc(report.reference)}</div><div class="ticket-meta">Status: ${esc(report.status)}</div><div class="ticket-body">${esc(report.details)}</div></div>`).join('')
    : '';
  if (staffPreviewOpen && allowStaffPreview) renderStaffPreview();
}

function renderBookingEditor(booking, pilots, aircraft) {
  if (booking.status !== 'booked') {
    return `<div class="staff-record"><div class="staff-record-title">${esc(booking.flight_number)} · KCLT → ${esc(booking.arrival_icao)} <span class="pill">${esc(booking.status)}</span></div><div class="staff-record-meta">${esc(booking.assigned_rank || 'Unassigned')} · ${esc(booking.departure_time ? new Date(booking.departure_time).toLocaleString() : 'No departure time')}</div></div>`;
  }
  const activePilots = pilots.filter(pilot => pilot.status === 'active');
  const selectedPilot = activePilots.find(pilot => String(pilot.user_id || pilot.id) === String(booking.pilot_id));
  const pilotLevel = Number(selectedPilot?.rank_level || 0);
  return `
    <div class="staff-record">
      <div class="staff-record-title">${esc(booking.flight_number)} · KCLT → ${esc(booking.arrival_icao)} <span class="pill">${esc(booking.status)}</span></div>
      <button type="button" class="btn btn-outline btn-small" data-delete-booking="${esc(booking.id)}">Delete scheduled flight</button>
      <form class="form staff-booking-edit" data-booking-id="${esc(booking.id)}">
        <div class="form-row">
          <div class="field"><label>Assigned pilot</label><select name="pilot_id" required>${activePilots.map(pilot => {
            const pilotId = pilot.user_id || pilot.id;
            return `<option value="${esc(pilotId)}" data-rank-level="${Number(pilot.rank_level || 0)}" ${String(pilotId) === String(booking.pilot_id) ? 'selected' : ''}>${esc(pilot.callsign)} · ${esc(pilot.full_name || pilot.name)} · ${esc(rankName(pilot.rank_level))}</option>`;
          }).join('')}</select></div>
          <div class="field"><label>Flight number</label><input name="flight_number" required maxlength="12" value="${esc(booking.flight_number)}"></div>
        </div>
        <div class="form-row">
          <div class="field"><label>KCLT destination</label><select name="arrival_icao" required>${routeOptions(booking.arrival_icao)}</select></div>
          <div class="field"><label>Assigned rank</label><select name="assigned_rank" required>${routeRoleOptions(booking.arrival_icao, pilotLevel, booking.assigned_rank)}</select></div>
        </div>
        <div class="form-row">
          <div class="field"><label>Scheduled departure</label><input name="departure_time" type="datetime-local" required value="${esc(toLocalDateTime(booking.departure_time))}"></div>
          <div class="field"><label>Aircraft</label><select name="aircraft_id" required>${aircraft.map(item => `<option value="${esc(item.id)}" data-minimum-rank="${Number(item.minimum_rank || 0)}" ${String(item.id) === String(booking.aircraft_id) ? 'selected' : ''}>${esc(item.icao)} · ${esc(item.name)}</option>`).join('')}</select></div>
        </div>
        <div class="notice" data-eligibility-message role="status"></div>
        <button class="btn btn-outline btn-small" type="submit">Save approved assignment</button>
      </form>
    </div>`;
}

function renderStaffPreview() {
  if (!allowStaffPreview || !staffPreviewOpen) return;
  const pilots = [...sampleDesk.pilots, ...state.pilots];
  const flights = [...sampleDesk.flights, ...state.flights];
  const tickets = [...sampleDesk.tickets, ...state.tickets.map(ticket => ({
    ...ticket, id: `local-ticket-${ticket.id}`, reply: ticket.reply || ''
  }))];
  const reports = [...sampleDesk.reports, ...state.reports];

  document.getElementById('staff-tickets').innerHTML = tickets.map(ticket => `
    <div class="staff-record">
      <div class="staff-record-title">${esc(ticket.subject)} <span class="pill">${esc(ticket.type)}</span></div>
      <div class="staff-record-meta">${esc(ticket.name)} · ${esc(ticket.status)}</div>
      <div class="ticket-body">${esc(ticket.message)}</div>
      ${ticket.reply ? `<div class="ticket-body"><strong>Latest reply:</strong> ${esc(ticket.reply)}</div>` : ''}
      <form class="form staff-reply" data-ticket-id="${esc(ticket.id)}">
        <div class="field"><label>Staff response</label><textarea name="reply" required maxlength="1000" placeholder="Write a reply to the pilot"></textarea></div>
        <div class="form-row">
          <div class="field"><label>Ticket status</label><select name="status"><option value="open" ${ticket.status === 'open' ? 'selected' : ''}>Open</option><option value="in_progress" ${ticket.status === 'in_progress' ? 'selected' : ''}>In progress</option><option value="waiting_on_pilot" ${ticket.status === 'waiting_on_pilot' ? 'selected' : ''}>Waiting on pilot</option><option value="resolved" ${ticket.status === 'resolved' ? 'selected' : ''}>Resolved</option></select></div>
          <div class="field"><label>&nbsp;</label><button class="btn btn-dark" type="submit">Reply &amp; update</button></div>
        </div>
      </form>
    </div>`).join('');

  document.getElementById('staff-flights').innerHTML = flights.map((flight, index) => `
    <tr><td><input aria-label="Callsign" data-flight="${index}" data-field="callsign" value="${esc(flight.callsign)}"><input aria-label="Departure ICAO" data-flight="${index}" data-field="from" value="${esc(flight.from)}"><input aria-label="Arrival ICAO" data-flight="${index}" data-field="to" value="${esc(flight.to)}"></td>
      <td>${esc(flight.pilot)}</td>
      <td><input aria-label="Aircraft" data-flight="${index}" data-field="aircraft" value="${esc(flight.aircraft)}"></td>
      <td><select aria-label="VATSIM network flight" data-flight="${index}" data-field="on_vatsim">
        <option value="true" ${flight.on_vatsim ? 'selected' : ''}>Yes</option>
        <option value="false" ${!flight.on_vatsim ? 'selected' : ''}>No</option>
      </select><select aria-label="Review status" data-flight="${index}" data-field="status">
        <option value="needs_review" ${flight.status === 'needs_review' ? 'selected' : ''}>Needs review</option>
        <option value="accepted" ${flight.status === 'accepted' ? 'selected' : ''}>Accepted</option>
        <option value="rejected" ${flight.status === 'rejected' ? 'selected' : ''}>Needs correction</option>
      </select><button class="btn btn-outline btn-small" data-save-flight="${index}">Save</button></td></tr>`).join('');

  document.getElementById('staff-roster').innerHTML = pilots.map((pilot, index) => `
    <tr><td><input aria-label="Pilot name" data-pilot="${index}" data-field="name" value="${esc(pilot.name)}"></td>
      <td><input aria-label="Callsign" data-pilot="${index}" data-field="callsign" value="${esc(pilot.callsign)}"></td>
      <td><input aria-label="Simulator" data-pilot="${index}" data-field="simulator" value="${esc(pilot.simulator)}"></td>
      <td><select aria-label="Training rank" data-pilot="${index}" data-field="rank_level">${pilotRanks.map(rank => `<option value="${rank.level}" ${Number(pilot.rank_level || 0) === rank.level ? 'selected' : ''}>${esc(rank.name)}</option>`).join('')}</select></td>
      <td><select aria-label="Membership status" data-pilot="${index}" data-field="status">
        <option value="pending" ${pilot.status === 'pending' ? 'selected' : ''}>Pending</option>
        <option value="active" ${pilot.status === 'active' ? 'selected' : ''}>Active</option>
        <option value="suspended" ${pilot.status === 'suspended' ? 'selected' : ''}>Suspended</option>
      </select><button class="btn btn-outline btn-small" data-save-pilot="${index}">Save</button></td></tr>`).join('');

  document.getElementById('staff-reports').innerHTML = reports.map((report, index) => `
    <div class="staff-record">
      <div class="staff-record-title">${esc(report.kind || report.type)} · ${esc(report.reference)}</div>
      <div class="staff-record-meta">Status: ${esc(report.status || 'open')}</div>
      <div class="ticket-body">${esc(report.details)}</div>
      <button class="btn btn-outline btn-small" data-resolve-report="${index}">Mark reviewed</button>
    </div>`).join('');
  const activePilots = pilots.filter(pilot => pilot.status === 'active');
  document.getElementById('booking-pilot').innerHTML = activePilots.length
    ? activePilots.map(pilot => `<option value="${esc(pilot.id)}" data-rank-level="${Number(pilot.rank_level || 0)}">${esc(pilot.callsign)} · ${esc(pilot.name)} · ${esc(rankName(pilot.rank_level))}</option>`).join('')
    : '<option value="">No active pilots</option>';
  document.getElementById('booking-route').innerHTML = routeOptions();
  document.getElementById('booking-aircraft').innerHTML = sampleDesk.aircraft.length
    ? sampleDesk.aircraft.map(aircraft => `<option value="${esc(aircraft.id)}" data-minimum-rank="${Number(aircraft.minimum_rank || 0)}">${esc(aircraft.icao)} · ${esc(aircraft.name)}</option>`).join('')
    : '<option value="">Add an aircraft first</option>';
  refreshBookingEligibility(document.getElementById('booking-form'));
  document.getElementById('staff-aircraft').innerHTML = sampleDesk.aircraft.map(aircraft =>
    `<div class="staff-record-meta">${esc(aircraft.icao)} · ${esc(aircraft.name)} · ${esc(aircraft.registration)}</div>`).join('') || '<div class="empty">No aircraft added.</div>';
  document.getElementById('staff-bookings').innerHTML = sampleDesk.bookings.map(booking =>
    renderBookingEditor(booking, pilots, sampleDesk.aircraft)).join('') || '<div class="staff-record-meta">No approved schedules yet.</div>';
  document.querySelectorAll('.staff-booking-edit').forEach(refreshBookingEligibility);
}

async function loadPublicData() {
  if (!supabaseClient) return;
  const [rosterResult, flightsResult] = await Promise.all([
    supabaseClient.from('profiles')
      .select('user_id, full_name, callsign, simulator')
      .eq('status', 'active')
      .order('full_name'),
    supabaseClient.from('flight_logs')
      .select('id, callsign, departure_icao, arrival_icao, aircraft, flight_date, on_vatsim, created_at, profiles!flight_logs_pilot_id_fkey(full_name)')
      .eq('status', 'accepted')
      .order('flight_date', { ascending: false })
  ]);
  if (rosterResult.error) throw rosterResult.error;
  if (flightsResult.error) throw flightsResult.error;
  remoteRoster = rosterResult.data.map(profile => ({ ...profile, name: profile.full_name }));
  remoteFlights = flightsResult.data.map(flight => ({
    ...flight,
    from: flight.departure_icao,
    to: flight.arrival_icao,
    pilot: flight.profiles?.full_name || 'Pilot'
  }));
  render();
}

async function renderStaffLive() {
  if (!supabaseClient || !currentUser || !liveStaff || !document.getElementById('staff-workspace')) return;
  const workspace = document.getElementById('staff-workspace');
  workspace.hidden = false;
  document.getElementById('close-staff-preview').hidden = true;
  document.getElementById('open-staff-preview').hidden = true;
  document.querySelector('#staff-workspace .section-head h2').textContent = 'Live operations dashboard';

  const results = await Promise.all([
    supabaseClient.from('support_tickets')
      .select('id, pilot_id, kind, subject, status, created_at')
      .order('updated_at', { ascending: false }).limit(50),
    supabaseClient.from('profiles')
      .select('user_id, full_name, callsign, simulator, status, role, rank, rank_level')
      .order('created_at', { ascending: false }).limit(100),
    supabaseClient.from('flight_logs')
      .select('id, pilot_id, callsign, departure_icao, arrival_icao, aircraft, flight_date, on_vatsim, status, flight_time_hours, created_at')
      .order('created_at', { ascending: false }).limit(50),
    supabaseClient.from('issue_reports')
      .select('id, target_type, reference, details, status, created_at')
      .order('created_at', { ascending: false }).limit(50),
    supabaseClient.from('aircraft')
      .select('id, icao, name, registration, minimum_rank')
      .eq('active', true).order('icao'),
    supabaseClient.from('bookings')
      .select('id, pilot_id, flight_number, departure_icao, arrival_icao, assigned_rank, departure_time, flight_time_hours, status, aircraft_id, aircraft(name, icao, minimum_rank), profiles!pilot_id(full_name, callsign, rank, rank_level)')
      .order('created_at', { ascending: false }).limit(50)
  ]);
  const [ticketResult, rosterResult, flightResult, reportResult, aircraftResult, bookingResult] = results;
  for (const result of results) if (result.error) throw result.error;
  const tickets = ticketResult.data;
  const ticketIds = tickets.map(ticket => ticket.id);
  const messagesResult = ticketIds.length
    ? await supabaseClient.from('ticket_messages').select('ticket_id, author_id, body, created_at').in('ticket_id', ticketIds).order('created_at')
    : { data: [], error: null };
  if (messagesResult.error) throw messagesResult.error;

  const users = new Map(rosterResult.data.map(profile => [profile.user_id, profile]));
  const messagesByTicket = new Map();
  for (const message of messagesResult.data) {
    const messages = messagesByTicket.get(message.ticket_id) || [];
    messages.push(message);
    messagesByTicket.set(message.ticket_id, messages);
  }

  document.getElementById('staff-tickets').innerHTML = tickets.length ? tickets.map(ticket => `
    <div class="staff-record">
      <div class="staff-record-title">${esc(ticket.subject)} <span class="pill">${esc(ticket.kind)}</span></div>
      <div class="staff-record-meta">${esc(users.get(ticket.pilot_id)?.full_name || 'Pilot')} · ${esc(ticket.status)}</div>
      ${(messagesByTicket.get(ticket.id) || []).map(message => `<div class="ticket-body"><strong>${esc(users.get(message.author_id)?.full_name || 'Staff')}:</strong> ${esc(message.body)}</div>`).join('')}
      <form class="form staff-live-reply" data-ticket-id="${esc(ticket.id)}">
        <div class="field"><label>Staff response</label><textarea name="reply" required maxlength="4000" placeholder="Write a reply to the pilot"></textarea></div>
        <div class="form-row"><div class="field"><label>Ticket status</label><select name="status"><option value="open" ${ticket.status === 'open' ? 'selected' : ''}>Open</option><option value="in_progress" ${ticket.status === 'in_progress' ? 'selected' : ''}>In progress</option><option value="waiting_on_pilot" ${ticket.status === 'waiting_on_pilot' ? 'selected' : ''}>Waiting on pilot</option><option value="resolved" ${ticket.status === 'resolved' ? 'selected' : ''}>Resolved</option><option value="closed" ${ticket.status === 'closed' ? 'selected' : ''}>Closed</option></select></div><div class="field"><label>&nbsp;</label><button class="btn btn-dark" type="submit">Reply &amp; update</button></div></div>
      </form>
    </div>`).join('') : '<div class="empty">No support or training tickets yet.</div>';

  const reviewFlights = flightResult.data.filter(flight => ['submitted', 'needs_review'].includes(flight.status));
  document.getElementById('staff-flights').innerHTML = reviewFlights.length ? reviewFlights.map(flight => `
    <tr><td><input aria-label="Callsign" data-live-flight="${esc(flight.id)}" data-field="callsign" value="${esc(flight.callsign)}"><input aria-label="Departure ICAO" data-live-flight="${esc(flight.id)}" data-field="departure_icao" value="${esc(flight.departure_icao)}"><input aria-label="Arrival ICAO" data-live-flight="${esc(flight.id)}" data-field="arrival_icao" value="${esc(flight.arrival_icao)}"></td>
      <td>${esc(users.get(flight.pilot_id)?.full_name || 'Pilot')}</td>
      <td><input aria-label="Flight hours" type="number" min="0" max="100" step="0.1" placeholder="Hours" data-live-flight="${esc(flight.id)}" data-field="flight_time_hours" value="${esc(flight.flight_time_hours ?? '')}"><input aria-label="Aircraft" data-live-flight="${esc(flight.id)}" data-field="aircraft" value="${esc(flight.aircraft)}"></td>
      <td><select aria-label="VATSIM network flight" data-live-flight="${esc(flight.id)}" data-field="on_vatsim"><option value="true" ${flight.on_vatsim ? 'selected' : ''}>Yes</option><option value="false" ${!flight.on_vatsim ? 'selected' : ''}>No</option></select><select aria-label="Review status" data-live-flight="${esc(flight.id)}" data-field="status"><option value="needs_review" ${flight.status === 'needs_review' ? 'selected' : ''}>Needs review</option><option value="accepted">Accepted</option><option value="rejected">Needs correction</option></select><button class="btn btn-outline btn-small" data-live-save-flight="${esc(flight.id)}">Save</button></td></tr>`).join('')
    : '<tr><td colspan="4" class="empty">No flights need review.</td></tr>';

  document.getElementById('staff-roster').innerHTML = rosterResult.data.length ? rosterResult.data.map(profile => `
    <tr><td><input aria-label="Pilot name" data-live-pilot="${esc(profile.user_id)}" data-field="full_name" value="${esc(profile.full_name)}"></td>
      <td><input aria-label="Callsign" data-live-pilot="${esc(profile.user_id)}" data-field="callsign" value="${esc(profile.callsign)}"></td>
      <td><input aria-label="Simulator" data-live-pilot="${esc(profile.user_id)}" data-field="simulator" value="${esc(profile.simulator)}"></td>
      <td><select aria-label="Training rank" data-live-pilot="${esc(profile.user_id)}" data-field="rank_level">${pilotRanks.map(rank => `<option value="${rank.level}" ${Number(profile.rank_level || 0) === rank.level ? 'selected' : ''}>${esc(rank.name)}</option>`).join('')}</select></td>
      <td><select aria-label="Membership status" data-live-pilot="${esc(profile.user_id)}" data-field="status"><option value="pending" ${profile.status === 'pending' ? 'selected' : ''}>Pending</option><option value="active" ${profile.status === 'active' ? 'selected' : ''}>Active</option><option value="suspended" ${profile.status === 'suspended' ? 'selected' : ''}>Suspended</option></select><button class="btn btn-outline btn-small" data-live-save-pilot="${esc(profile.user_id)}">Save</button></td></tr>`).join('')
    : '<tr><td colspan="5" class="empty">No pilot applications yet.</td></tr>';

  const openReports = reportResult.data.filter(report => !['resolved', 'dismissed'].includes(report.status));
  document.getElementById('staff-reports').innerHTML = openReports.length ? openReports.map(report => `
    <div class="staff-record"><div class="staff-record-title">${esc(report.target_type)} · ${esc(report.reference)}</div><div class="staff-record-meta">${esc(report.status)}</div><div class="ticket-body">${esc(report.details)}</div><button class="btn btn-outline btn-small" data-live-resolve-report="${esc(report.id)}">Mark resolved</button></div>`).join('')
    : '<div class="empty">No open correction reports.</div>';

  const activePilots = rosterResult.data.filter(profile => profile.status === 'active');
  document.getElementById('booking-pilot').innerHTML = activePilots.length
    ? activePilots.map(profile => `<option value="${esc(profile.user_id)}" data-rank-level="${Number(profile.rank_level || 0)}">${esc(profile.callsign)} · ${esc(profile.full_name)} · ${esc(rankName(profile.rank_level))}</option>`).join('')
    : '<option value="">No active pilots</option>';
  document.getElementById('booking-route').innerHTML = routeOptions();
  const airportResult = await supabaseClient.from('airports').select('icao, latitude, longitude');
  airportCoords = new Map((airportResult.data || []).map(airport => [airport.icao, airport]));
  fillPlannedHours();
  document.getElementById('booking-aircraft').innerHTML = aircraftResult.data.length
    ? aircraftResult.data.map(aircraft => `<option value="${esc(aircraft.id)}" data-minimum-rank="${Number(aircraft.minimum_rank || 0)}">${esc(aircraft.icao)} · ${esc(aircraft.name)}</option>`).join('')
    : '<option value="">Add an aircraft first</option>';
  refreshBookingEligibility(document.getElementById('booking-form'));
  document.getElementById('staff-aircraft').innerHTML = aircraftResult.data.map(aircraft =>
    `<div class="staff-record-meta">${esc(aircraft.icao)} · ${esc(aircraft.name)} · ${esc(aircraft.registration || 'No registration')} <button type="button" class="btn btn-outline btn-small" data-delete-aircraft="${esc(aircraft.id)}">Delete</button></div>`).join('')
    || '<div class="empty">Add your fleet aircraft before creating bookings.</div>';
  document.getElementById('staff-bookings').innerHTML = bookingResult.data.map(booking =>
    renderBookingEditor(booking, rosterResult.data, aircraftResult.data)).join('')
    || '<div class="staff-record-meta">No approved schedules yet.</div>';
  document.querySelectorAll('.staff-booking-edit').forEach(refreshBookingEligibility);
}

document.addEventListener('click', async event => {
  const button = event.target.closest('[data-delete-booking], [data-delete-aircraft]');
  if (!button || !liveStaff) return;
  const { deleteBooking, deleteAircraft } = button.dataset;
  if (!confirm(deleteBooking ? 'Delete this scheduled flight?' : 'Remove this aircraft from the fleet?')) return;
  button.disabled = true;
  let result;
  if (deleteBooking) {
    result = await supabaseClient.from('bookings').delete().eq('id', deleteBooking).select('id');
  } else {
    const used = await supabaseClient.from('bookings').select('id').eq('aircraft_id', deleteAircraft).in('status', ['booked', 'in_progress']).limit(1);
    result = used.error ? used : used.data.length
      ? { error: { message: 'Delete or reassign this aircraft’s scheduled flights first.' } }
      : await supabaseClient.from('aircraft').update({ active: false }).eq('id', deleteAircraft).select('id');
  }
  if (result.error || !result.data.length) {
    button.disabled = false;
    notify(result.error?.message || 'Nothing was deleted.');
    return;
  }
  await renderStaffLive();
  notify('Deleted.');
});

async function refreshLiveData() {
  try {
    await loadPublicData();
    await loadPilotTickets();
    if (liveStaff) await renderStaffLive();
  } catch (error) {
    notify(error instanceof Error ? error.message : 'Could not load airline data.');
  }
}

async function loadPilotTickets() {
  if (!supabaseClient || !currentUser || currentProfile?.status !== 'active') {
    remoteTickets = null;
    return;
  }
  const { data: tickets, error } = await supabaseClient.from('support_tickets')
    .select('id, kind, subject, status, created_at')
    .eq('pilot_id', currentUser.id)
    .order('created_at', { ascending: false });
  if (error) throw error;
  if (!tickets.length) {
    remoteTickets = [];
    render();
    return;
  }
  const { data: messages, error: messageError } = await supabaseClient.from('ticket_messages')
    .select('ticket_id, author_id, body, created_at')
    .in('ticket_id', tickets.map(ticket => ticket.id))
    .order('created_at');
  if (messageError) throw messageError;
  remoteTickets = tickets.map(ticket => {
    const thread = messages.filter(message => message.ticket_id === ticket.id);
    const firstMessage = thread[0];
    const latestStaffReply = [...thread].reverse().find(message => message.author_id !== currentUser.id);
    return {
      ...ticket,
      name: currentProfile.full_name,
      type: ticket.kind === 'training' ? 'Training' : 'Support',
      message: firstMessage?.body || '',
      reply: latestStaffReply?.body || ''
    };
  });
  render();
}

document.getElementById('staff-login-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const form = event.currentTarget;
  const message = document.getElementById('staff-auth-message');
  if (!supabaseClient) {
    message.textContent = 'Live sign-in is unavailable until Supabase is configured.';
    form.reset();
    return;
  }
  const values = new FormData(form);
  try {
    const { data, error } = await supabaseClient.auth.signInWithPassword({
      email: values.get('email').trim(),
      password: values.get('password')
    });
    if (error) throw error;
    const profileResult = await supabaseClient.from('profiles')
      .select('user_id, full_name, callsign, simulator, role, status')
      .eq('user_id', data.user.id).single();
    if (profileResult.error) throw profileResult.error;
    if (profileResult.data.status !== 'active') throw new Error('Your account is awaiting staff approval or is suspended.');
    currentUser = data.user;
    currentProfile = profileResult.data;
    liveStaff = ['staff', 'admin'].includes(currentProfile.role);
    document.getElementById('staff-sign-out').hidden = false;
    message.textContent = `Signed in as ${currentProfile.callsign} (${currentProfile.role}).`;
    if (liveStaff) {
      staffPreviewOpen = false;
      await renderStaffLive();
      notify('Staff console connected to the shared airline database.');
    } else {
      notify('Pilot account connected. Staff-only tools are not available to pilot accounts.');
    }
    await refreshLiveData();
  } catch (error) {
    await supabaseClient.auth.signOut();
    message.textContent = error?.message || 'Sign-in failed.';
  }
});

document.getElementById('staff-sign-out')?.addEventListener('click', async () => {
  if (supabaseClient) {
    const { error } = await supabaseClient.auth.signOut();
    if (error) {
      notify(error.message);
      return;
    }
  }
  currentUser = null;
  currentProfile = null;
  liveStaff = false;
  document.getElementById('staff-workspace').hidden = true;
  document.getElementById('staff-sign-out').hidden = true;
  staffPreviewButton.hidden = !allowStaffPreview;
  document.getElementById('staff-auth-message').textContent = 'Signed out.';
});

async function restoreSession() {
  const el = id => document.getElementById(id) || document.createElement('div');
  if (!supabaseClient) {
    el('signup-credentials').hidden = true;
    document.querySelectorAll('#signup-credentials input').forEach(input => input.required = false);
    el('staff-login-form').hidden = true;
    el('staff-auth-message').textContent = supabaseLoadError
      ? 'Could not load the Supabase client. Check the browser connection and try again.'
      : 'Live sign-in is unavailable until Supabase is configured.';
    return;
  }
  const { data, error } = await supabaseClient.auth.getSession();
  if (error) throw error;
  if (!data.session) return;
  currentUser = data.session.user;
  const profileResult = await supabaseClient.from('profiles')
    .select('user_id, full_name, callsign, simulator, role, status')
    .eq('user_id', currentUser.id).single();
  if (profileResult.error) throw profileResult.error;
  currentProfile = profileResult.data;
  el('staff-sign-out').hidden = false;
  el('staff-auth-message').textContent = `Signed in as ${currentProfile.callsign} (${currentProfile.role}).`;
  if (currentProfile.status === 'active' && ['staff', 'admin'].includes(currentProfile.role)) {
    liveStaff = true;
    await renderStaffLive();
  }
}

staffPreviewButton?.addEventListener('click', () => {
  if (!allowStaffPreview) return;
  staffPreviewOpen = true;
  document.getElementById('staff-workspace').hidden = false;
  staffPreviewButton.hidden = true;
  document.getElementById('close-staff-preview').hidden = false;
  render();
  notify('Local demo console opened. Sample records are not real airline data.');
});
document.getElementById('close-staff-preview')?.addEventListener('click', () => {
  staffPreviewOpen = false;
  document.getElementById('staff-workspace').hidden = true;
  staffPreviewButton.hidden = !allowStaffPreview;
  document.getElementById('close-staff-preview').hidden = true;
});

document.getElementById('staff-workspace')?.addEventListener('submit', async event => {
  const bookingEditForm = event.target.closest('.staff-booking-edit');
  if (bookingEditForm) {
    event.preventDefault();
    const values = new FormData(bookingEditForm);
    const pilotId = values.get('pilot_id');
    const arrival = values.get('arrival_icao');
    const assignedRank = values.get('assigned_rank');
    const departureTime = toUtcIso(values.get('departure_time'));
    const pilotOption = bookingEditForm.querySelector('[name="pilot_id"]').selectedOptions[0];
    const pilot = liveStaff
      ? { status: 'active', rank_level: Number(pilotOption?.dataset.rankLevel || 0) }
      : [...sampleDesk.pilots, ...state.pilots].find(item => String(item.user_id || item.id) === String(pilotId));
    const route = routeForArrival(arrival);
    const aircraftOption = bookingEditForm.querySelector('[name="aircraft_id"]').selectedOptions[0];
    const pilotLevel = Number(pilot?.rank_level || 0);
    const aircraftLevel = Number(aircraftOption?.dataset.minimumRank || 0);
    const role = pilotRanks.find(item => item.name === assignedRank);
    if (!route || !departureTime || !pilot || pilot.status !== 'active' || !role
      || role.level < route.rankLevel || role.level > pilotLevel
      || aircraftLevel > pilotLevel) {
      notify('That pilot, role, aircraft, or route does not meet the schedule requirements.');
      refreshBookingEligibility(bookingEditForm);
      return;
    }
    const update = {
      pilot_id: pilotId,
      flight_number: values.get('flight_number').trim().toUpperCase(),
      departure_icao: 'KCLT',
      arrival_icao: arrival,
      assigned_rank: assignedRank,
      departure_time: departureTime,
      aircraft_id: Number(values.get('aircraft_id'))
    };
    // A new destination needs a new time estimate.
    const previousArrival = bookingEditForm.querySelector('[name="arrival_icao"] option[selected]')?.value;
    if (arrival !== previousArrival) update.flight_time_hours = estimateHours(arrival);
    if (liveStaff) {
      const { error } = await supabaseClient.from('bookings').update(update).eq('id', bookingEditForm.dataset.bookingId);
      if (error) {
        notify(error.message);
        return;
      }
      await renderStaffLive();
      notify('Approved schedule and rank assignment updated.');
      return;
    }
    const booking = sampleDesk.bookings.find(item => String(item.id) === bookingEditForm.dataset.bookingId);
    if (!booking) return;
    Object.assign(booking, update);
    renderStaffPreview();
    notify('Demo schedule and rank assignment updated.');
    return;
  }

  const liveForm = event.target.closest('.staff-live-reply');
  if (liveForm) {
    event.preventDefault();
    if (!currentUser || !liveStaff) return;
    const values = new FormData(liveForm);
    const { error: messageError } = await supabaseClient.from('ticket_messages').insert({
      ticket_id: liveForm.dataset.ticketId,
      author_id: currentUser.id,
      body: values.get('reply').trim()
    });
    if (messageError) {
      notify(messageError.message);
      return;
    }
    const { error: updateError } = await supabaseClient.from('support_tickets')
      .update({ status: values.get('status'), assigned_to: currentUser.id })
      .eq('id', liveForm.dataset.ticketId);
    if (updateError) {
      notify(updateError.message);
      return;
    }
    await renderStaffLive();
    notify('Reply saved and ticket updated.');
    return;
  }

  const form = event.target.closest('.staff-reply');
  if (!form) return;
  event.preventDefault();
  const ticket = [...sampleDesk.tickets, ...state.tickets].find(item =>
    String(item.id) === form.dataset.ticketId || `local-ticket-${item.id}` === form.dataset.ticketId);
  if (ticket) {
    const values = new FormData(form);
    ticket.reply = values.get('reply').trim();
    ticket.status = values.get('status');
    render();
    notify('Demo reply saved. It was not sent to a pilot.');
  }
});

document.getElementById('staff-workspace')?.addEventListener('click', async event => {
  const liveFlightButton = event.target.closest('[data-live-save-flight]');
  if (liveFlightButton && currentUser && liveStaff) {
    const flightId = liveFlightButton.dataset.liveSaveFlight;
    const patch = {};
    document.querySelectorAll(`[data-live-flight="${flightId}"]`).forEach(input => {
      patch[input.dataset.field] = input.dataset.field === 'on_vatsim' ? input.value === 'true' : input.dataset.field === 'flight_time_hours' && input.value === '' ? null : input.value;
    });
    const { error } = await supabaseClient.from('flight_logs').update(patch).eq('id', flightId);
    if (error) {
      notify(error.message);
      return;
    }
    await refreshLiveData();
    notify('Flight record corrected.');
    return;
  }

  const livePilotButton = event.target.closest('[data-live-save-pilot]');
  if (livePilotButton && currentUser && liveStaff) {
    const pilotId = livePilotButton.dataset.liveSavePilot;
    const patch = {};
    document.querySelectorAll(`[data-live-pilot="${pilotId}"]`).forEach(input => {
      patch[input.dataset.field] = input.value;
    });
    const { error } = await supabaseClient.rpc('staff_update_profile', {
      p_user_id: pilotId,
      p_full_name: patch.full_name,
      p_callsign: patch.callsign,
      p_simulator: patch.simulator,
      p_status: patch.status,
      p_rank: rankName(patch.rank_level),
      p_rank_level: Number(patch.rank_level)
    });
    if (error) {
      notify(error.message);
      return;
    }
    await refreshLiveData();
    notify('Roster record updated.');
    return;
  }

  const liveReportButton = event.target.closest('[data-live-resolve-report]');
  if (liveReportButton && currentUser && liveStaff) {
    const { error } = await supabaseClient.from('issue_reports')
      .update({ status: 'resolved', reviewed_by: currentUser.id })
      .eq('id', liveReportButton.dataset.liveResolveReport);
    if (error) {
      notify(error.message);
      return;
    }
    await renderStaffLive();
    notify('Correction report marked resolved.');
    return;
  }

  const flightButton = event.target.closest('[data-save-flight]');
  if (flightButton) {
    const index = Number(flightButton.dataset.saveFlight);
    const flights = [...sampleDesk.flights, ...state.flights];
    const flight = flights[index];
    if (!flight) return;
    document.querySelectorAll(`[data-flight="${index}"]`).forEach(input => {
      flight[input.dataset.field] = input.dataset.field === 'on_vatsim' ? input.value === 'true' : input.dataset.field === 'flight_time_hours' && input.value === '' ? null : input.value;
    });
    render();
    notify('Flight correction saved in the demo console.');
  }
  const pilotButton = event.target.closest('[data-save-pilot]');
  if (pilotButton) {
    const index = Number(pilotButton.dataset.savePilot);
    const pilots = [...sampleDesk.pilots, ...state.pilots];
    const pilot = pilots[index];
    if (!pilot) return;
      const rankLevel = Number(document.querySelector(`[data-pilot="${index}"][data-field="rank_level"]`).value);
      const status = document.querySelector(`[data-pilot="${index}"][data-field="status"]`).value;
      const hasIneligibleBooking = sampleDesk.bookings.some(booking =>
        String(booking.pilot_id) === String(pilot.id)
        && booking.status === 'booked'
        && (rankLevel < (routeForArrival(booking.arrival_icao)?.rankLevel || 0)
          || rankLevel < (pilotRanks.find(rank => rank.name === booking.assigned_rank)?.level || 0)));
      if (hasIneligibleBooking || (status !== 'active' && sampleDesk.bookings.some(booking =>
        String(booking.pilot_id) === String(pilot.id) && booking.status === 'booked'))) {
        notify('Reassign or cancel this pilot’s scheduled flights before changing rank or approval status.');
        return;
      }
      document.querySelectorAll(`[data-pilot="${index}"]`).forEach(input => {
        pilot[input.dataset.field] = input.dataset.field === 'rank_level' ? Number(input.value) : input.value;
      });
      pilot.rank = rankName(pilot.rank_level);
    render();
    notify('Roster correction saved in the demo console.');
  }
  const reportButton = event.target.closest('[data-resolve-report]');
  if (reportButton) {
    const index = Number(reportButton.dataset.resolveReport);
    const reports = [...sampleDesk.reports, ...state.reports];
    if (reports[index]) reports[index].status = 'reviewed';
    render();
    notify('Correction marked reviewed in the demo console.');
  }
});

document.getElementById('signup-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const signupForm = event.currentTarget;
  const form = new FormData(event.currentTarget);
  const callsign = form.get('callsign').trim().toUpperCase();
  if (supabaseClient) {
    try {
      const { error } = await supabaseClient.auth.signUp({
        email: form.get('email').trim(),
        password: form.get('password'),
        options: { data: {
          full_name: form.get('name').trim(),
          callsign,
          simulator: form.get('simulator'),
          privacy_consent: form.get('privacy_consent') === 'on',
          privacy_policy_version: PRIVACY_POLICY_VERSION
        } }
      });
      if (error) throw error;
      signupForm.reset();
      notify('Application created. Verify your email, then wait for staff approval.');
    } catch (error) {
      notify(error instanceof Error ? error.message : 'Could not submit the application.');
    }
    return;
  }
  if (state.pilots.some(pilot => pilot.callsign.toUpperCase() === callsign)) {
    notify('That callsign is already on this roster.');
    return;
  }
  state.pilots.push({
    id: `pilot-${Date.now()}`,
    name: form.get('name').trim(),
    callsign,
    simulator: form.get('simulator'),
    status: 'pending'
  });
  save();
  event.currentTarget.reset();
  notify('Application submitted to the preview queue for staff review.');
});

document.getElementById('flight-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const flightForm = event.currentTarget;
  const form = new FormData(event.currentTarget);
  const from = form.get('from').trim().toUpperCase();
  const to = form.get('to').trim().toUpperCase();
  if (!/^[A-Z]{4}$/.test(from) || !/^[A-Z]{4}$/.test(to)) {
    notify('Enter a four-letter ICAO code for each airport.');
    return;
  }
  if (supabaseClient) {
    if (!currentUser || currentProfile?.status !== 'active') {
      notify('Sign in with an approved pilot account before logging a flight.');
      go('staff');
      return;
    }
    const { error } = await supabaseClient.from('flight_logs').insert({
      pilot_id: currentUser.id,
      callsign: currentProfile.callsign,
      aircraft: form.get('aircraft').trim(),
      departure_icao: from,
      arrival_icao: to,
      flight_date: form.get('flight_date'),
      on_vatsim: form.get('on_vatsim') === 'on',
      simulator: form.get('simulator'),
      source: 'manual',
      status: 'submitted'
    });
    if (error) {
      notify(error.message);
      return;
    }
    flightForm.reset();
    await refreshLiveData();
    notify('Flight submitted for staff review.');
    return;
  }
  state.flights.push({
    id: `flight-${Date.now()}`,
    callsign: form.get('callsign').trim().toUpperCase(),
    aircraft: form.get('aircraft').trim(),
    flight_date: form.get('flight_date'),
    from,
    to,
    on_vatsim: form.get('on_vatsim') === 'on',
    pilot: form.get('pilot').trim(),
    simulator: form.get('simulator'),
    status: 'needs_review'
  });
  save();
  event.currentTarget.reset();
  notify('Flight added to the preview review queue.');
});

document.getElementById('ticket-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const ticketForm = event.currentTarget;
  const form = new FormData(event.currentTarget);
  if (supabaseClient) {
    if (!currentUser || currentProfile?.status !== 'active') {
      notify('Sign in with an approved pilot account before opening a ticket.');
      go('staff');
      return;
    }
    const { data: ticket, error: ticketError } = await supabaseClient.from('support_tickets')
      .insert({
        pilot_id: currentUser.id,
        kind: form.get('type') === 'Training request' ? 'training' : 'support',
        subject: form.get('subject').trim()
      })
      .select('id').single();
    if (ticketError) {
      notify(ticketError.message);
      return;
    }
    const { error: messageError } = await supabaseClient.from('ticket_messages').insert({
      ticket_id: ticket.id,
      author_id: currentUser.id,
      body: form.get('message').trim()
    });
    if (messageError) {
      notify(`Ticket created, but its message could not be saved: ${messageError.message}`);
      return;
    }
    ticketForm.reset();
    await refreshLiveData();
    notify('Ticket sent to staff.');
    return;
  }
  state.tickets.push({
    id: `ticket-${Date.now()}`,
    name: form.get('name').trim(),
    type: form.get('type'),
    subject: form.get('subject').trim(),
    message: form.get('message').trim(),
    status: 'open',
    reply: ''
  });
  save();
  event.currentTarget.reset();
  notify('Ticket added to the preview staff queue.');
});

document.getElementById('report-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const reportForm = event.currentTarget;
  const form = new FormData(event.currentTarget);
  if (supabaseClient) {
    if (!currentUser || currentProfile?.status !== 'active') {
      notify('Sign in with an approved pilot account before reporting a data issue.');
      go('staff');
      return;
    }
    const { error } = await supabaseClient.from('issue_reports').insert({
      reporter_id: currentUser.id,
      target_type: form.get('type'),
      reference: form.get('reference').trim(),
      details: form.get('details').trim()
    });
    if (error) {
      notify(error.message);
      return;
    }
    reportForm.reset();
    notify('Correction request sent to staff.');
    return;
  }
  state.reports.push({
    id: `report-${Date.now()}`,
    kind: form.get('type'),
    reference: form.get('reference').trim(),
    details: form.get('details').trim(),
    status: 'open'
  });
  save();
  event.currentTarget.reset();
  notify('Correction request added to the preview staff queue.');
});

document.getElementById('aircraft-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const aircraftForm = event.currentTarget;
  const values = new FormData(aircraftForm);
  if (liveStaff) {
    const { error } = await supabaseClient.from('aircraft').insert({
      icao: values.get('icao').trim().toUpperCase(),
      name: values.get('name').trim(),
      registration: values.get('registration').trim() || null
    });
    if (error) {
      notify(error.message);
      return;
    }
    aircraftForm.reset();
    await renderStaffLive();
    notify('Aircraft added to the shared fleet.');
    return;
  }
  if (!staffPreviewOpen) {
    notify('Open the staff preview before editing the sample fleet.');
    return;
  }
  sampleDesk.aircraft.push({
    id: `demo-aircraft-${Date.now()}`,
    icao: values.get('icao').trim().toUpperCase(),
    name: values.get('name').trim(),
    registration: values.get('registration').trim() || 'Unregistered'
  });
  aircraftForm.reset();
  renderStaffPreview();
  notify('Aircraft added to the sample fleet.');
});

document.getElementById('booking-form')?.addEventListener('change', event => {
  refreshBookingEligibility(event.currentTarget);
});
document.getElementById('staff-workspace')?.addEventListener('change', event => {
  const bookingForm = event.target.closest('.staff-booking-edit');
  if (bookingForm) refreshBookingEligibility(bookingForm);
});

document.getElementById('booking-route')?.addEventListener('change', fillPlannedHours);

document.getElementById('booking-form')?.addEventListener('submit', async event => {
  event.preventDefault();
  const bookingForm = event.currentTarget;
  const values = new FormData(bookingForm);
  const arrival = values.get('arrival_icao');
  const pilotOption = bookingForm.querySelector('[name="pilot_id"]').selectedOptions[0];
  const aircraftOption = bookingForm.querySelector('[name="aircraft_id"]').selectedOptions[0];
  const pilotLevel = Number(pilotOption?.dataset.rankLevel || 0);
  const aircraftLevel = Number(aircraftOption?.dataset.minimumRank || 0);
  const route = routeForArrival(arrival);
  const assignedRank = pilotRanks.find(rank => rank.name === values.get('assigned_rank'));
  const departureTime = toUtcIso(values.get('departure_time'));
  const pilot = liveStaff
    ? { status: 'active', rank_level: pilotLevel }
    : [...sampleDesk.pilots, ...state.pilots].find(item => String(item.id) === String(values.get('pilot_id')));
  if (!route || !pilot || pilot.status !== 'active' || !assignedRank || !departureTime
    || assignedRank.level < route.rankLevel || assignedRank.level > pilotLevel || aircraftLevel > pilotLevel) {
    refreshBookingEligibility(bookingForm);
    notify('Cannot schedule: the pilot, assigned rank, aircraft, or route does not meet the requirements.');
    return;
  }
  if (liveStaff) {
    const hours = Number(values.get('flight_time_hours'));
    const { error } = await supabaseClient.from('bookings').insert({
      pilot_id: values.get('pilot_id'),
      flight_number: values.get('flight_number').trim().toUpperCase(),
      departure_icao: 'KCLT',
      arrival_icao: arrival,
      assigned_rank: values.get('assigned_rank'),
      departure_time: departureTime,
      aircraft_id: Number(values.get('aircraft_id')),
      route: '',
      flight_time_hours: Number.isFinite(hours) && hours > 0 ? hours : null
    });
    if (error) {
      notify(error.message);
      return;
    }
    bookingForm.reset();
    await renderStaffLive();
    notify('Flight approved and scheduled for the assigned pilot.');
    return;
  }
  if (!staffPreviewOpen) {
    notify('Open the staff preview before creating a sample booking.');
    return;
  }
  const aircraft = sampleDesk.aircraft.find(item => item.id === values.get('aircraft_id'));
  if (!pilot || !aircraft) {
    notify('Choose an active pilot and an aircraft from the sample fleet.');
    return;
  }
  sampleDesk.bookings.push({
    id: `demo-booking-${Date.now()}`,
    flight_number: values.get('flight_number').trim().toUpperCase(),
    pilot_id: pilot.id,
    departure_icao: 'KCLT',
    arrival_icao: arrival,
    assigned_rank: values.get('assigned_rank'),
    departure_time: departureTime,
    aircraft_id: aircraft.id,
    flight_time_hours: Number(values.get('flight_time_hours')) || null,
    aircraft_name: aircraft.name,
    status: 'booked',
    approved_at: new Date().toISOString()
  });
  bookingForm.reset();
  renderStaffPreview();
  notify('Demo flight approved and scheduled.');
});

if (document.getElementById('year')) document.getElementById('year').textContent = new Date().getFullYear();
if (document.getElementById('flight-date')) document.getElementById('flight-date').value = new Date().toISOString().slice(0, 10);
renderRoutes();
render();
restoreSession().then(refreshLiveData).catch(error => {
  notify(error instanceof Error ? error.message : 'Could not initialize the airline portal.');
});
  
