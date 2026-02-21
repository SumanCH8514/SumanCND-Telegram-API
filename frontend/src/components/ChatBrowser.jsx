import { useEffect, useMemo, useState } from "react";
import { FixedSizeList as List } from "react-window";
import { ChatIcon } from "./Icons";

function ChatBrowser({ chats = [], selectedChatId, onSelectChat }) {
  const [listHeight, setListHeight] = useState(280);

  useEffect(() => {
    const update = () => {
      if (typeof window === "undefined") {
        return;
      }
      setListHeight(window.innerWidth >= 1024 ? 420 : 280);
    };
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, []);

  const resolvedHeight = useMemo(() => {
    const minimum = 112;
    const byItems = chats.length * 56;
    return Math.max(minimum, Math.min(listHeight, byItems || minimum));
  }, [chats.length, listHeight]);

  const Row = ({ index, style }) => {
    const chat = chats[index];
    const selected = chat.chat_id === selectedChatId;
    return (
      <button
        style={style}
        className={`w-full border-b border-slate-800 px-3 text-left text-sm transition ${selected ? "bg-accent text-slate-950" : "bg-panelAlt text-slate-100 hover:bg-slate-800"}`}
        onClick={() => onSelectChat(chat.chat_id)}
      >
        <div className="truncate font-medium">{chat.title}</div>
        <div className={`truncate text-xs ${selected ? "text-slate-900" : "text-slate-400"}`}>
          {chat.username || chat.type}
        </div>
      </button>
    );
  };

  return (
    <div className="panel overflow-hidden">
      <div className="inline-flex w-full items-center gap-2 border-b border-slate-700 px-3 py-2 text-xs uppercase tracking-wider text-slate-400">
        <ChatIcon className="h-3.5 w-3.5" />
        Chats
      </div>
      {chats.length ? (
        <List height={resolvedHeight} itemCount={chats.length} itemSize={56} width="100%">
          {Row}
        </List>
      ) : (
        <div className="px-3 py-6 text-sm text-slate-400">No chats found.</div>
      )}
    </div>
  );
}

export default ChatBrowser;
