import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

interface ChatMsg {
  id: string;
  channel: "global" | "guild" | "pinned";
  message: string;
  created_at: string;
}

export const LiveChatBox: React.FC = () => {
  const [channel, setChannel] = useState<"global" | "guild" | "pinned">("global");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");

  const loadMessages = async (ch: "global" | "guild" | "pinned") => {
    const { data } = await supabase
      .from("chat_messages")
      .select("id,channel,message,created_at")
      .eq("channel", ch)
      .eq("is_deleted", false)
      .order("created_at", { ascending: false })
      .limit(25);
    setMessages(((data || []) as ChatMsg[]).reverse());
  };

  useEffect(() => {
    loadMessages(channel);
  }, [channel]);

  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const clean = text.trim();
    if (!clean) return;
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    await supabase.from("chat_messages").insert({
      channel,
      user_id: auth.user.id,
      message: clean.slice(0, 180),
    });
    setText("");
    await loadMessages(channel);
  };

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <div className="flex gap-2 text-xs">
        {(["global", "guild", "pinned"] as const).map((ch) => (
          <button
            key={ch}
            type="button"
            onClick={() => setChannel(ch)}
            className={`px-3 py-1 rounded-lg uppercase font-semibold ${
              channel === ch ? "bg-amber-500 text-slate-950" : "bg-slate-800"
            }`}
          >
            {ch}
          </button>
        ))}
      </div>
      <div className="h-44 overflow-y-auto space-y-1.5 text-xs bg-slate-950/70 p-3 rounded-xl">
        {messages.map((m) => (
          <div key={m.id} className="text-slate-200">{m.message}</div>
        ))}
      </div>
      <form onSubmit={send} className="flex gap-2">
        <input
          value={text}
          onChange={(e) => setText(e.target.value)}
          maxLength={180}
          placeholder="Mag-type ng mensahe..."
          className="flex-1 rounded-xl bg-slate-800 px-3 py-2 text-xs outline-none"
        />
        <button type="submit" className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs">
          Send
        </button>
      </form>
    </div>
  );
};
