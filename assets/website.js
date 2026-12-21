import { getClient, isAdmin } from '/assets/client.js';

const $ = id => document.getElementById(id);

try {
  const client = await getClient();
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) {
    $('message').textContent = 'Sign in on the Operations tab first.';
  } else if (!await isAdmin(client)) {
    location.replace('/403/');
  } else {
    const { data, error } = await client.from('site_settings').select('*').eq('id', 1).single();
    if (error) throw error;
    let on = data.maintenance;
    const show = () => {
      $('state').textContent = `Maintenance mode is ${on ? 'ON' : 'OFF'}.`;
      $('toggle').textContent = on ? 'Turn maintenance off' : 'Turn maintenance on';
    };
    const save = async changes => {
      const result = await client.from('site_settings').update(changes).eq('id', 1).select();
      const ok = !result.error && result.data.length > 0;
      $('message').textContent = ok ? 'Saved.' : result.error?.message || 'Not saved. Sign in again.';
      return ok;
    };
    show();
    $('announcement').value = data.announcement || '';
    $('message').textContent = '';
    $('tools').hidden = false;
    $('toggle').addEventListener('click', async () => {
      if (await save({ maintenance: !on })) { on = !on; show(); }
    });
    $('announce-form').addEventListener('submit', async event => {
      event.preventDefault();
      await save({ announcement: $('announcement').value.trim() });
    });
  }
} catch {
  $('message').textContent = 'Website tools are unavailable. Check that both new SQL files have been run.';
}
