import { FixedSizeList as List } from "react-window";

function ChatBrowser({ chats = [], selectedChatId, onSelectChat }) {
  const Row = ({ index, style }) => {
    const chat = chats[index];
    const selected = chat.chat_id === selectedChatId;
    return (
      <button
        style={style}
        className={`w-full px-3 text-left text-sm transition ${selected ? "bg-accent text-slate-950" : "bg-panelAlt text-slate-100 hover:bg-slate-800"}`}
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
      <div className="border-b border-slate-700 px-3 py-2 text-xs uppercase tracking-wider text-slate-400">Chats</div>
      <List height={420} itemCount={chats.length} itemSize={56} width="100%">
        {Row}
      </List>
    </div>
  );
}

export default ChatBrowser;
