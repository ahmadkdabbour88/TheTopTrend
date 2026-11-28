// The Top Trend — the manager (auditor).
// Checks every list before anything is published. Fixable issues are removed and logged;
// serious issues reject the whole update so the site keeps the last approved data.
import { BLOCKLIST, ALLOWED_HOSTS } from './config.mjs';
const BLOCK = BLOCKLIST.map(w => /^[a-z ]+$/.test(w) ? new RegExp(`\\b${w}\\b`, 'i') : new RegExp(w));

const clean = s => String(s ?? '').replace(/<[^>]*>/g, '').replace(/[\u0000-\u001f\u007f​-‏‪-‮]/g, '').replace(/\s+/g, ' ').trim().slice(0, 160);
const hostOk = (u, list) => { try { const h = new URL(u).hostname; return new URL(u).protocol === 'https:' && list.some(a => h === a || h.endsWith('.' + a)); } catch { return false; } };
const ranked = { youtube: { w: 'v', m: 'v' }, rising: { d: 'g', w: 'g', m: 'g' }, movies: 'v', series: 'v', actors: 'v', players: 'v', clubs: 'v' };

export function audit(next, prev) {
  const problems = [], warnings = [];
  let checked = 0, removed = 0, lists = 0;
  if (!next?.regions?.world) problems.push('No worldwide data.');
  for (const [r, cats] of Object.entries(next.regions || {})) {
    for (const [c, pers] of Object.entries(cats || {})) {
      for (const [p, list] of Object.entries(pers || {})) {
        if (p === 'at') continue;
        if (!Array.isArray(list)) { problems.push(`${r}/${c}/${p} is not a list`); continue; }
        const where = `${r}/${c}/${p}`;
        const ids = new Set(), keep = [];
        for (const it of list) {
          checked++;
          it.t = clean(it.t); it.b = clean(it.b); if (it.ta) it.ta = clean(it.ta); if (it.ba) it.ba = clean(it.ba);
          if (it.why) { it.why.en = clean(it.why.en); it.why.ar = clean(it.why.ar); }
          const text = `${it.t} ${it.ta || ''} ${it.b}`.toLowerCase();
          let drop = '';
          if (!it.id || ids.has(it.id)) drop = 'duplicate or missing id';
          else if (!it.t) drop = 'empty title';
          else if (BLOCK.some(re => re.test(text))) drop = 'blocked word';
          else if (!it.why?.en || !it.why?.ar) drop = 'missing explanation';
          else if (c === 'rising' && it.g > 100000) drop = 'growth figure looks wrong';
          else if (!hostOk(it.url, ALLOWED_HOSTS.url)) drop = 'link not from an approved source';
          else if (it.v != null && !(Number.isFinite(it.v) && it.v >= 0)) drop = 'invalid number';
          else if (it.g != null && !(Number.isFinite(it.g) && it.g >= 0)) drop = 'invalid growth';
          if (it.img && !hostOk(it.img, ALLOWED_HOSTS.img)) { delete it.img; warnings.push(`${where}: image from unapproved host removed (${it.id})`); }
          if (drop) { removed++; warnings.push(`${where}: removed "${it.t || it.id}" — ${drop}`); continue; }
          ids.add(it.id); keep.push(it);
        }
        if (keep.length > 10) keep.length = 10;
        // order check: lists ranked by a number must be in descending order
        const key = typeof ranked[c] === 'string' ? ranked[c] : ranked[c]?.[p];
        if (key) for (let i = 1; i < keep.length; i++) if ((keep[i][key] ?? 0) > (keep[i - 1][key] ?? 0)) { problems.push(`${where}: not in descending order at #${i + 1}`); break; }
        // sanity: YouTube totals never go down between runs
        if (c === 'youtube' && p === 'd' && prev?.regions?.[r]?.youtube?.d) {
          const old = new Map(prev.regions[r].youtube.d.map(x => [x.id, x.v]));
          for (const it of keep) if (old.has(it.id) && it.v < old.get(it.id) * 0.98) warnings.push(`${where}: views for "${it.t}" dropped since last run`);
        }
        pers[p] = keep;
        if (keep.length) lists++;
      }
    }
  }
  // coverage: never replace good data with a much emptier update
  const count = d => { let n = 0; for (const cats of Object.values(d?.regions || {})) for (const pers of Object.values(cats || {})) for (const l of Object.values(pers || {})) if (Array.isArray(l) && l.length) n++; return n; };
  const before = count(prev);
  if (before && lists < before * 0.5) problems.push(`Only ${lists} lists now vs ${before} before — sources look broken.`);
  if (!lists) problems.push('Nothing to publish.');
  const srcs = Object.values(next.sources || {});
  if (srcs.length && srcs.every(s => s && s.ok === 0)) problems.push('Every source failed — nothing new to publish.');
  for (const [s, info] of Object.entries(next.sources || {})) if (info && info.ok === 0) warnings.push(`${s}: every request failed — its previous data is kept with its old time (max 24h).`);
  for (const [s, info] of Object.entries(next.sources || {})) if (info?.failed?.length) warnings.push(`${s}: ${info.failed.length} request(s) failed — previous data kept where needed`);
  return { ok: problems.length === 0, problems, warnings, checked, removed, lists };
}
