// Serves the /workspace folder of the main site at workspace.bingbongairlines.us.
export default {
  async fetch(request) {
    const url = new URL(request.url);
    let path = url.pathname;
    if (path === '/') return Response.redirect(`${url.origin}/suggestions/all/`, 302);
    if (!path.startsWith('/assets/') && path !== '/supabase-config.js') {
      if (!path.endsWith('/')) return Response.redirect(`${url.origin}${path}/${url.search}`, 302);
      path = '/workspace' + path;
    }
    return fetch('https://bingbongairlines.us' + path + url.search);
  },
};
