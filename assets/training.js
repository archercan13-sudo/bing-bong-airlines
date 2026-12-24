import { getClient } from '/assets/client.js';

const labels = { draft: 'Draft', scheduled: 'Scheduled', in_progress: 'In progress', completed: 'Completed', cancelled: 'Cancelled' };

function card(item, extra) {
  const article = document.createElement('article');
  article.className = 'content-card';
  const pill = document.createElement('span');
  pill.className = 'pill';
  pill.textContent = labels[item.status];
  const heading = document.createElement('h2');
  heading.append(item.title + ' ', pill);
  const when = item.starts_at ? new Date(item.starts_at).toLocaleString([], { dateStyle: 'full', timeStyle: 'short' }) : 'Date to be announced';
  const meta = document.createElement('p');
  meta.className = 'card-sub';
  meta.textContent = [when, item.location, item.trainer && `Trainer: ${item.trainer}`].filter(Boolean).join(' · ');
  article.append(heading, meta);
  if (item.description) {
    const text = document.createElement('p');
    text.textContent = item.description;
    article.append(text);
  }
  if (extra) article.append(extra);
  return article;
}

const message = document.getElementById('message');
try {
  const client = await getClient();
  const { data, error } = await client.from('trainings').select('*').order('starts_at', { ascending: true, nullsFirst: false });
  if (error) throw error;
  message.textContent = data.some(item => item.status !== 'draft') ? '' : 'No training sessions are posted right now. Check back soon.';
  const list = document.getElementById('list');
  const open = data.filter(item => ['scheduled', 'in_progress'].includes(item.status));
  const past = data.filter(item => ['completed', 'cancelled'].includes(item.status)).reverse();
  const { data: auth } = await client.auth.getSession();
  const me = auth.session?.user.id;
  const signups = me ? (await client.from('training_signups').select('training_id, pilot_id, profiles(callsign)')).data || [] : [];
  const controls = item => {
    const box = document.createElement('div');
    if (item.status !== 'scheduled') return box;
    if (!me) { box.innerHTML = '<a href="/dashboard/">Sign in to sign up</a>'; return box; }
    const rows = signups.filter(row => row.training_id === item.id);
    let joined = rows.some(row => row.pilot_id === me);
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'btn btn-outline';
    const label = () => { button.textContent = joined ? 'Cancel sign-up' : 'Sign up'; };
    label();
    button.addEventListener('click', async () => {
      button.disabled = true;
      const table = client.from('training_signups');
      const { error } = joined ? await table.delete().match({ training_id: item.id, pilot_id: me })
        : await table.insert({ training_id: item.id });
      if (error) message.textContent = error.message; else { joined = !joined; label(); message.textContent = joined ? 'Signed up.' : 'Sign-up cancelled.'; }
      button.disabled = false;
    });
    box.append(button);
    const others = rows.filter(row => row.pilot_id !== me).map(row => row.profiles?.callsign).filter(Boolean);
    if (others.length) box.append(` Also signed up: ${others.join(', ')}`);
    return box;
  };
  open.forEach(item => list.append(card(item, controls(item))));
  if (past.length) {
    const title = document.createElement('h2');
    title.textContent = 'Past sessions';
    list.append(title, ...past.map(item => card(item)));
  }
} catch {
  message.textContent = 'Training sessions are unavailable right now. Try again later.';
}
