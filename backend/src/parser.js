function parseTitleFromFilename(fileName = "") {
  const normalized = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[._]/g, " ")
    .replace(/-/g, " ")
    .replace(/www\s+[a-z0-9.-]+/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  const trimmed = normalized
    .replace(/\b(2160p|1080p|720p|480p|x264|x265|h264|h265|hevc|aac|dts|hindi|eng|english|multi|subs?|webrip|bluray|hdrip|dvdrip)\b.*$/i, "")
    .replace(/\s+/g, " ")
    .trim();

  const episodeMatch = trimmed.match(/(.*?)[\s-]+S(\d{1,2})[\s._-]*(?:E|EP|Episode)\s*(\d{1,2})/i)
    || trimmed.match(/(.*?)[\s-]+S(\d{1,2})E(\d{1,2})/i);
  if (episodeMatch) {
    return {
      mediaType: "tv",
      query: episodeMatch[1].trim(),
      season: Number(episodeMatch[2]),
      episode: Number(episodeMatch[3])
    };
  }

  const seasonOnlyMatch = trimmed.match(/(.*?)[\s-]+S(\d{1,2})(?:\b|[\s-])/i);
  if (seasonOnlyMatch) {
    return {
      mediaType: "tv",
      query: seasonOnlyMatch[1].trim(),
      season: Number(seasonOnlyMatch[2]),
      episode: null
    };
  }

  const yearMatch = trimmed.match(/(.*?)(?:\s|^)(19\d{2}|20\d{2})(?:\s|$)/);
  if (yearMatch) {
    return {
      mediaType: "movie",
      query: yearMatch[1].trim(),
      year: Number(yearMatch[2])
    };
  }

  return {
    mediaType: "multi",
    query: trimmed || normalized
  };
}

module.exports = { parseTitleFromFilename };
