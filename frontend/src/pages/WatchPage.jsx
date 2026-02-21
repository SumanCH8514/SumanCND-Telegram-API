import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useParams, useSearchParams } from "react-router-dom";
import { ClockIcon, DiskIcon, StarIcon, TvIcon } from "../components/Icons";
import VideoPlayer from "../components/VideoPlayer";
import {
  enrichMedia,
  getMedia,
  getMediaById,
  getPlayback,
  probeTranscode,
  savePlayback,
  setWatchlist,
  streamUrl,
  transcodeUrl,
  updateMediaTechnical
} from "../lib/api";
import { formatBytes, formatDuration, mediaDisplayTitle } from "../lib/format";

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
  const [playbackErrorText, setPlaybackErrorText] = useState("");
  const [runtimeMeta, setRuntimeMeta] = useState({ duration: null, width: null, height: null });
  const tmdbEnrichAttemptedRef = useRef(null);
  const transcodeProbeAttemptedRef = useRef(null);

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
    setPlaybackErrorText("");
    setRuntimeMeta({ duration: null, width: null, height: null });
    tmdbEnrichAttemptedRef.current = null;
    transcodeProbeAttemptedRef.current = null;
  }, [media?.id]);

  const playbackQuery = useQuery({
    queryKey: ["playback", media?.id],
    queryFn: () => getPlayback(media.id),
    enabled: Boolean(media?.id)
  });

  const savePlaybackMutation = useMutation({ mutationFn: savePlayback });
  const technicalMutation = useMutation({
    mutationFn: ({ id, payload }) => updateMediaTechnical(id, payload),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media", "id", mediaId] });
      queryClient.invalidateQueries({ queryKey: ["media"] });
    }
  });
  const enrichMutation = useMutation({
    mutationFn: (id) => enrichMedia(id),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media", "id", mediaId] });
      queryClient.invalidateQueries({ queryKey: ["media"] });
    }
  });
  const transcodeProbeMutation = useMutation({
    mutationFn: ({ cId, mId }) => probeTranscode(cId, mId),
    onSuccess: (data) => {
      if (!data?.ok) {
        const detail = String(data?.detail || data?.error || "Unknown transcoding error");
        setPlaybackErrorText(`Transcoding failed: ${detail}`);
      }
    },
    onError: (error) => {
      const detail = String(
        error?.response?.data?.detail
        || error?.response?.data?.error
        || error?.message
        || "Unknown transcoding error"
      );
      setPlaybackErrorText(`Transcoding failed: ${detail}`);
    }
  });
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

  useEffect(() => {
    if (!media?.id || media.tmdb_rating || tmdbEnrichAttemptedRef.current === media.id || enrichMutation.isPending) {
      return;
    }
    tmdbEnrichAttemptedRef.current = media.id;
    enrichMutation.mutate(media.id);
  }, [media?.id, media?.tmdb_rating, enrichMutation]);

  if (!media) {
    return <div className="panel p-4 text-sm text-slate-300">Loading media...</div>;
  }

  const useTranscode = forceTranscode || shouldUseTranscode(media);
  const stream = useTranscode ? transcodeUrl(chatId, messageId) : streamUrl(chatId, messageId);
  const sourceType = useTranscode ? "video/mp4" : getPreferredSourceType(media);
  const resumeAt = playbackQuery.data?.position_seconds || 0;
  const durationDisplay = runtimeMeta.duration || media.duration_seconds || playbackQuery.data?.duration_seconds || null;
  const widthDisplay = runtimeMeta.width || media.width || null;
  const heightDisplay = runtimeMeta.height || media.height || null;

  return (
    <div className="space-y-4">
      <VideoPlayer
        src={stream}
        sourceType={sourceType}
        poster={media.tmdb_backdrop || media.tmdb_poster}
        startAt={resumeAt}
        externalErrorText={playbackErrorText}
        onProgress={handleProgress}
        onMetadata={(meta) => {
          setPlaybackErrorText("");
          setRuntimeMeta({
            duration: meta?.duration || null,
            width: meta?.width || null,
            height: meta?.height || null
          });

          const needDuration = !media.duration_seconds && meta?.duration;
          const needSize = (!media.width || !media.height) && meta?.width && meta?.height;
          if ((needDuration || needSize) && !technicalMutation.isPending) {
            technicalMutation.mutate({
              id: media.id,
              payload: {
                durationSeconds: meta?.duration || undefined,
                width: meta?.width || undefined,
                height: meta?.height || undefined
              }
            });
          }
        }}
        onPlaybackError={(error) => {
          if (error?.code === 4 && !useTranscode) {
            setPlaybackErrorText("This format is not browser-native. Trying transcoding...");
            setForceTranscode(true);
            return;
          }

          if (useTranscode) {
            const probeKey = `${chatId}:${messageId}`;
            if (transcodeProbeAttemptedRef.current !== probeKey && !transcodeProbeMutation.isPending) {
              transcodeProbeAttemptedRef.current = probeKey;
              transcodeProbeMutation.mutate({ cId: chatId, mId: messageId });
              return;
            }
          }

          setPlaybackErrorText(error?.message || "Playback failed.");
        }}
      />

      <section className="panel p-4 sm:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div>
            <h1 className="text-xl font-bold sm:text-2xl">{mediaDisplayTitle(media)}</h1>
            <p className="mt-1 text-sm text-slate-400">{media.chat_title}</p>
          </div>
          <button className="button-muted" onClick={() => watchlistMutation.mutate({ id: media.id, enabled: !media.in_watchlist })}>
            <span className="inline-flex items-center gap-2">
              <StarIcon className="h-4 w-4" />
              {media.in_watchlist ? "Remove Watchlist" : "Add Watchlist"}
            </span>
          </button>
        </div>

        <div className="mt-3 grid gap-2 text-sm text-slate-300 sm:grid-cols-2 xl:grid-cols-4">
          <span className="inline-flex items-center gap-2">
            <DiskIcon className="h-4 w-4 text-accent" />
            Size: {formatBytes(media.size_bytes)}
          </span>
          <span className="inline-flex items-center gap-2">
            <ClockIcon className="h-4 w-4 text-accent" />
            Duration: {formatDuration(durationDisplay)}
          </span>
          <span className="inline-flex items-center gap-2">
            <TvIcon className="h-4 w-4 text-accent" />
            Resolution: {widthDisplay && heightDisplay ? `${widthDisplay}x${heightDisplay}` : "Unknown"}
          </span>
          <span className="inline-flex items-center gap-2">
            <StarIcon className="h-4 w-4 text-accent" />
            Rating: {media.tmdb_rating ? media.tmdb_rating.toFixed(1) : "-"}
          </span>
        </div>

        {media.tmdb_overview ? (
          <p className="mt-3 text-sm leading-relaxed text-slate-300">{media.tmdb_overview}</p>
        ) : null}
      </section>
    </div>
  );
}

export default WatchPage;
