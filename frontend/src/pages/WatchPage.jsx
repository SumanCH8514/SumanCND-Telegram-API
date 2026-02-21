import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router-dom";
import VideoPlayer from "../components/VideoPlayer";
import {
  getMedia,
  getMediaById,
  getPlayback,
  savePlayback,
  setWatchlist,
  streamUrl,
  transcodeUrl
} from "../lib/api";
import { formatBytes, formatDuration } from "../lib/format";

function getPreferredSourceType(media) {
  const ext = (media?.extension || "").toLowerCase();
  if (ext === "mp4") return "video/mp4";
  if (ext === "webm") return "video/webm";
  if (ext === "mp3") return "audio/mpeg";
  return undefined;
}

function shouldUseTranscode(media) {
  const ext = (media?.extension || "").toLowerCase();
  return ext === "mkv" || ext === "avi";
}

function WatchPage() {
  const queryClient = useQueryClient();
  const { chatId, messageId } = useParams();
  const [searchParams] = useSearchParams();
  const mediaId = Number(searchParams.get("mediaId") || 0);
  const lastSaveRef = useRef(0);
  const [forceTranscode, setForceTranscode] = useState(false);

  const mediaByIdQuery = useQuery({
    queryKey: ["media", "id", mediaId],
    queryFn: () => getMediaById(mediaId),
    enabled: mediaId > 0
  });

  const fallbackQuery = useQuery({
    queryKey: ["media", "fallback", chatId],
    queryFn: () => getMedia({ chatId, pageSize: 300 }),
    enabled: mediaId <= 0
  });

  const media = useMemo(() => {
    if (mediaByIdQuery.data) {
      return mediaByIdQuery.data;
    }
    const list = fallbackQuery.data?.items || [];
    return list.find((item) => String(item.message_id) === String(messageId));
  }, [mediaByIdQuery.data, fallbackQuery.data, messageId]);

  useEffect(() => {
    setForceTranscode(false);
  }, [media?.id]);

  const playbackQuery = useQuery({
    queryKey: ["playback", media?.id],
    queryFn: () => getPlayback(media.id),
    enabled: Boolean(media?.id)
  });

  const savePlaybackMutation = useMutation({ mutationFn: savePlayback });
  const watchlistMutation = useMutation({
    mutationFn: ({ id, enabled }) => setWatchlist(id, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media"] });
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
      queryClient.invalidateQueries({ queryKey: ["media", "id", mediaId] });
    }
  });

  const handleProgress = useCallback((position, duration) => {
    if (!media?.id) {
      return;
    }
    const now = Date.now();
    if (now - lastSaveRef.current < 5000) {
      return;
    }
    lastSaveRef.current = now;

    savePlaybackMutation.mutate({
      mediaId: media.id,
      positionSeconds: position,
      durationSeconds: Number.isFinite(duration) ? duration : undefined
    });
  }, [media?.id, savePlaybackMutation]);

  if (!media) {
    return <div className="panel p-4 text-sm text-slate-300">Loading media...</div>;
  }

  const useTranscode = forceTranscode || shouldUseTranscode(media);
  const stream = useTranscode ? transcodeUrl(chatId, messageId) : streamUrl(chatId, messageId);
  const sourceType = useTranscode ? "video/mp4" : getPreferredSourceType(media);
  const resumeAt = playbackQuery.data?.position_seconds || 0;

  return (
    <div className="space-y-4">
      <VideoPlayer
        src={stream}
        sourceType={sourceType}
        poster={media.tmdb_backdrop || media.tmdb_poster}
        startAt={resumeAt}
        onProgress={handleProgress}
        onPlaybackError={(error) => {
          if (error?.code === 4 && !useTranscode) {
            setForceTranscode(true);
          }
        }}
      />

      <section className="panel p-4">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-2xl font-bold">{media.tmdb_title || media.file_name}</h1>
            <p className="mt-1 text-sm text-slate-400">{media.chat_title}</p>
          </div>
          <button className="button-muted" onClick={() => watchlistMutation.mutate({ id: media.id, enabled: !media.in_watchlist })}>
            {media.in_watchlist ? "Remove Watchlist" : "Add Watchlist"}
          </button>
        </div>

        <div className="mt-3 grid gap-2 text-sm text-slate-300 md:grid-cols-4">
          <span>Size: {formatBytes(media.size_bytes)}</span>
          <span>Duration: {formatDuration(media.duration_seconds)}</span>
          <span>Resolution: {media.width && media.height ? `${media.width}x${media.height}` : "Unknown"}</span>
          <span>Rating: {media.tmdb_rating ? media.tmdb_rating.toFixed(1) : "-"}</span>
        </div>

        {media.tmdb_overview ? (
          <p className="mt-3 text-sm leading-relaxed text-slate-300">{media.tmdb_overview}</p>
        ) : null}
      </section>
    </div>
  );
}

export default WatchPage;
