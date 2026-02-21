function parseTitleFromFilename(fileName = "") {
  const clean = fileName
    .replace(/\.[^.]+$/, "")
    .replace(/[._]/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  const episodeMatch = clean.match(/(.*)\sS(\d{1,2})E(\d{1,2})/i);
  if (episodeMatch) {
    return {
      mediaType: "tv",
      query: episodeMatch[1].trim(),
      season: Number(episodeMatch[2]),
      episode: Number(episodeMatch[3])
    };
  }

  const yearMatch = clean.match(/(.*)\s(19\d{2}|20\d{2})$/);
  if (yearMatch) {
    return {
      mediaType: "movie",
      query: yearMatch[1].trim(),
      year: Number(yearMatch[2])
    };
  }

  return {
    mediaType: "multi",
    query: clean
  };
}

module.exports = { parseTitleFromFilename };
