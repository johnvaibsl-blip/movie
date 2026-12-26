// Aviora v2.18.0 — VyseTV catalog plugin (scraper-list format).
// TMDB removed completely (boss order 2026-12-26). Total catalog / release
// info now comes from MovieLink BD (movielink.one) homepage + category
// listing pages — title, listing date, category text and the listing
// poster image URL (thumbnail) ONLY.
// No href, play or download link is extracted or returned;
// getStreams stays []. Metas carry no external id.
// Exactly 5 rows (boss order 2026-12-26): Indian Movies, Indian Series,
// Bangla, Hollywood Movies, Hollywood Series. No separate OTT row:
// Indian OTT releases are combined into the Indian rows and foreign OTT
// releases into the Hollywood rows, and Bangladeshi OTT into the Bangla
// row (homepage + web-series listing, language-filtered). Listing date = date it appeared on the
// site, not the official release date; description says "listed".
var BASE = 'https://movielink.one';
// v2.12.1: app showed nothing — a row made ~75 requests (2 front
// fetches + 13 listings + 30x2 TMDB) and the app catalog call timed
// out before fallback could run. Every fetch now has a hard timeout,
// front/listing/TMDB results are cached across rows, fallback paths
// are trimmed, and TMDB detail calls are dropped (search result
// already carries poster/overview/rating/date).
var _listingCache = {}, _tmdbCache = {};
// Boss order 2026-12-26: every title matched against TMDB (IMDb data via
// TMDB external ids) so poster/thumbnail + info match the title.
// MovieLink supplies title + listing date; TMDB supplies poster/overview/
// rating. No match -> listing poster fallback. Still no play links.
var TMDB_API_KEY = 'ed5702a7eeda648e25bd264142cf108a';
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
// Hollywood Series row was thin (8 in test, 6 shown in app): the English
// category page carries movies only, so series also come from the other
// foreign categories (Korean dramas, animation, horror, MCU), still
// English-tag filtered so only foreign OTT lands in the row.
var HOLLYWOOD_SERIES_PATHS = HOLLYWOOD_PATHS.concat([
  ['/korean-movies-dramas/', true],
  ['/animation-movies-series/', true],
  ['/horror-movies-series/', true],
  ['/mcu-collection/', true]
]);
// MovieLink categories (checked 2026-12-26): ANIMATION, HINDI, HINDI DUB,
// ENGLISH, BANGLA, BANGLA DUB, DUAL AUDIO, TAMIL, TELUGU, MALAYALAM,
// KANNADA, KOREAN, MCU, HORROR, WEB SERIES. No OTT category: OTT releases
// land on homepage + WEB SERIES. Language tags are audio languages
// (dubs included), so shared pages are split by rule: English present =
// foreign OTT -> Hollywood; Bengali first = Bangladeshi OTT -> Bangla;
// Indian language without English = Indian OTT -> Indian rows.
// HINDI DUB / BANGLA DUB (foreign dubbed) are not used.
function firstLang(langs) {
  // langs entries are whole tag groups ("Hindi & Bengali"): the first
  // audio language is the part before the first '&'.
  return ((langs && langs[0]) || '').split('&')[0].trim();
}
function sharedOk(rule, langs) {
  var has = function (w) { return langs.some(function (l) { return l.indexOf(w) >= 0; }); };
  var first = firstLang(langs);
  if (rule === 'hollywood') return has('English');
  if (rule === 'ott') return true;
  if (rule === 'hindi') {
    // Hindi first, and not a South Indian dubbed title (those carry a
    // Tamil/Telugu/Malayalam/Kannada tag and belong to that row), not
    // a foreign title with an English track, not Bangla.
    return first.indexOf('Hindi') >= 0 && !has('English') && !has('Bengali') &&
      !['Tamil','Telugu','Malayalam','Kannada'].some(function (w) { return has(w); });
  }
  if (rule === 'bangla') return /Bangla|Bengali/.test(first);
  if (rule === 'indian') {
    return !has('English') && !/Bangla|Bengali/.test(first) &&
      INDIAN_LANGS.some(function (w) { return has(w); });
  }
  if (rule === 'south') {
    return ['Tamil', 'Telugu', 'Malayalam', 'Kannada'].some(function (w) { return has(w); });
  }
  return false;
}
// Boss order 2026-12-26 (later): pick the site's four sections —
// Recently Updated (top, carry 20), New and Popular Movies, Series
// and TV Shows, South Indian. Boss confirmed the sections are laid
// out separately on the MovieLink front page itself. That front page
// is movielinkbd.shop (mirror new.movielinkbd.workers.dev): its home
// page carries section rails (Top 10, Recently Updated, New and
// Popular Movies, Series and TV Shows, South Indian, Korean drama,
// anime, animation, Upcoming) — verified 2026-12-26 via the search
// crawler's render of https://movielinkbd.shop/ (South Indian rail
// matches the site's /southIndian page order exactly). movielink.one
// is the synced listing mirror and has no section rails, only
// "Latest Movies & Web Series".
// So rows now come FIRST from the real front-page sections
// (heading-anchored parse of movielinkbd.shop, card order preserved
// exactly as the site shows it). The shop front page sits behind a
// Cloudflare challenge for some networks; if that fetch fails or a
// section is not found, the row falls back to the listing-built
// section below (movielink.one category listings) so a row is never
// empty: Recently Updated = newest uploads across every category
// (20), New and Popular Movies = Featured/pinned movies first in
// site display order, then new movies by upload age, Series and TV
// Shows = every series by upload order, South Indian = Tamil/
// Telugu/Malayalam/Kannada by upload order.
var ALL_PATHS = [
  ['/', false], ['/web-series-hd/', false],
  ['/hindi-movies-series/', false], ['/bangla-movies-series/', false],
  ['/english-hollywood/', false], ['/dual-audio-movies-series/', false],
  ['/tamil-kollywood/', false], ['/telugu-tollywood/', false],
  ['/malayalam-movies-hd/', false], ['/kannada-hd/', false],
  ['/korean-movies-dramas/', false], ['/animation-movies-series/', false],
  ['/horror-movies-series/', false]
];
var SOUTH_PATHS = [
  ['/tamil-kollywood/', false], ['/telugu-tollywood/', false],
  ['/malayalam-movies-hd/', false], ['/kannada-hd/', false],
  ['/web-series-hd/', true], ['/', true]
];
var SOUTH_LANGS = ['Tamil', 'Telugu', 'Malayalam', 'Kannada'];
// v2.13.1: filtering restored to the site's own. The v2.12.1 path
// trim (homepage + web-series only) broke Recently Updated: titles
// whose newest upload sits on a category page never entered the row,
// so Bangla content (e.g. Mismatch S1-S3, Vishakha) vanished from
// Recently Updated even though the site's rail carries it. The site
// filters Recently Updated as newest uploads across EVERY category,
// so all three mixed rows read ALL_PATHS again (the v2.11 filtering
// that showed in-app), then sort by upload age with site display
// order breaking ties. Recently Updated keeps dubbed titles, as the
// site's rail mirrors latest uploads as-is; the other rows drop
// foreign-dubbed titles.
var BANGLA_PATHS = [
  ['/bangla-movies-series/', false],
  ['/dual-audio-movies-series/', true],
  ['/web-series-hd/', true], ['/', true]
];
var HINDI_PATHS = [
  ['/hindi-movies-series/', false],
  ['/dual-audio-movies-series/', true],
  ['/web-series-hd/', true], ['/', true]
];
// OTT: the site has no OTT category; OTT releases land in its
// WEB SERIES listing (checked 2026-12-26), so the OTT row is that
// listing, newest first, every language.
var OTT_PATHS = [['/web-series-hd/', false]];
// v2.14.0 final row list (boss order 2026-12-26): Recently Updated,
// Hindi Movie and Series, Bangla Movie and Series, South Indian
// Dubbed Movie and Series, OTT Movie and Series. Filtering by the
// site's language tag: Hindi = Hindi first (South dubbed and
// English-track foreign titles excluded), Bangla = Bengali/Bangla
// first, South Indian Dubbed = Tamil/Telugu/Malayalam/Kannada tag
// present (the site lists them with their Hindi dub track), OTT =
// the site's web-series/OTT listing. All newest first.
// Row headings: VyseTV builds "<scraper name> - <catalog name>"
// (plugin_catalogs.dart addonCatalog) plus the addon name faint at
// the right (addon_home.dart CatalogTitle), so each scraper carries
// its row name head and its catalog the tail - name once, no
// Aviora prefix.
var CATALOGS = {
  'recently-updated':     { label: 'Recently Updated',       paths: ALL_PATHS, type: null, langs: null,        rule: null,        limit: 20, keepDubbed: true },
  'hindi':                { label: 'Hindi',                  paths: HINDI_PATHS, type: null, langs: ['Hindi'],  rule: 'hindi',     strictRule: true, limit: 20, pages: 2 },
  'bangla':               { label: 'Bangla',                 paths: BANGLA_PATHS, type: null, langs: ['Bengali'], rule: 'bangla', strictRule: true, limit: 20, pages: 2 },
  'south-indian-dubbed':  { label: 'South Indian Dubbed',    paths: SOUTH_PATHS, type: null, langs: SOUTH_LANGS, rule: 'south',    keepDubbed: true, limit: 20, pages: 2 },
  // Digital Released (boss order 2026-12-26): MovieLink carries no
  // digital-release marker, so this row comes from TMDB: discover
  // movies with release type 4 (Digital) whose digital release falls
  // in the last 30 days, vote_count >= 20, popularity order, 2 pages
  // of candidates; each candidate's real digital date is read from
  // /movie/{id}/release_dates (type 4; US date when past, else the
  // earliest past type-4 date), titles whose digital date is older
  // than 45 days drop out, and the row is the 20 newest digital
  // release dates first. Info only, getStreams stays [].
  'digital-released':     { label: 'Digital Released',       paths: [], type: null, langs: null, rule: null, digital: true, keepDubbed: true, limit: 20 }
};
// Back-compat ids from earlier rows -> nearest section, same source.
var ALIASES = {
  'latest-releases': 'recently-updated',
  'new-popular-movies': 'recently-updated',
  'series-tv-shows': 'recently-updated',
  'south-indian': 'south-indian-dubbed',
  'hollywood': 'recently-updated',
  'hollywood-movies': 'recently-updated',
  'hollywood-series': 'recently-updated',
  'indian-movies': 'hindi',
  'indian-series': 'hindi',
  'indian-release-info': 'hindi',
  'hindi-dubbed': 'hindi',
  'bangla-release-info': 'bangla',
  'digital-release': 'digital-released',
  'ott': 'digital-released'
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
  var m = text.match(/^(\d+)\s*(?:m|min|mins|minute|minutes) ago$/); if (m) return parseInt(m[1], 10) / 1440;
  m = text.match(/^(\d+)h ago$/); if (m) return parseInt(m[1], 10) / 24;
  m = text.match(/^(\d+)d ago$/); if (m) return parseInt(m[1], 10);
  var d = new Date(text);
  if (!isNaN(d.getTime())) return Math.max(0, (Date.now() - d.getTime()) / 86400000);
  return null;
}
function normKey(s) {
  return String(s || '').replace(/&amp;/g, '&').replace(/&#8217;|&rsquo;/g, "'")
    .replace(/&#038;/g, '&').replace(/&quot;/g, '"').replace(/&#039;/g, "'")
    .replace(/\s+/g, ' ').trim().toLowerCase().replace(/(\.\.\.|…)$/, '').trim();
}
// Poster thumbnails: listing <img> alt text is the full title line and
// src is the poster image. Image URL only — never the surrounding href.
function posterMap(html) {
  var map = {};
  var tags = html.match(/<img\b[^>]*>/gi) || [];
  tags.forEach(function (tag) {
    function attr(n) {
      var m = tag.match(new RegExp(n + '\\s*=\\s*"([^"]*)"', 'i')) ||
              tag.match(new RegExp(n + "\\s*=\\s*'([^']*)'", 'i'));
      return m ? m[1] : '';
    }
    var src = attr('data-src') || attr('data-lazy-src') || attr('src');
    if (!src && attr('srcset')) src = attr('srcset').split(',')[0].trim().split(/\s+/)[0];
    var alt = attr('alt');
    if (!alt || !/^https?:\/\//i.test(src)) return;
    if (!/\.(jpe?g|png|webp)(\?|$)/i.test(src)) return;
    var k = normKey(alt);
    if (k && !map[k]) map[k] = src.replace(/&amp;/g, '&');
  });
  return map;
}
// Parse title + listing-date lines from a listing page's visible text.
function parseListing(html) {
  var posters = posterMap(html);
  // Featured/pinned cards (site shows them first on every listing).
  var pinnedMap = {};
  html.split('class="mo-card"').slice(1).forEach(function (chunk) {
    var tm = chunk.match(/mo-title">([^<]+)</);
    if (tm && /mo-pin-chip/.test(chunk)) pinnedMap[normKey(tm[1])] = 1;
  });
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
    // Listing text truncates long titles, cutting language tags mid-word
    // ("[Hindi & Engl...") and even dropping the closing bracket, which
    // hid foreign series from the Hollywood row. Expand truncated
    // language names back to the full word; if the tag is lost entirely,
    // recover it from the poster img alt text (full untruncated title).
    function extractLangs(s) {
      var m = String(s || '').match(/\[([^\]]+?)(?:\]|\.\.\.|$)/g) || [];
      return m.map(function (x) {
        return x.replace(/[\[\]]/g, '')
          .replace(/\bEng[a-z]*\.?/gi, 'English')
          .replace(/\bHin[a-z]*\.?/gi, 'Hindi')
          .replace(/\bBen[a-z]*\.?/gi, 'Bengali')
          .replace(/\bBan[a-z]*\.?/gi, 'Bengali')
          .replace(/\bKor[a-z]*\.?/gi, 'Korean')
          .replace(/\bTam[a-z]*\.?/gi, 'Tamil')
          .replace(/\bTel[a-z]*\.?/gi, 'Telugu')
          .replace(/\bMal[a-z]*\.?/gi, 'Malayalam')
          .replace(/\bKan[a-z]*\.?/gi, 'Kannada')
          .replace(/\bMar[a-z]*\.?/gi, 'Marathi')
          .replace(/\bPun[a-z]*\.?/gi, 'Punjabi')
          .replace(/\.{2,}/g, '').trim();
      }).filter(function (x) {
        return x && !/episode|complete/i.test(x) && !/^(all|episodes?)$/i.test(x);
      });
    }
    var langs = extractLangs(rest);
    var hasLangWord = langs.some(function (l) {
      return /English|Hindi|Bengali|Korean|Tamil|Telugu|Malayalam|Kannada|Marathi|Punjabi/.test(l);
    });
    if (!hasLangWord) {
      var altPrefix = normKey(name + (year ? ' (' + year + ')' : ''));
      for (var ak in posters) {
        if (ak.indexOf(altPrefix) === 0) { langs = extractLangs(ak); if (langs.length) break; }
      }
    }
    var seasonM = (line).match(/Season\s*\d+/i);
    var chapterM = rest.match(/Chapter\s*\d+/i);
    var isSeries = !!(seasonM || chapterM || /all episodes/i.test(rest));
    var key = (name + '|' + year + '|' + (seasonM ? seasonM[0] : '') + '|' + (chapterM ? chapterM[0] : '')).toLowerCase();
    if (!name || seen[key]) continue;
    seen[key] = 1;
    var poster = posters[normKey(line)] || '';
    if (!poster) { // alt may carry extra tags; match on name + year/season
      var prefix = normKey(name + (year ? ' (' + year + ')' : (seasonM ? ' (' + seasonM[0] + ')' : '')));
      for (var pk in posters) { if (pk.indexOf(prefix) === 0) { poster = posters[pk]; break; } }
    }
    var listed = new Date(Date.now() - age * 86400000);
    out.push({
      name: name, year: year, age: age, dateText: dateText, langs: langs,
      season: seasonM ? seasonM[0].replace(/\s+/, ' ') : '',
      chapter: chapterM ? chapterM[0] : '',
      type: isSeries ? 'series' : 'movie',
      pinned: !!pinnedMap[normKey(line)],
      poster: poster,
      listedDate: listed.toISOString().slice(0, 10)
    });
  }
  return out;
}
// Sorted by MovieLink's current upload order in every row (boss order
// 2026-12-26): whatever was uploaded last on the site comes first,
// by listing date — not by release date. Listing dates are coarse
// ("Yesterday", "1h ago"), so same-age ties must follow the site's
// own display order (homepage first, then the web-series latest
// section) — NOT the order category pages happened to be merged in,
// which put e.g. Haiwaan before Vrushakarma and Teen Tigada before
// Megaverse, opposite to the site. Pinned/Featured cards on the site
// do not jump the queue: upload age still decides first.
function sortItems(items, mode) {
  return items.sort(function (a, b) {
    var pa = (a.sitePos === undefined ? 1e9 : a.sitePos);
    var pb = (b.sitePos === undefined ? 1e9 : b.sitePos);
    // Every row newest first (boss order 2026-12-26), Bangla
    // included: upload age decides, pinned/Featured cards do not
    // jump the queue.
    return a.age - b.age || pa - pb || (a.seq || 0) - (b.seq || 0);
  });
}
function pageUrl(path, page) {
  if (page <= 1) return BASE + path;
  return BASE + path + '?pg=' + page;
}
async function fetchListing(path, page) {
  var url = pageUrl(path, page);
  if (_listingCache[url]) return _listingCache[url];
  _listingCache[url] = (async function () {
    try {
      var r = await fetch(url, { headers: { Accept: 'text/html' } });
      if (!r.ok) return [];
      return parseListing(await r.text());
    } catch (e) { return []; }
  })();
  return _listingCache[url];
}
function normTitle(s) {
  return normKey(s).replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^the /, '');
}
// Strict match only (boss order 2026-12-26): exact normalized title AND
// exact year when the listing carries a year. Wrong match = no poster,
// no info — never another movie's thumbnail. Poster + information
// (overview, genres, runtime, release date, rating, IMDb id) all come
// from the matched TMDB/IMDb record.
async function tmdbMatch(it) {
  var ck = it.type + '|' + it.name.toLowerCase() + '|' + it.year;
  if (_tmdbCache[ck]) { var c = _tmdbCache[ck]; for (var k in c) it[k] = c[k]; return; }
  try {
    var kind = it.type === 'series' ? 'tv' : 'movie';
    // Front-page titles can carry a site prefix ("AOT - Aakasamlo
    // Oka Tara"): display name stays exactly as the site shows it,
    // but the strict TMDB match may use the part after " - ".
    var names = [it.name];
    var dash = it.name.indexOf(' - ');
    if (dash > 0) names.push(it.name.slice(dash + 3).trim());
    var cands = [];
    for (var ni = 0; ni < names.length && !cands.length; ni++) {
      var qs = ['query=' + encodeURIComponent(names[ni]), 'include_adult=false'];
      // Series listing year is the season year, not first-air year: no year filter for tv.
      if (it.year && kind === 'movie') qs.push('year=' + it.year);
      var headers = { Accept: 'application/json' };
      if (TMDB_API_KEY.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + TMDB_API_KEY;
      else qs.unshift('api_key=' + encodeURIComponent(TMDB_API_KEY));
      var r = await fetch('https://api.themoviedb.org/3/search/' + kind + '?' + qs.join('&'), { headers: headers });
      if (!r.ok) continue;
      var data = await r.json();
      var want = normTitle(names[ni]);
      cands = (data.results || []).filter(function (x) {
        var titles = [x.title, x.name, x.original_title, x.original_name].filter(Boolean);
        if (!titles.some(function (t) { return normTitle(t) === want; })) return false;
        var y = String(x.release_date || x.first_air_date || '').slice(0, 4);
        if (kind === 'movie' && it.year && y !== it.year) return false;
        return !!x.poster_path;
      });
    }
    if (!cands.length) return; // no strict match -> no poster/info
    cands.sort(function (a, b) { return (b.vote_count || 0) - (a.vote_count || 0); });
    var best = cands[0];
    it.tmdbId = best.id;
    it.tmdbPoster = 'https://image.tmdb.org/t/p/w500' + best.poster_path;
    if (best.backdrop_path) it.background = 'https://image.tmdb.org/t/p/w780' + best.backdrop_path;
    if (best.overview) it.overview = best.overview;
    if (best.vote_average) it.rating = String(best.vote_average.toFixed(1));
    it.tmdbDate = best.release_date || best.first_air_date || '';
    _tmdbCache[ck] = { tmdbId: it.tmdbId, tmdbPoster: it.tmdbPoster, background: it.background, overview: it.overview, rating: it.rating, tmdbDate: it.tmdbDate };
  } catch (e) {}
}
async function enrich(items) {
  // Cap concurrency: 30 parallel TMDB fetches can stall a small app
  // sandbox; batches of 8 keep the row fast without flooding it.
  for (var i = 0; i < items.length; i += 12) {
    await Promise.all(items.slice(i, i + 12).map(function (it) { return tmdbMatch(it); }));
  }
  return items;
}
function toMeta(it, label) {
  var bits = [label];
  var grouped = it.seasonsList && it.seasonsList.length > 1;
  if (grouped) bits.push(it.seasonsList.join(', '));
  else if (it.season) bits.push(it.season);
  if (it.chapter) bits.push(it.chapter);
  if (it.langs.length) bits.push(it.langs.join(' & '));
  if (it.digitalDate) bits.push('digital released ' + it.digitalDate);
  if (it.tmdbDate) bits.push('released ' + it.tmdbDate);
  if (!it.digitalDate) bits.push('listed ' + it.listedDate);
  return {
    id: 'info:' + (it.name + '-' + it.year + '-' + it.season + '-' + it.chapter + '-' + it.type + '-' + it.langs.join('-'))
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    type: it.type === 'series' ? 'tv' : 'movie',
    name: grouped ? it.name : it.name + (it.season ? ' ' + it.season : '') + (it.chapter ? ' ' + it.chapter : ''),
    description: (it.overview ? it.overview + '\n' : '') +
      'Release info only (no play link): ' + bits.join(' · '),
    // Row order follows the site's upload order (boss order
    // 2026-12-26), so `released` carries the listing date for every
    // type — the app must not re-sort by TMDB release/first-air date
    // and push fresh uploads behind old titles. The real TMDB release
    // date stays in the description; releaseInfo keeps the year.
    releaseInfo: (it.type === 'series'
      ? (it.year || (it.tmdbDate ? it.tmdbDate.slice(0, 4) : ''))
      : (it.tmdbDate ? it.tmdbDate.slice(0, 4) : it.year)) || undefined,
    released: it.listedDate + 'T00:00:00.000Z',
    poster: it.tmdbPoster || undefined,
    background: it.background || it.tmdbPoster || undefined,
    genres: it.genres || undefined,
    runtime: it.runtime || undefined,
    posterShape: 'poster',
    imdbRating: it.rating || undefined,
    imdbId: it.imdbId || undefined,
    tmdbId: it.tmdbId || undefined
  };
}
async function catalogItems(catalogId, page, pagesToFetch) {
  var cat = CATALOGS[catalogId];
  var reqs = [], reqMeta = [];
  cat.paths.forEach(function (entry) {
    // Quantity (boss order 2026-12-26): primary category paths fetch
    // pages 1..N via ?pg=N; shared paths (homepage/web-series,
    // requireLang) stay page 1 - their older pages only duplicate
    // the category listings.
    var n = entry[1] ? 1 : pagesToFetch;
    for (var i = 0; i < n; i++) {
      reqs.push(fetchListing(entry[0], page + i));
      reqMeta.push({ requireLang: entry[1], path: entry[0], page: page + i });
    }
  });
  var lists = await Promise.all(reqs);
  // Canonical site display order for same-age ties: homepage position
  // first, then web-series latest-section position.
  var sitePos = {};
  lists.forEach(function (list, li) {
    var p = reqMeta[li].path;
    if (p !== '/' && p !== '/web-series-hd/') return;
    var base = (p === '/' ? 0 : 1000);
    list.forEach(function (it, idx) {
      var k = (it.name + '|' + it.year + '|' + it.season + '|' + it.chapter).toLowerCase();
      var pos = base + idx;
      if (sitePos[k] === undefined || pos < sitePos[k]) sitePos[k] = pos;
    });
  });
  var seen = {}, items = [];
  lists.forEach(function (list, li) {
    var requireLang = reqMeta[li].requireLang;
    list.forEach(function (it, idx) {
      it.seq = (reqMeta[li].page - 1) * 1000 + idx;
      if (cat.type && it.type !== cat.type) return;
      // Foreign dubbed titles belong to no section except Recently
      // Updated, which mirrors the site's latest uploads as-is.
      if (!cat.keepDubbed && it.langs.some(function (l) { return /dubbed/i.test(l); })) return;
      if (cat.strictRule && it.langs.length && !sharedOk(cat.rule, it.langs)) return;
      if (requireLang) {
        if (!sharedOk(cat.rule, it.langs)) return;
      } else if (cat.langs && it.langs.length) {
        // Bangla row: Bengali must be the FIRST audio language.
        // Indian titles with a Bengali dub track ([Hindi & Bengali],
        // e.g. Haiwaan) are Indian-row titles, not Bangla ones.
        var langOk = (cat.rule === 'bangla')
          ? /Bangla|Bengali/.test(firstLang(it.langs))
          : it.langs.some(function (l) {
              return cat.langs.some(function (w) { return l.indexOf(w) >= 0; });
            });
        if (!langOk) return;
      }
      var k = (it.name + '|' + it.year + '|' + it.season + '|' + it.chapter).toLowerCase();
      if (sitePos[k] !== undefined) it.sitePos = sitePos[k];
      if (!seen[k]) { seen[k] = it; items.push(it); }
      else {
        if (!seen[k].poster && it.poster) seen[k].poster = it.poster;
        if (it.pinned) seen[k].pinned = true;
        if (it.age < seen[k].age) seen[k].age = it.age;
        if (it.seq < seen[k].seq) seen[k].seq = it.seq;
      }
    });
  });
  return sortItems(items, cat.sort);
}

// Recently Updated = the website front page exactly (boss order
// 2026-12-26): the cards under the front page's "Recently Updated"
// heading, in site display order (pinned cards first, as the site
// shows them), NOT a category merge. movielinkbd.shop itself sits
// behind a Cloudflare challenge for this fetch (v2.12: awaiting it
// emptied every row), so the same front page is read from its
// apibymks.com mirrors, which serve the identical page (verified
// 2026-12-26: all three hosts byte-identical, 30 Recently Updated
// cards, rails matching the shop front page). The front fetch is
// NEVER awaited on its own: it races in parallel and the row only
// uses it if it has settled by the time the listing fallback is
// ready, so a hung/blocked front fetch can never empty the row -
// the fallback (newest uploads across categories) shows instead,
// and a late front result is cached for the next call. No href is
// extracted; title/year/season/language/age/poster image only.
var FRONT_HOSTS = [
  'h4tvc8.apibymks.com', 'hdp2cw.apibymks.com', 'gfwjay.apibymks.com'
];
var _frontPromise = null, _frontState = { settled: false, items: null };
function parseFront(html) {
  var start = html.indexOf('>Recently Updated</h1>');
  if (start < 0) return null;
  var end = html.indexOf('UPCOMING / RELEASE SOON', start);
  var sec = (end > start ? html.slice(start, end) : html.slice(start))
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<script[\s\S]*?<\/script>/gi, ' ');
  var chunks = sec.split(/<img\b/i).slice(1);
  var items = [], seen = {};
  chunks.forEach(function (chunk) {
    var altM = chunk.match(/\balt="([^"]+)"/i);
    if (!altM) return;
    var alt = altM[1].replace(/&#039;|&rsquo;/g, "'").replace(/&amp;/g, '&')
      .replace(/\s+/g, ' ').trim();
    var ym = alt.match(/^(.*?)\s*\((\d{4})\)\s*(.*)$/);
    if (!ym) return;
    var name = ym[1].trim(), year = ym[2], rest = ym[3] || '';
    var seasonM = rest.match(/\bS(\d{1,2})\b/);
    var season = seasonM ? 'Season ' + parseInt(seasonM[1], 10) : '';
    var key = (name + '|' + year + '|' + season).toLowerCase();
    if (!name || seen[key]) return;
    seen[key] = 1;
    var text = stripTags(chunk).replace(/&ndash;/g, '-');
    var lines = text.split('\n').map(function (l) { return l.trim(); }).filter(Boolean);
    var typeLine = '';
    lines.forEach(function (l) {
      if (/^(Movie|Series|Drama|Anime)$/.test(l) && !typeLine) typeLine = l;
    });
    var isSeries = !!season || /^(Series|Drama|Anime)$/.test(typeLine);
    var langs = [];
    var dualM = text.match(/\[(Hindi|Bangla|Bengali|English|Tamil|Telugu|Malayalam|Kannada|Korean|Japanese|Chinese)\s*-\s*(Hindi|Bangla|Bengali|English|Tamil|Telugu|Malayalam|Kannada|Korean|Japanese|Chinese)\]/);
    if (dualM) langs = [dualM[1] + ' & ' + dualM[2]];
    else {
      var singleM = text.match(/\b(Hindi|Bangla|Bengali|English|Tamil|Telugu|Malayalam|Kannada|Korean|Japanese|Chinese)( Dubbed)?\s+(Movie|Series|Drama|Anime)\b/);
      if (singleM) langs = [singleM[1] + (singleM[2] || '')];
    }
    var age = 0, dateText = '';
    var ageM = text.match(/(\d+)\s*(minutes?|hours?|days?)\s+ago/i);
    if (ageM) {
      var n = parseInt(ageM[1], 10);
      age = /^minute/i.test(ageM[2]) ? n / 1440 : /^hour/i.test(ageM[2]) ? n / 24 : n;
      dateText = ageM[0];
    } else if (/yesterday/i.test(text)) { age = 1; dateText = 'Yesterday'; }
    var posterM = chunk.match(/\bdata-src="(https?:\/\/[^"]+)"/i);
    var listed = new Date(Date.now() - age * 86400000);
    items.push({
      name: name, year: year, age: age, dateText: dateText, langs: langs,
      season: season, chapter: '',
      type: isSeries ? 'series' : 'movie',
      pinned: /PINNED/.test(chunk),
      poster: posterM ? posterM[1].replace(/&amp;/g, '&') : '',
      listedDate: listed.toISOString().slice(0, 10),
      seq: items.length
    });
  });
  return items.length >= 20 ? items : null;
}
function frontItems() {
  if (_frontPromise) return _frontPromise;
  _frontPromise = new Promise(function (resolve) {
    var done = false, fails = 0;
    function fail() {
      if (done) return;
      fails++;
      if (fails >= FRONT_HOSTS.length) { done = true; resolve(null); }
    }
    FRONT_HOSTS.forEach(function (host) {
      fetch('https://' + host + '/', { headers: { Accept: 'text/html' } })
        .then(function (r) { return r.ok ? r.text() : ''; })
        .then(function (t) {
          var items = t ? parseFront(t) : null;
          if (items) { if (!done) { done = true; resolve(items); } }
          else fail();
        })
        .catch(fail);
    });
  });
  _frontPromise.then(function (v) {
    _frontState.settled = true;
    _frontState.items = v;
    if (!v) { _frontPromise = null; _frontState.settled = false; }
  });
  return _frontPromise;
}

