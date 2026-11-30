// The Top Trend — data employee.
// Pulls official/public sources, keeps history, writes one data file per region to public/data/regions/.
// Nothing is published unless the auditor (audit.mjs) approves it.
import fs from 'node:fs/promises';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { REGIONS, WIKI, NAMES, LANG_NAMES, PERIODS, UA, CLASSES, PLATFORMS, WIKI_KINDS, WCATS } from './config.mjs';
import { updateReports, reportWaitingForWiki } from './reports.mjs';
import { updateItems } from './items.mjs';
import { audit } from './audit.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const P = (...a) => path.join(ROOT, ...a);
const DAY = 864e5;
// version of the Wikipedia classification cache — bumped to 4 when anime and games were added
const CV = 4;

const nf = l => new Intl.NumberFormat(l, { notation: 'compact', maximumFractionDigits: 1 });
const fmt = (n, l) => nf(l).format(n);
const iso = d => new Date(d).toISOString();
const ymd = d => iso(d).slice(0, 10);

async function readJSON(f, dflt) { try { return JSON.parse(await fs.readFile(f, 'utf8')); } catch { return dflt; } }
async function writeJSON(f, v) { await fs.mkdir(path.dirname(f), { recursive: true }); await fs.writeFile(f, JSON.stringify(v)); }
const sleep = ms => new Promise(r => setTimeout(r, process.env.TTT_FAST ? 0 : ms));

async function get(url, tries = 3, body) {
  let last;
  for (let i = 0; i < tries; i++) {
    try {
      const ctl = new AbortController(); const t = setTimeout(() => ctl.abort(), 20000);
      const r = await fetch(url, body ? { method: 'POST', body: new URLSearchParams(body), headers: { 'User-Agent': UA, 'Api-User-Agent': UA, accept: 'application/json', 'content-type': 'application/x-www-form-urlencoded' }, signal: ctl.signal } : { headers: { 'User-Agent': UA, 'Api-User-Agent': UA, accept: 'application/json' }, signal: ctl.signal });
      clearTimeout(t);
      if (r.status === 404) { const e = new Error('404'); e.status = 404; throw e; }
      if (r.status === 429) { const e = new Error('HTTP 429'); e.wait = (Number(r.headers?.get?.('retry-after')) || 5 * (i + 1)) * 1000; throw e; }
      if (!r.ok) throw new Error('HTTP ' + r.status);
      return await r.json();
    } catch (e) { last = e; if (e.status === 404) break; await sleep(e.wait ? Math.min(e.wait, 60000, Math.max(0, DEADLINE - Date.now())) : 800 * (i + 1)); }
  }
  throw last;
}

// ---------- YouTube (official YouTube Data API: "most popular" chart per country) ----------
async function youtube(key) {
  const out = {}, errors = [];
  for (const r of REGIONS) {
    try {
      const j = await get(`https://www.googleapis.com/youtube/v3/videos?part=snippet,statistics&chart=mostPopular&regionCode=${r.toUpperCase()}&maxResults=10&key=${encodeURIComponent(key)}`);
      out[r] = (j.items || []).map((v, i) => ({
        id: v.id, t: v.snippet?.title, b: v.snippet?.channelTitle, pub: v.snippet?.publishedAt,
        img: v.snippet?.thumbnails?.medium?.url || v.snippet?.thumbnails?.default?.url,
        views: Number(v.statistics?.viewCount) || 0, rank: i + 1 }));
      if (!out[r].length) { delete out[r]; throw new Error('empty chart'); }
    } catch (e) { errors.push(`${r}: ${e.message}`); }
  }
  return { out, errors };
}

// ---------- Apple Music (public "most played" RSS chart per country) ----------
async function apple() {
  const out = {}, errors = [];
  for (const r of REGIONS) {
    try {
      const j = await get(`https://rss.applemarketingtools.com/api/v2/${r}/music/most-played/10/songs.json`);
      out[r] = (j.feed?.results || []).map((s, i) => ({ id: String(s.id), t: s.name, b: s.artistName, url: s.url, img: s.artworkUrl100, rank: i + 1 }));
      if (!out[r].length) { delete out[r]; throw new Error('empty chart'); }
    } catch (e) { errors.push(`${r}: ${e.message}`); }
  }
  return { out, errors };
}

// ---------- Wikipedia page views + Wikidata classes ----------
const NS = new Set(['special','file','image','category','wikipedia','wp','portal','template','help','user','talk','draft','module','mediawiki','book','timedtext',
  'خاص','ملف','تصنيف','ويكيبيديا','بوابة','قالب','مساعدة','مستخدم','نقاش','especial','archivo','categoría','plantilla','ayuda','usuario','anexo',
  'ficheiro','arquivo','categoria','wikipédia','predefinição','ajuda','usuário','utilizador','特別','ファイル','ポータル','spezial','datei','kategorie','vorlage','hilfe','benutzer',
  'spécial','fichier','catégorie','portail','modèle','aide','utilisateur','özel','dosya','kategori','vikipedi','şablon','yardım','kullanıcı','istimewa','berkas','templat','bantuan','pengguna']);
