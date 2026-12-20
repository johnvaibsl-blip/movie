// Aviora v2.4.2 — VyseTV catalog plugin (scraper-list format).
// Legal data only: TMDB discover, sorted by release/air date desc (newest first).
// No vote_count gate (that hid brand-new releases until votes arrived).
// Latest & Airing (merged row): IN+BD latest movies 10 + series 10
// (5 newest series + 5 series with an episode aired in the last 14 days,
// deduped). OTT & Theatre: digital/theatrical movie releases (TMDB release
// types 3|4, region IN). Bangla: 10+10, Kolkata/BD 70/30. Total 5 rows.
// Catalog only: playback uses VyseTV own sources via the TMDB id.
var TMDB_API_KEY = 'ed5702a7eeda648e25bd264142cf108a';
var INDIAN_LANGS = ['hi', 'ta', 'te', 'ml', 'kn', 'bn', 'mr', 'pa', 'gu', 'or', 'as', 'ur'];

function tmdb(path, params) {
  var qs = Object.keys(params || {}).map(function (k) { return k + '=' + encodeURIComponent(params[k]); });
  var headers = { Accept: 'application/json' };
  if (TMDB_API_KEY.indexOf('eyJ') === 0) headers.Authorization = 'Bearer ' + TMDB_API_KEY;
  else qs.unshift('api_key=' + encodeURIComponent(TMDB_API_KEY));
  return fetch('https://api.themoviedb.org/3' + path + '?' + qs.join('&'), { headers: headers }).then(function (r) {
    if (!r.ok) throw new Error('TMDB HTTP ' + r.status);
    return r.json();
  });
}
function today() { return new Date().toISOString().slice(0, 10); }
function daysAgo(n) { var d = new Date(); d.setDate(d.getDate() - n); return d.toISOString().slice(0, 10); }
// Drop poster-less entries (usually incomplete TMDB records for unreleased titles).
function withPoster(list) { return list.filter(function (i) { return i.poster_path; }); }
function toMeta(item, type) {
  var date = item.release_date || item.first_air_date || '';
  return {
    id: 'tmdb:' + item.id, tmdb_id: item.id,
    type: type === 'tv' ? 'series' : 'movie',
    name: item.title || item.name || 'Untitled',
    poster: item.poster_path ? 'https://image.tmdb.org/t/p/w500' + item.poster_path : undefined,
    background: item.backdrop_path ? 'https://image.tmdb.org/t/p/w1280' + item.backdrop_path : undefined,
    description: item.overview || undefined,
    releaseInfo: date ? date.slice(0, 4) : undefined,
    released: date ? date + 'T00:00:00.000Z' : undefined,
    imdbRating: item.vote_average ? String(item.vote_average.toFixed(1)) : undefined
  };
}
function discover(type, params, page) {
  var p = { include_adult: 'false', language: 'en-US', page: page };
  Object.keys(params).forEach(function (k) { p[k] = params[k]; });
  return tmdb('/discover/' + type, p);
}
function latestParams(type) {
  var f = type === 'tv' ? 'first_air_date' : 'primary_release_date';
  var p = { with_origin_country: 'IN|BD', sort_by: f + '.desc' };
  p[f + '.lte'] = today();
  p[f + '.gte'] = daysAgo(365);
  return p;
}
// Digital (OTT, type 4) releases by DIGITAL date. Sorting/filtering by
// primary_release_date (theatre date) buried movies whose digital release
// came weeks after theatre (e.g. Udta Teer: theatre 2026-10-23, Netflix
// 2026-12-18). release_date + type 4 tracks the digital drop itself.
function digitalParams() {
  return {
    with_origin_country: 'IN|BD', region: 'IN', with_release_type: '4',
    sort_by: 'release_date.desc',
    'release_date.lte': today(), 'release_date.gte': daysAgo(90)
  };
}
function theatreParams() {
  return {
    with_origin_country: 'IN|BD', region: 'IN', with_release_type: '3',
    sort_by: 'primary_release_date.desc',
    'primary_release_date.lte': today(), 'primary_release_date.gte': daysAgo(60)
  };
}

