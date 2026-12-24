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

const $ = id => document.getElementById(id);

async function isStaff(client) {
  const { data } = await client.auth.getSession();
  if (!data.session) return false;
  const { data: profile } = await client.from('profiles').select('role, status')
    .eq('user_id', data.session.user.id).single();
  return ['staff', 'admin'].includes(profile?.role) && profile.status === 'active';
}
const form = $('form');
let editing = null;
const toLocal = iso => iso ? new Date(new Date(iso) - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '';
$('status').replaceChildren(...Object.entries(labels).map(([value, text]) => new Option(text, value)));

try {
  const client = await getClient();
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) {
    $('message').textContent = 'Sign in on the Operations tab first.';
  } else if (!await isStaff(client)) {
    location.replace('/403/');
  } else {
    $('message').textContent = '';
    $('tools').hidden = false;

    const reset = () => {
      editing = null;
      form.reset();
      $('form-title').textContent = 'Add a session';
      $('save').textContent = 'Add session';
      $('cancel-edit').hidden = true;
    };
    const load = async () => {
      const { data, error } = await client.from('trainings').select('*').order('created_at', { ascending: false });
      if (error) { $('message').textContent = error.message; return; }
      $('list').replaceChildren(...data.map(item => {
        const controls = document.createElement('div');
        controls.style.cssText = 'display:flex;gap:10px;flex-wrap:wrap';
        const select = document.createElement('select');
        select.setAttribute('aria-label', 'Status');
        select.replaceChildren(...Object.entries(labels).map(([value, text]) => new Option(text, value)));
        select.value = item.status;
        select.addEventListener('change', async () => {
          const { error: failure } = await client.from('trainings').update({ status: select.value }).eq('id', item.id);
          $('message').textContent = failure ? failure.message : 'Status updated.';
          await load();
        });
        const edit = document.createElement('button');
        edit.type = 'button';
        edit.className = 'btn btn-outline';
        edit.textContent = 'Edit';
        edit.addEventListener('click', () => {
          editing = item.id;
          for (const key of ['title', 'description', 'trainer', 'location', 'status']) form.elements[key].value = item[key];
          form.elements.starts_at.value = toLocal(item.starts_at);
          $('form-title').textContent = 'Edit session';
          $('save').textContent = 'Save changes';
          $('cancel-edit').hidden = false;
          form.scrollIntoView({ behavior: 'smooth' });
        });
        const remove = document.createElement('button');
        remove.type = 'button';
        remove.className = 'btn btn-outline';
        remove.textContent = 'Delete';
        remove.addEventListener('click', async () => {
          if (!confirm(`Delete "${item.title}" and its sign-ups? This cannot be undone.`)) return;
          const { data: gone, error: failure } = await client.from('trainings').delete().eq('id', item.id).select('id');
          if (editing === item.id) reset();
          await load();
          $('message').textContent = failure ? failure.message : gone.length ? 'Session deleted.' : 'Nothing was deleted.';
        });
        controls.append(select, edit, remove);
        return card(item, controls);
      }));
    };

    form.addEventListener('submit', async event => {
      event.preventDefault();
      const values = {
        title: form.elements.title.value.trim(),
        description: form.elements.description.value.trim(),
        trainer: form.elements.trainer.value.trim(),
        location: form.elements.location.value.trim(),
        starts_at: form.elements.starts_at.value ? new Date(form.elements.starts_at.value).toISOString() : null,
        status: form.elements.status.value
      };
      const query = client.from('trainings');
      const { error } = editing ? await query.update(values).eq('id', editing) : await query.insert(values);
      $('message').textContent = error ? error.message : 'Saved.';
      if (!error) { reset(); await load(); }
    });
    $('cancel-edit').addEventListener('click', reset);
    await load();
  }
} catch {
  $('message').textContent = 'Training tools are unavailable. Check that the training SQL has been run.';
}
