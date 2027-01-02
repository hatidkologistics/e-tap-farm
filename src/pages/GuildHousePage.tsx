import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { PvpSprint } from "../components/PvpSprint";

type GuildMode = "arena" | "guild_battle" | "manage";

export const GuildHousePage: React.FC<{
  onWalletChange: () => Promise<void>;
  onOpenEstate: () => void;
}> = ({ onWalletChange, onOpenEstate }) => {
  const [hasGuildHouse, setHasGuildHouse] = useState<boolean | null>(null);
  const [mode, setMode] = useState<GuildMode | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [guildName, setGuildName] = useState("");
  const [joinCode, setJoinCode] = useState("");
  const [guildStatus, setGuildStatus] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let active = true;
    const loadGuildHouse = async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        if (active) setError(authError?.message ?? "Sign in to enter the Guild House.");
        return;
      }
      const { data, error: houseError } = await supabase.rpc("has_guild_house", { p_user_id: auth.user.id });
      if (!active) return;
      if (houseError) setError(houseError.message);
      else setHasGuildHouse(Boolean(data));
    };
    void loadGuildHouse();
    return () => {
      active = false;
    };
  }, []);

  const handleCreateGuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!guildName.trim() || busy) return;
    setBusy(true);
    setGuildStatus(null);
    const { error: rpcError } = await supabase.rpc("create_guild", { p_name: guildName.trim() });
    if (rpcError) {
      setGuildStatus(`Create Guild needs the create_guild RPC in Supabase. (${rpcError.message})`);
    } else {
      setGuildStatus(`Guild "${guildName.trim()}" created.`);
      setGuildName("");
    }
    setBusy(false);
  };

  const handleJoinGuild = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!joinCode.trim() || busy) return;
    setBusy(true);
    setGuildStatus(null);
    const { error: rpcError } = await supabase.rpc("join_guild", { p_code: joinCode.trim() });
    if (rpcError) {
      setGuildStatus(`Join Guild needs the join_guild RPC in Supabase. (${rpcError.message})`);
    } else {
      setGuildStatus(`Joined guild with code "${joinCode.trim()}".`);
      setJoinCode("");
    }
    setBusy(false);
  };

  return (
    <section className="mx-auto max-w-4xl space-y-4">
      <header className="rounded-2xl border border-violet-400/20 bg-gradient-to-br from-violet-950/70 to-slate-900 p-5">
        <p className="text-xs font-bold uppercase tracking-widest text-violet-300">🏛️ Guild House</p>
        <h2 className="mt-1 text-xl font-extrabold text-white">Manage guild & choose your battle mode</h2>
        <p className="mt-2 text-xs text-slate-300">
          Create or join a guild, or select a battle arena. Match entries, scoring, and settlement are validated by the server.
        </p>
      </header>

      {error && (
        <p role="alert" className="rounded-xl bg-rose-500/10 p-3 text-xs text-rose-200">
          Guild House status unavailable: {error}
        </p>
      )}
      {hasGuildHouse === false && (
        <div className="space-y-3 rounded-2xl border border-amber-400/20 bg-slate-900 p-4">
          <h3 className="font-bold text-amber-200">Guild House required</h3>
          <p className="text-xs text-slate-300">
            Purchase a Guild House from your estate to unlock Create/Join Guild and battle modes.
          </p>
          <button
            type="button"
            onClick={onOpenEstate}
            className="rounded-xl bg-amber-500 px-4 py-2 text-xs font-bold text-slate-950"
          >
            Open Estate
          </button>
        </div>
      )}

      {hasGuildHouse === true && (
        <>
          {!mode ? (
            <div className="grid gap-3 sm:grid-cols-3">
              <button
                type="button"
                onClick={() => setMode("manage")}
                className="min-h-36 rounded-2xl border border-emerald-400/30 bg-slate-900 p-4 text-left hover:border-emerald-300"
              >
                <span className="text-2xl" aria-hidden="true">🤝</span>
                <h3 className="mt-2 font-bold text-emerald-200">Create / Join Guild</h3>
                <p className="mt-1 text-xs text-slate-400">Start your own guild or join a team using a guild code.</p>
                <span className="mt-3 inline-block rounded-lg bg-emerald-400 px-3 py-1.5 text-xs font-bold text-slate-950">
                  Manage Guild
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMode("arena")}
                className="min-h-36 rounded-2xl border border-violet-400/30 bg-slate-900 p-4 text-left hover:border-violet-300"
              >
                <span className="text-2xl" aria-hidden="true">⚔️</span>
                <h3 className="mt-2 font-bold text-violet-200">Battle Arena 1v1</h3>
                <p className="mt-1 text-xs text-slate-400">Enter a one-minute PvP sprint, create a room, or join an opponent.</p>
                <span className="mt-3 inline-block rounded-lg bg-violet-400 px-3 py-1.5 text-xs font-bold text-slate-950">
                  Enter Arena
                </span>
              </button>
              <button
                type="button"
                onClick={() => setMode("guild_battle")}
                className="min-h-36 rounded-2xl border border-sky-400/30 bg-slate-900 p-4 text-left hover:border-sky-300"
              >
                <span className="text-2xl" aria-hidden="true">🛡️</span>
                <h3 className="mt-2 font-bold text-sky-200">Guild Battle 5v5</h3>
                <p className="mt-1 text-xs text-slate-400">Team mode entry panel for a five-player guild-versus-guild battle.</p>
                <span className="mt-3 inline-block rounded-lg bg-sky-400 px-3 py-1.5 text-xs font-bold text-slate-950">
                  Open 5v5 mode
                </span>
              </button>
            </div>
          ) : (
            <section className="space-y-3">
              <button
                type="button"
                onClick={() => setMode(null)}
                className="rounded-lg bg-slate-800 px-3 py-2 text-xs font-semibold"
              >
                ← Guild House menu
              </button>

              {mode === "manage" && (
                <div className="grid gap-3 sm:grid-cols-2">
                  <form onSubmit={handleCreateGuild} className="space-y-2 rounded-2xl border border-emerald-400/20 bg-slate-900 p-4">
                    <h3 className="font-bold text-emerald-200">Create Guild</h3>
                    <input
                      type="text"
                      placeholder="Guild name"
                      value={guildName}
                      onChange={(e) => setGuildName(e.target.value)}
                      className="w-full rounded-xl bg-slate-800 p-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy || !guildName.trim()}
                      className="w-full rounded-xl bg-emerald-500 py-2 text-xs font-bold text-slate-950 disabled:opacity-40"
                    >
                      {busy ? "Creating..." : "Create Guild"}
                    </button>
                  </form>

                  <form onSubmit={handleJoinGuild} className="space-y-2 rounded-2xl border border-sky-400/20 bg-slate-900 p-4">
                    <h3 className="font-bold text-sky-200">Join Guild</h3>
                    <input
                      type="text"
                      placeholder="Invite / Guild code"
                      value={joinCode}
                      onChange={(e) => setJoinCode(e.target.value)}
                      className="w-full rounded-xl bg-slate-800 p-2.5 text-xs"
                    />
                    <button
                      type="submit"
                      disabled={busy || !joinCode.trim()}
                      className="w-full rounded-xl bg-sky-500 py-2 text-xs font-bold text-slate-950 disabled:opacity-40"
                    >
                      {busy ? "Joining..." : "Join Guild"}
                    </button>
                  </form>

                  {guildStatus && (
                    <p role="status" className="sm:col-span-2 rounded-xl bg-slate-950 p-3 text-xs text-amber-300">
                      {guildStatus}
                    </p>
                  )}
                </div>
              )}

              {mode === "arena" && (
                <div className="space-y-3 rounded-2xl border border-violet-400/20 bg-slate-900 p-4">
                  <h3 className="font-bold text-violet-200">Battle Arena 1v1</h3>
                  <PvpSprint onWalletChange={onWalletChange} />
                </div>
              )}

              {mode === "guild_battle" && (
                <div className="space-y-2 rounded-2xl border border-sky-400/20 bg-slate-900 p-4">
                  <h3 className="font-bold text-sky-200">Guild Battle 5v5</h3>
                  <p className="text-xs text-slate-300">
                    The 5v5 mode is not available yet because this project has no server-backed guild battle lobby or match APIs. No entry fee or match is created from this screen.
                  </p>
                  <p className="rounded-xl bg-slate-950/70 p-3 text-[10px] text-slate-400">
                    Matchmaking, team rosters, score validation, and settlement must be implemented server-side before 5v5 can be enabled.
                  </p>
                </div>
              )}
            </section>
          )}
        </>
      )}
      {hasGuildHouse === null && !error && (
        <p className="text-xs text-slate-400">Checking Guild House ownership…</p>
      )}
    </section>
  );
};
