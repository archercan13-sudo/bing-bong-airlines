const config = window.BBA_SUPABASE_CONFIG || {};
const badge = document.getElementById('stratos-status');
const note = document.getElementById('stratos-note');

function show(label, text, ok) {
  badge.textContent = label;
  badge.classList.toggle('ok', ok);
  note.textContent = text;
}

if (!config.url) {
  show('CONFIG NEEDED', 'Connect your Supabase project to activate the Stratos endpoint.', false);
} else {
  try {
    const response = await fetch(`${config.url}/functions/v1/stratos-api/api/stratos`, { cache: 'no-store' });
    if (!response.ok) {
      show('NOT RESPONDING', `The endpoint answered with HTTP ${response.status}. Redeploy the stratos-api function in Supabase.`, false);
    } else {
      const data = await response.json();
      if (data.handler !== 'Stratos') throw new Error('Unexpected response');
      show('CONNECTED', 'The Stratos ACARS endpoint is live.', true);
    }
  } catch {
    show('NOT RESPONDING', 'The browser could not reach the endpoint. Check the stratos-api function in Supabase.', false);
  }
}
