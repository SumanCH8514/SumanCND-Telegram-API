import { useEffect, useMemo, useRef, useState } from "react";

function VideoPlayer({
  src,
  sourceType,
  poster,
  onProgress,
  onMetadata,
  onPlaybackError,
  startAt = 0,
  externalErrorText = ""
}) {
  const videoRef = useRef(null);
  const onProgressRef = useRef(onProgress);
  const onMetadataRef = useRef(onMetadata);
  const onPlaybackErrorRef = useRef(onPlaybackError);
  const [errorText, setErrorText] = useState("");
  const [playbackRate, setPlaybackRate] = useState(1);

  useEffect(() => {
    onProgressRef.current = onProgress;
  }, [onProgress]);

  useEffect(() => {
    onMetadataRef.current = onMetadata;
  }, [onMetadata]);

  useEffect(() => {
    onPlaybackErrorRef.current = onPlaybackError;
  }, [onPlaybackError]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) {
      return;
    }

    setErrorText("");
    video.playbackRate = playbackRate;
    video.src = src;
    if (poster) {
      video.poster = poster;
    } else {
      video.removeAttribute("poster");
    }

    const onLoadedMetadata = () => {
      onMetadataRef.current?.({
        duration: Number.isFinite(video.duration) ? video.duration : null,
        width: video.videoWidth || null,
        height: video.videoHeight || null
      });
      if (startAt > 0) {
        try {
          video.currentTime = startAt;
        } catch {
          // Ignore if browser rejects early seek.
        }
      }
    };

    const onTimeUpdate = () => {
      onProgressRef.current?.(video.currentTime || 0, video.duration || 0);
    };

    const onError = () => {
      const err = video.error;
      const payload = { code: err?.code || null, message: err?.message || "Playback failed." };
      onPlaybackErrorRef.current?.(payload);
      if (payload.code === 4) {
        setErrorText("Playback format is unsupported or transcoding failed. Restart backend and verify ffmpeg is running.");
      } else {
        setErrorText(payload.message);
      }
    };

    video.addEventListener("loadedmetadata", onLoadedMetadata);
    video.addEventListener("timeupdate", onTimeUpdate);
    video.addEventListener("error", onError);

    video.load();

    return () => {
      video.removeEventListener("loadedmetadata", onLoadedMetadata);
      video.removeEventListener("timeupdate", onTimeUpdate);
      video.removeEventListener("error", onError);
    };
  }, [src, sourceType, poster, startAt, playbackRate]);

  const supportsPiP = useMemo(
    () => typeof document !== "undefined" && "pictureInPictureEnabled" in document,
    []
  );

  const togglePictureInPicture = async () => {
    const video = videoRef.current;
    if (!video || !supportsPiP) {
      return;
    }
    try {
      if (document.pictureInPictureElement) {
        await document.exitPictureInPicture();
      } else {
        await video.requestPictureInPicture();
      }
    } catch {
      // Ignore PiP errors.
    }
  };

  const displayErrorText = externalErrorText || errorText;

  return (
    <div className="panel overflow-hidden p-2 sm:p-3">
      <div className="mb-2 flex flex-wrap items-center justify-end gap-2 px-1">
        <label className="text-xs text-slate-300">
          Speed
          <select
            className="ml-2 rounded border border-slate-600 bg-slate-900 px-2 py-1 text-xs text-slate-100"
            value={playbackRate}
            onChange={(e) => setPlaybackRate(Number(e.target.value))}
          >
            <option value={0.5}>0.5x</option>
            <option value={1}>1x</option>
            <option value={1.25}>1.25x</option>
            <option value={1.5}>1.5x</option>
            <option value={2}>2x</option>
          </select>
        </label>
        <button
          type="button"
          className="rounded border border-slate-600 bg-slate-900 px-2 py-1 text-xs text-slate-100 disabled:opacity-50"
          onClick={togglePictureInPicture}
          disabled={!supportsPiP}
        >
          PiP
        </button>
      </div>

      <div className="relative h-[210px] w-full overflow-hidden rounded-lg bg-black sm:h-[320px] lg:h-[460px]">
        <video
          ref={videoRef}
          controls
          playsInline
          preload="metadata"
          className="h-full w-full bg-black object-contain"
        />
      </div>

      {displayErrorText ? (
        <p className="px-1 pt-3 text-sm text-amber-300">{displayErrorText}</p>
      ) : null}
      {displayErrorText ? (
        <a className="px-1 pt-1 text-xs text-slate-300 underline" href={src} target="_blank" rel="noreferrer">
          Open direct stream URL
        </a>
      ) : null}
    </div>
  );
}

export default VideoPlayer;