const isArticle = a => a && a !== '-' && !NS.has((a.split(':')[0] || '').toLowerCase());
// One day of the top 1,000 articles. Only articles that belong to a section are cached (small files).
async function wikiDay(proj, date, cache) {
  const f = P('data/wiki', `${proj}-${date}.json`);
  const cached = await readJSON(f, null);
  if (cached && cached.v === CV && cached.proj === proj && cached.date === date) {
    // saved days still get their pictures filled in (only names without a picture lookup are asked again)
    await classifyTitles(proj, cached.arts.map(a => a[0]), cache);
    return cached.arts;
  }
  const [y, m, d] = date.split('-');
  const j = await get(`https://wikimedia.org/api/rest_v1/metrics/pageviews/top/${proj}.wikipedia/all-access/${y}/${m}/${d}`, 4);
  const all = (j.items?.[0]?.articles || []).filter(a => isArticle(a.article)).map(a => [a.article, a.views]);
  if (!all.length) throw new Error('empty day');
  await classifyTitles(proj, all.map(a => a[0]), cache);
  const arts = all.filter(([t]) => WIKI_KINDS.includes(cache[`${proj}:${t}`]?.k));
  // cache the day only when every title was classified (a failed Wikidata batch is retried next run)
  if (all.every(([t]) => cache[`${proj}:${t}`]?.v === CV)) await writeJSON(f, { v: CV, proj, date, arts });
  await sleep(700);
  return arts;
}
function classify(ent) {
  const ids = p => (ent.claims?.[p] || []).map(c => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
  const p31 = ids('P31'), jobs = ids('P106');
  const has = (a, b) => a.some(x => b.includes(x));
  if (has(p31, CLASSES.blockP31) || has(jobs, CLASSES.blockJobs)) return 'x';
  if (has(p31, CLASSES.anime)) return 'anime';   // before films/series: an anime film is listed under anime
  if (has(p31, CLASSES.games)) return 'games';
  if (has(p31, CLASSES.movies)) return 'movies';
  if (has(p31, CLASSES.series)) return 'series';
  if (has(p31, CLASSES.clubs)) return 'clubs';
  // politicians with an acting credit (occupation 'politician', Q82955) are not listed as actors
  if (p31.includes('Q5')) { if (has(jobs, CLASSES.playerJobs)) return 'players'; if (has(jobs, CLASSES.actorJobs) && !jobs.includes('Q82955')) return 'actors'; }
  return '';
}
// Free-licence picture from Wikidata (P18 image, clubs fall back to P154 logo) as a small Wikimedia Commons thumbnail
function commonsThumb(ent, kind) {
  const c = ent.claims || {};
  // people: portrait (P18) · clubs: logo (P154) first, P18 is often the stadium · films/series: poster (P3383) only — their P18 is usually a premiere photo
  // anime/manga: poster or logo · games: logo only (P18 is often an event photo)
  const props = kind === 'clubs' ? ['P154', 'P18'] : (kind === 'movies' || kind === 'series') ? ['P3383'] : kind === 'anime' ? ['P3383', 'P154'] : kind === 'games' ? ['P154'] : ['P18'];
  const file = props.flatMap(p => c[p] || []).map(x => x.mainsnak?.datavalue?.value).find(v => typeof v === 'string');
  if (!file) return '';
  const name = file.replace(/ /g, '_'), h = createHash('md5').update(name).digest('hex');
  const ext = /\.(svg|tiff?|pdf|webm|ogv)$/i.test(name) ? '.png' : '';
  return `https://upload.wikimedia.org/wikipedia/commons/thumb/${h[0]}/${h.slice(0, 2)}/${encodeURIComponent(name)}/250px-${encodeURIComponent(name)}${ext}`;
}
function platforms(ent) {
  const ids = (ent.claims?.P400 || []).map(c => c.mainsnak?.datavalue?.value?.id).filter(Boolean);
  return Object.entries(PLATFORMS).filter(([, qs]) => ids.some(x => qs.includes(x))).map(([k]) => k);
}
let WD_SKIPPED = 0;
async function classifyTitles(proj, titles, cache) {
  // entries from older versions (no timestamp) are re-checked
  // entries in a section saved before the 'mul' (default) labels were read are asked again once
  const todo = titles.filter(t => { const c = cache[`${proj}:${t}`]; return c?.v !== CV || (c.k && !c.m); });
  for (let i = 0; i < todo.length; i += 50) {
    if (Date.now() > DEADLINE) { const e = new Error('time budget'); e.budget = true; throw e; }
    const batch = todo.slice(i, i + 50);
    let j;
    try {
      j = await get('https://www.wikidata.org/w/api.php', 2, { action: 'wbgetentities', format: 'json', sites: `${proj}wiki`, props: 'claims|labels|sitelinks', languages: 'en|ar|mul', sitefilter: `${proj}wiki`, titles: batch.map(t => t.replace(/_/g, ' ')).join('|') });
    } catch (e) { WD_SKIPPED++; console.log(`  wikidata batch skipped (${proj}): ${e.message}`); continue; }  // retried next run
    // Wikidata can answer HTTP 200 with an error body (rate limit, maxlag): never cache that as "not a film"
    if (j?.error || !j?.entities) { WD_SKIPPED++; console.log(`  wikidata batch skipped (${proj}): ${j?.error?.code || 'no entities'}`); await sleep(5000); continue; }
    const seen = new Set();
    for (const ent of Object.values(j.entities || {})) {
      const title = ent.sitelinks?.[`${proj}wiki`]?.title?.replace(/ /g, '_');
      if (!title) continue;
      seen.add(title);
      const k = classify(ent);
      const e = { v: CV, s: Date.now(), k, q: ent.id, en: ent.labels?.en?.value || ent.labels?.mul?.value || '', ar: ent.labels?.ar?.value || '', img: k ? commonsThumb(ent, k) : '', m: 1 };
      if (k === 'games') e.pl = platforms(ent);
      cache[`${proj}:${title}`] = e;
    }
    for (const t of batch) if (!seen.has(t)) cache[`${proj}:${t}`] = { v: CV, s: Date.now(), k: '' };
    await sleep(700);
  }
}
// Wikipedia runs on a time budget: yesterday for every language first, then older days.
// Whatever is not finished is picked up by the next run (days and classifications are cached),
// so a slow Wikipedia can never stop YouTube and songs from publishing.
let DEADLINE = Infinity;
async function wikipedia(now, cache, budgetMs) {
  const errors = [], lists = {};
  WD_SKIPPED = 0;
  DEADLINE = Date.now() + budgetMs;
  const projects = [...new Set(Object.values(WIKI))];
  const days = Object.fromEntries(projects.map(p => [p, []]));
  const fails = Object.fromEntries(projects.map(p => [p, 0]));
  let outOfTime = false;
  for (let i = 1; i <= 30 && !outOfTime; i++) {
    const date = ymd(now - i * DAY);
    for (const proj of projects) {
      if (Date.now() > DEADLINE) { outOfTime = true; break; }
      if (fails[proj] >= 4) continue;
      try { days[proj].push({ date, arts: await wikiDay(proj, date, cache) }); fails[proj] = 0; }
      catch (e) {
        if (e.budget) { outOfTime = true; break; }
        if (i === 1 || e.status === 404) continue; // not published by Wikimedia (yet)
        errors.push(`${proj} ${date}: ${e.message}`); fails[proj]++;
      }
    }
  }
  if (outOfTime) errors.push('wiki: time budget reached — the next run continues where this one stopped');
  for (const proj of projects) {
    const ds = days[proj];
    if (!ds.length) { errors.push(`${proj}: no days yet`); continue; }
    for (const d of ds) for (const [t] of d.arts) if (cache[`${proj}:${t}`]) cache[`${proj}:${t}`].s = now;
    // only days inside the real window count; a 7/30-day list needs most of its days
    const inWin = n => ds.filter(d => Date.parse(d.date) >= now - (n + 1) * DAY);
    const sum = list => { const m = new Map(); for (const d of list) for (const [t, v] of d.arts) m.set(t, (m.get(t) || 0) + v); return m; };
    const w7 = inWin(7), w30 = inWin(30);
    const per = { d: sum(ds.slice(0, 1)) };
    if (w7.length >= 5) per.w = sum(w7);
    if (w30.length >= 20) per.m = sum(w30);
    // fastest rising: only pages that were in the daily top 1,000 in both periods (otherwise their earlier views are unknown)
    const rise = {}, MIN = 1000, L = Date.parse(ds[0].date);
    if (ds[1] && L - Date.parse(ds[1].date) === DAY) {
      const before = new Map(ds[1].arts), m = new Map();
      for (const [t, v] of ds[0].arts) { const o = before.get(t); const g = Math.round((v - o) / o * 100); if (o >= MIN && g >= 1) m.set(t, { g, from: o, to: v }); }
      rise.d = m;
    }
    { const cur = ds.filter(d => Date.parse(d.date) > L - 7 * DAY), old = ds.filter(d => { const x = Date.parse(d.date); return x <= L - 7 * DAY && x > L - 14 * DAY; });
      if (cur.length >= 5 && old.length >= 5) {
        const avg = list => { const m = new Map(); for (const d of list) for (const [t, v] of d.arts) { const a = m.get(t) || { s: 0, n: 0 }; a.s += v; a.n++; m.set(t, a); } return m; };
        const a1 = avg(cur), a0 = avg(old), m = new Map();
        for (const [t, x] of a1) { const y = a0.get(t); if (!y || x.n < 5 || y.n < 5) continue; const from = y.s / y.n, to = x.s / x.n; const g = Math.round((to - from) / from * 100); if (from >= MIN && g >= 1) m.set(t, { g, from: Math.round(from), to: Math.round(to) }); }
        rise.w = m;
      } }
    lists[proj] = { latest: ds[0].date, per, rise, nd: ds.length };
  }
  if (WD_SKIPPED) errors.push(`wikidata: ${WD_SKIPPED} batch(es) not classified yet`);
  return { lists, errors };
}

// ---------- helpers ----------
const why = (en, ar) => ({ en, ar });
function movement(list, prevList) {
  const prev = new Map((prevList || []).map((x, i) => [x.id, i]));
  return list.map((x, i) => {
    if (!prevList) return { ...x, d: { c: '' } };
    if (!prev.has(x.id)) return { ...x, d: { c: 'new' } };
    const diff = prev.get(x.id) - i;
    return { ...x, d: diff > 0 ? { c: 'up', n: diff } : diff < 0 ? { c: 'down', n: -diff } : { c: '' } };
  });
}
function nearestSnap(snaps, ts, tolerance) {
  let best = null;
  for (const s of snaps) { const dt = Math.abs(s.ts - ts); if (dt <= tolerance && (!best || dt < Math.abs(best.ts - ts))) best = s; }
  return best;
}

export async function main({ now = Date.now(), ytKey = process.env.YT_API_KEY, forceWiki = false } = {}) {
  now = new Date(now).getTime();
  const stamp = iso(now).slice(0, 13).replace(/[-:T]/g, '');
  let prev = null;
  { const st = await readJSON(P('public/data/status.json'), null);
    if (st) { prev = { sources: st.sources, regions: {} };
      for (const r of ['world', ...REGIONS]) { const f = await readJSON(P('public/data/regions', `${r}.json`), null); if (f) prev.regions[r] = f.cats; } } }
  const ytMeta = await readJSON(P('data/yt-meta.json'), {});
  const apMeta = await readJSON(P('data/ap-meta.json'), {});
  const wikiCache = await readJSON(P('data/wiki-classes.json'), {});
  const sources = {};
  const regions = { world: {} }; for (const r of REGIONS) regions[r] = {};
  const prevList = (r, c, p) => prev?.regions?.[r]?.[c]?.[p];

  // ===== YouTube =====
  if (!ytKey) throw new Error('YT_API_KEY is missing');
  const yt = await youtube(ytKey);
  const ytOk = Object.keys(yt.out);
  sources.youtube = { at: iso(now), ok: ytOk.length, failed: yt.errors };
  for (const [r, list] of Object.entries(yt.out)) for (const v of list) ytMeta[v.id] = { t: v.t, b: v.b, img: v.img, pub: v.pub, last: now };
  // history snapshot
  const snap = { ts: now, views: {}, regions: {} };
  for (const [r, list] of Object.entries(yt.out)) { snap.regions[r] = list.map(v => v.id); for (const v of list) snap.views[v.id] = v.views; }
  if (ytOk.length) await writeJSON(P('data/history', `yt-${stamp}.json`), snap);
  const histFiles = (await fs.readdir(P('data/history')).catch(() => [])).filter(f => f.endsWith('.json')).sort();
  const snaps = [];
  for (const f of histFiles) { const s = await readJSON(P('data/history', f), null); if (!s) continue; if (now - s.ts > 35 * DAY) { await fs.unlink(P('data/history', f)); continue; } snaps.push(s); }
  const ytSnaps = snaps.filter(s => s.views && !s.songs);
  const countIn = id => ytOk.filter(r => yt.out[r].some(v => v.id === id)).length;
  const ytItem = (v, en, ar, extra = {}) => ({ id: v.id, t: v.t, b: v.b, img: v.img, url: `https://www.youtube.com/watch?v=${v.id}`, v: v.views, why: why(en, ar), ...extra });
  const N = ytOk.length;
  // d = YouTube's own chart right now
  for (const r of REGIONS) {
    if (!yt.out[r]) { if (prevList(r, 'youtube', 'd')) regions[r].youtube = prev.regions[r].youtube; continue; }
    regions[r].youtube = { d: movement(yt.out[r].map(v => { const n = countIn(v.id); return ytItem(v, `On YouTube's Most Popular chart in ${NAMES.en[r]}${n > 1 ? ` and ${n - 1} other ${n - 1 === 1 ? 'country' : 'countries'}` : ''}.`, `ضمن قائمة الأكثر شعبية في يوتيوب في ${NAMES.ar[r]}${n > 1 ? ` و${n - 1} ${n - 1 === 1 ? 'دولة أخرى' : 'دول أخرى'}` : ''}.`); }), prevList(r, 'youtube', 'd')) };
  }
  // world d = videos trending in the most countries
  const all = new Map();
  for (const r of ytOk) for (const v of yt.out[r]) { const a = all.get(v.id) || { v, n: 0, s: 0 }; a.n++; a.s += 11 - v.rank; all.set(v.id, a); }
  const worldD = [...all.values()].sort((a, b) => b.n - a.n || b.s - a.s || b.v.views - a.v.views).slice(0, 10)
    .map(a => ytItem(a.v, `On YouTube's Most Popular chart in ${a.n} of the ${N} countries we track.`, `ضمن قائمة الأكثر شعبية في يوتيوب في ${a.n} من ${N} دولة نتابعها.`, { n: a.n }));
  if (ytOk.length) regions.world.youtube = { d: movement(worldD, prevList('world', 'youtube', 'd')) };
  else if (prevList('world', 'youtube', 'd')) regions.world.youtube = prev.regions.world.youtube;
  // w / m = views gained while on the trending lists during the window
  const latestViews = id => { for (let i = ytSnaps.length - 1; i >= 0; i--) if (id in ytSnaps[i].views) return ytSnaps[i].views[id]; return null; };
  for (const [p, days] of [['w', 7], ['m', 30]]) {
    const start = now - days * DAY;
    const win = ytSnaps.filter(s => s.ts >= start);
    // only publish a 7/30-day list once we hold history covering most of that window
    if (win.length < 2 || !ytSnaps.length || now - ytSnaps[0].ts < days * DAY * 0.8) continue;
    for (const r of ['world', ...REGIONS]) {
      const ids = new Set(win.flatMap(s => r === 'world' ? Object.values(s.regions).flat() : (s.regions[r] || [])));
      const rows = [];
      for (const id of ids) {
        const meta = ytMeta[id]; if (!meta) continue;
        const last = latestViews(id); if (last == null) continue;
        const first = win.find(s => id in s.views);
        const pub = meta.pub ? Date.parse(meta.pub) : 0;
        const gain = pub >= start ? last : (first && first.ts < now ? last - first.views[id] : 0);
        if (gain > 0) rows.push({ id, t: meta.t, b: meta.b, img: meta.img, views: gain });
      }
      rows.sort((a, b) => b.views - a.views);
      const lbl = p === 'w' ? ['in the last 7 days', 'خلال آخر 7 أيام'] : ['in the last 30 days', 'خلال آخر 30 يوماً'];
      const list = rows.slice(0, 10).map(v => ytItem(v, `At least ${fmt(v.views, 'en')} views gained ${lbl[0]}.`, `ما لا يقل عن ${fmt(v.views, 'ar')} مشاهدة جديدة ${lbl[1]}.`));
      if (list.length) { regions[r].youtube = regions[r].youtube || {}; regions[r].youtube[p] = movement(list, prevList(r, 'youtube', p)); }
    }
  }
  // rising = fastest growth (views now vs 1 / 7 / 30 days ago) among videos trending now
  for (const [p, days] of Object.entries(PERIODS)) {
    const old = nearestSnap(ytSnaps, now - days * DAY, { 1: 4 * 36e5, 7: 12 * 36e5, 30: 2 * DAY }[days]);
    if (!old || old.ts >= now) continue;
    for (const r of ['world', ...REGIONS]) {
      const cur = r === 'world' ? [...all.values()].map(a => a.v) : (yt.out[r] || []);
      const rows = cur.filter(v => old.views[v.id] > 0 && v.views > old.views[v.id])
        .map(v => ({ ...v, g: Math.round((v.views - old.views[v.id]) / old.views[v.id] * 100), gain: v.views - old.views[v.id] }))
        .sort((a, b) => b.g - a.g).slice(0, 10);
      const gh = Math.round((now - old.ts) / 36e5), lbl = gh < 48 ? [`${gh} hours`, `${gh} ساعة`] : [`${Math.round(gh / 24)} days`, `${Math.round(gh / 24)} يوماً`];
      const list = rows.map(v => ({ ...ytItem(v, `Views up ${v.g}% in the last ${lbl[0]} (+${fmt(v.gain, 'en')}).`, `ارتفعت المشاهدات ${v.g}% خلال آخر ${lbl[1]} (+${fmt(v.gain, 'ar')}).`), v: v.gain, g: v.g, b: `YouTube · ${v.b}` }));
      if (list.length) { regions[r].rising = regions[r].rising || {}; regions[r].rising[p] = movement(list, prevList(r, 'rising', p)); }
    }
  }
  for (const [id, m] of Object.entries(ytMeta)) if (now - m.last > 40 * DAY) delete ytMeta[id];

  // ===== Apple Music =====
  const ap = await apple();
  const apOk = Object.keys(ap.out);
  sources.songs = { at: iso(now), ok: apOk.length, failed: ap.errors };
  for (const list of Object.values(ap.out)) for (const s of list) apMeta[s.id] = { t: s.t, b: s.b, img: s.img, url: s.url, last: now };
  if (apOk.length) await writeJSON(P('data/history', `ap-${stamp}.json`), { ts: now, songs: true, regions: Object.fromEntries(apOk.map(r => [r, ap.out[r].map(s => s.id)])) });
  const apSnaps = snaps.filter(s => s.songs);
  if (apOk.length && !apSnaps.some(s => s.ts === now)) apSnaps.push({ ts: now, songs: true, regions: Object.fromEntries(apOk.map(r => [r, ap.out[r].map(s => s.id)])) });
  const songItem = (s, en, ar, extra = {}) => ({ id: s.id, t: s.t, b: s.b, img: s.img, url: s.url, v: null, why: why(en, ar), ...extra });
  for (const r of REGIONS) {
    if (!ap.out[r]) { if (prevList(r, 'songs', 'd')) regions[r].songs = prev.regions[r].songs; continue; }
    regions[r].songs = { d: movement(ap.out[r].map(s => songItem(s, `#${s.rank} on Apple Music's most-played chart in ${NAMES.en[r]}.`, `رقم ${s.rank} في قائمة الأكثر تشغيلاً على Apple Music في ${NAMES.ar[r]}.`)), prevList(r, 'songs', 'd')) };
  }
  const apAll = new Map();
  for (const r of apOk) for (const s of ap.out[r]) { const a = apAll.get(s.id) || { s, n: 0, sc: 0 }; a.n++; a.sc += 11 - s.rank; apAll.set(s.id, a); }
  const NA = apOk.length;
  if (NA) regions.world.songs = { d: movement([...apAll.values()].sort((a, b) => b.n - a.n || b.sc - a.sc).slice(0, 10)
    .map(a => songItem(a.s, `In Apple Music's top 10 in ${a.n} of ${NA} countries.`, `ضمن أفضل 10 على Apple Music في ${a.n} من ${NA} دولة.`, { n: a.n })), prevList('world', 'songs', 'd')) };
  else if (prevList('world', 'songs', 'd')) regions.world.songs = prev.regions.world.songs;
  for (const [p, days] of [['w', 7], ['m', 30]]) {
    const win = apSnaps.filter(s => s.ts >= now - days * DAY);
    if (win.length < 2 || now - Math.min(...apSnaps.map(s => s.ts)) < days * DAY * 0.8) continue;
    for (const r of ['world', ...REGIONS]) {
      const pts = new Map(), dayset = new Map();
      for (const s of win) {
        const lists = r === 'world' ? Object.values(s.regions) : [s.regions[r] || []];
        for (const l of lists) l.forEach((id, i) => { pts.set(id, (pts.get(id) || 0) + 10 - i); const ds = dayset.get(id) || new Set(); ds.add(ymd(s.ts)); dayset.set(id, ds); });
      }
      const list = [...pts.entries()].filter(([id]) => apMeta[id]).sort((a, b) => b[1] - a[1]).slice(0, 10)
        .map(([id]) => { const m = apMeta[id], dd = dayset.get(id).size; return r === 'world'
          ? songItem({ id, ...m }, `In at least one country's top 10 on ${dd} of the last ${days} days.`, `ضمن أفضل 10 في دولة واحدة على الأقل في ${dd} من آخر ${days} يوماً.`)
          : songItem({ id, ...m }, `In the top 10 in ${NAMES.en[r]} on ${dd} of the last ${days} days.`, `ضمن أفضل 10 في ${NAMES.ar[r]} في ${dd} من آخر ${days} يوماً.`); });
      if (list.length) { regions[r].songs = regions[r].songs || {}; regions[r].songs[p] = movement(list, prevList(r, 'songs', p)); }
    }
  }
  for (const [id, m] of Object.entries(apMeta)) if (now - m.last > 40 * DAY) delete apMeta[id];

  // ===== Wikipedia (once a day is enough) =====
  const lastWiki = prev?.sources?.wiki?.at ? Date.parse(prev.sources.wiki.at) : 0;
  const wikiGaps = (prev?.sources?.wiki?.failed?.length || 0) > 0;
  const reportWait = await reportWaitingForWiki(now, P, readJSON);
  if (forceWiki || now - lastWiki > 20 * 36e5 || (wikiGaps && now - lastWiki > 1.5 * 36e5) || (reportWait && now - lastWiki > 3 * 36e5)) {
    const wk = await wikipedia(now, wikiCache, Number(process.env.TTT_WIKI_BUDGET_MIN || 30) * 60000);
    sources.wiki = { at: iso(now), ok: Object.keys(wk.lists).length, failed: wk.errors, latest: Object.fromEntries(Object.entries(wk.lists).map(([p, d]) => [p, d.latest])) };
    for (const r of ['world', ...REGIONS]) {
      const proj = WIKI[r], data = wk.lists[proj];
      const lbl = { d: [`on ${data?.latest}`, `يوم ${data?.latest}`], w: ['in the last 7 days', 'خلال آخر 7 أيام'], m: ['in the last 30 days', 'خلال آخر 30 يوماً'] };
      for (const c of WCATS) {
        if (!data) { if (prev?.regions?.[r]?.[c]) regions[r][c] = prev.regions[r][c]; continue; }
        regions[r][c] = {};
        const [kind, plat] = c.split('_');
        for (const p of ['d', 'w', 'm', 'ud', 'uw']) {
          // a 7/30-day list that can't be rebuilt yet (e.g. while days are re-collected) keeps the previous one, with its own time, for up to 3 days
          const carry = () => { const pb = prev?.regions?.[r]?.[c]; const pl = pb?.[p]; if (!pl?.length) return;
            const pat = pb.ats?.[p] || pb.at; if (pat && now - Date.parse(pat) < 3 * DAY) { regions[r][c][p] = pl; (regions[r][c].ats ||= {})[p] = pat; } };
          const ln = LANG_NAMES[proj];
          const base = x => ({ id: x.k.q || x.t, t: x.k.en || x.t.replace(/_/g, ' '), ta: x.k.ar || (proj === 'ar' ? x.t.replace(/_/g, ' ') : ''),
            ...(x.k.img ? { img: x.k.img } : {}), ...(x.k.pl?.length ? { pf: x.k.pl } : {}), b: `Wikipedia · ${ln[0]}`, ba: `ويكيبيديا · ${ln[1]}`, url: `https://${proj}.wikipedia.org/wiki/${encodeURIComponent(x.t)}` });
          if (p === 'ud' || p === 'uw') {   // fastest rising
            const src = data.rise?.[p[1]]; if (!src) { carry(); continue; }
            const rows = [...src.entries()].map(([t, r0]) => ({ t, ...r0, k: wikiCache[`${proj}:${t}`] })).filter(x => x.k?.k === kind && (!plat || x.k.pl?.includes(plat)))
              .sort((a, b) => b.g - a.g || b.to - a.to).slice(0, 10);
            const list = rows.map(x => ({ ...base(x), v: x.to, g: x.g, why: p === 'ud'
              ? why(`Page views up ${x.g}% on ${data.latest} vs the day before (${fmt(x.from, 'en')} → ${fmt(x.to, 'en')}), ${ln[0]} Wikipedia.`, `ارتفعت زيارات صفحته ${x.g}% يوم ${data.latest} مقارنة باليوم السابق (${fmt(x.from, 'ar')} ← ${fmt(x.to, 'ar')})، ويكيبيديا ${ln[1]}.`)
              : why(`Average daily page views up ${x.g}% in the last 7 days vs the 7 days before (${fmt(x.from, 'en')} → ${fmt(x.to, 'en')} a day), ${ln[0]} Wikipedia.`, `ارتفع متوسط الزيارات اليومية ${x.g}% خلال آخر 7 أيام مقارنة بالأيام السبعة قبلها (${fmt(x.from, 'ar')} ← ${fmt(x.to, 'ar')} يومياً)، ويكيبيديا ${ln[1]}.`) }));
            if (list.length) regions[r][c][p] = movement(list, prevList(r, c, p)); else carry();
            continue;
          }
          if (!data.per[p]) { carry(); continue; }
          const rows = [...data.per[p].entries()].map(([t, v]) => ({ t, v, k: wikiCache[`${proj}:${t}`] })).filter(x => x.k?.k === kind && (!plat || x.k.pl?.includes(plat)))
            .sort((a, b) => b.v - a.v).slice(0, 10);
          const list = rows.map(x => ({ ...base(x), v: x.v,
            why: p === 'd' ? why(`${fmt(x.v, 'en')} views of its ${ln[0]} Wikipedia page ${lbl.d[0]}.`, `${fmt(x.v, 'ar')} زيارة لصفحته على ويكيبيديا ${ln[1]} ${lbl.d[1]}.`) : why(`At least ${fmt(x.v, 'en')} views of its ${ln[0]} Wikipedia page ${lbl[p][0]}.`, `ما لا يقل عن ${fmt(x.v, 'ar')} زيارة لصفحته على ويكيبيديا ${ln[1]} ${lbl[p][1]}.`) }));
          if (list.length) regions[r][c][p] = movement(list, prevList(r, c, p)); else carry();
        }
      }
    }
    for (const [k, v] of Object.entries(wikiCache)) if (now - (v.s || 0) > 40 * DAY) delete wikiCache[k];
    // prune wiki day cache older than 35 days
    for (const f of await fs.readdir(P('data/wiki')).catch(() => [])) { const d = f.slice(-15, -5); if (Date.parse(d) < now - 35 * DAY) await fs.unlink(P('data/wiki', f)); }
  } else {
    sources.wiki = prev.sources.wiki;
    for (const r of ['world', ...REGIONS]) for (const c of WCATS) if (prev?.regions?.[r]?.[c]) regions[r][c] = prev.regions[r][c];
  }

  // every section carries its own time; old fallbacks are dropped instead of shown as new
  const MAXAGE = { youtube: DAY, rising: DAY, songs: DAY, ...Object.fromEntries(WCATS.map(c => [c, 3 * DAY])) };
  const stale = [];
  for (const [r, cats] of Object.entries(regions)) for (const [c, blk] of Object.entries(cats)) {
    if (!blk) { delete cats[c]; continue; }
    if (!blk.at) blk.at = iso(now);
    const age = now - Date.parse(blk.at);
    if (age > (MAXAGE[c] || DAY)) { delete cats[c]; continue; }
    for (const [p, pat] of Object.entries(blk.ats || {})) if (now - Date.parse(pat) > (MAXAGE[c] || DAY)) { delete blk[p]; delete blk.ats[p]; }
    if (blk.ats && !Object.keys(blk.ats).length) delete blk.ats;
    if (age > 6 * 36e5 && !WCATS.includes(c)) stale.push(`${r}/${c}`);
  }
  const down = Object.entries(sources).filter(([, s]) => s && s.ok === 0).map(([k]) => k);
  if (down.length) await fs.writeFile(process.env.TTT_ALERT || '/tmp/ttt-alert', `Source(s) fully down this run: ${down.join(', ')}. Their previous data is kept (with its old time) for up to 24h.\n`).catch(() => {});
  const next = { v: 1, updated: iso(now), sources, regions };
  const report = audit(next, prev);
  console.log(`Auditor: ${report.ok ? 'APPROVED' : 'REJECTED'} · ${report.checked} items checked · ${report.removed} removed · ${report.warnings.length} warnings`);
  for (const w of report.warnings) console.log('  warning:', w);
  for (const e of report.problems) console.log('  PROBLEM:', e);
  if (!report.ok) { const err = new Error('Auditor rejected this update — the site keeps the last approved data.'); err.report = report; throw err; }
  next.audit = { at: iso(now), checked: report.checked, removed: report.removed, warnings: report.warnings.length };
  // the site loads one small file per region
  for (const [r, cats] of Object.entries(next.regions)) await writeJSON(P('public/data/regions', `${r}.json`), { updated: next.updated, region: r, cats });
  await writeJSON(P('public/data/status.json'), { updated: next.updated, sources: next.sources, audit: next.audit, stale, down });
  await writeJSON(P('data/yt-meta.json'), ytMeta);
  await writeJSON(P('data/ap-meta.json'), apMeta);
  await writeJSON(P('data/wiki-classes.json'), wikiCache);
  // weekly / monthly reports (saved once, never changed); a failure here must not block the rankings
  try { await updateReports({ now, P, readJSON, writeJSON, snaps: [...ytSnaps, ...apSnaps], ytMeta, apMeta, wikiCache, cv: CV }); }
  catch (e) { console.log('  REPORTS FAILED:', e.message); await fs.appendFile(process.env.TTT_ALERT || '/tmp/ttt-alert', `Weekly/monthly report could not be saved: ${e.message}\n`).catch(() => {}); }
  // history for the item pages (a failure here must not block the rankings either)
  const listed = new Set(); for (const cats of Object.values(next.regions)) for (const blk of Object.values(cats)) for (const [p, l] of Object.entries(blk)) if (Array.isArray(l)) for (const x of l) listed.add(x.id);
  try { const ir = await updateItems({ now, P, readJSON, writeJSON, fs, snaps: [...ytSnaps, ...apSnaps], ytMeta, apMeta, wikiCache, cv: CV, listed }); console.log(`Item pages: ${ir.items} items, ${ir.written} shard(s) updated`); }
  catch (e) { console.log('  ITEMS FAILED:', e.message); await fs.appendFile(process.env.TTT_ALERT || '/tmp/ttt-alert', `Item history could not be updated: ${e.message}\n`).catch(() => {}); }
  return { next, report };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main({ forceWiki: process.argv.includes('--wiki') || process.env.GITHUB_EVENT_NAME === 'workflow_dispatch' }).catch(e => { console.error(e.message); process.exit(1); });
}
