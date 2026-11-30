// The Top Trend — history employee.
// Keeps a page's worth of facts for every video, song, film, show, anime, game, actor, player and club
// that reached a Top 10: its daily rank in each country / Wikipedia edition, and its daily views.
// Stored in 256 shard files (public/data/items/xx.json) read by the item pages (functions/i/[[path]].js).
// Every step is idempotent: the history is rebuilt from the sources still on disk and merged, never duplicated.
import { REGIONS, WIKI, WIKI_KINDS } from './config.mjs';

const DAY = 864e5;
const KEEP = 120;                       // days of daily history kept per item
export const dayNo = ts => Math.floor(ts / DAY);
const dayOf = ymd => Math.floor(Date.parse(ymd + 'T00:00:00Z') / DAY);
// FNV-1a — the same function runs in the item page to find the shard
export function shardOf(id) { let h = 0x811c9dc5; for (const ch of String(id)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return (h & 255).toString(16).padStart(2, '0'); }
// page type for each section
export const TYPE = { youtube: 'video', rising: 'video', songs: 'song', movies: 'movie', series: 'series', anime: 'anime', games: 'game', actors: 'actor', players: 'player', clubs: 'club' };
export function slug(s) { return [...String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '')].slice(0, 60).join('').replace(/-+$/, '') || 'item'; }
export const itemPath = it => `/i/${it.c}/${encodeURIComponent(it.id)}/${encodeURIComponent(slug(it.t))}`;

