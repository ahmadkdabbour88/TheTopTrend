// The Top Trend — item pages: /i/<type>/<id>/<slug>[?lang=ar]
// One page per video, song, film, show, anime, game, actor, player or club that reached a Top 10.
// Reads the item's history from /data/items/<shard>.json (written by scripts/items.mjs) and renders it server-side.
const INDEXABLE = false;   // flip to true at the official launch (together with robots.txt)
const SITE = 'https://thetoptrend.com';
const DAY = 864e5;

function shardOf(id) { let h = 0x811c9dc5; for (const ch of String(id)) { h ^= ch.codePointAt(0); h = Math.imul(h, 0x01000193) >>> 0; } return (h & 255).toString(16).padStart(2, '0'); }
function slug(s) { return [...String(s || '').normalize('NFKD').replace(/[̀-ͯ]/g, '').normalize('NFC').toLowerCase().replace(/[^\p{L}\p{N}\p{M}]+/gu, '-').replace(/^-+|-+$/g, '')].slice(0, 60).join('').replace(/-+$/, '') || 'item'; }
const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

const REG = {
  en: { world: 'Worldwide', us: 'United States', in: 'India', br: 'Brazil', id: 'Indonesia', mx: 'Mexico', tr: 'Türkiye', jp: 'Japan', gb: 'United Kingdom', de: 'Germany', fr: 'France', sa: 'Saudi Arabia', ae: 'UAE', eg: 'Egypt', jo: 'Jordan', iq: 'Iraq', ma: 'Morocco', kw: 'Kuwait', qa: 'Qatar', dz: 'Algeria', lb: 'Lebanon' },
  ar: { world: 'العالم', us: 'أمريكا', in: 'الهند', br: 'البرازيل', id: 'إندونيسيا', mx: 'المكسيك', tr: 'تركيا', jp: 'اليابان', gb: 'بريطانيا', de: 'ألمانيا', fr: 'فرنسا', sa: 'السعودية', ae: 'الإمارات', eg: 'مصر', jo: 'الأردن', iq: 'العراق', ma: 'المغرب', kw: 'الكويت', qa: 'قطر', dz: 'الجزائر', lb: 'لبنان' }
};
// Wikipedia editions and the countries they stand for on the site
const WIKI = {
  en: { en: 'English Wikipedia', ar: 'ويكيبيديا الإنجليزية', r: ['world', 'us', 'gb', 'in'] }, ar: { en: 'Arabic Wikipedia', ar: 'ويكيبيديا العربية', r: ['sa', 'ae', 'eg', 'jo', 'iq', 'ma', 'kw', 'qa', 'dz', 'lb'] },
  es: { en: 'Spanish Wikipedia', ar: 'ويكيبيديا الإسبانية', r: ['mx'] }, pt: { en: 'Portuguese Wikipedia', ar: 'ويكيبيديا البرتغالية', r: ['br'] }, ja: { en: 'Japanese Wikipedia', ar: 'ويكيبيديا اليابانية', r: ['jp'] },
  de: { en: 'German Wikipedia', ar: 'ويكيبيديا الألمانية', r: ['de'] }, fr: { en: 'French Wikipedia', ar: 'ويكيبيديا الفرنسية', r: ['fr'] }, tr: { en: 'Turkish Wikipedia', ar: 'ويكيبيديا التركية', r: ['tr'] }, id: { en: 'Indonesian Wikipedia', ar: 'ويكيبيديا الإندونيسية', r: ['id'] }
};
const T = {
  en: { dir: 'ltr', other: 'عربي', back: '← Today\'s Top 10', type: { video: 'YouTube video', song: 'Song', movie: 'Movie', series: 'TV series', anime: 'Anime & manga', game: 'Video game', actor: 'Actor', player: 'Footballer', club: 'Football club' },
    sec: { video: 'youtube', song: 'songs', movie: 'movies', series: 'series', anime: 'anime', game: 'games', actor: 'actors', player: 'players', club: 'clubs' },
    now: 'Rank now', best: 'Best rank', days: 'Days in a Top 10', top1: 'Days at #1', first: 'First in a Top 10', where: 'Where it ranks', whereS: 'Its latest daily rank in each Top 10 it appears in.',
    hist: 'Rank over time', histS: 'Daily rank in the Top 10 (1 = top). Gaps = outside the Top 10 that day.', views: 'Daily views', viewsYT: 'Total YouTube views', viewsW: e => `Daily page views on ${e}`,
    open: { video: 'Watch on YouTube', song: 'Listen on Apple Music', wiki: 'Read on Wikipedia' }, place: 'Place', rank: 'Rank', on: 'on', notTop: '—', none: 'Not in a Top 10 right now.',
    src: { video: 'Source: YouTube\'s official Most Popular chart (YouTube Data API), recorded several times a day.', song: 'Source: Apple Music\'s public most-played chart in each country.', wiki: 'Source: Wikipedia page views (Wikimedia) and Wikidata. Page views show how many people look something up — not ticket sales or audience size.' },
    how: 'How we rank', updated: 'Updated', nf: 'This page doesn\'t exist (yet).', nfS: 'Only items that reached one of our Top 10 lists get a page.', home: 'Go to the Top 10', fmtDay: { day: 'numeric', month: 'short', year: 'numeric' }, xs: 'countries', pf: { pc: 'PC', ps: 'PlayStation', mob: 'Mobile', xbox: 'Xbox', switch: 'Switch' } },
  ar: { dir: 'rtl', other: 'English', back: '→ أفضل 10 اليوم', type: { video: 'فيديو يوتيوب', song: 'أغنية', movie: 'فيلم', series: 'مسلسل', anime: 'أنمي ومانغا', game: 'لعبة', actor: 'ممثل', player: 'لاعب كرة قدم', club: 'نادي كرة قدم' },
    sec: null, now: 'المركز الآن', best: 'أفضل مركز', days: 'أيام في أفضل 10', top1: 'أيام بالمركز الأول', first: 'أول دخول لأفضل 10', where: 'ترتيبه حسب الدولة', whereS: 'آخر مركز يومي له في كل قائمة أفضل 10 يظهر فيها.',
    hist: 'الترتيب عبر الأيام', histS: 'المركز اليومي في أفضل 10 (1 = الأعلى). الفراغ = خارج أفضل 10 في ذلك اليوم.', views: 'المشاهدات اليومية', viewsYT: 'إجمالي مشاهدات يوتيوب', viewsW: e => `الزيارات اليومية على ${e}`,
    open: { video: 'شاهد على يوتيوب', song: 'استمع على Apple Music', wiki: 'اقرأ على ويكيبيديا' }, place: 'المكان', rank: 'المركز', on: 'على', notTop: '—', none: 'ليس ضمن أفضل 10 حالياً.',
    src: { video: 'المصدر: قائمة "الأكثر شعبية" الرسمية في يوتيوب (YouTube Data API)، تُسجَّل عدة مرات يومياً.', song: 'المصدر: قائمة الأكثر تشغيلاً العامة من Apple Music في كل دولة.', wiki: 'المصدر: زيارات صفحات ويكيبيديا (Wikimedia) وبيانات Wikidata. الزيارات تقيس عدد من يبحثون عن الشيء، لا مبيعات التذاكر أو حجم الجمهور.' },
    how: 'كيف نحسب الترتيب', updated: 'آخر تحديث', nf: 'هذه الصفحة غير موجودة (بعد).', nfS: 'تُنشأ صفحة فقط للعناصر التي دخلت إحدى قوائم أفضل 10.', home: 'اذهب إلى أفضل 10', fmtDay: { day: 'numeric', month: 'long', year: 'numeric' }, xs: 'دول', pf: { pc: 'كمبيوتر', ps: 'بلايستيشن', mob: 'موبايل', xbox: 'إكس بوكس', switch: 'سويتش' } }
};
T.ar.sec = T.en.sec;
const LD = { video: 'VideoObject', song: 'MusicRecording', movie: 'Movie', series: 'TVSeries', anime: 'CreativeWork', game: 'VideoGame', actor: 'Person', player: 'Person', club: 'SportsTeam' };

