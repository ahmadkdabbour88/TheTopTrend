// The Top Trend — reports employee.
// Every week (days 1–7, 8–14, 15–21, 22–28) and every month, the top 3 of each section are
// computed for exactly that window and saved for good: a saved period is never recomputed or changed.
// Files: public/data/reports/index.json and public/data/reports/YYYY-MM/<region>.json
import fs from 'node:fs/promises';
import path from 'node:path';
import { REGIONS, WIKI, LANG_NAMES, WCATS, REPORTS_START } from './config.mjs';
import { checkItem } from './audit.mjs';

const DAY = 864e5;
const H = 36e5;
const iso = d => new Date(d).toISOString();
const ymd = d => iso(d).slice(0, 10);

// The five report periods of a month (UTC dates). `end` is exclusive (midnight after the last day).
export function periodsOf(month) {
  const [y, m] = month.split('-').map(Number);
  const last = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const mk = (key, d0, d1) => ({ key, from: Date.UTC(y, m - 1, d0), end: Date.UTC(y, m - 1, d1 + 1), days: d1 - d0 + 1 });
  return [mk('w1', 1, 7), mk('w2', 8, 14), mk('w3', 15, 21), mk('w4', 22, 28), mk('m', 1, last)];
}
function monthsUpTo(now) {
  const out = []; let [y, m] = REPORTS_START.split('-').map(Number);
  const cur = ymd(now).slice(0, 7);
  for (;;) { const k = `${y}-${String(m).padStart(2, '0')}`; if (k > cur) break; out.push(k); m++; if (m > 12) { m = 1; y++; } }
  return out;
}
const nearest = (snaps, ts, tol) => { let b = null; for (const s of snaps) { const dt = Math.abs(s.ts - ts); if (dt <= tol && (!b || dt < Math.abs(b.ts - ts))) b = s; } return b; };

// true while a finished period is waiting for its last Wikipedia days (the main run then refreshes Wikipedia sooner)
export async function reportWaitingForWiki(now, P, readJSON) {
  const index = await readJSON(P('public/data/reports/index.json'), { months: {} });
  return monthsUpTo(now).some(month => periodsOf(month).some(per => !index.months[month]?.[per.key] && now >= per.end + 2 * H && now < per.end + 2 * DAY));
}

