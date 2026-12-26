// Aviora v2.8.0 — VyseTV catalog plugin (scraper-list format).
// TMDB removed completely (boss order 2026-12-26). Total catalog / release
// info now comes from MovieLink BD (movielink.one) homepage + category
// listing pages — title, listing date and category text ONLY.
// No href, poster, play or download link is extracted or returned;
// getStreams stays []. Metas carry no external id.
// Exactly 5 rows (boss order 2026-12-26): Indian Movies, Indian Series,
// Bangla, Hollywood Movies, Hollywood Series. No separate OTT row:
// Indian OTT releases are combined into the Indian rows and foreign OTT
// releases into the Hollywood rows, and Bangladeshi OTT into the Bangla
// row (homepage + web-series listing, language-filtered). Listing date = date it appeared on the
// site, not the official release date; description says "listed".
var BASE = 'https://movielink.one';
// catalogId -> { label, paths (category listing paths), type filter }
var INDIAN_LANGS = ['Hindi','Tamil','Telugu','Malayalam','Kannada','Marathi','Punjabi'];
// paths entries: [path, requireLangMatch] — shared pages (homepage,
// web-series/OTT listing) require a language tag so Indian OTT lands in
// Indian rows and foreign (English) OTT in Hollywood rows, never mixed.
var INDIAN_PATHS = [
  ['/hindi-movies-series/', false], ['/tamil-kollywood/', false],
  ['/telugu-tollywood/', false], ['/malayalam-movies-hd/', false],
  ['/kannada-hd/', false],
  ['/web-series-hd/', true], ['/', true]
];
var HOLLYWOOD_PATHS = [
  ['/english-hollywood/', false],
  ['/dual-audio-movies-series/', true],
  ['/web-series-hd/', true], ['/', true]
];
// MovieLink categories (checked 2026-12-26): ANIMATION, HINDI, HINDI DUB,
// ENGLISH, BANGLA, BANGLA DUB, DUAL AUDIO, TAMIL, TELUGU, MALAYALAM,
// KANNADA, KOREAN, MCU, HORROR, WEB SERIES. No OTT category: OTT releases
// land on homepage + WEB SERIES. Language tags are audio languages
// (dubs included), so shared pages are split by rule: English present =
// foreign OTT -> Hollywood; Bengali first = Bangladeshi OTT -> Bangla;
// Indian language without English = Indian OTT -> Indian rows.
// HINDI DUB / BANGLA DUB (foreign dubbed) are not used.
function sharedOk(rule, langs) {
  var has = function (w) { return langs.some(function (l) { return l.indexOf(w) >= 0; }); };
  var first = langs[0] || '';
  if (rule === 'hollywood') return has('English');
  if (rule === 'bangla') return /Bangla|Bengali/.test(first);
  if (rule === 'indian') {
    return !has('English') && !/Bangla|Bengali/.test(first) &&
      INDIAN_LANGS.some(function (w) { return has(w); });
  }
  return false;
}
var CATALOGS = {
  'indian-movies':    { label: 'Indian Movie',    paths: INDIAN_PATHS,    type: 'movie',  langs: INDIAN_LANGS, rule: 'indian' },
  'indian-series':    { label: 'Indian Series',   paths: INDIAN_PATHS,    type: 'series', langs: INDIAN_LANGS, rule: 'indian' },
  'bangla':           { label: 'Bangla',          paths: [['/bangla-movies-series/', false], ['/web-series-hd/', true], ['/', true]], type: null, langs: ['Bangla', 'Bengali'], rule: 'bangla' },
  'hollywood-movies': { label: 'Hollywood Movie', paths: HOLLYWOOD_PATHS, type: 'movie',  langs: ['English'], rule: 'hollywood' },
  'hollywood-series': { label: 'Hollywood Series',paths: HOLLYWOOD_PATHS, type: 'series', langs: ['English'], rule: 'hollywood' }
};
// Back-compat ids from v2.6 rows -> same info source, no TMDB.
var ALIASES = {
  'latest-releases': 'indian-movies',
  'ott-theatre': 'indian-movies',
  'airing-now': 'indian-movies',
  'hindi-dubbed': 'indian-movies',
  'indian-release-info': 'indian-movies',
  'bangla-release-info': 'bangla'
};
function stripTags(html) {
  return html
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, '\n')
    .replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&#038;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'");
}
function listingAgeDays(text) {
  text = text.trim().toLowerCase();
  if (text === 'just now') return 0;
  if (text === 'yesterday') return 1;
  var m = text.match(/^(\d+)h ago$/); if (m) return parseInt(m[1], 10) / 24;
  m = text.match(/^(\d+)d ago$/); if (m) return parseInt(m[1], 10);
  var d = new Date(text);
  if (!isNaN(d.getTime())) return Math.max(0, (Date.now() - d.getTime()) / 86400000);
  return null;
}
// Parse title + listing-date lines from a listing page's visible text.
function parseListing(html) {
  var lines = stripTags(html).split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
  var out = [], seen = {};
  for (var i = 0; i < lines.length; i++) {
    var line = lines[i];
    if (line.length > 140) continue;
    var ym = line.match(/^(.*?)\s*\((\d{4})\)\s*(.*)$/);
    var sm = !ym && line.match(/^(.*?)\s*\(Season\s*(\d+)\)\s*(.*)$/i);
    if (!ym && !sm) continue;
    // date text sits within the next few lines after the title
    var age = null, dateText = '';
    for (var j = i + 1; j <= Math.min(i + 4, lines.length - 1); j++) {
      var a = listingAgeDays(lines[j]);
      if (a !== null) { age = a; dateText = lines[j]; break; }
      if (/\(\d{4}\)|\(Season\s*\d+\)/i.test(lines[j])) break;
    }
    if (age === null) continue;
    var name = (ym ? ym[1] : sm[1]).replace(/\s+/g, ' ').trim();
    var year = ym ? ym[2] : '';
    var rest = (ym ? ym[3] : sm[3]) || '';
    var langM = rest.match(/\[([^\]]+)\]/g) || [];
    var langs = langM.map(function (x) { return x.replace(/[\[\]]/g, ''); })
      .filter(function (x) { return !/episode|complete/i.test(x); });
    var seasonM = (line).match(/Season\s*\d+/i);
    var chapterM = rest.match(/Chapter\s*\d+/i);
    var isSeries = !!(seasonM || chapterM || /all episodes/i.test(rest));
    var key = (name + '|' + year + '|' + (seasonM ? seasonM[0] : '') + '|' + (chapterM ? chapterM[0] : '')).toLowerCase();
    if (!name || seen[key]) continue;
    seen[key] = 1;
    var listed = new Date(Date.now() - age * 86400000);
    out.push({
      name: name, year: year, age: age, dateText: dateText, langs: langs,
      season: seasonM ? seasonM[0].replace(/\s+/, ' ') : '',
      chapter: chapterM ? chapterM[0] : '',
      type: isSeries ? 'series' : 'movie',
      listedDate: listed.toISOString().slice(0, 10)
    });
  }
  return out;
}
// Current/recent-year titles first, then listing recency; old archive
// re-listings sink below fresh releases.
function sortItems(items) {
  var thisYear = new Date().getFullYear();
  function grp(it) {
    var recent = it.age <= 21;
    var y = parseInt(it.year, 10);
    var fresh = !it.year || y >= thisYear - 1;
    return recent && fresh ? 0 : (y === thisYear ? 1 : (recent ? 2 : 3));
  }
  return items.sort(function (a, b) { return grp(a) - grp(b) || a.age - b.age; });
}
function pageUrl(path, page) {
  if (page <= 1) return BASE + path;
  return BASE + path + 'page/' + page + '/';
}
async function fetchListing(path, page) {
  try {
    var r = await fetch(pageUrl(path, page), { headers: { Accept: 'text/html' } });
    if (!r.ok) return [];
    return parseListing(await r.text());
  } catch (e) { return []; }
}
function toMeta(it, label) {
  var bits = [label];
  if (it.season) bits.push(it.season);
  if (it.chapter) bits.push(it.chapter);
  if (it.langs.length) bits.push(it.langs.join(' & '));
  bits.push('listed ' + it.listedDate);
  return {
    id: 'info:' + (it.name + '-' + it.year + '-' + it.season + '-' + it.chapter)
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    type: it.type,
    name: it.name + (it.season ? ' ' + it.season : '') + (it.chapter ? ' ' + it.chapter : ''),
    description: 'Release info only (no play link): ' + bits.join(' · '),
    releaseInfo: it.year || undefined,
    released: it.listedDate + 'T00:00:00.000Z'
  };
}
async function catalogItems(catalogId, page, pagesToFetch) {
  var cat = CATALOGS[catalogId];
  var reqs = [], reqMeta = [];
  cat.paths.forEach(function (entry) {
    for (var i = 0; i < pagesToFetch; i++) {
      reqs.push(fetchListing(entry[0], page + i));
      reqMeta.push(entry[1]);
    }
  });
  var lists = await Promise.all(reqs);
  var seen = {}, items = [];
  lists.forEach(function (list, li) {
    var requireLang = reqMeta[li];
    list.forEach(function (it) {
      if (cat.type && it.type !== cat.type) return;
      // Foreign dubbed titles (site mixes some into BANGLA) belong to
      // none of the 5 cards.
      if (it.langs.some(function (l) { return /dubbed/i.test(l); })) return;
      if (requireLang) {
        if (!sharedOk(cat.rule, it.langs)) return;
      } else if (cat.langs && it.langs.length) {
        var langOk = it.langs.some(function (l) {
          return cat.langs.some(function (w) { return l.indexOf(w) >= 0; });
        });
        if (!langOk) return;
      }
      var k = (it.name + '|' + it.year + '|' + it.season + '|' + it.chapter).toLowerCase();
      if (!seen[k]) { seen[k] = 1; items.push(it); }
    });
  });
  return sortItems(items);
}
async function getCatalog(args) {
  args = args || {};
  var catalogId = args.catalogId || args.id || '';
  if (ALIASES[catalogId]) catalogId = ALIASES[catalogId];
  if (!CATALOGS[catalogId]) catalogId = 'indian-movies';
  var extra = args.extra || {};
  var search = args.search || extra.search;
  var page = parseInt(args.pageToken, 10) || Math.floor((args.skip || extra.skip || 0) / 20) + 1;
  if (search) {
    // Search within the first listing pages of this category (info only).
    var found = await catalogItems(catalogId, 1, 1);
    var q = String(search).toLowerCase();
    return { metas: found.filter(function (it) { return it.name.toLowerCase().indexOf(q) >= 0; })
      .slice(0, 30).map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }) };
  }
  // Site pagination is JS-only (server returns page 1 for /page/N/),
  // so each row is the current listing page (~28 titles); no next token.
  var items = await catalogItems(catalogId, 1, 1);
  return { metas: items.slice(0, 30).map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }) };
}
async function getStreams() { return []; }
module.exports = { getCatalog: getCatalog, getStreams: getStreams };
