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

function filenameBase(fileName = "") {
  return String(fileName).replace(/\.[^.]+$/, "").trim();
}

function isEpisodeTitleOnly(fileName = "") {
  const base = filenameBase(fileName);
  return /^\d{1,4}\s*[-._]/.test(base) || /^ep(?:isode)?\s*\d{1,4}\b/i.test(base);
}

function buildSearchCandidates(fileName, chatTitle) {
  const parsedFile = parseTitleFromFilename(fileName);
  const parsedChat = chatTitle ? parseTitleFromFilename(chatTitle) : null;
  const candidates = [];

  const preferChatFirst = Boolean(parsedChat?.query) && (parsedFile.mediaType === "tv" || isEpisodeTitleOnly(fileName));
  if (preferChatFirst) {
    candidates.push({
      mediaType: "tv",
      query: parsedChat.query,
      year: parsedChat.year
    });
  }

  if (parsedFile.query) {
    candidates.push({
      mediaType: parsedFile.mediaType || "multi",
      query: parsedFile.query,
      year: parsedFile.year
    });
  }

  if (parsedChat?.query) {
    const mediaType = parsedFile.mediaType === "tv" ? "tv" : parsedChat.mediaType || "multi";
    const duplicate = candidates.some((c) => c.query.toLowerCase() === parsedChat.query.toLowerCase() && c.mediaType === mediaType);
    if (!duplicate) {
      candidates.push({
        mediaType,
        query: parsedChat.query,
        year: parsedChat.year
      });
    }
  }

  return candidates;
}

function pickBestResult(results = []) {
  if (!results.length) {
    return null;
  }
  return [...results].sort((a, b) => {
    const aScore = (a.popularity || 0) + (a.vote_count || 0) * 0.1;
    const bScore = (b.popularity || 0) + (b.vote_count || 0) * 0.1;
    return bScore - aScore;
  })[0];
}

async function enrichFromFilename(fileName, apiKey, options = {}) {
  if (!apiKey) {
    return null;
  }

  const candidates = buildSearchCandidates(fileName, options.chatTitle);
  if (!candidates.length) {
    return null;
  }

  let best = null;
  let parsed = null;
  for (const candidate of candidates) {
    const endpoint = candidate.mediaType === "tv" ? "/search/tv" : candidate.mediaType === "movie" ? "/search/movie" : "/search/multi";
    const searchParams = {
      query: candidate.query,
      include_adult: false
    };
    if (candidate.mediaType === "movie" && candidate.year) {
      searchParams.year = candidate.year;
    }
    if (candidate.mediaType === "tv" && candidate.year) {
      searchParams.first_air_date_year = candidate.year;
    }

    const result = await tmdbFetch(endpoint, apiKey, searchParams);
    const picked = pickBestResult(result.results || []);
    if (!picked) {
      continue;
    }

    best = picked;
    parsed = candidate;
    if (best.poster_path || best.backdrop_path) {
      break;
    }
  }
  if (!best) {
    return null;
  }

  const mediaType = best.media_type || parsed.mediaType || "multi";
  let details = null;

  if (mediaType === "tv") {
    details = await tmdbFetch(`/tv/${best.id}`, apiKey, { append_to_response: "credits" });
  } else if (mediaType === "movie") {
    details = await tmdbFetch(`/movie/${best.id}`, apiKey, { append_to_response: "credits" });
  }

  const genres = (details?.genres || []).map((g) => g?.name).filter(Boolean);
  const originalLanguage = details?.original_language || best?.original_language || null;
  const originCountries = details?.origin_country || [];
  const isAnimated = genres.some((name) => /animation/i.test(String(name)));
  const isJapanese = originalLanguage === "ja" || originCountries.includes("JP");
  const isAnime = Boolean(isAnimated && isJapanese);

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
      genres,
      originalLanguage,
      originCountries,
      isAnime,
      sourceQuery: parsed.query
    }
  };
}

module.exports = {
  enrichFromFilename
};