export async function updateReports({ now, P, readJSON, writeJSON, snaps, ytMeta, apMeta, wikiCache, cv, log = console.log }) {
  const idxFile = P('public/data/reports/index.json');
  const index = await readJSON(idxFile, { months: {} });
  const ytSnaps = snaps.filter(s => s.views && !s.songs).sort((a, b) => a.ts - b.ts);
  const apSnaps = snaps.filter(s => s.songs).sort((a, b) => a.ts - b.ts);
  const projs = [...new Set(Object.values(WIKI))];
  const done = [];

  for (const month of monthsUpTo(now)) {
    for (const per of periodsOf(month)) {
      if (index.months[month]?.[per.key]) continue;              // frozen: never touched again
      if (now < per.end + 2 * H) continue;                        // period not over yet
      // YouTube / songs need a snapshot taken after the period ended (or 12h of waiting)
      const after = ytSnaps.some(s => s.ts >= per.end);
      if (!after && now < per.end + 12 * H) continue;
      // Wikipedia: every day of the period must be collected (or wait at most 2 days)
      const days = Array.from({ length: per.days }, (_, i) => ymd(per.from + i * DAY));
      const wikiDays = {};
      for (const proj of projs) {
        wikiDays[proj] = [];
        for (const d of days) { const f = await readJSON(P('data/wiki', `${proj}-${d}.json`), null); if (f && f.v === cv) wikiDays[proj].push(f); }
      }
      const wikiFull = projs.every(p => wikiDays[p].length === per.days);
      if (!wikiFull && now < per.end + 2 * DAY) continue;

      const regionsOut = {};
      for (const r of ['world', ...REGIONS]) regionsOut[r] = {};
      const put = (r, c, list) => {
        const keep = [];
        for (const it of list) { if (keep.length === 3) break; const drop = checkItem(it, c, { needWhy: false }); delete it._imgRemoved; if (!drop && !keep.some(x => x.id === it.id)) keep.push(it); }
        if (keep.length) regionsOut[r][c] = keep;
      };

      // --- YouTube: views gained while on the Most Popular lists during the period
      const win = ytSnaps.filter(s => s.ts >= per.from && s.ts <= per.end);
      if (win.length >= 2) for (const r of ['world', ...REGIONS]) {
        const lists = s => r === 'world' ? Object.values(s.regions).flat() : (s.regions[r] || []);
        const ids = new Set(win.flatMap(lists));
        const rows = [];
        for (const id of ids) {
          const m = ytMeta[id]; if (!m) continue;
          const seen = win.filter(s => id in s.views); if (!seen.length) continue;
          const last = seen[seen.length - 1].views[id], first = seen[0].views[id];
          const pub = m.pub ? Date.parse(m.pub) : 0;
          const gain = pub >= per.from ? last : last - first;
          if (gain > 0) rows.push({ id, t: m.t, b: m.b, img: m.img, url: `https://www.youtube.com/watch?v=${id}`, v: gain });
        }
        rows.sort((a, b) => b.v - a.v);
        put(r, 'youtube', rows);
      }
      // --- Rising: biggest growth between the start and the end of the period
      const s0 = nearest(ytSnaps, per.from, 12 * H), s1 = nearest(ytSnaps, per.end, 12 * H);
      if (s0 && s1 && s1.ts > s0.ts) for (const r of ['world', ...REGIONS]) {
        const ids = [...new Set(r === 'world' ? Object.values(s1.regions).flat() : (s1.regions[r] || []))];
        const rows = ids.filter(id => s0.views[id] > 0 && s1.views[id] > s0.views[id] && ytMeta[id]).map(id => {
          const m = ytMeta[id], gain = s1.views[id] - s0.views[id];
          return { id, t: m.t, b: `YouTube · ${m.b}`, img: m.img, url: `https://www.youtube.com/watch?v=${id}`, v: gain, g: Math.round(gain / s0.views[id] * 100) };
        }).sort((a, b) => b.g - a.g);
        put(r, 'rising', rows);
      }
      // --- Songs: points for every day in the Apple Music top 10 during the period
      const aw = apSnaps.filter(s => s.ts >= per.from && s.ts < per.end);
      if (aw.length >= 2) for (const r of ['world', ...REGIONS]) {
        const pts = new Map(), dayset = new Map();
        for (const s of aw) for (const l of (r === 'world' ? Object.values(s.regions) : [s.regions[r] || []]))
          l.forEach((id, i) => { pts.set(id, (pts.get(id) || 0) + 10 - i); const ds = dayset.get(id) || new Set(); ds.add(ymd(s.ts)); dayset.set(id, ds); });
        const rows = [...pts.entries()].filter(([id]) => apMeta[id]).sort((a, b) => b[1] - a[1])
          .map(([id]) => { const m = apMeta[id]; return { id, t: m.t, b: m.b, img: m.img, url: m.url, dd: dayset.get(id).size }; });
        put(r, 'songs', rows);
      }
      // --- Wikipedia sections: page views summed over exactly the days of the period
      for (const r of ['world', ...REGIONS]) {
        const proj = WIKI[r], ln = LANG_NAMES[proj];
        if (!wikiDays[proj].length) continue;
        const sum = new Map();
        for (const d of wikiDays[proj]) for (const [t, v] of d.arts) sum.set(t, (sum.get(t) || 0) + v);
        for (const c of WCATS) {
          const [kind, plat] = c.split('_');
          const rows = [...sum.entries()].map(([t, v]) => ({ t, v, k: wikiCache[`${proj}:${t}`] }))
            .filter(x => x.k?.k === kind && (!plat || x.k.pl?.includes(plat))).sort((a, b) => b.v - a.v).slice(0, 6)
            .map(x => ({ id: x.k.q || x.t, t: x.k.en || x.t.replace(/_/g, ' '), ta: x.k.ar || (proj === 'ar' ? x.t.replace(/_/g, ' ') : ''),
              ...(x.k.img ? { img: x.k.img } : {}), ...(x.k.pl?.length ? { pf: x.k.pl } : {}),
              b: `Wikipedia · ${ln[0]}`, ba: `ويكيبيديا · ${ln[1]}`, url: `https://${proj}.wikipedia.org/wiki/${encodeURIComponent(x.t)}`, v: x.v }));
          put(r, c, rows);
        }
      }

      const meta = { from: ymd(per.from), to: ymd(per.end - DAY), at: iso(now), ...(wikiFull ? {} : { wikiDays: Object.fromEntries(projs.map(p => [p, wikiDays[p].length])) }) };
      for (const r of Object.keys(regionsOut)) {
        const f = P('public/data/reports', month, `${r}.json`);
        const cur = await readJSON(f, { month, periods: {} });
        if (cur.periods[per.key]) continue;                          // never overwrite a saved period
        cur.periods[per.key] = { ...meta, cats: regionsOut[r] };
        await writeJSON(f, cur);
      }
      (index.months[month] ||= {})[per.key] = meta;
      done.push(`${month} ${per.key}`);
    }
  }
  if (done.length) { index.updated = iso(now); await writeJSON(idxFile, index); log(`Reports saved: ${done.join(', ')}`); }
  return done;
}
