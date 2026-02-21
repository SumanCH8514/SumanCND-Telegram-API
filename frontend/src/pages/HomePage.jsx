import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import MediaCard from "../components/MediaCard";
import { getMedia, getWatchlist, setWatchlist } from "../lib/api";

function Row({ title, items, onToggle }) {
  if (!items?.length) {
    return null;
  }

  return (
    <section className="space-y-3">
      <h2 className="text-lg font-semibold">{title}</h2>
      <div className="flex gap-4 overflow-x-auto pb-2">
        {items.map((item) => (
          <div key={item.id} className="w-[290px] min-w-[290px]">
            <MediaCard media={item} onToggleWatchlist={onToggle} />
          </div>
        ))}
      </div>
    </section>
  );
}

function HomePage() {
  const queryClient = useQueryClient();
  const mediaQuery = useQuery({ queryKey: ["media", "home"], queryFn: () => getMedia({ pageSize: 80 }) });
  const watchlistQuery = useQuery({ queryKey: ["watchlist", "home"], queryFn: () => getWatchlist({ pageSize: 40 }) });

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

  return (
    <div className="space-y-6">
      <header className="panel p-6">
        <p className="text-sm uppercase tracking-[0.2em] text-accent">SumanCND</p>
        <h1 className="mt-2 text-3xl font-bold">Your Telegram Streaming Library</h1>
        <p className="mt-2 max-w-2xl text-sm text-slate-300">
          Stream directly from Telegram with seeking, watchlist, resume playback, and metadata enrichment.
        </p>
      </header>

      <Row
        title="Continue Watching"
        items={continueWatching}
        onToggle={(media) => mutation.mutate({ id: media.id, enabled: !media.in_watchlist })}
      />

      <Row
        title="Recently Added"
        items={recent}
        onToggle={(media) => mutation.mutate({ id: media.id, enabled: !media.in_watchlist })}
      />

      <Row
        title="Watchlist"
        items={watchlist}
        onToggle={(media) => mutation.mutate({ id: media.id, enabled: !media.in_watchlist })}
      />
    </div>
  );
}

export default HomePage;

