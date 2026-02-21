import { useMemo, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import ChatBrowser from "../components/ChatBrowser";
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
    <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
      <div className="space-y-3">
        <SearchBar value={chatQuery} onChange={setChatQuery} placeholder="Search chats by name" />
        <button className="button-muted w-full" onClick={() => setChatId("")}>All Chats</button>
        <ChatBrowser chats={chats} selectedChatId={chatId} onSelectChat={setChatId} />
      </div>

      <div className="space-y-4">
        <div className="panel p-4">
          <div className="grid gap-3 md:grid-cols-[1fr_auto]">
            <SearchBar value={q} onChange={setQ} placeholder="Search file names, TMDB titles, chats" />
            <label className="flex items-center gap-2 text-sm text-slate-300">
              <input type="checkbox" checked={videosOnly} onChange={(e) => setVideosOnly(e.target.checked)} />
              Videos only
            </label>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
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
  );
}

export default LibraryPage;
