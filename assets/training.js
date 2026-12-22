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
  message.textContent = data.length ? '' : 'No training sessions are posted right now. Check back soon.';
  const list = document.getElementById('list');
  const open = data.filter(item => ['scheduled', 'in_progress'].includes(item.status));
  const past = data.filter(item => !open.includes(item)).reverse();
  open.forEach(item => list.append(card(item)));
  if (past.length) {
    const title = document.createElement('h2');
    title.textContent = 'Past sessions';
    list.append(title, ...past.map(item => card(item)));
  }
} catch {
  message.textContent = 'Training sessions are unavailable right now. Try again later.';
}
