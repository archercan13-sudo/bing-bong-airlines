import { getClient } from '/assets/client.js';

const request = document.getElementById('request-form');
const update = document.getElementById('update-form');
const message = document.getElementById('message');
const params = new URLSearchParams(location.hash.slice(1) || location.search);
const showUpdate = () => { request.hidden = true; update.hidden = false; };

try {
  const client = await getClient();
  client.auth.onAuthStateChange(event => { if (event === 'PASSWORD_RECOVERY') showUpdate(); });
  if (params.get('type') === 'recovery') {
    const { data } = await client.auth.getSession();
    if (data.session) showUpdate();
  }
  if (params.get('error_description')) message.textContent = 'That link is invalid or has expired. Request a new one.';

  request.addEventListener('submit', async event => {
    event.preventDefault();
    const { error } = await client.auth.resetPasswordForEmail(request.email.value.trim(),
      { redirectTo: `${location.origin}/reset/` });
    message.textContent = error ? error.message : 'If that email has an account, a reset link is on its way.';
  });

  update.addEventListener('submit', async event => {
    event.preventDefault();
    if (update.password.value !== update.confirm.value) {
      message.textContent = 'The passwords do not match.';
      return;
    }
    const { error } = await client.auth.updateUser({ password: update.password.value });
    if (error) { message.textContent = error.message; return; }
    await client.auth.signOut();
    update.hidden = true;
    message.textContent = 'Password changed. You can now sign in with it.';
  });
} catch {
  message.textContent = 'Password reset is unavailable right now. Try again later.';
}
