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
  series: ['Q5398426','Q526877','Q1259759','Q581714','Q63952888','Q3464665','Q117467246','Q15416'],
  clubs:  ['Q476028','Q6979593'],
  actorJobs: ['Q33999','Q10800557','Q10798782','Q2405480','Q2259451'],
  playerJobs: ['Q937857'],
  blockP31: ['Q185529'], blockJobs: ['Q488111']
};
// Words that keep an item off the site (the auditor removes it and logs a warning).
export const BLOCKLIST = ['porn','xxx','nsfw','onlyfans','sex tape','nude','إباحي','سكس'];
export const ALLOWED_HOSTS = { url:['www.youtube.com','music.apple.com','wikipedia.org'], img:['i.ytimg.com','mzstatic.com','upload.wikimedia.org'] };