const CSS = `:root{color-scheme:light dark;--bg:light-dark(#faf6ec,#120e1a);--bg2:light-dark(#f1ead8,#1b1626);--card:light-dark(#fff,#221c30);--ink:light-dark(#1d1726,#f6f0e2);--mute:light-dark(#6b6177,#a99fb8);--line:light-dark(#e6dcc6,#352c47);--gold:light-dark(#b8860b,#f2c14e);--gold2:light-dark(#8a6200,#ffd978);--up:light-dark(#1f8a4c,#5fd38d)}
*{box-sizing:border-box}body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Inter,system-ui,sans-serif}html[lang=ar] body{font-family:Tajawal,Inter,system-ui,sans-serif}
a{color:var(--gold2)}.wrap{max-width:1100px;margin:0 auto;padding:0 max(5vw,16px)}
header{border-bottom:1px solid var(--line);background:color-mix(in srgb,var(--bg) 92%,transparent)}header .wrap{display:flex;align-items:center;gap:12px;padding-block:12px}
.logo{display:flex;align-items:center;gap:10px;text-decoration:none;color:var(--ink);margin-inline-end:auto}.logo b{font:400 28px/1 'Bebas Neue',sans-serif;letter-spacing:.5px}.logo b span{color:var(--gold)}
.pill{min-height:40px;display:inline-flex;align-items:center;padding:0 14px;border-radius:999px;border:1px solid var(--line);background:var(--card);text-decoration:none;color:var(--ink);font-weight:600;white-space:nowrap}
.beta{background:var(--gold);color:#1a1300;text-align:center;font-weight:600;font-size:14px;padding:8px 14px}
.hero{display:grid;grid-template-columns:180px minmax(0,1fr);gap:24px;align-items:center;padding:32px 0 8px}
.pic{position:relative;width:180px;height:180px;border-radius:24px;background:linear-gradient(135deg,#d6416b,#7a3b1e);display:grid;place-items:center;color:#fff;font:400 64px 'Bebas Neue',sans-serif;overflow:hidden}
.pic img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover;display:block}
.kind{color:var(--gold2);font-weight:700;margin:0}h1{font-size:clamp(30px,5vw,52px);line-height:1.1;margin:6px 0}.by{color:var(--mute);margin:0}
.tags{display:flex;flex-wrap:wrap;gap:6px;margin-top:10px}.tags span{border:1px solid var(--line);border-radius:999px;padding:2px 10px;font-size:13px;background:var(--card)}
.stats{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:12px;margin:24px 0}
.stats div{background:var(--card);border:1px solid var(--line);border-radius:18px;padding:14px}.stats b{display:block;font:400 40px/1 'Bebas Neue',sans-serif;color:var(--gold)}.stats span{color:var(--mute);font-size:14px}.stats small{display:block;color:var(--mute);font-size:12px;margin-top:4px}
section.card{background:var(--card);border:1px solid var(--line);border-radius:22px;padding:20px;margin:16px 0}section.card h2{margin:0 0 4px;font-size:22px}.sub{color:var(--mute);margin:0 0 14px;font-size:14px}
table{width:100%;border-collapse:collapse}td,th{padding:9px 6px;border-bottom:1px solid var(--line);text-align:start}th{color:var(--mute);font-weight:600;font-size:13px}td.r{font:400 26px/1 'Bebas Neue',sans-serif;color:var(--gold);width:70px}td small{display:block;color:var(--mute);font-size:12px}
svg.ch{width:100%;height:auto;display:block;direction:ltr}.logo svg{width:30px;height:30px;flex:none}.legend{display:flex;flex-wrap:wrap;gap:12px;font-size:13px;color:var(--mute);margin-top:8px}.legend i{display:inline-block;width:12px;height:12px;border-radius:3px;margin-inline-end:6px;vertical-align:-1px}
.acts{display:flex;flex-wrap:wrap;gap:10px;margin:20px 0}.btn{min-height:44px;display:inline-flex;align-items:center;padding:0 18px;border-radius:999px;background:var(--gold);color:#1a1300;font-weight:700;text-decoration:none}.btn.alt{background:var(--card);color:var(--ink);border:1px solid var(--line)}
.note{color:var(--mute);font-size:13px}footer{border-top:1px solid var(--line);margin-top:30px;padding:20px 0;color:var(--mute);font-size:13px}
@media(max-width:640px){.hero{grid-template-columns:110px minmax(0,1fr);gap:16px}.pic{width:110px;height:110px;font-size:40px;border-radius:18px}.logo b{font-size:24px}}`;

