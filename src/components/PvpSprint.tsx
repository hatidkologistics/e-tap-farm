import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

interface WaitingMatch {
  match_id: string;
  entry_fee_b: number;
  created_at: string;
}

interface MatchPlayer {
  user_id: string;
  score: number;
  action_count: number;
  forfeited: boolean;
}

interface MatchState {
  match_id: string;
  status: "waiting" | "active" | "settled" | "forfeit" | "cancelled";
  entry_fee_b: number;
  started_at: string | null;
  ends_at: string | null;
  players: MatchPlayer[];
}

const questActions = ["plant", "craft", "harvest"] as const;
type QuestAction = typeof questActions[number];

export const PvpSprint: React.FC<{ onWalletChange: () => Promise<void> }> = ({ onWalletChange }) => {
  const [userId, setUserId] = useState<string | null>(null);
  const [entryFee, setEntryFee] = useState(10);
  const [waiting, setWaiting] = useState<WaitingMatch[]>([]);
  const [match, setMatch] = useState<MatchState | null>(null);
  const [secondsLeft, setSecondsLeft] = useState(0);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadWaiting = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_waiting_pvp_matches");
    if (error) setMessage(error.message);
    else setWaiting((data ?? []) as WaitingMatch[]);
  }, []);

  const loadMyMatches = useCallback(async () => {
    const { data, error } = await supabase.rpc("list_my_pvp_matches");
    if (error) {
      setMessage(error.message);
      return;
    }
    const matches = (data ?? []) as MatchState[];
    if (matches[0]) {
      setMatch(matches[0]);
      if (matches[0].ends_at) setSecondsLeft(Math.max(0, Math.ceil((new Date(matches[0].ends_at).getTime() - Date.now()) / 1000)));
    }
  }, []);

  const refreshMatch = useCallback(async () => {
    if (!match?.match_id) return;
    const { data, error } = await supabase.rpc("get_pvp_match_status", { p_match_id: match.match_id });
    if (error) {
      setMessage(error.message);
      return;
    }
    const state = data as MatchState;
    setMatch(state);
    if (state.ends_at) setSecondsLeft(Math.max(0, Math.ceil((new Date(state.ends_at).getTime() - Date.now()) / 1000)));
  }, [match?.match_id]);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(({ data, error }) => {
      if (!active) return;
      if (error) setMessage(error.message);
      setUserId(data.user?.id ?? null);
    });
    void loadWaiting();
    void loadMyMatches();
    return () => { active = false; };
  }, [loadMyMatches, loadWaiting]);

  useEffect(() => {
    if (!match?.match_id || !["waiting", "active"].includes(match.status)) return;
    const interval = window.setInterval(() => { void refreshMatch(); }, 1000);
    return () => window.clearInterval(interval);
  }, [match?.match_id, match?.status, refreshMatch]);

  const withBusy = async (action: () => Promise<void>) => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      await action();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sprint request failed.");
    } finally {
      setBusy(false);
    }
  };

  const startMatch = () => withBusy(async () => {
    const { data, error } = await supabase.rpc("start_pvp_match", { p_entry_fee_b: entryFee });
    if (error) throw error;
    const state = data as { match_id: string; status: MatchState["status"]; entry_fee_b: number };
    setMatch({ ...state, started_at: null, ends_at: null, players: [] });
    setMessage("Match room created. A second player must join before the 60-second sprint starts.");
    await onWalletChange();
    await loadWaiting();
  });

  const joinMatch = (matchId: string) => withBusy(async () => {
    const { data, error } = await supabase.rpc("join_pvp_match", { p_match_id: matchId });
    if (error) throw error;
    const state = data as { match_id: string; status: MatchState["status"]; entry_fee_b: number; started_at: string; ends_at: string };
    setMatch({ ...state, players: [] });
    await loadWaiting();
    await refreshMatch();
    await onWalletChange();
  });

  const recordQuest = (action: QuestAction) => withBusy(async () => {
    if (!match) return;
    const { error } = await supabase.rpc("record_pvp_quest", {
      p_match_id: match.match_id,
      p_action: action,
      p_idempotency_key: crypto.randomUUID(),
    });
    if (error) throw error;
    await refreshMatch();
  });

  const settle = (forfeit: boolean) => withBusy(async () => {
    if (!match) return;
    const { data, error } = await supabase.rpc("settle_pvp_match", {
      p_match_id: match.match_id,
      p_forfeit: forfeit,
    });
    if (error) throw error;
    setMessage(`Match settled: ${JSON.stringify(data)}. The 5% rake was burned.`);
    await refreshMatch();
    await loadWaiting();
    await onWalletChange();
  });

  const cancelRoom = () => withBusy(async () => {
    if (!match) return;
    const { error } = await supabase.rpc("cancel_pvp_match", { p_match_id: match.match_id });
    if (error) throw error;
    setMatch(null);
    setMessage("Waiting room cancelled; entry fee returned.");
    await loadWaiting();
    await onWalletChange();
  });

  return (
    <section className="space-y-3 rounded-2xl border border-violet-400/20 bg-slate-900 p-4">
      <div>
        <h2 className="font-bold text-violet-200">1-Minute Speed PvP Match</h2>
        <p className="mt-1 text-[10px] text-slate-400">Entry 10–100 B💎 · server UTC 60s sprint · Plant / Craft / Harvest quests · 1s cadence limit.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <select value={entryFee} onChange={(event) => setEntryFee(Number(event.target.value))} className="flex-1 rounded-lg bg-slate-800 p-2 text-xs" aria-label="PvP match entry fee">
          {[10, 25, 50, 75, 100].map((amount) => <option key={amount} value={amount}>{amount} B💎 entry</option>)}
        </select>
        <button type="button" disabled={busy || Boolean(match && ["waiting", "active"].includes(match.status))} onClick={() => void startMatch()} className="rounded-lg bg-violet-400 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">Create Match</button>
      </div>
      {waiting.length > 0 && <div className="space-y-1.5">
        <h3 className="font-semibold text-slate-200">Waiting rooms</h3>
        {waiting.map((room) => <div key={room.match_id} className="flex items-center justify-between rounded-lg bg-slate-950/70 p-2.5">
          <span>{room.entry_fee_b} B💎 · created {new Date(room.created_at).toLocaleTimeString()}</span>
          <button type="button" disabled={busy || Boolean(match && ["waiting", "active"].includes(match.status))} onClick={() => void joinMatch(room.match_id)} className="rounded bg-violet-500 px-3 py-1.5 font-bold text-slate-950 disabled:opacity-50">Join</button>
        </div>)}
      </div>}
      {match && <div className="space-y-2 rounded-xl border border-slate-700 bg-slate-950/70 p-3">
        <div className="flex items-center justify-between gap-2"><strong>Match · {match.status}</strong><span className="font-bold text-amber-200">{match.status === "active" ? `${secondsLeft}s` : `${match.entry_fee_b} B💎 pot entry`}</span></div>
        {match.status === "waiting" && <button type="button" disabled={busy} onClick={() => void cancelRoom()} className="rounded bg-slate-800 px-3 py-1.5">Cancel room · refund</button>}
        {match.status === "active" && <>
          <div className="grid grid-cols-2 gap-2">
            {match.players.map((player) => <div key={player.user_id} className="rounded-lg bg-slate-900 p-2">
              <p className="text-[9px] text-slate-400">{player.user_id === userId ? "You" : "Opponent"} · {player.forfeited ? "forfeit" : "active"}</p>
              <p className="font-bold text-violet-200">{Number(player.score).toFixed(0)}% completion</p>
            </div>)}
          </div>
          <div className="grid grid-cols-3 gap-2">{questActions.map((action) => <button key={action} type="button" disabled={busy || secondsLeft <= 0} onClick={() => void recordQuest(action)} className="rounded-lg bg-violet-500/20 px-2 py-2 text-xs font-bold capitalize text-violet-100 disabled:opacity-40">Score {action}</button>)}</div>
          <p className="text-[9px] text-slate-500">Score claims only consume recent server-recorded farm plant, harvest, or city-craft actions; client-submitted completion percentages are not trusted.</p>
          <div className="flex gap-2">
            <button type="button" disabled={busy} onClick={() => void settle(false)} className="flex-1 rounded-lg bg-emerald-500/20 px-3 py-2 text-xs text-emerald-100 disabled:opacity-50">Settle after timer</button>
            <button type="button" disabled={busy} onClick={() => void settle(true)} className="rounded-lg bg-rose-500/20 px-3 py-2 text-xs text-rose-100 disabled:opacity-50">Forfeit</button>
          </div>
          <p className="text-[9px] text-slate-500">Winner receives 95% of the pot; tie pays 47.5% each; a forfeit pays 95% to the active player. Repeat opponent pairs cool down for 24 hours.</p>
        </>}
        {match.status === "settled" || match.status === "forfeit" || match.status === "cancelled" ? <button type="button" onClick={() => { setMatch(null); void loadWaiting(); }} className="rounded-lg bg-slate-800 px-3 py-1.5">Close settled match</button> : null}
      </div>}
      {message && <p role="status" className="text-xs text-amber-200">{message}</p>}
    </section>
  );
};
