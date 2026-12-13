// Indian First — VyseTV catalog plugin (scraper-list format).
// Lists Indian movies/series from TMDB (origin country IN) as Home rows.
// Catalog only: playback uses VyseTV's own sources via the TMDB id.
//
// Put your own TMDB API key below (themoviedb.org -> Settings -> API).
// A v3 key (32 chars) or a v4 Read Access Token (starts with eyJ) both work.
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

function today() {
  return new Date().toISOString().slice(0, 10);
}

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
    var results = (data.results || []).filter(function (item) {
      if (type === 'tv' && item.origin_country && item.origin_country.length) {
        return item.origin_country.indexOf('IN') >= 0;
      }
      return INDIAN_LANGS.indexOf(item.original_language) >= 0;
    });
    return { metas: results.map(function (i) { return toMeta(i, type); }) };
  }

  var isNew = catalogId.indexOf('-new') >= 0;
  var params = {
    with_origin_country: 'IN',
    include_adult: 'false',
    language: 'en-US',
    page: page
  };
  if (isNew) {
    params.sort_by = (type === 'tv' ? 'first_air_date' : 'primary_release_date') + '.desc';
    params['vote_count.gte'] = '5';
    params[type === 'tv' ? 'first_air_date.lte' : 'primary_release_date.lte'] = today();
  } else {
    params.sort_by = 'popularity.desc';
    params['vote_count.gte'] = '10';
  }
  data = await tmdb('/discover/' + type, params);
  return {
    metas: (data.results || []).map(function (i) { return toMeta(i, type); }),
    nextPageToken: page < (data.total_pages || 1) ? String(page + 1) : undefined
  };
}

// Catalog only — no streams of its own. VyseTV plays these titles from its
// built-in sources using the TMDB id.
async function getStreams() {
  return [];
}

module.exports = { getCatalog: getCatalog, getStreams: getStreams };