// Ranked digital drops for page 1: last 30 days of digital releases,
// with the last 14 days ordered by popularity so known titles surface
// above obscure same-day entries, then the rest by digital date desc.
async function digitalRanked() {
  var params = digitalParams();
  params['release_date.gte'] = daysAgo(30);
  var pages = await Promise.all([
    discover('movie', params, 1),
    discover('movie', params, 2),
    discover('movie', params, 3)
  ]);
  var seen = {}, items = [];
  pages.forEach(function (d) {
    withPoster(d.results || []).forEach(function (i) {
      if (!seen[i.id]) { seen[i.id] = 1; items.push(i); }
    });
  });
  var cutoff = daysAgo(14);
  var recent = items.filter(function (i) { return (i.release_date || '') >= cutoff; });
  var older = items.filter(function (i) { return (i.release_date || '') < cutoff; });
  recent.sort(function (a, b) { return (b.popularity || 0) - (a.popularity || 0); });
  older.sort(function (a, b) { return (b.release_date || '') < (a.release_date || '') ? -1 : 1; });
  return recent.concat(older);
}
// Recent OTT (digital) + theatrical movie releases, IN/BD: digital first
// (14) merged with theatre (6), deduped by TMDB id.
async function ottTheatre(page) {
  var all = await Promise.all([
    page === 1 ? digitalRanked() : discover('movie', digitalParams(), page).then(function (d) { return withPoster(d.results || []); }),
    discover('movie', theatreParams(), page)
  ]);
  var digital = all[0];
  var theatre = withPoster(all[1].results || []);
  var merged = [];
  // Interleave keeping digital dominant: take in ratio blocks via mergeRatio
  // on pre-sliced, deduped lists.
  var dSeen = {}, dList = [], tList = [];
  digital.forEach(function (i) { if (!dSeen[i.id] && dList.length < 14) { dSeen[i.id] = 1; dList.push(i); } });
  theatre.forEach(function (i) { if (!dSeen[i.id] && tList.length < 6) { dSeen[i.id] = 1; tList.push(i); } });
  merged = mergeRatio(dList, tList);
  return { metas: merged.map(function (i) { return toMeta(i, 'movie'); }), nextPageToken: String(page + 1) };
}
// Series (IN/BD) with an episode aired in the last 14 days, newest first.
function airingParams() {
  return {
    with_origin_country: 'IN|BD', sort_by: 'first_air_date.desc',
    'air_date.gte': daysAgo(14), 'air_date.lte': today()
  };
}
// Interleave two lists keeping the a:b ratio (e.g. 14:6 = 70/30, 10:10 = 50/50).
function mergeRatio(a, b) {
  var out = [], i = 0, j = 0, total = a.length + b.length;
  while (out.length < total) {
    var wantA = Math.round((out.length + 1) * a.length / total);
    if (i < a.length && (j >= b.length || i < wantA)) out.push(a[i++]);
    else out.push(b[j++]);
  }
  return out;
}
async function latestReleases(page) {
  var all = await Promise.all([
    discover('movie', latestParams('movie'), page),
    page === 1 ? digitalRanked() : discover('movie', digitalParams(), page).then(function (d) { return withPoster(d.results || []); }),
    discover('tv', latestParams('tv'), page),
    discover('tv', airingParams(), page)
  ]);
  // Movie half: 5 newest by theatre/primary date + 5 newest digital (OTT)
  // drops, deduped, backfilled from either list.
  var mSeen = {}, movieRaw = [];
  function takeMovie(list, n) {
    for (var i = 0; i < list.length && n > 0; i++) {
      if (!mSeen[list[i].id]) { mSeen[list[i].id] = 1; movieRaw.push(list[i]); n--; }
    }
  }
  var newestMovies = withPoster(all[0].results || []);
  var digitalMovies = all[1];
  takeMovie(digitalMovies, 5); takeMovie(newestMovies, 5);
  if (movieRaw.length < 10) { takeMovie(digitalMovies, 10 - movieRaw.length); takeMovie(newestMovies, 10 - movieRaw.length); }
  var movies = movieRaw.slice(0, 10).map(function (i) { return toMeta(i, 'movie'); });
  // Series half: 5 newest + 5 airing now, deduped by TMDB id, backfilled
  // from either list if one side runs short.
  var newest = withPoster(all[2].results || []);
  var airing = withPoster(all[3].results || []);
  var seen = {}, seriesRaw = [];
  function take(list, n) {
    for (var i = 0; i < list.length && n > 0; i++) {
      if (!seen[list[i].id]) { seen[list[i].id] = 1; seriesRaw.push(list[i]); n--; }
    }
  }
  take(newest, 5); take(airing, 5);
  if (seriesRaw.length < 10) { take(newest, 10 - seriesRaw.length); take(airing, 10 - seriesRaw.length); }
  var series = seriesRaw.slice(0, 10).map(function (i) { return toMeta(i, 'tv'); });
  return { metas: mergeRatio(movies, series), nextPageToken: String(page + 1) };
}
async function bangla(page) {
  function q(type, origin) {
    var f = type === 'tv' ? 'first_air_date' : 'primary_release_date';
    var p = { with_origin_country: origin, with_original_language: 'bn', sort_by: f + '.desc' };
    p[f + '.lte'] = today();
    return discover(type, p, page);
  }
  var all = await Promise.all([q('movie', 'IN'), q('movie', 'BD'), q('tv', 'IN'), q('tv', 'BD')]);
  function take(data, type, n) { return withPoster(data.results || []).slice(0, n).map(function (i) { return toMeta(i, type); }); }
  var movies = mergeRatio(take(all[0], 'movie', 7), take(all[1], 'movie', 3));
  var series = mergeRatio(take(all[2], 'tv', 7), take(all[3], 'tv', 3));
  return { metas: mergeRatio(movies, series), nextPageToken: String(page + 1) };
}
async function indian(type, page) {
  var f = type === 'tv' ? 'first_air_date' : 'primary_release_date';
  var p = { with_origin_country: 'IN', sort_by: f + '.desc' };
  p[f + '.lte'] = today();
  p[f + '.gte'] = daysAgo(730);
  var data = await discover(type, p, page);
  return { metas: withPoster(data.results || []).map(function (i) { return toMeta(i, type); }), nextPageToken: String(page + 1) };
}
async function searchCatalog(catalogId, query, page) {
  var types = catalogId === 'latest-releases' || catalogId === 'bangla' ? ['movie', 'tv']
    : catalogId === 'airing-now' ? ['tv'] : catalogId === 'ott-theatre' ? ['movie']
    : [catalogId.indexOf('series') >= 0 ? 'tv' : 'movie'];
  var all = [];
  for (var t = 0; t < types.length; t++) {
    var type = types[t];
    var data = await tmdb('/search/' + type, { query: query, page: page, include_adult: 'false', language: 'en-US' });
    var banglaRow = catalogId === 'bangla';
    (data.results || []).forEach(function (item) {
      var ok;
      if (banglaRow) ok = item.original_language === 'bn';
      else if (type === 'tv' && item.origin_country && item.origin_country.length)
        ok = item.origin_country.indexOf('IN') >= 0 || item.origin_country.indexOf('BD') >= 0;
      else ok = INDIAN_LANGS.indexOf(item.original_language) >= 0;
      if (ok) all.push(toMeta(item, type));
    });
  }
  return { metas: all };
}
async function getCatalog(args) {
  args = args || {};
  var catalogId = args.catalogId || args.id || '';
  var extra = args.extra || {};
  var search = args.search || extra.search;
  var page = parseInt(args.pageToken, 10) || Math.floor((args.skip || extra.skip || 0) / 20) + 1;
  if (search) return searchCatalog(catalogId, search, page);
  if (catalogId === 'latest-releases') return latestReleases(page);
  if (catalogId === 'ott-theatre') return ottTheatre(page);
  if (catalogId === 'airing-now') return latestReleases(page);
  if (catalogId === 'bangla') return bangla(page);
  if (catalogId === 'indian-series') return indian('tv', page);
  return indian('movie', page);
}
async function getStreams() { return []; }
module.exports = { getCatalog: getCatalog, getStreams: getStreams };
