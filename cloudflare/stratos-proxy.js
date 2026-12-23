// Forwards bingbongairlines.us/api/stratos* to the Supabase stratos-api function.
// GitHub Pages only serves static files, so it cannot answer the API itself.
const TARGET = "https://pugdqbzyzxxnyxnoiioj.supabase.co/functions/v1/stratos-api";

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    if (!/^\/api\/stratos(\/|$)/.test(url.pathname)) return fetch(request);

    const headers = new Headers(request.headers);
    headers.delete("host");
    headers.delete("cookie");
    headers.delete("x-bba-client-ip");
    headers.delete("x-bba-proxy-secret");
    // Pass the pilot's real IP so the sign-in limit is not shared by everyone.
    const clientIp = request.headers.get("cf-connecting-ip");
    if (env.STRATOS_PROXY_SECRET && clientIp) {
      headers.set("x-bba-client-ip", clientIp);
      headers.set("x-bba-proxy-secret", env.STRATOS_PROXY_SECRET);
    }

    return fetch(new Request(TARGET + url.pathname + url.search, {
      method: request.method,
      headers,
      body: request.body,
      redirect: "manual",
    }));
  },
};
