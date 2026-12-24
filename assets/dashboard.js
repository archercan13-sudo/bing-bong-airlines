import { getClient } from '/assets/client.js';

const $ = id => document.getElementById(id);
const node = (tag, text = '') => Object.assign(document.createElement(tag), { textContent: text });

try {
  const client = await getClient();
  $('login').addEventListener('submit', async event => {
    event.preventDefault();
    const { error } = await client.auth.signInWithPassword({ email: $('email').value, password: $('password').value });
    if (error) $('message').textContent = error.message; else location.reload();
  });
  $('out').addEventListener('click', async () => { await client.auth.signOut(); location.reload(); });
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) {
    $('login').hidden = false;
    $('message').textContent = '';
  } else {
    const me = auth.session.user.id;
    const { data: profile, error } = await client.from('profiles').select('callsign, rank, role, status').eq('user_id', me).single();
    if (error) throw error;
    if (profile.status !== 'active') {
      $('message').textContent = 'Your account is awaiting approval or is suspended.';
    } else {
      $('message').textContent = '';
      $('content').hidden = false;
      $('who').textContent = `${profile.callsign}, ${profile.rank}`;
      await progress(client);
      await liveMap(client);
      if (['staff', 'admin'].includes(profile.role)) await crew(client, profile.role, me);
    }
  }
} catch (error) {
  $('message').textContent = `Dashboard unavailable: ${error.message}`;
}

async function progress(client) {
  const { data, error } = await client.rpc('my_progress');
  if (error) throw error;
  const { flights, hours, checkride } = data;
  $('totals').textContent = `${flights} accepted flights, ${hours.toFixed(1)} hours`;
  const ride = [checkride ? 1 : 0, 1, 'checkride'];
  const ranks = [
    ['Training FO', [[flights, 1, 'flight']]],
    ['First Officer', [[flights, 5, 'flights'], [hours, 10, 'hours']]],
    ['Training Captain', [[hours, 50, 'hours']]],
    ['Captain', [ride, [hours, 75, 'hours']]],
    ['Senior Captain', [ride, [hours, 100, 'hours']]]
  ];
  $('ranks').replaceChildren(...ranks.map(([name, needs]) => {
    const row = node('div');
    const done = needs.every(([have, need]) => have >= need);
    const bar = Object.assign(node('progress'), { max: needs.length, value: needs.reduce((sum, [have, need]) => sum + Math.min(have / need, 1), 0) });
    bar.style.width = '100%';
    bar.setAttribute('aria-label', name);
    row.append(node('h3', done ? `${name} ✓` : name),
      node('p', needs.map(([have, need, unit]) => `${Math.floor(Math.min(have, need) * 10) / 10} of ${need} ${unit}`).join(', ')), bar);
    return row;
  }));
}

async function liveMap(client) {
  if (!window.L) { $('map-note').textContent = 'The map could not load.'; return; }
  const map = L.map('map').setView([35.214, -80.943], 5);
  L.tileLayer('https://tile.openstreetmap.org/{z}/{x}/{y}.png', { maxZoom: 18, attribution: '© OpenStreetMap contributors' }).addTo(map);
  const layer = L.layerGroup().addTo(map);
  const update = async () => {
    const { data, error } = await client.rpc('live_flights');
    if (error) { $('map-note').textContent = error.message; return; }
    layer.clearLayers();
    for (const f of data) {
      L.circleMarker([f.latitude, f.longitude], { radius: 8 })
        .bindTooltip(node('span', `${f.callsign} ${f.departure_icao} → ${f.arrival_icao}, ${f.altitude ?? '?'} ft, ${f.ground_speed ?? '?'} kt`))
        .addTo(layer);
    }
    $('map-note').textContent = data.length ? `${data.length} in the air. Updates every 15 seconds.` : 'No flights in the air right now.';
  };
  await update();
  setInterval(update, 15000);
}

async function crew(client, role, me) {
  const { data, error } = await client.from('profiles').select('user_id, callsign, full_name, rank, role, checkride_passed_at').order('callsign');
  if (error) throw error;
  $('crew').hidden = false;
  const act = async (name, args) => {
    const { error: failure } = await client.rpc(name, args);
    $('message').textContent = failure ? failure.message : 'Saved.';
    await crew(client, role, me);
  };
  $('crew-rows').replaceChildren(...data.map(p => {
    const row = node('tr');
    const select = node('select');
    select.append(...['pilot', 'staff', 'admin'].map(value => new Option(value, value)));
    select.value = p.role;
    select.disabled = role !== 'admin' || p.user_id === me;
    select.setAttribute('aria-label', `Role for ${p.callsign}`);
    select.addEventListener('change', () => confirm(`Make ${p.callsign} ${select.value}?`)
      ? act('set_pilot_role', { p_user: p.user_id, p_role: select.value }) : (select.value = p.role));
    const ride = node('td', p.checkride_passed_at ? 'Passed' : '');
    if (!p.checkride_passed_at && p.user_id !== me) {
      const button = Object.assign(node('button', 'Record pass'), { type: 'button', className: 'btn btn-outline btn-small' });
      button.addEventListener('click', () => confirm(`Record a passed checkride for ${p.callsign}?`) && act('record_checkride', { p_user: p.user_id }));
      ride.append(button);
    }
    const roleCell = node('td');
    roleCell.append(select);
    row.append(node('td', `${p.callsign} ${p.full_name}`), node('td', p.rank), roleCell, ride);
    return row;
  }));
}
