import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import {
  AnimeIcon,
  CloseIcon,
  DownloadIcon,
  FilterIcon,
  MovieIcon,
  PlayIcon,
  SearchIcon,
  SortIcon,
  TvIcon
} from "../components/Icons";
import SearchBar from "../components/SearchBar";
import { downloadUrl, getAllMedia } from "../lib/api";
import { formatBytes } from "../lib/format";

const MODE_META = {
  movies: {
    title: "Movies",
    subtitle: "Grouped by movie name. Open a title to see all available files.",
    Icon: MovieIcon
  },
  tv: {
    title: "TV Series",
    subtitle: "Grouped by series. Episodes are sorted in watch order.",
    Icon: TvIcon
  },
  anime: {
    title: "Anime",
    subtitle: "Grouped by anime title. Episodes are listed episode-wise.",
    Icon: AnimeIcon
  }
};
const NO_POSTER_URL = "https://placehold.co/160x240?text=No+Poster";

function safeJsonParse(value) {
  if (!value) return null;
  try {
    return JSON.parse(value);
  } catch {
    return null;
  }
}

function normalizeTitle(value = "") {
  return String(value).trim().toLowerCase().replace(/\s+/g, " ");
}

function stripTrailingYear(value = "") {
  return String(value)
    .replace(/\s*[\(\[]?(19\d{2}|20\d{2})[\)\]]?\s*$/i, "")
    .trim();
}