const COLORS = ['#e0a92b', '#5fa8d3', '#d36a8a', '#6fc48b'];

function nfmt(n, lang) { return new Intl.NumberFormat(lang === 'ar' ? 'ar' : 'en', { notation: 'compact', maximumFractionDigits: 1 }).format(n); }
function dfmt(day, lang, o) { return new Intl.DateTimeFormat(lang === 'ar' ? 'ar' : 'en', { timeZone: 'UTC', ...o }).format(new Date(day * DAY)); }

function rankChart(series, d0, d1, lang) {
  const W = 760, H = 220, L = 34, R = 10, Tp = 12, B = 28, n = Math.max(1, d1 - d0);
  const x = d => L + (d - d0) / n * (W - L - R), y = r => Tp + (r - 1) / 9 * (H - Tp - B);
  let g = '';
  for (const r of [1, 5, 10]) g += `<line x1="${L}" x2="${W - R}" y1="${y(r)}" y2="${y(r)}" stroke="currentColor" stroke-opacity=".15"/><text x="${L - 8}" y="${y(r) + 4}" text-anchor="end" font-size="15" fill="currentColor" opacity=".6">${r}</text>`;
  g += `<text x="${L}" y="${H - 6}" font-size="15" fill="currentColor" opacity=".6">${esc(dfmt(d0, lang, { day: 'numeric', month: 'short' }))}</text><text x="${W - R}" y="${H - 6}" font-size="15" text-anchor="end" fill="currentColor" opacity=".6">${esc(dfmt(d1, lang, { day: 'numeric', month: 'short' }))}</text>`;
  series.forEach((s, i) => {
    let path = '', prev = null;
    for (const [d, r] of s.pts) { path += `${prev != null && d === prev + 1 ? 'L' : 'M'}${x(d).toFixed(1)},${y(r).toFixed(1)}`; prev = d; }
    g += `<path d="${path}" fill="none" stroke="${COLORS[i]}" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;
    for (const [d, r] of s.pts) g += `<circle cx="${x(d).toFixed(1)}" cy="${y(r).toFixed(1)}" r="3" fill="${COLORS[i]}"><title>${esc(dfmt(d, lang, { day: 'numeric', month: 'short' }))}: #${r}</title></circle>`;
  });
  return `<svg viewBox="0 0 ${W} ${H}" class="ch" role="img" aria-label="rank chart" style="color:inherit">${g}</svg>`;
}
function valueChart(pts, lang, cumulative) {
  const W = 760, H = 200, L = 52, R = 10, Tp = 12, B = 28;
  const d0 = pts[0][0], d1 = pts[pts.length - 1][0], n = Math.max(1, d1 - d0);
  const vs = pts.map(p => p[1]), lo = cumulative ? Math.min(...vs) : 0, hi = Math.max(...vs), span = Math.max(1, hi - lo);
  const x = d => L + (d - d0) / n * (W - L - R), y = v => Tp + (1 - (v - lo) / span) * (H - Tp - B);
  let g = `<line x1="${L}" x2="${W - R}" y1="${y(hi)}" y2="${y(hi)}" stroke="currentColor" stroke-opacity=".15"/><line x1="${L}" x2="${W - R}" y1="${y(lo)}" y2="${y(lo)}" stroke="currentColor" stroke-opacity=".15"/>`;
  g += `<text x="${L - 8}" y="${y(hi) + 4}" text-anchor="end" font-size="15" fill="currentColor" opacity=".6">${esc(nfmt(hi, lang))}</text><text x="${L - 8}" y="${y(lo) + 4}" text-anchor="end" font-size="15" fill="currentColor" opacity=".6">${esc(nfmt(lo, lang))}</text>`;
  g += `<text x="${L}" y="${H - 6}" font-size="15" fill="currentColor" opacity=".6">${esc(dfmt(d0, lang, { day: 'numeric', month: 'short' }))}</text><text x="${W - R}" y="${H - 6}" font-size="15" text-anchor="end" fill="currentColor" opacity=".6">${esc(dfmt(d1, lang, { day: 'numeric', month: 'short' }))}</text>`;
  if (cumulative || pts.length < 2) {
    let path = ''; pts.forEach(([d, v], i) => { path += `${i ? 'L' : 'M'}${x(d).toFixed(1)},${y(v).toFixed(1)}`; });
    g += `<path d="${path}" fill="none" stroke="${COLORS[0]}" stroke-width="2.5"/>`;
    for (const [d, v] of pts) g += `<circle cx="${x(d).toFixed(1)}" cy="${y(v).toFixed(1)}" r="3" fill="${COLORS[0]}"><title>${esc(dfmt(d, lang, { day: 'numeric', month: 'short' }))}: ${esc(nfmt(v, lang))}</title></circle>`;
  } else {
    const bw = Math.max(3, (W - L - R) / (n + 1) * 0.7);
    for (const [d, v] of pts) g += `<rect x="${(x(d) - bw / 2).toFixed(1)}" y="${y(v).toFixed(1)}" width="${bw.toFixed(1)}" height="${(y(lo) - y(v)).toFixed(1)}" rx="2" fill="${COLORS[0]}"><title>${esc(dfmt(d, lang, { day: 'numeric', month: 'short' }))}: ${esc(nfmt(v, lang))}</title></rect>`;
  }
  return `<svg viewBox="0 0 ${W} ${H}" class="ch" role="img" aria-label="views chart" style="color:inherit">${g}</svg>`;
}

