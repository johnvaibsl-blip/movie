// Indian Bangla — VyseTV catalog plugin (scraper-list format).
// One mixed plugin: Latest (Indian + Bangladeshi) first, then Indian,
// Kolkata (Indian Bengali) and Bangladeshi rows. Catalog only: playback
// uses VyseTV own sources via the TMDB id.
var TMDB_API_KEY = 'ed5702a7eeda648e25bd264142cf108a';
var INDIAN_LANGS = ['hi', 'ta', 'te', 'ml', 'kn', 'bn', 'mr', 'pa', 'gu', 'or', 'as', 'ur'];

function tmdb(path, params) {
  var qs = Object.keys(params || {}).map(function (k) {
    return k + '=' + encodeURIComponent(params[k]);
  });
  var headers = { Accept: 'application/json' };
  if (TMDB_API_KEY.indexOf('eyJ') === 0) {
    headers.Authorization = 'Bearer ' + TMDB_API_KEY;
  } else {
    qs.unshift('api_key=' + encodeURIComponent(TMDB_API_KEY));
  }
  var url = 'https://api.themoviedb.org/3' + path + '?' + qs.join('&');
  return fetch(url, { headers: headers }).then(function (r) {
    if (!r.ok) throw new Error('TMDB HTTP ' + r.status);
    return r.json();
  });
}

function today() { return new Date().toISOString().slice(0, 10); }

function toMeta(item, type) {
  var date = item.release_date || item.first_air_date || '';
  return {
    id: 'tmdb:' + item.id,
    tmdb_id: item.id,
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

// catalog id -> TMDB discover filters. Latest rows sort by release date,
// newest first; the rest by popularity.
function filters(catalogId, type) {
  var dateField = type === 'tv' ? 'first_air_date' : 'primary_release_date';
  if (catalogId.indexOf('latest') === 0) {
    var f = { with_origin_country: 'IN|BD', sort_by: dateField + '.desc', 'vote_count.gte': '5' };
    f[dateField + '.lte'] = today();
    return f;
  }
  if (catalogId.indexOf('kolkata') === 0) {
    return { with_origin_country: 'IN', with_original_language: 'bn', sort_by: 'popularity.desc' };
  }
  if (catalogId.indexOf('bangladeshi') === 0) {
    return { with_origin_country: 'BD', with_original_language: 'bn', sort_by: 'popularity.desc' };
  }
  return { with_origin_country: 'IN', sort_by: 'popularity.desc', 'vote_count.gte': '10' };
}

async function getCatalog(args) {
  args = args || {};
  var catalogId = args.catalogId || args.id || '';
  var extra = args.extra || {};
  var search = args.search || extra.search;
  var type = catalogId.indexOf('series') >= 0 || args.type === 'tv' ? 'tv' : 'movie';
  var page = parseInt(args.pageToken, 10) || Math.floor((args.skip || extra.skip || 0) / 20) + 1;
  var data;

  if (search) {
    data = await tmdb('/search/' + type, {
      query: search, page: page, include_adult: 'false', language: 'en-US'
    });
    var bangla = catalogId.indexOf('kolkata') === 0 || catalogId.indexOf('bangladeshi') === 0;
    var origin = catalogId.indexOf('kolkata') === 0 ? 'IN' : 'BD';
    var results = (data.results || []).filter(function (item) {
      if (bangla) {
        if (item.original_language !== 'bn') return false;
        if (type === 'tv' && item.origin_country && item.origin_country.length) {
          return item.origin_country.indexOf(origin) >= 0;
        }
        return true;
      }
      if (type === 'tv' && item.origin_country && item.origin_country.length) {
        return item.origin_country.indexOf('IN') >= 0 || item.origin_country.indexOf('BD') >= 0;
      }
      return INDIAN_LANGS.indexOf(item.original_language) >= 0;
    });
    return { metas: results.map(function (i) { return toMeta(i, type); }) };
  }

  var params = filters(catalogId, type);
  params.include_adult = 'false';
  params.language = 'en-US';
  params.page = page;
  data = await tmdb('/discover/' + type, params);
  return {
    metas: (data.results || []).map(function (i) { return toMeta(i, type); }),
    nextPageToken: page < (data.total_pages || 1) ? String(page + 1) : undefined
  };
}

async function getStreams() { return []; }

module.exports = { getCatalog: getCatalog, getStreams: getStreams };
