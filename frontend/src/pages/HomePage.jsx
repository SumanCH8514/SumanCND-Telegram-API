import { useEffect, useRef } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ClockIcon, LibraryIcon, StarIcon } from "../components/Icons";
import MediaCard from "../components/MediaCard";
import { enrichMedia, getMedia, getSettings, getWatchlist, setWatchlist } from "../lib/api";

function Row({ title, items, onToggle, Icon }) {
  if (!items?.length) {
    return null;
  }

  return (
    <section className="space-y-3">
      <h2 className="inline-flex items-center gap-2 text-lg font-semibold">
        {Icon ? <Icon className="h-5 w-5 text-accent" /> : null}
        {title}
      </h2>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {items.map((item) => (
          <div key={item.id} className="w-[230px] min-w-[230px] sm:w-[260px] sm:min-w-[260px] lg:w-[290px] lg:min-w-[290px]">
            <MediaCard media={item} onToggleWatchlist={onToggle} />
          </div>
        ))}
      </div>
    </section>
  );
}

function HomePage() {
  const queryClient = useQueryClient();
  const enrichAttemptsRef = useRef(new Set());
  const mediaQuery = useQuery({ queryKey: ["media", "home"], queryFn: () => getMedia({ pageSize: 80 }) });
  const watchlistQuery = useQuery({ queryKey: ["watchlist", "home"], queryFn: () => getWatchlist({ pageSize: 40 }) });
  const settingsQuery = useQuery({ queryKey: ["settings", "home"], queryFn: getSettings, refetchInterval: 30_000 });

  const mutation = useMutation({
    mutationFn: ({ id, enabled }) => setWatchlist(id, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media"] });
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    }
  });

  const all = mediaQuery.data?.items || [];
  const continueWatching = all.filter((x) => (x.position_seconds || 0) > 30);
  const recent = all.slice(0, 24);
  const watchlist = watchlistQuery.data?.items || [];

  useEffect(() => {
    if (!settingsQuery.data?.tmdbConfigured || !all.length) {
      return;
    }

    const missingPoster = all.filter((x) => !x.tmdb_poster && !x.tmdb_backdrop).slice(0, 12);
    if (!missingPoster.length) {
      return;
    }

    let cancelled = false;
    (async () => {
      let changed = false;
      for (const item of missingPoster) {
        if (cancelled || enrichAttemptsRef.current.has(item.id)) {
          continue;
        }
        enrichAttemptsRef.current.add(item.id);
        try {
          const result = await enrichMedia(item.id);
          if (result?.enriched) {
            changed = true;
          }
        } catch {
          // Ignore per-item failures and keep enriching the rest.
        }
      }

      if (!cancelled && changed) {
        queryClient.invalidateQueries({ queryKey: ["media"] });
        queryClient.invalidateQueries({ queryKey: ["watchlist"] });
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [all, queryClient, settingsQuery.data?.tmdbConfigured]);

  return (
    <div className="space-y-6">
      <header className="panel p-4 sm:p-6">
        <p className="text-sm uppercase tracking-[0.2em] text-accent">SumanCND</p>
        <h1 className="mt-2 text-2xl font-bold sm:text-3xl">Your Telegram Streaming Library</h1>
        <p className="mt-2 max-w-2xl text-sm leading-relaxed text-slate-300">
          Stream directly from Telegram with seeking, watchlist, resume playback, and metadata enrichment.
        </p>
      </header>

      <Row
        title="Continue Watching"
        Icon={ClockIcon}
        items={continueWatching}
        onToggle={(media) => mutation.mutate({ id: media.id, enabled: !media.in_watchlist })}
      />

      <Row
        title="Recently Added"
        Icon={LibraryIcon}
        items={recent}
        onToggle={(media) => mutation.mutate({ id: media.id, enabled: !media.in_watchlist })}
      />

      <Row
        title="Watchlist"
        Icon={StarIcon}
        items={watchlist}
        onToggle={(media) => mutation.mutate({ id: media.id, enabled: !media.in_watchlist })}
      />
    </div>
  );
}

export default HomePage;

