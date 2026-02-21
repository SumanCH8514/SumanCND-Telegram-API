import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ChatBrowser from "../components/ChatBrowser";
import { EyeIcon, EyeOffIcon, FilterIcon } from "../components/Icons";
import MediaCard from "../components/MediaCard";
import SearchBar from "../components/SearchBar";
import { getChats, getMedia, setWatchlist } from "../lib/api";
import { useDebouncedValue } from "../hooks/useDebouncedValue";

function LibraryPage() {
  const queryClient = useQueryClient();
  const [q, setQ] = useState("");
  const [chatQuery, setChatQuery] = useState("");
  const [chatId, setChatId] = useState("");
  const [videosOnly, setVideosOnly] = useState(true);
  const [showChats, setShowChats] = useState(true);
  const [showSearch, setShowSearch] = useState(true);
  const debounced = useDebouncedValue(q, 250);
  const debouncedChatQuery = useDebouncedValue(chatQuery, 250);

  const chatsQuery = useQuery({
    queryKey: ["chats", { q: debouncedChatQuery }],
    queryFn: () => getChats({ pageSize: 500, q: debouncedChatQuery })
  });

  const mediaQuery = useQuery({
    queryKey: ["media", { chatId, q: debounced, videosOnly }],
    queryFn: () => getMedia({ pageSize: 120, chatId, q: debounced, videosOnly })
  });

  const mutation = useMutation({
    mutationFn: ({ id, enabled }) => setWatchlist(id, enabled),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["media"] });
      queryClient.invalidateQueries({ queryKey: ["watchlist"] });
    }
  });

  const chats = chatsQuery.data?.items || [];
  const media = useMemo(() => mediaQuery.data?.items || [], [mediaQuery.data]);

  return (
    <div className="space-y-4">
      <div className="panel flex flex-wrap gap-2 p-3">
        <button className="button-muted" onClick={() => setShowChats((v) => !v)}>
          <span className="inline-flex items-center gap-2">
            {showChats ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
            {showChats ? "Hide Chats" : "Show Chats"}
          </span>
        </button>
        <button className="button-muted" onClick={() => setShowSearch((v) => !v)}>
          <span className="inline-flex items-center gap-2">
            {showSearch ? <EyeOffIcon className="h-4 w-4" /> : <EyeIcon className="h-4 w-4" />}
            {showSearch ? "Hide Search" : "Show Search"}
          </span>
        </button>
      </div>

      <div className={`grid gap-4 ${showChats ? "xl:grid-cols-[300px_1fr]" : "grid-cols-1"}`}>
        {showChats ? (
          <div className="space-y-3 xl:sticky xl:top-6 xl:self-start">
            <SearchBar value={chatQuery} onChange={setChatQuery} placeholder="Search chats by name" />
            <button className="button-muted w-full" onClick={() => setChatId("")}>All Chats</button>
            <ChatBrowser chats={chats} selectedChatId={chatId} onSelectChat={setChatId} />
          </div>
        ) : null}

        <div className="space-y-4">
          {showSearch ? (
            <div className="panel p-3 sm:p-4">
              <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
                <SearchBar value={q} onChange={setQ} placeholder="Search file names, TMDB titles, chats" />
                <label className="flex items-center gap-2 text-sm text-slate-300">
                  <input type="checkbox" checked={videosOnly} onChange={(e) => setVideosOnly(e.target.checked)} />
                  <FilterIcon className="h-4 w-4" />
                  Videos only
                </label>
              </div>
            </div>
          ) : null}

          <div className="grid grid-cols-2 gap-3 md:gap-4 xl:grid-cols-3 2xl:grid-cols-4">
            {media.map((item) => (
              <MediaCard
                key={item.id}
                media={item}
                onToggleWatchlist={(m) => mutation.mutate({ id: m.id, enabled: !m.in_watchlist })}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}

export default LibraryPage;
