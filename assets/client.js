const config = window.BBA_SUPABASE_CONFIG || {};

export async function getClient() {
  const { createClient } = await import('https://esm.sh/@supabase/supabase-js@2');
  return createClient(config.url, config.anonKey);
}

export async function isAdmin(client) {
  const { data } = await client.auth.getSession();
  if (!data.session) return false;
  const { data: profile } = await client.from('profiles').select('role, status')
    .eq('user_id', data.session.user.id).single();
  return profile?.role === 'admin' && profile.status === 'active';
}

// Returns false if the setting cannot be read, so an outage never locks the site.
export async function maintenanceOn() {
  if (!config.url || !config.anonKey) return false;
  try {
    const response = await fetch(`${config.url}/rest/v1/site_settings?id=eq.1&select=maintenance`,
      { headers: { apikey: config.anonKey }, cache: 'no-store' });
    return response.ok && (await response.json())[0]?.maintenance === true;
  } catch {
    return false;
  }
}

export async function announcement() {
  if (!config.url || !config.anonKey) return '';
  try {
    const response = await fetch(`${config.url}/rest/v1/site_settings?id=eq.1&select=announcement`,
      { headers: { apikey: config.anonKey }, cache: 'no-store' });
    return response.ok ? (await response.json())[0]?.announcement || '' : '';
  } catch {
    return '';
  }
}

export async function isStaff(client) {
  const { data } = await client.auth.getSession();
  if (!data.session) return false;
  const { data: profile } = await client.from('profiles').select('role, status')
    .eq('user_id', data.session.user.id).single();
  return ['staff', 'admin'].includes(profile?.role) && profile.status === 'active';
}
