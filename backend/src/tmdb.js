const { parseTitleFromFilename } = require("./parser");

const TMDB_BASE = "https://api.themoviedb.org/3";
const TMDB_IMAGE = "https://image.tmdb.org/t/p/w780";

async function tmdbFetch(path, apiKey, query = {}) {
  const url = new URL(`${TMDB_BASE}${path}`);
  url.searchParams.set("api_key", apiKey);
  Object.entries(query).forEach(([k, v]) => {
    if (v !== undefined && v !== null && String(v) !== "") {
      url.searchParams.set(k, String(v));
    }
  });

  const res = await fetch(url, {
    headers: {
      accept: "application/json"
    }
  });

  if (!res.ok) {
    throw new Error(`TMDB request failed with ${res.status}`);
  }

  return res.json();
}

async function enrichFromFilename(fileName, apiKey) {
  if (!apiKey) {
    return null;
  }

  const parsed = parseTitleFromFilename(fileName);
  if (!parsed.query) {
    return null;
  }

  const endpoint = parsed.mediaType === "tv" ? "/search/tv" : parsed.mediaType === "movie" ? "/search/movie" : "/search/multi";
  const result = await tmdbFetch(endpoint, apiKey, {
    query: parsed.query,
    include_adult: false,
    year: parsed.year
  });

  const best = (result.results || [])[0];
  if (!best) {
    return null;
  }

  const mediaType = best.media_type || parsed.mediaType;
  let details = null;

  if (mediaType === "tv") {
    details = await tmdbFetch(`/tv/${best.id}`, apiKey, { append_to_response: "credits" });
  } else if (mediaType === "movie") {
    details = await tmdbFetch(`/movie/${best.id}`, apiKey, { append_to_response: "credits" });
  }

  return {
    type: mediaType,
    id: best.id,
    title: best.title || best.name,
    overview: best.overview || details?.overview || null,
    rating: typeof best.vote_average === "number" ? best.vote_average : null,
    poster: best.poster_path ? `${TMDB_IMAGE}${best.poster_path}` : null,
    backdrop: best.backdrop_path ? `${TMDB_IMAGE}${best.backdrop_path}` : null,
    extra: {
      cast: details?.credits?.cast?.slice(0, 10) || [],
      seasons: details?.seasons || null,
      episodeHint: parsed.mediaType === "tv" ? { season: parsed.season, episode: parsed.episode } : null
    }
  };
}

module.exports = {
  enrichFromFilename
};
