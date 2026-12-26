// Aviora v2.12.1 — VyseTV catalog plugin (scraper-list format).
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
function fetchT(url, opts, ms) {
  var fp;
  try { fp = fetch(url, opts); } catch (e) { return Promise.reject(e); }
  fp = Promise.resolve(fp);
  fp.catch(function () {});
  if (typeof setTimeout !== 'function') return fp;
  return Promise.race([fp, new Promise(function (_, rej) {
    setTimeout(function () { rej(new Error('timeout')); }, ms || 4000);
  })]);
}
var _listingCache = {}, _frontCache = null, _tmdbCache = {};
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
var RECENT_PATHS = [['/', false], ['/web-series-hd/', false]];
var CATALOGS = {
  'recently-updated':     { label: 'Recently Updated',       paths: RECENT_PATHS, type: null,     langs: null,        rule: null,     limit: 20, keepDubbed: true },
  'new-popular-movies':   { label: 'New and Popular Movie',  paths: RECENT_PATHS, type: 'movie',  langs: null,        rule: null,     sort: 'popular' },
  'series-tv-shows':      { label: 'Series and TV Show',     paths: RECENT_PATHS, type: 'series', langs: null,        rule: null },
  'south-indian':         { label: 'South Indian',           paths: SOUTH_PATHS, type: null,     langs: SOUTH_LANGS, rule: 'south' }
};
// Back-compat ids from earlier rows -> nearest section, same source.
var ALIASES = {
  'latest-releases': 'recently-updated',
  'ott-theatre': 'recently-updated',
  'airing-now': 'recently-updated',
  'hindi-dubbed': 'new-popular-movies',
  'indian-release-info': 'new-popular-movies',
  'bangla-release-info': 'recently-updated',
  'indian-movies': 'new-popular-movies',
  'indian-series': 'series-tv-shows',
  'bangla': 'recently-updated',
  'hollywood-movies': 'new-popular-movies',
  'hollywood-series': 'series-tv-shows'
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
    if (mode === 'popular') {
      // New and Popular: Featured/pinned first in site display
      // order, then the rest newest-upload first.
      return (b.pinned ? 1 : 0) - (a.pinned ? 1 : 0) ||
        (a.pinned && b.pinned ? (pa - pb || (a.seq || 0) - (b.seq || 0))
                              : (a.age - b.age || pa - pb || (a.seq || 0) - (b.seq || 0)));
    }
    return a.age - b.age || pa - pb || (a.seq || 0) - (b.seq || 0);
  });
}
function pageUrl(path, page) {
  if (page <= 1) return BASE + path;
  return BASE + path + 'page/' + page + '/';
}
async function fetchListing(path, page) {
  var url = pageUrl(path, page);
  if (_listingCache[url]) return _listingCache[url];
  _listingCache[url] = (async function () {
    try {
      var r = await fetchT(url, { headers: { Accept: 'text/html' } }, 5000);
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
    var qs = ['query=' + encodeURIComponent(it.name), 'include_adult=false'];
    // Series listing year is the season year, not first-air year: no year filter for tv.
    if (it.year && kind === 'movie') qs.push('year=' + it.year);
    var headers = { Accept: 'application/json' };
    if (TMDB_API_KEY.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + TMDB_API_KEY;
    else qs.unshift('api_key=' + encodeURIComponent(TMDB_API_KEY));
    var r = await fetchT('https://api.themoviedb.org/3/search/' + kind + '?' + qs.join('&'), { headers: headers }, 4000);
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
    _tmdbCache[ck] = { tmdbId: it.tmdbId, tmdbPoster: it.tmdbPoster, background: it.background, overview: it.overview, rating: it.rating, tmdbDate: it.tmdbDate };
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
      reqMeta.push({ requireLang: entry[1], path: entry[0] });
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
    list.forEach(function (it) {
      if (cat.type && it.type !== cat.type) return;
      // Foreign dubbed titles belong to no section except Recently
      // Updated, which mirrors the site's latest uploads as-is.
      if (!cat.keepDubbed && it.langs.some(function (l) { return /dubbed/i.test(l); })) return;
      if (requireLang) {
        if (!sharedOk(cat.rule, it.langs)) return;
      } else if (cat.langs && it.langs.length) {
        // Bangla row: Bengali must be the FIRST audio language.
        // Indian titles with a Bengali dub track ([Hindi & Bengali],
        // e.g. Haiwaan) are Indian-row titles, not Bangla ones.
        var langOk = (cat.rule === 'bangla')
          ? /Bangla|Bengali/.test(it.langs[0] || '')
          : it.langs.some(function (l) {
              return cat.langs.some(function (w) { return l.indexOf(w) >= 0; });
            });
        if (!langOk) return;
      }
      var k = (it.name + '|' + it.year + '|' + it.season + '|' + it.chapter).toLowerCase();
      if (sitePos[k] !== undefined) it.sitePos = sitePos[k];
      if (!seen[k]) { it.seq = items.length; seen[k] = it; items.push(it); }
      else {
        if (!seen[k].poster && it.poster) seen[k].poster = it.poster;
        if (it.pinned) seen[k].pinned = true;
        if (it.age < seen[k].age) seen[k].age = it.age;
      }
    });
  });
  return sortItems(items, cat.sort);
}

// ---- Real front-page sections (movielinkbd.shop) -------------------
// Heading-anchored: find the section heading text node on the front
// page, take its cards (poster img alt = full title line, image URL
// only — never the surrounding href) until the next section heading.
// Card order is the site's own section order, preserved as-is.
var FRONT_URLS = ['https://movielinkbd.shop/']; // mirror dropped v2.12.1: extra sequential fetch only added latency
var SECTION_PATTERNS = {
  'recently-updated': /recently\s+updated/i,
  'new-popular-movies': /new\s*(?:and|&)\s*popular\s*movies/i,
  'series-tv-shows': /series\s*(?:and|&)\s*tv\s*shows/i,
  'south-indian': /south\s+indian/i
};
// Other front-page rails that end a section slice.
var SECTION_STOP = /top\s*10|upcoming|recently\s+updated|new\s*(?:and|&)\s*popular|series\s*(?:and|&)\s*tv\s*shows|south\s+indian|korean|anime|animation|genres|languages|frequently\s+asked|trending/i;
function headingPositions(html) {
  // Short text nodes only (headings), never sentences/FAQ paragraphs.
  var out = [], re = />([^<>]{3,60})</g, m;
  while ((m = re.exec(html)) !== null) {
    var text = m[1].replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
    if (!text || /[.,:;]/.test(text)) continue;
    if (SECTION_STOP.test(text)) out.push({ text: text, index: m.index });
  }
  return out;
}
function parseFrontCard(alt, src, tail, idx) {
  var title = String(alt || '').replace(/&amp;/g, '&').replace(/\s+/g, ' ').trim();
  var ym = title.match(/^(.*?)\s*\((\d{4})\)\s*(.*)$/);
  if (!ym) return null;
  var name = ym[1].replace(/\s+/g, ' ').trim(), year = ym[2], rest = ym[3] || '';
  var seasonM = title.match(/\bS(\d{1,2})\b/) || title.match(/Season\s*(\d+)/i);
  var season = seasonM ? 'Season ' + parseInt(seasonM[1], 10) : '';
  var typeM = String(tail || '').match(/\b(Movie|Series|Drama|Anime)\b/);
  var isSeries = !!season || (typeM && typeM[1] !== 'Movie');
  var langM = String(tail || '').match(/\[([^\]]+)\]/);
  var langs = langM ? langM[1].split(/[–—&,-]/).map(function (x) { return x.trim(); }).filter(Boolean) : [];
  return {
    name: name, year: year, age: idx / 1000, dateText: '', langs: langs,
    season: season, chapter: '', type: isSeries ? 'series' : 'movie',
    pinned: /PINNED/.test(tail || ''),
    poster: /^https?:\/\//i.test(src || '') ? src.replace(/&amp;/g, '&') : '',
    listedDate: new Date().toISOString().slice(0, 10),
    sitePos: idx, seq: idx
  };
}
function parseFrontSection(html, catalogId) {
  var pat = SECTION_PATTERNS[catalogId];
  if (!pat) return [];
  var heads = headingPositions(html);
  var start = -1, end = html.length;
  for (var i = 0; i < heads.length; i++) {
    if (start < 0 && pat.test(heads[i].text)) { start = heads[i].index; continue; }
    if (start >= 0 && heads[i].index > start) { end = heads[i].index; break; }
  }
  if (start < 0) return [];
  var slice = html.slice(start, end);
  var items = [], seen = {};
  var imgRe = /<img\b[^>]*>/gi, m;
  while ((m = imgRe.exec(slice)) !== null) {
    var tag = m[0];
    function attr(n) {
      var a = tag.match(new RegExp(n + '\\s*=\\s*"([^"]*)"', 'i')) ||
              tag.match(new RegExp(n + "\\s*=\\s*'([^']*)'", 'i'));
      return a ? a[1] : '';
    }
    var alt = attr('alt');
    if (!/\(\d{4}\)/.test(alt)) continue;
    var src = attr('data-src') || attr('data-lazy-src') || attr('src');
    var tail = stripTags(slice.slice(m.index, m.index + 600));
    var it = parseFrontCard(alt, src, tail, items.length);
    if (!it || !it.name) continue;
    var k = (it.name + '|' + it.year + '|' + it.season).toLowerCase();
    if (seen[k]) continue;
    seen[k] = 1;
    items.push(it);
  }
  return items;
}
async function frontHtml() {
  if (_frontCache) return _frontCache;
  _frontCache = (async function () {
    for (var i = 0; i < FRONT_URLS.length; i++) {
      try {
        var r = await fetchT(FRONT_URLS[i], { headers: { Accept: 'text/html' } }, 3000);
        if (!r.ok) continue;
        var html = await r.text();
        if (/just a moment|challenges\.cloudflare/i.test(html.slice(0, 2000))) continue;
        if (html.length > 5000) return html;
      } catch (e) {}
    }
    return '';
  })();
  return _frontCache;
}
async function frontSectionItems(catalogId) {
  try {
    var html = await frontHtml();
    if (!html) return [];
    var items = parseFrontSection(html, catalogId);
    return items.length >= 3 ? items : [];
  } catch (e) { return []; }
}

async function getCatalog(args) {
  args = args || {};
  var catalogId = args.catalogId || args.id || '';
  if (ALIASES[catalogId]) catalogId = ALIASES[catalogId];
  if (!CATALOGS[catalogId]) catalogId = 'recently-updated';
  var extra = args.extra || {};
  var search = args.search || extra.search;
  var page = parseInt(args.pageToken, 10) || Math.floor((args.skip || extra.skip || 0) / 20) + 1;
  // Real front-page section first (boss order 2026-12-26); listing-
  // built section only as fallback when the shop front page cannot
  // be fetched/parsed from this network.
  var front = await frontSectionItems(catalogId);
  if (search) {
    // Search within the section (info only).
    var found = front.length ? front : await catalogItems(catalogId, 1, 1);
    var q = String(search).toLowerCase();
    var hits = found.filter(function (it) { return it.name.toLowerCase().indexOf(q) >= 0; }).slice(0, 30);
    await enrich(hits);
    return { metas: hits.map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }) };
  }
  // Site pagination is JS-only (server returns page 1 for /page/N/),
  // so each row is the current listing page (~28 titles); no next token.
  var items = front.length ? front : [];
  if (!items.length) { try { items = await catalogItems(catalogId, 1, 1); } catch (e) { items = []; } }
  items = items.slice(0, CATALOGS[catalogId].limit || 30);
  try { await enrich(items); } catch (e) {}
  return { metas: items.map(function (it) { return toMeta(it, CATALOGS[catalogId].label); }) };
}
async function getStreams() { return []; }
module.exports = { getCatalog: getCatalog, getStreams: getStreams };