function page({ lang, title, desc, canonical, alt, body, jsonld, status = 200 }) {
  const L = T[lang];
  const html = `<!DOCTYPE html><html lang="${lang}" dir="${L.dir}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="${INDEXABLE && status === 200 ? 'index, follow' : 'noindex, nofollow'}"><title>${esc(title)}</title><meta name="description" content="${esc(desc)}">
${canonical ? `<link rel="canonical" href="${esc(canonical)}"><link rel="alternate" hreflang="en" href="${esc(alt.en)}"><link rel="alternate" hreflang="ar" href="${esc(alt.ar)}"><link rel="alternate" hreflang="x-default" href="${esc(alt.en)}">` : ''}
<meta property="og:title" content="${esc(title)}"><meta property="og:description" content="${esc(desc)}"><meta property="og:site_name" content="The Top Trend">${canonical ? `<meta property="og:url" content="${esc(canonical)}">` : ''}
<link rel="icon" href="/favicon.svg" type="image/svg+xml"><link rel="preconnect" href="https://fonts.googleapis.com"><link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Bebas+Neue&family=Inter:wght@400;500;600;700&family=Tajawal:wght@400;500;700;800&display=swap" rel="stylesheet">
<style>${CSS}</style>${jsonld ? `<script type="application/ld+json">${JSON.stringify(jsonld).replace(/</g, '\\u003c')}</script>` : ''}</head><body>
${Date.now() < Date.UTC(2026, 11, 31, 21) ? `<div class="beta">${lang === 'ar' ? '🚧 الموقع ما زال قيد الإنشاء — الافتتاح الرسمي في 1 كانون الثاني (يناير) 2027.' : '🚧 This site is still under construction — official launch on January 1, 2027.'}</div>` : ''}
<header><div class="wrap"><a class="logo" href="/"><svg width="30" height="30" viewBox="0 0 40 40" aria-hidden="true"><path d="M5 30 L8 12 L15 20 L20 8 L25 20 L32 12 L35 30 Z" fill="var(--gold)"/><rect x="5" y="31" width="30" height="5" rx="1.5" fill="var(--gold2)"/></svg><b>The <span>Top</span> Trend</b></a>
${alt ? `<a class="pill" href="${esc(lang === 'ar' ? alt.en : alt.ar)}" hreflang="${lang === 'ar' ? 'en' : 'ar'}">${L.other}</a>` : ''}</div></header>
<main class="wrap">${body}</main>
<footer><div class="wrap">© ${new Date().getUTCFullYear()} TheTopTrend.com · <a href="/#method">${esc(L.how)}</a> · <a href="/#privacy">${lang === 'ar' ? 'سياسة الخصوصية' : 'Privacy policy'}</a></div></footer></body></html>`;
  return new Response(html, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'public, max-age=900',
    'x-content-type-options': 'nosniff', 'referrer-policy': 'strict-origin-when-cross-origin', 'x-frame-options': 'SAMEORIGIN',
    'content-security-policy': "default-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src https://fonts.gstatic.com; img-src 'self' data: https://i.ytimg.com https://*.mzstatic.com https://upload.wikimedia.org; script-src 'none'; base-uri 'self'; form-action 'self'" } });
}

