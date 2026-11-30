// Shared settings for The Top Trend data team.
export const REGIONS = ['us','in','br','id','mx','tr','jp','gb','de','fr','sa','ae','eg','jo','iq','ma','kw','qa','dz','lb'];
export const ARAB = new Set(['sa','ae','eg','jo','iq','ma','kw','qa','dz','lb']);
// Which Wikipedia language edition stands for each region (movies, series, actors, players, clubs).
export const WIKI = { world:'en', us:'en', gb:'en', in:'en', mx:'es', br:'pt', jp:'ja', de:'de', fr:'fr', tr:'tr', id:'id',
  sa:'ar', ae:'ar', eg:'ar', jo:'ar', iq:'ar', ma:'ar', kw:'ar', qa:'ar', dz:'ar', lb:'ar' };
export const NAMES = {
  en:{world:'the world',us:'the United States',in:'India',br:'Brazil',id:'Indonesia',mx:'Mexico',tr:'Türkiye',jp:'Japan',gb:'the United Kingdom',de:'Germany',fr:'France',sa:'Saudi Arabia',ae:'the UAE',eg:'Egypt',jo:'Jordan',iq:'Iraq',ma:'Morocco',kw:'Kuwait',qa:'Qatar',dz:'Algeria',lb:'Lebanon'},
  ar:{world:'العالم',us:'أمريكا',in:'الهند',br:'البرازيل',id:'إندونيسيا',mx:'المكسيك',tr:'تركيا',jp:'اليابان',gb:'بريطانيا',de:'ألمانيا',fr:'فرنسا',sa:'السعودية',ae:'الإمارات',eg:'مصر',jo:'الأردن',iq:'العراق',ma:'المغرب',kw:'الكويت',qa:'قطر',dz:'الجزائر',lb:'لبنان'}};
export const LANG_NAMES = { en:['English','الإنجليزية'], ar:['Arabic','العربية'], es:['Spanish','الإسبانية'], pt:['Portuguese','البرتغالية'], ja:['Japanese','اليابانية'], de:['German','الألمانية'], fr:['French','الفرنسية'], tr:['Turkish','التركية'], id:['Indonesian','الإندونيسية'] };
export const PERIODS = { d:1, w:7, m:30 };
export const UA = 'TheTopTrendBot/1.0 (https://thetoptrend.com; contact@thetoptrend.com)';
// Wikidata classes used to sort Wikipedia articles into sections.
export const CLASSES = {
  movies: ['Q11424','Q202866','Q24869','Q229390','Q24862','Q506240','Q17517379'],
  series: ['Q5398426','Q526877','Q1259759','Q581714','Q3464665','Q117467246','Q15416'],
  // anime TV series, anime TV season, anime film, OVA, ONA, anime, manga series, manga
  anime:  ['Q63952888','Q100269041','Q20650540','Q220898','Q1047299','Q1107','Q21198342','Q8274'],
  // video game, video game series
  games:  ['Q7889','Q7058673'],
  clubs:  ['Q476028','Q6979593'],
  actorJobs: ['Q33999','Q10800557','Q10798782','Q2405480','Q2259451'],
  playerJobs: ['Q937857'],
  blockP31: ['Q185529'], blockJobs: ['Q488111']
};
// Game platforms (Wikidata P400) grouped the way the site shows them.
export const PLATFORMS = {
  pc:     ['Q1406','Q14116','Q388','Q16338'],              // Windows, macOS, Linux, personal computer
  ps:     ['Q63184502','Q5014725','Q10683','Q188808'],     // PlayStation 5, 4, 3, Vita
  mob:    ['Q94','Q48493','Q64350339'],                    // Android, iOS, iPadOS
  xbox:   ['Q98973368','Q13361286'],                       // Xbox Series X|S, Xbox One
  switch: ['Q19610114','Q122761124']                       // Nintendo Switch, Switch 2
};
// Sections built from Wikipedia page views (games_* = the games list filtered by platform).
export const WIKI_KINDS = ['movies','series','anime','games','actors','players','clubs'];
export const WCATS = ['movies','series','anime','games','games_pc','games_ps','games_mob','actors','players','clubs'];
// Weekly and monthly reports start with the week of 1 December 2026.
export const REPORTS_START = '2026-12';
// Words that keep an item off the site (the auditor removes it and logs a warning).
export const BLOCKLIST = ['porn','xxx','nsfw','onlyfans','sex tape','nude','إباحي','سكس'];
export const ALLOWED_HOSTS = { url:['www.youtube.com','music.apple.com','wikipedia.org'], img:['i.ytimg.com','mzstatic.com','upload.wikimedia.org'] };
