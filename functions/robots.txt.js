// সার্চ ইঞ্জিনের জন্য নির্দেশ — যে ঠিকানায় সাইট খোলা হয় সেটাই ব্যবহার করে
export function onRequestGet({ request }) {
  const origin = new URL(request.url).origin;
  const body = `User-agent: *
Allow: /
Disallow: /admin/
Disallow: /api/
Disallow: /account

Sitemap: ${origin}/sitemap.xml
`;
  return new Response(body, { headers: { "content-type": "text/plain; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