export async function updateItems({ now, P, readJSON, writeJSON, fs, snaps, ytMeta, apMeta, wikiCache, cv, listed = new Set() }) {
  const shards = new Map();
  const load = async sh => { if (!shards.has(sh)) { const d = await readJSON(P('public/data/items', `${sh}.json`), { items: {} }); shards.set(sh, { d, before: JSON.stringify(d) }); } return shards.get(sh).d.items; };
  const get = async (id, init) => { const items = await load(shardOf(id)); return (items[id] ||= { id, ...init, r: {}, f: null, l: null }); };
  const setRank = (it, key, day, rank) => {
    const l = (it.r[key] ||= []); const e = l.find(x => x[0] === day);
    if (e) e[1] = Math.min(e[1], rank); else l.push([day, rank]);
    it.f = it.f == null ? day : Math.min(it.f, day); it.l = it.l == null ? day : Math.max(it.l, day);
  };
  const setVal = (it, key, day, v, max = false) => {
    const o = (it.vv ||= {}); const l = (o[key] ||= []); const e = l.find(x => x[0] === day);
    if (e) e[1] = max ? Math.max(e[1], v) : v; else l.push([day, v]);
    if (key !== 'yt') it.l = it.l == null ? day : Math.max(it.l, day);
  };

  // --- YouTube: Most Popular chart positions, per country and worldwide, from every snapshot on disk
  const yt = snaps.filter(s => s.views && !s.songs);
  for (const s of yt) {
    const day = dayNo(s.ts);
    const world = new Map();
    for (const [r, ids] of Object.entries(s.regions)) ids.forEach((id, i) => { const a = world.get(id) || { n: 0, sc: 0, v: s.views[id] || 0 }; a.n++; a.sc += 10 - i; world.set(id, a); });
    const worldTop = [...world.entries()].sort((a, b) => b[1].n - a[1].n || b[1].sc - a[1].sc || b[1].v - a[1].v).slice(0, 10).map(x => x[0]);
    for (const [r, ids] of [['world', worldTop], ...Object.entries(s.regions)]) for (let i = 0; i < ids.length && i < 10; i++) {
      const m = ytMeta[ids[i]]; if (!m) continue;
      const it = await get(ids[i], { c: 'video' });
      Object.assign(it, { t: m.t, b: m.b, img: m.img, u: `https://www.youtube.com/watch?v=${ids[i]}` });
      setRank(it, r, day, i + 1);
    }
    // first reading of the day only, so the files change about once a day (keeps the repository small)
    for (const [id, v] of Object.entries(s.views)) { const items = await load(shardOf(id)); const it = items[id]; if (it && !(it.vv?.yt || []).some(x => x[0] === day)) setVal(it, 'yt', day, v); }
  }
  // --- Apple Music: most-played chart positions
  for (const s of snaps.filter(s => s.songs)) {
    const day = dayNo(s.ts);
    const world = new Map();
    for (const ids of Object.values(s.regions)) ids.forEach((id, i) => { const a = world.get(id) || { n: 0, sc: 0 }; a.n++; a.sc += 10 - i; world.set(id, a); });
    const worldTop = [...world.entries()].sort((a, b) => b[1].n - a[1].n || b[1].sc - a[1].sc).slice(0, 10).map(x => x[0]);
    for (const [r, ids] of [['world', worldTop], ...Object.entries(s.regions)]) for (let i = 0; i < ids.length && i < 10; i++) {
      const m = apMeta[ids[i]]; if (!m) continue;
      const it = await get(ids[i], { c: 'song' });
      Object.assign(it, { t: m.t, b: m.b, img: m.img, u: m.url });
      setRank(it, r, day, i + 1);
    }
  }
  // --- Wikipedia: rank inside its section and daily page views, per language edition, from the saved days
  const projs = [...new Set(Object.values(WIKI))];
  const files = (await fs.readdir(P('data/wiki')).catch(() => [])).filter(f => f.endsWith('.json'));
  for (const f of files) {
    const d = await readJSON(P('data/wiki', f), null);
    if (!d || d.v !== cv || !projs.includes(d.proj)) continue;
    const day = dayOf(d.date);
    const byKind = {};
    for (const [t, v] of d.arts) { const k = wikiCache[`${d.proj}:${t}`]; if (!k?.q || !WIKI_KINDS.includes(k.k)) continue; (byKind[k.k] ||= []).push({ t, v, k }); }
    for (const [kind, rows] of Object.entries(byKind)) {
      rows.sort((a, b) => b.v - a.v);
      for (let i = 0; i < rows.length; i++) {
        const { t, v, k } = rows[i];
        const known = (await load(shardOf(k.q)))[k.q];
        if (i >= 10 && !known && !listed.has(k.q)) continue;      // pages only for items shown in one of our lists
        const it = known || await get(k.q, { c: TYPE[kind] });
        it.c = TYPE[kind];
        if (k.en || !it.t) it.t = k.en || t.replace(/_/g, ' ');
        if (k.ar) it.ta = k.ar; else if (d.proj === 'ar' && !it.ta) it.ta = t.replace(/_/g, ' ');
        if (k.img) it.img = k.img;
        if (k.pl?.length) it.pf = k.pl;
        (it.w ||= {})[d.proj] = t;
        if (i < 10) setRank(it, d.proj, day, i + 1);
        setVal(it, d.proj, day, v);
      }
    }
  }
  // --- tidy: keep the last KEEP days, sort, and write only the shards that changed
  const cut = dayNo(now) - KEEP;
  const index = [];
  let written = 0;
  for (const [sh, { d, before }] of shards) {
    for (const it of Object.values(d.items)) {
      for (const k of Object.keys(it.r)) { it.r[k] = it.r[k].filter(x => x[0] >= cut).sort((a, b) => a[0] - b[0]); if (!it.r[k].length) delete it.r[k]; }
      for (const k of Object.keys(it.vv || {})) { it.vv[k] = it.vv[k].filter(x => x[0] >= cut).sort((a, b) => a[0] - b[0]); if (!it.vv[k].length) delete it.vv[k]; }
      if (!Object.keys(it.r).length && (it.l ?? 0) < cut) delete d.items[it.id];
    }
    const after = JSON.stringify(d);
    if (after !== before) { await writeJSON(P('public/data/items', `${sh}.json`), d); written++; }
  }
  // sitemap index of every item (all shards, also untouched ones)
  for (let i = 0; i < 256; i++) {
    const sh = i.toString(16).padStart(2, '0');
    const items = shards.has(sh) ? shards.get(sh).d.items : (await readJSON(P('public/data/items', `${sh}.json`), { items: {} })).items;
    for (const it of Object.values(items)) if (it.t) index.push({ p: itemPath(it), l: it.l });
  }
  index.sort((a, b) => b.l - a.l);
  const esc = s => s.replace(/&/g, '&amp;').replace(/</g, '&lt;');
  const urls = index.slice(0, 45000).map(x => `<url><loc>https://thetoptrend.com${esc(x.p)}</loc><lastmod>${new Date(x.l * DAY).toISOString().slice(0, 10)}</lastmod><xhtml:link rel="alternate" hreflang="en" href="https://thetoptrend.com${esc(x.p)}"/><xhtml:link rel="alternate" hreflang="ar" href="https://thetoptrend.com${esc(x.p)}?lang=ar"/></url>`);
  const home = `<url><loc>https://thetoptrend.com/</loc></url>`;
  await fs.writeFile(P('public/sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">\n${home}\n${urls.join('\n')}\n</urlset>\n`);
  return { items: index.length, written };
}
