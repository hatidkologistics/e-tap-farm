import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type Channel = "global" | "guild" | "pinned";
interface ChatMsg {
  id: number;
  user_id: string;
  channel: Channel;
  body: string;
  created_at: string;
}

interface Props {
  isSuperAdmin?: boolean;
}

export const LiveChatBox: React.FC<Props> = ({ isSuperAdmin = false }) => {
  const [expanded, setExpanded] = useState(false);
  const [channel, setChannel] = useState<Channel>("global");
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [text, setText] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const loadMessages = useCallback(async () => {
    setLoading(true);
    const { data, error: loadError } = await supabase
      .from("game_chat_messages")
      .select("id,user_id,channel,body,created_at")
      .eq("channel", channel)
      .order("created_at", { ascending: false })
      .limit(40);
    if (loadError) {
      setError(loadError.message);
      setMessages([]);
    } else {
      setError(null);
      setMessages(((data ?? []) as ChatMsg[]).reverse());
    }
    setLoading(false);
  }, [channel]);

  useEffect(() => {
    if (!expanded) return;
    void loadMessages();
    const subscription = supabase
      .channel(`game-chat-${channel}`)
      .on("postgres_changes", { event: "*", schema: "public", table: "game_chat_messages" }, () => {
        void loadMessages();
      })
      .subscribe();
    return () => { void supabase.removeChannel(subscription); };
  }, [channel, expanded, loadMessages]);

  const send = async (event: React.FormEvent) => {
    event.preventDefault();
    const body = text.trim();
    if (!body || channel === "pinned") return;
    setSending(true);
    setError(null);
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setError(authError?.message ?? "Sign in to send a message.");
      setSending(false);
      return;
    }
    const { error: sendError } = await supabase.from("game_chat_messages").insert({
      channel,
      user_id: auth.user.id,
      body,
    });
    if (sendError) setError(sendError.message);
    else {
      setText("");
      await loadMessages();
    }
    setSending(false);
  };

  const pin = async (message: ChatMsg) => {
    const { error: pinError } = await supabase.from("game_chat_messages").update({ channel: "pinned" }).eq("id", message.id);
    if (pinError) setError(pinError.message);
    else await loadMessages();
  };

  const remove = async (message: ChatMsg) => {
    const { error: deleteError } = await supabase.from("game_chat_messages").delete().eq("id", message.id);
    if (deleteError) setError(deleteError.message);
    else await loadMessages();
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4" aria-label="Live game chat">
      <button
        type="button"
        aria-expanded={expanded}
        onClick={() => setExpanded((open) => !open)}
        className="flex w-full items-center justify-between text-left"
      >
        <span>
          <span className="block font-bold text-amber-300">Game Chat</span>
          <span className="mt-1 block text-[10px] text-slate-500">Messages are rate-limited to 6 per minute and 180 characters.</span>
        </span>
        <span className="ml-3 text-xs font-semibold text-slate-300">{expanded ? "Minimize" : "Open"}</span>
      </button>
      {expanded && <div className="mt-3 space-y-3">
      <div className="grid grid-cols-3 gap-1 text-xs">
        {(["global", "guild", "pinned"] as const).map((value) => (
          <button key={value} type="button" onClick={() => setChannel(value)} className={`rounded-lg px-3 py-2 uppercase font-semibold ${channel === value ? "bg-amber-500 text-slate-950" : "bg-slate-800 text-slate-300"}`}>
            {value}
          </button>
        ))}
      </div>
      <div className="h-44 overflow-y-auto space-y-2 rounded-xl bg-slate-950/70 p-3 text-xs" aria-live="polite">
        {loading ? <p className="text-slate-400">Loading {channel} messages…</p>
          : error && messages.length === 0 ? <p className="text-rose-300">Chat unavailable: {error}</p>
            : messages.length === 0 ? <p className="text-slate-500">No {channel} messages yet. Be the first to start the conversation.</p>
              : messages.map((message) => (
                <article key={message.id} className="flex items-start justify-between gap-2 text-slate-200">
                  <div className="min-w-0">
                    <p className="break-words">{message.body}</p>
                    <time className="text-[9px] text-slate-500" dateTime={message.created_at}>{new Date(message.created_at).toLocaleString()}</time>
                  </div>
                  {isSuperAdmin && <div className="flex shrink-0 gap-2">
                    {channel !== "pinned" && <button type="button" onClick={() => void pin(message)} className="text-[9px] text-sky-300">Pin</button>}
                    <button type="button" onClick={() => void remove(message)} className="text-[9px] text-rose-300">Delete</button>
                  </div>}
                </article>
              ))}
      </div>
      {error && messages.length > 0 && <p role="status" className="text-xs text-rose-300">{error}</p>}
      {channel !== "pinned" ? (
        <form onSubmit={send} className="flex gap-2">
          <input value={text} onChange={(event) => setText(event.target.value)} maxLength={180} placeholder="Write a message…" aria-label="Chat message" className="min-w-0 flex-1 rounded-xl bg-slate-800 px-3 py-2 text-xs outline-none" />
          <button type="submit" disabled={sending || !text.trim()} className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950 disabled:opacity-40">{sending ? "Sending…" : "Send"}</button>
        </form>
      ) : <p className="text-[10px] text-slate-500">{isSuperAdmin ? "Pinned messages are managed from Global or Guild." : "Pinned messages are read-only."}</p>}
      </div>}
    </section>
  );
};
