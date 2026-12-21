import { getClient, isAdmin, maintenanceOn } from '/assets/client.js';

if (await maintenanceOn()) {
  let admin = false;
  try { admin = await isAdmin(await getClient()); } catch {}
  if (!admin) location.replace('/maintenance/');
}
