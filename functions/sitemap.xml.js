// Google এর জন্য সাইটের পেজের তালিকা
export function onRequestGet({ request }) {
  const origin = new URL(request.url).origin;
  const pages = [["/", "1.0", "daily"], ["/track", "0.5", "monthly"], ["/privacy", "0.2", "yearly"]];
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(([p, pr, f]) => `  <url><loc>${origin}${p}</loc><changefreq>${f}</changefreq><priority>${pr}</priority></url>`).join("\n")}
</urlset>
`;
  return new Response(xml, { headers: { "content-type": "application/xml; charset=utf-8", "cache-control": "public, max-age=3600" } });
}