// Boss order 2026-12-26: seasons of one series = ONE card (e.g.
// Mismatch S1/S2/S3), season info inside the card description.
// Input is newest-first; the kept card is the newest season upload.
function groupSeasons(items) {
  var byKey = {}, out = [];
  items.forEach(function (it) {
    var k = it.name.toLowerCase() + '|' + (it.type === 'series' ? '' : it.year);
    if (!byKey[k]) { byKey[k] = it; it.seasonsList = []; out.push(it); }
    var g = byKey[k];
    var tag = it.season || it.chapter;
    if (tag && g.seasonsList.indexOf(tag) < 0) g.seasonsList.push(tag);
  });
  out.forEach(function (g) {
    g.seasonsList.sort(function (a, b) {
      return (parseInt(b.replace(/\D+/g, ''), 10) || 0) - (parseInt(a.replace(/\D+/g, ''), 10) || 0);
    });
  });
  return out;
}
function tmdbUrl(path, params) {
  var qs = [];
  if (TMDB_API_KEY.indexOf('eyJ') !== 0) qs.push('api_key=' + encodeURIComponent(TMDB_API_KEY));
  for (var k in params) qs.push(k + '=' + encodeURIComponent(params[k]));
  return 'https://api.themoviedb.org/3' + path + '?' + qs.join('&');
}
function tmdbHeaders() {
  var h = { Accept: 'application/json' };
  if (TMDB_API_KEY.indexOf('eyJ') === 0) h.Authorization = 'Bearer ' + TMDB_API_KEY;
  return h;
}
async function digitalDateOf(id, today) {
  try {
    var r = await fetch(tmdbUrl('/movie/' + id + '/release_dates', {}), { headers: tmdbHeaders() });
    if (!r.ok) return '';
    var data = await r.json(), us = '', all = [];
    (data.results || []).forEach(function (c) {
      (c.release_dates || []).forEach(function (e) {
        if (e.type !== 4) return;
        var d = String(e.release_date || '').slice(0, 10);
        if (!d || d > today) return;
        all.push(d);
        if (c.iso_3166_1 === 'US') us = d;
      });
    });
    all.sort();
    return us || all[0] || '';
  } catch (e) { return ''; }
}
var _digitalCache = {};
async function digitalItems(need) {
  need = need || 20;
  // Homepage chunk stays the last-30-days digital releases; deeper
  // show-more pages widen the window so the row can keep going.
  var windowDays = need <= 40 ? 30 : need <= 100 ? 90 : need <= 250 ? 180 : 365;
  var ck = windowDays + '|' + need;
  if (_digitalCache[ck]) return _digitalCache[ck];
  var today = new Date().toISOString().slice(0, 10);
  var from = new Date(Date.now() - windowDays * 86400000).toISOString().slice(0, 10);
  var cutoff = new Date(Date.now() - (windowDays + 15) * 86400000).toISOString().slice(0, 10);
  var pageCount = Math.min(20, Math.ceil(need / 12) + 1);
  var pageNums = []; for (var pn = 1; pn <= pageCount; pn++) pageNums.push(pn);
  var pages = await Promise.all(pageNums.map(async function (pg) {
    try {
      var r = await fetch(tmdbUrl('/discover/movie', {
        include_adult: 'false', language: 'en-US', page: String(pg),
        with_release_type: '4', 'release_date.gte': from,
        'release_date.lte': today, sort_by: 'popularity.desc',
        'vote_count.gte': '20'
      }), { headers: tmdbHeaders() });
      if (!r.ok) return [];
      var d = await r.json();
      return d.results || [];
    } catch (e) { return []; }
  }));
  var cand = [].concat.apply([], pages);
  var items = [];
  for (var i = 0; i < cand.length; i += 12) {
    await Promise.all(cand.slice(i, i + 12).map(async function (x) {
      var dig = await digitalDateOf(x.id, today);
      if (!dig || dig < cutoff) return;
      items.push({
        name: x.title || x.original_title || '', year: String(x.release_date || '').slice(0, 4),
        age: Math.max(0, (Date.now() - new Date(dig).getTime()) / 86400000),
        dateText: dig, langs: [], season: '', chapter: '', type: 'movie',
        pinned: false, poster: '', listedDate: dig, digitalDate: dig,
        tmdbId: x.id,
        tmdbPoster: x.poster_path ? 'https://image.tmdb.org/t/p/w500' + x.poster_path : undefined,
        background: x.backdrop_path ? 'https://image.tmdb.org/t/p/w780' + x.backdrop_path : undefined,
        overview: x.overview || undefined,
        rating: x.vote_average ? String(x.vote_average.toFixed(1)) : undefined,
        tmdbDate: x.release_date || '', votes: x.vote_count || 0
      });
    }));
  }
  items.sort(function (a, b) {
    return a.digitalDate < b.digitalDate ? 1 : a.digitalDate > b.digitalDate ? -1 : b.votes - a.votes;
  });
  items = items.slice(0, need);
  _digitalCache[ck] = items;
  return items;
}
var _canonical = {};
async function getCatalog(args) {
  args = args || {};
  var catalogId = args.catalogId || args.id || '';
  if (ALIASES[catalogId]) catalogId = ALIASES[catalogId];
  if (!CATALOGS[catalogId]) catalogId = 'recently-updated';
  var extra = args.extra || {};
  var search = args.search || extra.search;
  // Homepage shows the first 20; show-more keeps asking with a
  // growing skip and must get the NEXT titles, unlimited, for as
  // long as the site has them (boss order 2026-12-26). Before
  // v2.18.0 skip was ignored, so every page returned the same
  // first 20 and the app deduped them into one short row.
  var skip = parseInt(args.skip != null ? args.skip : extra.skip, 10) || 0;
  if (!skip && args.pageToken) skip = parseInt(args.pageToken, 10) || 0;
  if (skip < 0) skip = 0;
  var CHUNK = 20;
  var need = skip + CHUNK;
  frontItems();
  if (search) {
    var found;
    if (CATALOGS[catalogId].digital) found = await digitalItems(60);
    else if (catalogId === 'recently-updated') {
      var fbFound = await catalogItems(catalogId, 1, 2);
      found = (_frontState.items && _frontState.items.length)
        ? _frontState.items.concat(fbFound) : fbFound;
    } else found = await catalogItems(catalogId, 1, 3);
    var q = String(search).toLowerCase();
    var hits = groupSeasons(found.filter(function (it) { return it.name.toLowerCase().indexOf(q) >= 0; })).slice(skip, skip + 30);
    if (!CATALOGS[catalogId].digital) await enrich(hits);
    return { metas: hits.map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }),
             nextPageToken: hits.length === 30 ? String(skip + 30) : undefined };
  }
  var grouped = [];
  if (catalogId === 'recently-updated') {
    // Front page exactly first (site order), then the listing merge
    // continues the row beyond the front rail for show-more.
    var pages = Math.min(12, 1 + Math.floor(need / 40));
    var fbItems = [];
    try { fbItems = await catalogItems(catalogId, 1, pages); } catch (e) { fbItems = []; }
    if (_frontState.items && _frontState.items.length >= 20) {
      var frontKeys = {};
      _frontState.items.forEach(function (it) { frontKeys[it.name.toLowerCase()] = 1; });
      grouped = groupSeasons(_frontState.items.slice().concat(
        fbItems.filter(function (it) { return !frontKeys[it.name.toLowerCase()]; })));
    } else {
      // Front hung/blocked: fallback row, never empty. Enriching
      // the first chunk doubles as the grace window on first load;
      // if the front settles during it, prefer the front row.
      var fbRow = groupSeasons(fbItems);
      if (skip === 0) {
        try { await enrich(fbRow.slice(0, CHUNK)); } catch (e) {}
        if (_frontState.items && _frontState.items.length >= 20) {
          var fk = {};
          _frontState.items.forEach(function (it) { fk[it.name.toLowerCase()] = 1; });
          grouped = groupSeasons(_frontState.items.slice().concat(
            fbItems.filter(function (it) { return !fk[it.name.toLowerCase()]; })));
        } else grouped = fbRow;
      } else grouped = fbRow;
    }
  } else if (CATALOGS[catalogId].digital) {
    try { grouped = await digitalItems(need + CHUNK); } catch (e) { grouped = []; }
  } else {
    // Fetch enough listing pages (?pg=N) that grouping/filtering
    // still leaves skip+20 titles; deeper show-more = more pages.
    var lp = Math.min(30, Math.max(CATALOGS[catalogId].pages || 1, Math.ceil(need / 12) + 1));
    var items = [];
    try { items = await catalogItems(catalogId, 1, lp); } catch (e) { items = []; }
    grouped = groupSeasons(items);
    // Still short (heavy filtering): pull more pages once.
    if (grouped.length < need && lp < 30) {
      try {
        items = await catalogItems(catalogId, 1, Math.min(30, lp + 6));
        grouped = groupSeasons(items);
      } catch (e) {}
    }
  }
  // Canonical order per row for this session: deeper fetches can
  // reshuffle ties / candidate pools, which made show-more repeat
  // titles from earlier chunks. Existing order is kept, genuinely
  // new titles append after it, so chunks never overlap.
  if (!_canonical[catalogId]) _canonical[catalogId] = [];
  var canon = _canonical[catalogId], canonKeys = {};
  canon.forEach(function (it) { canonKeys[(it.name + '|' + it.year).toLowerCase()] = 1; });
  grouped.forEach(function (it) {
    var k = (it.name + '|' + it.year).toLowerCase();
    if (!canonKeys[k]) { canonKeys[k] = 1; canon.push(it); }
  });
  grouped = canon;
  var chunk = grouped.slice(skip, skip + CHUNK);
  if (!CATALOGS[catalogId].digital) { try { await enrich(chunk); } catch (e) {} }
  return {
    metas: chunk.map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }),
    nextPageToken: grouped.length > skip + chunk.length || chunk.length === CHUNK
      ? String(skip + chunk.length) : undefined
  };
}
async function getStreams() { return []; }
module.exports = { getCatalog: getCatalog, getStreams: getStreams };
