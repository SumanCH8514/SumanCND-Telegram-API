export function formatBytes(bytes) {
  if (!bytes && bytes !== 0) return "-";
  if (bytes < 1024) return `${bytes} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let value = bytes / 1024;
  let i = 0;
  while (value >= 1024 && i < units.length - 1) {
    value /= 1024;
    i += 1;
  }
  return `${value.toFixed(value >= 10 ? 0 : 1)} ${units[i]}`;
}

export function formatDuration(seconds) {
  if (!seconds && seconds !== 0) return "--:--";
  const total = Math.floor(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) {
    return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
  }
  return `${m}:${String(s).padStart(2, "0")}`;
}

export function percentProgress(position, duration) {
  if (!duration || duration <= 0) return 0;
  return Math.max(0, Math.min(100, (position / duration) * 100));
}

function isEpisodeLikeFileName(fileName = "") {
  const value = String(fileName);
  return /^\s*\d{1,4}\s*[-_.]/.test(value)
    || /\bS\d{1,2}\s*E\d{1,3}\b/i.test(value)
    || /\b(?:EP|Episode)\s*\d{1,3}\b/i.test(value);
}

export function mediaDisplayTitle(media) {
  const fileName = media?.file_name || "";
  const tmdbTitle = media?.tmdb_title || "";
  const mediaType = String(media?.tmdb_type || "").toLowerCase();

  // Episode entries should keep their episode-level filename/title.
  if (mediaType === "tv" || isEpisodeLikeFileName(fileName)) {
    return fileName || tmdbTitle || "Unknown";
  }

  // Movies should prefer canonical TMDB title.
  if (mediaType === "movie") {
    return tmdbTitle || fileName || "Unknown";
  }

  return tmdbTitle || fileName || "Unknown";
}
