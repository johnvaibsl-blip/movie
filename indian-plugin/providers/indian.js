// Aviora — VyseTV catalog plugin (scraper-list format).
// Latest Releases: movies + series merged, equal quantity (10 + 10).
// Bangla row: movies + series merged equal (10 + 10), Kolkata/Bangladeshi 70/30 inside.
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
  var p = { with_origin_country: 'IN|BD', sort_by: f + '.desc', 'vote_count.gte': '5' };
  p[f + '.lte'] = today();
  return p;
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
  var both = await Promise.all([
    discover('movie', latestParams('movie'), page),
    discover('tv', latestParams('tv'), page)
  ]);
  var movies = (both[0].results || []).slice(0, 10).map(function (i) { return toMeta(i, 'movie'); });
  var series = (both[1].results || []).slice(0, 10).map(function (i) { return toMeta(i, 'tv'); });
  return { metas: mergeRatio(movies, series), nextPageToken: String(page + 1) };
}
async function bangla(page) {
  function q(type, origin) {
    return discover(type, { with_origin_country: origin, with_original_language: 'bn', sort_by: 'popularity.desc' }, page);
  }
  var all = await Promise.all([q('movie', 'IN'), q('movie', 'BD'), q('tv', 'IN'), q('tv', 'BD')]);
  function take(data, type, n) { return (data.results || []).slice(0, n).map(function (i) { return toMeta(i, type); }); }
  var movies = mergeRatio(take(all[0], 'movie', 7), take(all[1], 'movie', 3));
  var series = mergeRatio(take(all[2], 'tv', 7), take(all[3], 'tv', 3));
  return { metas: mergeRatio(movies, series), nextPageToken: String(page + 1) };
}
async function indian(type, page) {
  var data = await discover(type, { with_origin_country: 'IN', sort_by: 'popularity.desc', 'vote_count.gte': '10' }, page);
  return { metas: (data.results || []).map(function (i) { return toMeta(i, type); }), nextPageToken: String(page + 1) };
}
async function searchCatalog(catalogId, query, page) {
  var types = catalogId === 'latest-releases' || catalogId === 'bangla' ? ['movie', 'tv']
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
  if (catalogId === 'bangla') return bangla(page);
  if (catalogId === 'indian-series') return indian('tv', page);
  return indian('movie', page);
}
async function getStreams() { return []; }
module.exports = { getCatalog: getCatalog, getStreams: getStreams };
