import { getClient, isStaff } from '/assets/client.js';

const app = document.getElementById('app');
const page = document.body.dataset.page;
const LABEL = { pending: 'Pending', accepted: 'Accepted', working: 'Working on', denied: 'Denied' };
const esc = v => String(v ?? '').replace(/[&<>"']/g, c => `&#${c.charCodeAt(0)};`);
const root = document.documentElement;
root.dataset.theme = localStorage.getItem('bba-theme') || (matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light');
document.getElementById('theme').onclick = () => {
  root.dataset.theme = root.dataset.theme === 'dark' ? 'light' : 'dark';
  localStorage.setItem('bba-theme', root.dataset.theme);
};

let db, me, isDev = false, filter = 'all';
const must = ({ data, error }) => { if (error) throw error; return data; };
const fail = e => alert(e.message || 'Something went wrong. Try again.');

function signIn(note = '') {
  app.innerHTML = `<form class="content-card form ws"><h2>Staff sign in</h2>
    <div class="field"><label for="email">Email</label><input id="email" name="email" type="email" required autocomplete="username"></div>
    <div class="field"><label for="password">Password</label><input id="password" name="password" type="password" required autocomplete="current-password"></div>
    <button class="btn btn-dark">Sign in</button><p role="status">${esc(note)}</p></form>`;
  app.firstElementChild.onsubmit = async e => {
    e.preventDefault();
    const f = e.target;
    const { error } = await db.auth.signInWithPassword({ email: f.email.value.trim(), password: f.password.value });
    error ? signIn(error.message) : start();
  };
}

function card(s, full) {
  const score = s.suggestion_votes.reduce((n, v) => n + v.value, 0);
  const mine = s.suggestion_votes.find(v => v.user_id === me)?.value;
  const vote = (value, icon, name) => `<button class="btn btn-outline btn-small" data-id="${s.id}" data-vote="${value}" aria-label="${name}" aria-pressed="${mine === value}">${icon}</button>`;
  return `<article class="content-card ws-row"><div class="ws-votes">${vote(1, '▲', 'Upvote')}<strong>${score}</strong>${vote(-1, '▼', 'Downvote')}</div>
    <div><h3>${esc(s.title)}</h3><span class="status">${LABEL[s.status]}</span>
    <p class="ws-text">${esc(s.description)}</p><p class="card-sub">${esc(s.author_name)}, ${new Date(s.created_at).toLocaleDateString()}</p>
    ${full ? '' : `<a href="/suggestions/view/?id=${s.id}">${isDev ? 'Manage' : 'Comments'} (${s.suggestion_comments.length})</a>`}</div></article>`;
}

async function render() {
  const id = Number(new URLSearchParams(location.search).get('id'));
  let query = db.from('suggestions').select('*, suggestion_votes(user_id, value), suggestion_comments(id, body, created_at)')
    .order('created_at', { ascending: false });
  if (page === 'view' && id) query = query.eq('id', id);
  const list = must(await query);
  const score = s => s.suggestion_votes.reduce((n, v) => n + v.value, 0);

  if (page === 'view' && id) {
    const s = list[0];
    if (!s) { app.textContent = 'That suggestion does not exist.'; return; }
    const comments = s.suggestion_comments.sort((a, b) => a.id - b.id).map(c =>
      `<article class="content-card"><strong>Cody (Web Master)</strong><p class="ws-text">${esc(c.body)}</p><small>${new Date(c.created_at).toLocaleString()}</small></article>`).join('');
    app.innerHTML = `<div class="ws">${card(s, true)}${comments || '<p>No comments yet.</p>'}${isDev ? `<form class="content-card form">
      <div class="field"><label for="status">Status</label><select id="status" name="status">${Object.entries(LABEL).map(([k, v]) => `<option value="${k}" ${k === s.status ? 'selected' : ''}>${v}</option>`).join('')}</select></div>
      <div class="field"><label for="body">Comment (optional)</label><textarea id="body" name="body" maxlength="1500" rows="4"></textarea></div>
      <button class="btn btn-dark">Save changes</button><button type="button" class="btn btn-outline" id="delete">Delete ticket</button></form>` : ''}</div>`;
    const form = app.querySelector('form');
    if (form) app.querySelector('#delete').onclick = async () => {
      if (!confirm('Delete this ticket, its votes and comments? This cannot be undone.')) return;
      try {
        must(await db.from('suggestions').delete().eq('id', id).select('id').single());
        location.href = '/suggestions/all/';
      } catch (error) { fail(error); }
    };
    if (form) form.onsubmit = async e => {
      e.preventDefault();
      try {
        must(await db.from('suggestions').update({ status: form.status.value }).eq('id', id));
        const body = form.body.value.trim();
        if (body) must(await db.from('suggestion_comments').insert({ suggestion_id: id, body }));
        await render();
      } catch (error) { fail(error); }
    };
  } else {
    const shown = list.filter(s => filter === 'all' || s.status === filter).sort((a, b) => score(b) - score(a));
    const tabs = Object.entries({ all: 'All', ...LABEL }).map(([k, v]) =>
      `<button class="btn btn-outline btn-small" data-filter="${k}" aria-pressed="${k === filter}">${v} ${list.filter(s => k === 'all' || s.status === k).length}</button>`).join('');
    app.innerHTML = `<div class="ws"><div class="ws-tabs">${tabs}</div>${shown.map(s => card(s)).join('') || '<p>Nothing here yet. <a href="/suggestions/new/">Post a suggestion</a>.</p>'}</div>`;
  }
}

app.addEventListener('click', async e => {
  const b = e.target.closest('button[data-vote], button[data-filter]');
  if (!b) return;
  try {
    if (b.dataset.filter) filter = b.dataset.filter;
    else {
      const row = { suggestion_id: Number(b.dataset.id), user_id: me };
      // Pressing the same vote again removes it.
      must(b.getAttribute('aria-pressed') === 'true'
        ? await db.from('suggestion_votes').delete().match(row)
        : await db.from('suggestion_votes').upsert({ ...row, value: Number(b.dataset.vote) }));
    }
    await render();
  } catch (error) { fail(error); }
});

function newForm() {
  app.innerHTML = `<form class="content-card form ws">
    <p>Search <a href="/suggestions/all/">all suggestions</a> first. Keep it to one idea per post.</p>
    <div class="field"><label for="title">Title</label><input id="title" name="title" required minlength="5" maxlength="100"></div>
    <div class="field"><label for="description">Description</label><textarea id="description" name="description" required minlength="10" maxlength="1500" rows="9" placeholder="What should change, how it would work, and why it's worth adding."></textarea></div>
    <button class="btn btn-dark">Post suggestion</button></form>`;
  const form = app.firstElementChild;
  form.onsubmit = async e => {
    e.preventDefault();
    form.querySelector('button').disabled = true;
    const { error } = await db.from('suggestions').insert({ title: form.elements.title.value.trim(), description: form.description.value.trim() });
    if (error) { form.querySelector('button').disabled = false; fail(error); }
    else location.href = '/suggestions/all/';
  };
}

async function start() {
  try {
    db ??= await getClient();
    const { data } = await db.auth.getSession();
    if (!data.session) return signIn();
    const out = document.getElementById('out');
    out.hidden = false;
    out.onclick = async () => { await db.auth.signOut(); location.reload(); };
    if (!await isStaff(db)) { app.textContent = 'This workspace is for active staff only.'; return; }
    me = data.session.user.id;
    isDev = must(await db.rpc('is_workspace_dev'));
    page === 'new' ? newForm() : await render();
  } catch (error) {
    console.error(error);
    app.textContent = 'The workspace could not load. Refresh to try again.';
  }
}
start();
