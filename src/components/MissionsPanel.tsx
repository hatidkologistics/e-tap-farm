import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

interface Mission {
  key: string;
  title: string;
  period_start: string;
  progress: number;
  target: number;
  reward_soft_points: number;
  reward_xp: number;
  reward_energy: number;
  claimed: boolean;
}

export const MissionsPanel: React.FC = () => {
  const [missions, setMissions] = useState<Mission[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    const { data, error: loadError } = await supabase.rpc("get_game_missions");
    if (loadError) setError(loadError.message);
    else {
      setMissions((data ?? []) as Mission[]);
      setError(null);
    }
    setLoading(false);
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const claim = async (mission: Mission) => {
    setBusy(mission.key);
    setNotice(null);
    const { data, error: claimError } = await supabase.rpc("claim_game_mission", { p_mission_key: mission.key });
    if (claimError) setError(claimError.message);
    else {
      setNotice(`Mission reward: ${data.soft_points} soft points, ${data.character_xp} character XP, and ${data.energy} energy. No withdrawable PHP awarded.`);
      await refresh();
    }
    setBusy(null);
  };

  return (
    <details className="group rounded-xl border border-slate-800 bg-slate-900">
      <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2 text-xs">
        <span className="font-bold text-amber-300">🎯 Missions</span>
        <span className="text-[10px] text-slate-400">{loading ? "Updating…" : `${missions.filter((mission) => mission.progress >= mission.target && !mission.claimed).length} ready · ${missions.length} total`}</span>
        <span className="text-slate-400 transition group-open:rotate-180">⌄</span>
      </summary>
      <section className="space-y-3 border-t border-slate-800 p-3">
        <p className="text-[10px] text-slate-400">Daily, City, and UTC 7-day cycle objectives award soft points, character XP, and energy only.</p>
        {loading ? <p className="text-xs text-slate-400">Loading missions…</p> : error && missions.length === 0 ? (
          <p role="status" className="text-xs text-rose-300">Missions unavailable: {error}</p>
        ) : missions.length === 0 ? (
          <p className="text-xs text-slate-400">No missions are available right now.</p>
        ) : (
          <div className="grid gap-2 sm:grid-cols-3">
            {missions.map((mission) => {
              const complete = mission.progress >= mission.target;
              return (
                <article key={mission.key} className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
                  <h3 className="text-xs font-bold">{mission.title}</h3>
                  <p className="mt-1 text-[10px] text-slate-400">Progress {mission.progress}/{mission.target}</p>
                  <p className="mt-1 text-[10px] text-emerald-300">+{mission.reward_soft_points} SP · +{mission.reward_xp} XP · +{mission.reward_energy} energy</p>
                  <button type="button" disabled={!complete || mission.claimed || busy !== null} onClick={() => void claim(mission)} className="mt-2 w-full rounded-lg bg-amber-500/15 py-1.5 text-[10px] font-bold text-amber-200 disabled:opacity-40">
                    {mission.claimed ? "Claimed" : busy === mission.key ? "Claiming…" : complete ? "Claim mission" : "In progress"}
                  </button>
                </article>
              );
            })}
          </div>
        )}
        {notice && <p role="status" className="text-xs text-emerald-300">{notice}</p>}
        {error && missions.length > 0 && <p role="status" className="text-xs text-rose-300">{error}</p>}
      </section>
    </details>
  );
};