function notFound(lang) {
  const L = T[lang];
  return page({ lang, title: `${L.nf} — The Top Trend`, desc: L.nfS, status: 404,
    body: `<div style="padding:60px 0"><h1>${esc(L.nf)}</h1><p class="by">${esc(L.nfS)}</p><div class="acts"><a class="btn" href="/">${esc(L.home)}</a></div></div>` });
}

export async function onRequestGet({ request, env, params }) {
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang') === 'ar' ? 'ar' : 'en';
  const parts = [].concat(params.path || []);
  const [type, rawId] = parts;
  if (!type || !rawId) return notFound(lang);
  const id = decodeURIComponent(rawId);
  if (!/^[A-Za-z0-9_-]{1,40}$/.test(id)) return notFound(lang);
  let shard;
  try { const r = await env.ASSETS.fetch(new URL(`/data/items/${shardOf(id)}.json`, url.origin)); if (!r.ok) return notFound(lang); shard = await r.json(); } catch { return notFound(lang); }
  const it = shard?.items?.[id];
  if (!it || !it.t) return notFound(lang);
  // one address per item: wrong type or slug → permanent redirect
  const path = `/i/${it.c}/${encodeURIComponent(it.id)}/${encodeURIComponent(slug(it.t))}`;
  if (url.pathname !== path) return Response.redirect(`${url.origin}${path}${lang === 'ar' ? '?lang=ar' : ''}`, 301);

  const L = T[lang], ar = lang === 'ar';
  const name = ar && it.ta ? it.ta : it.t;
  const isWiki = !['video', 'song'].includes(it.c);
  const keyName = k => isWiki ? (WIKI[k]?.[lang] || k) : (REG[lang][k] || k);
  const keySub = k => isWiki ? (WIKI[k]?.r || []).map(r => REG[lang][r]).join(ar ? '، ' : ', ') : '';
  const keys = Object.keys(it.r || {});
  const all = keys.flatMap(k => it.r[k].map(([d, r]) => ({ k, d, r })));
  const lastDay = all.length ? Math.max(...all.map(x => x.d)) : it.l;
  const latest = keys.map(k => { const l = it.r[k]; const e = l[l.length - 1]; return { k, d: e[0], r: e[1] }; }).filter(x => x.d >= lastDay - 1).sort((a, b) => a.r - b.r);
  const best = all.reduce((b, x) => (!b || x.r < b.r || (x.r === b.r && x.d > b.d) ? x : b), null);
  const dayset = new Set(all.map(x => x.d)), d1set = new Set(all.filter(x => x.r === 1).map(x => x.d));
  const prefer = it.c === 'video' || it.c === 'song' ? ['world'] : ['en'];
  const order = [...keys].sort((a, b) => (prefer.includes(b) - prefer.includes(a)) || it.r[b].length - it.r[a].length).slice(0, 3);
  const d1 = lastDay ?? Math.floor(Date.now() / DAY), d0 = Math.min(d1 - 6, ...order.map(k => it.r[k][0][0]).filter(d => d >= d1 - 89));
  const series = order.map(k => ({ k, pts: it.r[k].filter(([d]) => d >= d0) }));

  const ini = esc([...name].length ? name.split(/\s+/).slice(0, 2).map(w => [...w][0] || '').join('') : '');
  const pic = `<div class="pic"><span aria-hidden="true">${ini}</span>${it.img ? `<img src="${esc(it.img)}" alt="" referrerpolicy="no-referrer">` : ''}</div>`;
  const src = it.c === 'video' ? { u: it.u, l: L.open.video } : it.c === 'song' ? { u: it.u, l: L.open.song } : (() => { const p = it.w?.[ar ? 'ar' : 'en'] ? (ar ? 'ar' : 'en') : Object.keys(it.w || {})[0]; return p ? { u: `https://${p}.wikipedia.org/wiki/${encodeURIComponent(it.w[p])}`, l: L.open.wiki } : null; })();
  const sec = L.sec[it.c];
  const vkey = it.c === 'video' ? 'yt' : Object.keys(it.vv || {}).sort((a, b) => (b === (ar ? 'ar' : 'en')) - (a === (ar ? 'ar' : 'en')) || it.vv[b].length - it.vv[a].length)[0];
  const vpts = vkey && it.vv?.[vkey]?.length ? it.vv[vkey].filter(([d]) => d >= d1 - 89) : null;

  let body = `<div class="hero">${pic}<div><p class="kind">${esc(L.type[it.c])}</p><h1>${esc(name)}</h1>${it.b ? `<p class="by"><bdi>${esc(it.b)}</bdi></p>` : ''}
   ${it.pf?.length ? `<div class="tags">${it.pf.map(p => `<span>${esc(L.pf[p] || p)}</span>`).join('')}</div>` : ''}</div></div>
  <div class="stats">
   <div><b>${latest[0] ? '#' + latest[0].r : '—'}</b><span>${esc(L.now)}</span>${latest[0] ? `<small>${esc(keyName(latest[0].k))}</small>` : `<small>${esc(L.none)}</small>`}</div>
   <div><b>${best ? '#' + best.r : '—'}</b><span>${esc(L.best)}</span>${best ? `<small>${esc(keyName(best.k))} · ${esc(dfmt(best.d, lang, { day: 'numeric', month: 'short' }))}</small>` : ''}</div>
   <div><b>${dayset.size}</b><span>${esc(L.days)}</span></div>
   <div><b>${d1set.size}</b><span>${esc(L.top1)}</span></div>
   <div><b style="font-size:26px;line-height:1.3">${it.f != null ? esc(dfmt(it.f, lang, L.fmtDay)) : '—'}</b><span>${esc(L.first)}</span></div>
  </div>`;
  body += `<section class="card"><h2>${esc(L.where)}</h2><p class="sub">${esc(L.whereS)}</p>${latest.length ? `<table><thead><tr><th>${esc(L.rank)}</th><th>${esc(L.place)}</th></tr></thead><tbody>${latest.map(x => `<tr><td class="r">#${x.r}</td><td>${esc(keyName(x.k))}${keySub(x.k) ? `<small>${esc(keySub(x.k))}</small>` : ''}</td></tr>`).join('')}</tbody></table>` : `<p>${esc(L.none)}</p>`}</section>`;
  if (series.some(s => s.pts.length)) body += `<section class="card"><h2>${esc(L.hist)}</h2><p class="sub">${esc(L.histS)}</p>${rankChart(series, d0, d1, lang)}<div class="legend">${series.map((s, i) => `<span><i style="background:${COLORS[i]}"></i>${esc(keyName(s.k))}</span>`).join('')}</div></section>`;
  if (vpts && vpts.length) body += `<section class="card"><h2>${esc(it.c === 'video' ? L.viewsYT : L.views)}</h2><p class="sub">${esc(it.c === 'video' ? '' : L.viewsW(keyName(vkey)))}</p>${valueChart(vpts, lang, it.c === 'video')}</section>`;
  body += `<div class="acts">${src?.u ? `<a class="btn" href="${esc(src.u)}" target="_blank" rel="noopener">${esc(src.l)} ↗</a>` : ''}<a class="btn alt" href="/#${sec}">${esc(L.back)}</a></div>
  <p class="note">${esc(L.src[isWiki ? 'wiki' : it.c])} ${esc(L.updated)}: ${esc(dfmt(d1, lang, L.fmtDay))}.</p>`;

  const canonical = `${SITE}${path}${ar ? '?lang=ar' : ''}`;
  const bestTxt = best ? (ar ? `أفضل مركز: ${best.r} (${keyName(best.k)})` : `best rank #${best.r} (${keyName(best.k)})`) : '';
  const desc = ar ? `${name} — ${L.type[it.c]} على The Top Trend: ترتيبه اليومي في أفضل 10 حسب الدولة، ${bestTxt}، ${dayset.size} يوماً في أفضل 10.`
    : `${name} — ${L.type[it.c]} on The Top Trend: daily Top 10 rank by country, ${bestTxt}, ${dayset.size} days in a Top 10.`;
  const sameAs = [src?.u].filter(Boolean);
  const jsonld = { '@context': 'https://schema.org', '@type': LD[it.c] || 'Thing', name: it.t, url: `${SITE}${path}`, ...(it.img ? { image: it.img } : {}), ...(sameAs.length ? { sameAs } : {}) };
  return page({ lang, title: `${name} — ${L.type[it.c]} · ${ar ? 'الترتيب والإحصائيات' : 'rankings & stats'} | The Top Trend`, desc, canonical, alt: { en: `${SITE}${path}`, ar: `${SITE}${path}?lang=ar` }, body, jsonld });
}
