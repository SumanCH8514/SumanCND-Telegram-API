import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import MediaCard from "../components/MediaCard";
import SearchBar from "../components/SearchBar";
import { searchMedia, setWatchlist } from "../lib/api";
import { useDebouncedValue } from "../hooks/useDebouncedValue";

function SearchPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const debounced = useDebouncedValue(q, 280);

  const searchQuery = useQuery({
    queryKey: ["search", debounced],
    queryFn: () => searchMedia(debounced, { pageSize: 120 }),
    enabled: debounced.length > 1
  });

  const mutation = useMutation({
    mutationFn: ({ id, enabled }) => setWatchlist(id, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media"] });
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
      queryClient.invalidateQueries({ queryKey: ["search"] });
    }
  });

  const results = useMemo(() => searchQuery.data?.items || [], [searchQuery.data]);

  return (
    <div className="space-y-4">
      <div className="panel p-3 sm:p-4">
        <SearchBar value={q} onChange={setQ} placeholder="Search filename, metadata, chat name" />
      </div>

      {debounced.length <= 1 ? (
        <p className="text-sm text-slate-400">Type at least 2 characters to search.</p>
      ) : null}

      <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
        {results.map((item) => (
          <MediaCard
            key={item.id}
            media={item}
            onToggleWatchlist={(m) => mutation.mutate({ id: m.id, enabled: !m.in_watchlist })}
          />
        ))}
      </div>
    </div>
  );
}

export default SearchPage;
