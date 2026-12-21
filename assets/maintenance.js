import { getClient, isAdmin, maintenanceOn } from '/assets/client.js';

const $ = id => document.getElementById(id);
let on = false;

async function showControls() {
  on = await maintenanceOn();
  $('login-form').hidden = true;
  $('controls').hidden = false;
  $('state').textContent = `Maintenance mode is ${on ? 'ON' : 'OFF'}.`;
  $('toggle').textContent = on ? 'Turn maintenance off' : 'Turn maintenance on';
}

try {
  const client = await getClient();
  if (await isAdmin(client)) await showControls();

  $('login-form').addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const { error } = await client.auth.signInWithPassword({ email: form.email.value.trim(), password: form.password.value });
    if (error) { $('message').textContent = error.message; return; }
    if (!await isAdmin(client)) {
      await client.auth.signOut();
      $('message').textContent = 'This account is not an active admin.';
      return;
    }
    $('message').textContent = '';
    await showControls();
  });

  $('toggle').addEventListener('click', async () => {
    const { data, error } = await client.from('site_settings').update({ maintenance: !on }).eq('id', 1).select();
    $('message').textContent = error?.message || (data?.length ? 'Saved.' : 'Not saved. Sign in as an admin again.');
    await showControls();
  });

  $('sign-out').addEventListener('click', async () => {
    await client.auth.signOut();
    location.reload();
  });
} catch {
  $('message').textContent = 'Admin login is unavailable right now.';
}
