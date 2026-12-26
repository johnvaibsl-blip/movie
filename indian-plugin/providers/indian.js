// Aviora v2.10.0 — VyseTV catalog plugin (scraper-list format).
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
  'hollywood-series': { label: 'Hollywood Series',paths: HOLLYWOOD_SERIES_PATHS, type: 'series', langs: ['English'], rule: 'hollywood' }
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
      poster: poster,
      listedDate: listed.toISOString().slice(0, 10)
    });
  }
  return out;
}
// Sorted by MovieLink's current upload order in every row (boss order
// 2026-12-26): whatever was uploaded last on the site comes first,
// by listing date — not by release date. Same-age ties keep the
// site's own listing order (first-seen order across merged pages).
function sortItems(items) {
  return items.sort(function (a, b) {
    return a.age - b.age || (a.seq || 0) - (b.seq || 0);
  });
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
  try {
    var kind = it.type === 'series' ? 'tv' : 'movie';
    var qs = ['query=' + encodeURIComponent(it.name), 'include_adult=false'];
    // Series listing year is the season year, not first-air year: no year filter for tv.
    if (it.year && kind === 'movie') qs.push('year=' + it.year);
    var headers = { Accept: 'application/json' };
    if (TMDB_API_KEY.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + TMDB_API_KEY;
    else qs.unshift('api_key=' + encodeURIComponent(TMDB_API_KEY));
    var r = await fetch('https://api.themoviedb.org/3/search/' + kind + '?' + qs.join('&'), { headers: headers });
    if (!r.ok) return;
    var data = await r.json();
    var want = normTitle(it.name);
    var cands = (data.results || []).filter(function (x) {
      var titles = [x.title, x.name, x.original_title, x.original_name].filter(Boolean);
      if (!titles.some(function (t) { return normTitle(t) === want; })) return false;
      var y = String(x.release_date || x.first_air_date || '').slice(0, 4);
      if (kind === 'movie' && it.year && y !== it.year) return false;
      return !!x.poster_path;
    });
    if (!cands.length) return; // no strict match -> no poster/info
    cands.sort(function (a, b) { return (b.vote_count || 0) - (a.vote_count || 0); });
    var best = cands[0];
    it.tmdbId = best.id;
    it.tmdbPoster = 'https://image.tmdb.org/t/p/w500' + best.poster_path;
    if (best.backdrop_path) it.background = 'https://image.tmdb.org/t/p/w780' + best.backdrop_path;
    if (best.overview) it.overview = best.overview;
    if (best.vote_average) it.rating = String(best.vote_average.toFixed(1));
    it.tmdbDate = best.release_date || best.first_air_date || '';
    try {
      var q2 = ['append_to_response=external_ids'];
      if (TMDB_API_KEY.indexOf('eyJ') !== 0) q2.unshift('api_key=' + encodeURIComponent(TMDB_API_KEY));
      var r2 = await fetch('https://api.themoviedb.org/3/' + kind + '/' + best.id + '?' + q2.join('&'), { headers: headers });
      if (r2.ok) {
        var d = await r2.json();
        if (d.external_ids && d.external_ids.imdb_id) it.imdbId = d.external_ids.imdb_id;
        if (d.genres && d.genres.length) it.genres = d.genres.map(function (g) { return g.name; });
        var rt = d.runtime || (d.episode_run_time && d.episode_run_time[0]);
        if (rt) it.runtime = rt + ' min';
        if (d.overview) it.overview = d.overview;
        it.tmdbDate = d.release_date || d.first_air_date || it.tmdbDate;
      }
    } catch (e) {}
  } catch (e) {}
}
async function enrich(items) {
  await Promise.all(items.map(function (it) { return tmdbMatch(it); }));
  return items;
}
function toMeta(it, label) {
  var bits = [label];
  if (it.season) bits.push(it.season);
  if (it.chapter) bits.push(it.chapter);
  if (it.langs.length) bits.push(it.langs.join(' & '));
  if (it.tmdbDate) bits.push('released ' + it.tmdbDate);
  bits.push('listed ' + it.listedDate);
  return {
    id: 'info:' + (it.name + '-' + it.year + '-' + it.season + '-' + it.chapter)
      .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, ''),
    type: it.type,
    name: it.name + (it.season ? ' ' + it.season : '') + (it.chapter ? ' ' + it.chapter : ''),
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
      if (!seen[k]) { it.seq = items.length; seen[k] = it; items.push(it); }
      else if (!seen[k].poster && it.poster) seen[k].poster = it.poster;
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
    var hits = found.filter(function (it) { return it.name.toLowerCase().indexOf(q) >= 0; }).slice(0, 30);
    await enrich(hits);
    return { metas: hits.map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }) };
  }
  // Site pagination is JS-only (server returns page 1 for /page/N/),
  // so each row is the current listing page (~28 titles); no next token.
  var items = (await catalogItems(catalogId, 1, 1)).slice(0, 30);
  await enrich(items);
  return { metas: items.map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }) };
}
async function getStreams() { return []; }
module.exports = { getCatalog: getCatalog, getStreams: getStreams };