function canonicalMovieTitle(value = "") {
  const cleaned = String(value)
    .replace(/\.[^.]+$/, "")
    .replace(/\[[^\]]*\]/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .replace(/[._-]/g, " ")
    .replace(/\bwww\s*[a-z0-9.-]+\b/gi, " ")
    .replace(/\b(19\d{2}|20\d{2})\b/g, " ")
    .replace(/\b\d{3,4}p\b/gi, " ")
    .replace(/\b(4k|8k)\b/gi, " ")
    .replace(/\b(x264|x265|h264|h265|hevc|av1|aac|dts|eac3|ac3|webrip|webdl|bluray|brrip|hdrip|dvdrip|cam|pre[d]?vd)\b/gi, " ")
    .replace(/\b(dual|multi|audio|dubbed|subbed|subs|subtitles)\b/gi, " ")
    .replace(/\b(eng|english|hindi|spanish|espanol|tamil|telugu|malayalam|bengali|korean|japanese)\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();

  return stripTrailingYear(cleaned).replace(/\s+/g, " ").trim();
}

function cleanSeriesTitleFromFile(fileName = "") {
  const value = String(fileName).replace(/\.[^.]+$/, "");
  const seasonEpisode = value.match(/^(.*?)(?:\s*[-_. ]*\bS\d{1,2}\s*E\d{1,3}\b)/i);
  if (seasonEpisode?.[1]) return seasonEpisode[1].replace(/[._]/g, " ").trim();
  return value.replace(/^\s*\d{1,4}\s*[-_. ]*/, "").replace(/[._]/g, " ").trim();
}

function hasEpisodePrefix(fileName = "") {
  return /^\s*\d{1,4}\s*[-_.]/.test(String(fileName));
}

function hasSeasonEpisode(fileName = "") {
  return /\bS\d{1,2}\s*E\d{1,3}\b/i.test(String(fileName));
}

function inferKind(media) {
  const type = String(media?.tmdb_type || "").toLowerCase();
  if (type === "movie" || type === "tv") return type;
  const file = String(media?.file_name || "");
  if (hasSeasonEpisode(file) || hasEpisodePrefix(file)) return "tv";
  if (/\b(19|20)\d{2}\b/.test(file)) return "movie";
  return "unknown";
}

function inferAnime(media) {
  const extra = safeJsonParse(media?.tmdb_extra_json);
  if (extra?.isAnime) return true;

  const kind = inferKind(media);
  const text = `${media?.tmdb_title || ""} ${media?.chat_title || ""} ${media?.file_name || ""}`.toLowerCase();
  if (/\banime\b|\bdonghua\b|\bmanhwa\b/.test(text)) return true;

  const numberedEpisodes = hasEpisodePrefix(media?.file_name || "");
  return kind === "tv" && numberedEpisodes && !hasSeasonEpisode(media?.file_name || "");
}

function parseEpisodeOrder(fileName = "") {
  const se = String(fileName).match(/\bS(\d{1,2})\s*E(\d{1,3})\b/i);
  if (se) return Number(se[1]) * 10000 + Number(se[2]);

  const pref = String(fileName).match(/^\s*(\d{1,4})\s*[-_.]/);
  if (pref) return Number(pref[1]);

  return Number.MAX_SAFE_INTEGER;
}

function fileExtension(file) {
  const ext = String(file?.extension || "").trim().toLowerCase();
  if (ext) return ext;
  const name = String(file?.file_name || "");
  const m = name.match(/\.([a-z0-9]{2,6})$/i);
  return m ? String(m[1]).toLowerCase() : "unknown";
}

function groupTitleForMode(media, mode) {
  if (mode === "movies") {
    return media.tmdb_title || canonicalMovieTitle(media.file_name) || media.file_name;
  }
  return media.tmdb_title || media.chat_title || cleanSeriesTitleFromFile(media.file_name) || media.file_name;
}

function groupKeyForMode(media, mode, resolvedTitle) {
  if (mode === "movies") {
    const tmdbId = Number(media?.tmdb_id || 0);
    if (tmdbId > 0) {
      return `movie:${tmdbId}`;
    }
    const fromTmdbTitle = canonicalMovieTitle(media?.tmdb_title || "");
    const canonical = fromTmdbTitle || canonicalMovieTitle(media?.file_name || "") || canonicalMovieTitle(resolvedTitle);
    return normalizeTitle(canonical || resolvedTitle);
  }
  return normalizeTitle(resolvedTitle);
}

function includeInMode(media, mode) {
  const kind = inferKind(media);
  const anime = inferAnime(media);
  if (mode === "movies") return kind === "movie" && !anime;
  if (mode === "tv") return kind === "tv" && !anime;
  if (mode === "anime") return anime;
  return false;
}

function CatalogPage({ mode = "movies" }) {
  const [q, setQ] = useState("");
  const [page, setPage] = useState(1);
  const [activeGroupKey, setActiveGroupKey] = useState(null);
  const [modalFileQuery, setModalFileQuery] = useState("");
  const [modalExtFilter, setModalExtFilter] = useState("all");
  const [modalSort, setModalSort] = useState("recommended");
  const meta = MODE_META[mode] || MODE_META.movies;
  const SectionIcon = meta.Icon || MovieIcon;
  const pageSize = 20;

  const mediaQuery = useQuery({
    queryKey: ["catalog", mode],
    queryFn: () => getAllMedia({ videosOnly: true }),
    staleTime: 30_000
  });

  const groups = useMemo(() => {
    const all = mediaQuery.data?.items || [];
    const filtered = all.filter((item) => includeInMode(item, mode));
    const lookup = new Map();

    for (const item of filtered) {
      const title = groupTitleForMode(item, mode);
      if (!title) continue;

      const key = groupKeyForMode(item, mode, title);
      const existing = lookup.get(key);
      if (!existing) {
        lookup.set(key, {
          key,
          title: mode === "movies" ? canonicalMovieTitle(title) || title : title,
          poster: item.tmdb_poster || item.tmdb_backdrop || null,
          files: [item]
        });
      } else {
        if (!existing.title && title) {
          existing.title = title;
        }
        // Prefer canonical TMDB title when available.
        if (item.tmdb_title && existing.title !== item.tmdb_title) {
          existing.title = item.tmdb_title;
        }
        existing.poster = existing.poster || item.tmdb_poster || item.tmdb_backdrop || null;
        existing.files.push(item);
      }
    }

    const query = q.trim().toLowerCase();
    const list = Array.from(lookup.values())
      .map((group) => {
        const files = [...group.files].sort((a, b) => {
          if (mode === "movies") {
            return (b.size_bytes || 0) - (a.size_bytes || 0);
          }
          const orderA = parseEpisodeOrder(a.file_name);
          const orderB = parseEpisodeOrder(b.file_name);
          if (orderA !== orderB) return orderA - orderB;
          return String(a.file_name || "").localeCompare(String(b.file_name || ""));
        });
        return { ...group, files };
      })
      .filter((group) => {
        if (!query) return true;
        if (group.title.toLowerCase().includes(query)) return true;
        return group.files.some((f) => String(f.file_name || "").toLowerCase().includes(query));
      })
      .sort((a, b) => a.title.localeCompare(b.title));

    return list;
  }, [mediaQuery.data?.items, mode, q]);

  const totalPages = Math.max(1, Math.ceil(groups.length / pageSize));
  const activeGroup = useMemo(
    () => groups.find((group) => group.key === activeGroupKey) || null,
    [groups, activeGroupKey]
  );
  const modalExtOptions = useMemo(() => {
    if (!activeGroup) return [];
    const set = new Set();
    for (const file of activeGroup.files) {
      set.add(fileExtension(file));
    }
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [activeGroup]);
  const visibleModalFiles = useMemo(() => {
    if (!activeGroup) return [];
    const query = modalFileQuery.trim().toLowerCase();
    const filtered = activeGroup.files.filter((file) => {
      const ext = fileExtension(file);
      if (modalExtFilter !== "all" && ext !== modalExtFilter) {
        return false;
      }
      if (!query) {
        return true;
      }
      const hay = `${file.file_name || ""} ${file.chat_title || ""}`.toLowerCase();
      return hay.includes(query);
    });

    const files = [...filtered];
    const byNameAsc = (a, b) => String(a.file_name || "").localeCompare(String(b.file_name || ""));
    const byNameDesc = (a, b) => String(b.file_name || "").localeCompare(String(a.file_name || ""));
    const bySizeAsc = (a, b) => Number(a.size_bytes || 0) - Number(b.size_bytes || 0);
    const bySizeDesc = (a, b) => Number(b.size_bytes || 0) - Number(a.size_bytes || 0);
    const byDateAsc = (a, b) => Number(a.added_at || 0) - Number(b.added_at || 0);
    const byDateDesc = (a, b) => Number(b.added_at || 0) - Number(a.added_at || 0);

    if (modalSort === "name_asc") files.sort(byNameAsc);
    if (modalSort === "name_desc") files.sort(byNameDesc);
    if (modalSort === "size_asc") files.sort(bySizeAsc);
    if (modalSort === "size_desc") files.sort(bySizeDesc);
    if (modalSort === "date_asc") files.sort(byDateAsc);
    if (modalSort === "date_desc") files.sort(byDateDesc);

    return files;
  }, [activeGroup, modalExtFilter, modalFileQuery, modalSort]);
  const paginatedGroups = useMemo(() => {
    const start = (page - 1) * pageSize;
    return groups.slice(start, start + pageSize);
  }, [groups, page]);

  useEffect(() => {
    setPage(1);
    setActiveGroupKey(null);
  }, [mode, q]);

  useEffect(() => {
    setModalFileQuery("");
    setModalExtFilter("all");
    setModalSort("recommended");
  }, [activeGroupKey]);

  useEffect(() => {
    if (page > totalPages) {
      setPage(totalPages);
    }
  }, [page, totalPages]);

  useEffect(() => {
    if (!activeGroupKey) {
      return undefined;
    }

    const onEsc = (event) => {
      if (event.key === "Escape") {
        setActiveGroupKey(null);
      }
    };

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    window.addEventListener("keydown", onEsc);

    return () => {
      document.body.style.overflow = previousOverflow;
      window.removeEventListener("keydown", onEsc);
    };
  }, [activeGroupKey]);

  return (
    <div className="space-y-4">
      <section className="panel space-y-3 p-4 sm:p-5">
        <h1 className="inline-flex items-center gap-2 text-xl font-bold sm:text-2xl">
          <SectionIcon className="h-6 w-6 text-accent" />
          {meta.title}
        </h1>
        <p className="text-sm text-slate-300">{meta.subtitle}</p>
        <SearchBar value={q} onChange={setQ} placeholder={`Search ${meta.title}`} />
        <p className="text-xs text-slate-400">
          {groups.length} item(s) total. Showing up to {pageSize} per page.
        </p>
      </section>

      {mediaQuery.isLoading ? (
        <div className="panel p-4 text-sm text-slate-300">Loading {meta.title.toLowerCase()}...</div>
      ) : null}

      <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4 xl:grid-cols-5">
        {paginatedGroups.map((group) => {
          const posterSrc = group.poster || NO_POSTER_URL;
          return (
            <section key={group.key} className="panel overflow-hidden">
              <button
                className="w-full text-left"
                onClick={() => setActiveGroupKey(group.key)}
              >
                <div className="flex justify-center p-3 pb-0">
                  <div className="h-[240px] w-[160px] overflow-hidden rounded-md bg-slate-800">
                    <img
                      src={posterSrc}
                      alt={group.title}
                      width={160}
                      height={240}
                      className="block h-[240px] w-[160px] object-cover object-center"
                      loading="lazy"
                      onError={(e) => {
                        if (e.currentTarget.src !== NO_POSTER_URL) {
                          e.currentTarget.src = NO_POSTER_URL;
                        }
                      }}
                    />
                  </div>
                </div>
                <div className="space-y-1 p-3">
                  <h2 className="line-clamp-2 text-sm font-semibold text-slate-100 sm:text-base">{group.title}</h2>
                  <p className="text-xs text-slate-400">{group.files.length} file(s)</p>
                  <span className="inline-flex items-center gap-1 text-xs text-accent">
                    <PlayIcon className="h-3.5 w-3.5" />
                    Open Files
                  </span>
                </div>
              </button>
            </section>
          );
        })}
      </div>

      {totalPages > 1 ? (
        <section className="panel flex items-center justify-between gap-2 p-3 sm:p-4">
          <button
            className="button-muted"
            onClick={() => setPage((p) => Math.max(1, p - 1))}
            disabled={page <= 1}
          >
            Prev
          </button>
          <div className="text-sm text-slate-300">
            Page {page} / {totalPages}
          </div>
          <button
            className="button-muted"
            onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
            disabled={page >= totalPages}
          >
            Next
          </button>
        </section>
      ) : null}

      {!mediaQuery.isLoading && !groups.length ? (
        <div className="panel p-4 text-sm text-slate-300">No items found.</div>
      ) : null}

      {activeGroup ? (
        <div className="fixed inset-0 z-50">
          <button
            type="button"
            aria-label="Close files modal"
            className="absolute inset-0 bg-black/65"
            onClick={() => setActiveGroupKey(null)}
          />

          <div className="relative mx-2 my-2 flex h-[calc(100dvh-1rem)] w-[calc(100vw-1rem)] flex-col overflow-hidden rounded-xl border border-slate-700 bg-panel shadow-2xl sm:mx-auto sm:my-6 sm:h-[min(92dvh,760px)] sm:w-[min(96vw,900px)] sm:rounded-2xl">
            <header className="flex items-start justify-between gap-3 border-b border-slate-800 p-3 sm:p-4">
              <div className="min-w-0">
                <h2 className="line-clamp-2 text-base font-semibold text-slate-100 sm:text-lg">{activeGroup.title}</h2>
                <p className="mt-1 text-xs text-slate-400">{activeGroup.files.length} file(s)</p>
              </div>
              <button className="button-muted shrink-0 px-2.5 py-2 sm:px-3" onClick={() => setActiveGroupKey(null)}>
                <span className="inline-flex items-center gap-2">
                  <CloseIcon className="h-4 w-4" />
                  <span className="hidden sm:inline">Close</span>
                </span>
              </button>
            </header>

            <div className="border-b border-slate-800 p-3 sm:p-4">
              <div className="grid gap-2 sm:grid-cols-[1fr_auto_auto]">
                <label className="relative block">
                  <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <input
                    className="input input-with-icon"
                    value={modalFileQuery}
                    onChange={(e) => setModalFileQuery(e.target.value)}
                    placeholder="Search files"
                  />
                </label>
                <label className="relative block sm:w-40">
                  <FilterIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select
                    className="input input-with-icon"
                    value={modalExtFilter}
                    onChange={(e) => setModalExtFilter(e.target.value)}
                  >
                    <option value="all">All Types</option>
                    {modalExtOptions.map((ext) => (
                      <option key={ext} value={ext}>{ext.toUpperCase()}</option>
                    ))}
                  </select>
                </label>
                <label className="relative block sm:w-48">
                  <SortIcon className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                  <select
                    className="input input-with-icon"
                    value={modalSort}
                    onChange={(e) => setModalSort(e.target.value)}
                  >
                    <option value="recommended">Sort: Recommended</option>
                    <option value="name_asc">Name A-Z</option>
                    <option value="name_desc">Name Z-A</option>
                    <option value="size_desc">Size High-Low</option>
                    <option value="size_asc">Size Low-High</option>
                    <option value="date_desc">Newest First</option>
                    <option value="date_asc">Oldest First</option>
                  </select>
                </label>
              </div>
              <p className="mt-2 text-xs text-slate-400">
                Showing {visibleModalFiles.length} of {activeGroup.files.length} files
              </p>
            </div>

            <div className="flex-1 overflow-y-auto overscroll-contain p-3 pb-4 sm:p-4">
              <div className="space-y-2">
                {visibleModalFiles.map((file) => (
                  <div
                    key={file.id}
                    className="flex flex-col items-stretch gap-2 rounded-lg border border-slate-700 bg-panelAlt p-2 text-sm transition hover:border-accent/60 sm:flex-row sm:items-center"
                  >
                    <Link
                      to={`/watch/${file.chat_id}/${file.message_id}?mediaId=${file.id}`}
                      className="min-w-0 flex-1 px-2 py-1"
                      onClick={() => setActiveGroupKey(null)}
                    >
                      <div className="line-clamp-2 inline-flex items-center gap-2 text-slate-100">
                        <PlayIcon className="h-4 w-4 text-accent" />
                        {file.file_name}
                      </div>
                      <div className="mt-1 text-xs text-slate-400">{formatBytes(file.size_bytes)}</div>
                    </Link>
                    <a
                      href={downloadUrl(file.chat_id, file.message_id)}
                      download={file.file_name || "media-file"}
                      className="button-muted w-full shrink-0 px-3 py-2 text-xs sm:w-auto"
                    >
                      <span className="inline-flex items-center gap-1">
                        <DownloadIcon className="h-3.5 w-3.5" />
                        Download
                      </span>
                    </a>
                  </div>
                ))}
                {!visibleModalFiles.length ? (
                  <div className="rounded-lg border border-slate-700 bg-panelAlt px-3 py-4 text-sm text-slate-400">
                    No files match your filters.
                  </div>
                ) : null}
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

export default CatalogPage;
