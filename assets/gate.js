import { announcement, getClient, isAdmin, maintenanceOn } from '/assets/client.js';

if (await maintenanceOn()) {
  let admin = false;
  try { admin = await isAdmin(await getClient()); } catch {}
  if (!admin) location.replace('/maintenance/');
}

const notice = await announcement();
if (notice) {
  const banner = document.createElement('div');
  banner.className = 'notice wrap';
  banner.setAttribute('role', 'status');
  banner.textContent = notice;
  document.querySelector('main').prepend(banner);
}
