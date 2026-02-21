import { Link } from "react-router-dom";
import { ClockIcon, DiskIcon, StarIcon } from "./Icons";
import { formatBytes, formatDuration, mediaDisplayTitle, percentProgress } from "../lib/format";

function MediaCard({ media, onToggleWatchlist }) {
  const poster = media.tmdb_poster || media.tmdb_backdrop;
  const progress = percentProgress(media.position_seconds, media.playback_duration || media.duration_seconds);

  return (
    <article className="overflow-hidden rounded-xl border border-slate-800 bg-panelAlt transition hover:border-accent/60">
      <Link to={`/watch/${media.chat_id}/${media.message_id}?mediaId=${media.id}`}>
        <div className="relative aspect-video bg-slate-900">
          {poster ? (
            <img src={poster} alt={media.file_name} className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center bg-gradient-to-tr from-slate-900 to-slate-700 text-sm text-slate-400">
              No Poster
            </div>
          )}
          {progress > 0 ? (
            <div className="absolute bottom-0 left-0 right-0 h-1 bg-slate-700">
              <div className="h-full bg-accentWarm" style={{ width: `${progress}%` }} />
            </div>
          ) : null}
        </div>
      </Link>

      <div className="space-y-2 p-3">
        <h3 className="line-clamp-2 text-sm font-semibold text-slate-100" title={media.file_name}>
          {mediaDisplayTitle(media)}
        </h3>
        <p className="line-clamp-1 text-xs text-slate-400">{media.chat_title}</p>
        <div className="flex items-center justify-between text-xs text-slate-400">
          <span className="inline-flex items-center gap-1">
            <ClockIcon className="h-3.5 w-3.5" />
            {formatDuration(media.duration_seconds)}
          </span>
          <span className="inline-flex items-center gap-1">
            <DiskIcon className="h-3.5 w-3.5" />
            {formatBytes(media.size_bytes)}
          </span>
        </div>
        <button className="button-muted w-full" onClick={() => onToggleWatchlist(media)}>
          <span className="inline-flex items-center gap-2">
            <StarIcon className="h-4 w-4" />
            {media.in_watchlist ? "Remove Watchlist" : "Add to Watchlist"}
          </span>
        </button>
      </div>
    </article>
  );
}

export default MediaCard;
