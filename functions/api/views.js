// Live YouTube view counts for The Top Trend.
// GET /api/views?ids=ID1,ID2  ->  {"ID1":12345,"ID2":678}
// The key stays on the server (env.YT_API_KEY). Each set of ids is cached for 60s,
// so a thousand visitors cost one YouTube request per minute.
export async function onRequestGet({ request, env, waitUntil }) {
  const url = new URL(request.url);
  const ids = [...new Set((url.searchParams.get('ids') || '').split(',').filter(id => /^[A-Za-z0-9_-]{11}$/.test(id)))].slice(0, 20).sort();
  const json = (body, status = 200, maxAge = 60) => new Response(JSON.stringify(body), {
    status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': `public, max-age=${maxAge}` } });
  if (!ids.length) return json({}, 400, 0);
  if (!env.YT_API_KEY) return json({ error: 'not configured' }, 503, 0);

  const cache = caches.default;
  const key = new Request(`${url.origin}/api/views?ids=${ids.join(',')}`);
  const hit = await cache.match(key);
  if (hit) return hit;

  const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=statistics&id=${ids.join(',')}&key=${encodeURIComponent(env.YT_API_KEY)}`);
  if (!r.ok) return json({ error: 'upstream' }, 502, 0);
  const data = await r.json();
  const out = {};
  for (const v of data.items || []) { const n = Number(v.statistics?.viewCount); if (Number.isFinite(n)) out[v.id] = n; }
  const res = json(out);
  waitUntil(cache.put(key, res.clone()));
  return res;
}
