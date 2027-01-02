import React, { useEffect, useRef, useState } from "react";
import { supabase } from "../lib/supabase";
import { HowToPlay } from "./HowToPlay";

interface Props {
  username: string;
  role: string;
  onNavigate: (tab: string) => void;
}

interface CharacterState {
  character_level: number;
  stamina: number;
  stamina_synced_at: string;
}

const STAMINA_CAP = 100;
const STAMINA_REGEN_MS = 10 * 60 * 1000;

export const CharacterHeader: React.FC<Props> = ({ username, role, onNavigate }) => {
  const [character, setCharacter] = useState<CharacterState>({
    character_level: 1,
    stamina: 0,
    stamina_synced_at: new Date().toISOString(),
  });
  const [stamina, setStamina] = useState(0);
  const [showRole, setShowRole] = useState(false);
  const [showProfile, setShowProfile] = useState(false);
  const [syncError, setSyncError] = useState<string | null>(null);
  const staminaBaseline = useRef({ amount: 0, at: Date.now() });

  useEffect(() => {
    let active = true;
    supabase.rpc("sync_character_stamina").then(({ data, error }) => {
      if (error) {
        setSyncError(error.message);
        console.error("Could not sync character stamina:", error.message);
        return;
      }
      if (!active || !data) return;
      const state = data as CharacterState;
      setSyncError(null);
      const syncedAt = new Date(state.stamina_synced_at).getTime();
      staminaBaseline.current = { amount: state.stamina, at: syncedAt };
      setCharacter(state);
      setStamina(state.stamina);
    });

    const timer = window.setInterval(() => {
      const regenerated = Math.floor((Date.now() - staminaBaseline.current.at) / STAMINA_REGEN_MS);
      setStamina(Math.min(STAMINA_CAP, staminaBaseline.current.amount + regenerated));
    }, 30_000);

    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const roleLabel = role.replace(/_/g, " ");
  return (
    <details className="relative">
      <summary className="max-w-[34vw] cursor-pointer truncate rounded-xl bg-slate-800 px-2.5 py-2 text-[10px] font-semibold text-slate-200">
        {username || "Farmer"} · Lv. {character.character_level}
      </summary>
      <section className="absolute left-0 top-full mt-2 w-[min(20rem,90vw)] rounded-2xl border border-slate-700 bg-slate-900 p-3 shadow-2xl" aria-label="Character status">
        <div className="flex items-center gap-3">
          <div className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-amber-500/15 text-xl" aria-hidden="true">🧑‍🌾</div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="truncate text-xs font-bold text-slate-100">{username || "Farmer"}</span>
              <span className="rounded-full bg-sky-400/10 px-2 py-0.5 text-[9px] font-bold capitalize text-sky-300">{roleLabel}</span>
              <span className="rounded-full bg-amber-400/10 px-2 py-0.5 text-[9px] font-bold text-amber-300">Lv. {character.character_level}</span>
            </div>
            <div className="mt-1.5 flex items-center gap-2">
              <span className="w-12 text-[9px] font-semibold text-slate-400">{syncError ? "SYNC" : "ENERGY"}</span>
              <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label="Energy" aria-valuenow={stamina} aria-valuemin={0} aria-valuemax={STAMINA_CAP}>
                <div className="h-full rounded-full bg-emerald-400 transition-all" style={{ width: `${stamina}%` }} />
              </div>
              <span className="text-[9px] text-slate-400">{stamina}/{STAMINA_CAP}</span>
            </div>
            {syncError && <p role="status" className="mt-1 text-[9px] text-rose-300">Energy sync unavailable: {syncError}</p>}
          </div>
        </div>
        <div className="mt-2 flex items-center justify-between gap-2 border-t border-slate-800 pt-2 text-[10px]">
          <span className="text-slate-500">Care and progression perks only; no payout-fee or eligibility bypass.</span>
          <div className="flex shrink-0 gap-2">
            <button type="button" onClick={() => setShowProfile(true)} className="font-semibold text-sky-300">Profile</button>
            <button type="button" onClick={() => setShowRole(true)} className="font-semibold text-sky-300">Role</button>
            <HowToPlay />
          </div>
        </div>
      </section>
      {showProfile && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-labelledby="profile-details-title">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-4">
            <h2 id="profile-details-title" className="font-bold text-amber-300">Player profile</h2>
            <p className="mt-2 text-sm text-slate-100">{username || "Farmer"}</p>
            <p className="mt-1 text-xs capitalize text-slate-400">Role: {roleLabel}</p>
            <div className="mt-3 flex gap-2">
              <button type="button" onClick={() => { setShowProfile(false); onNavigate("settings"); }} className="flex-1 rounded-xl bg-amber-500 py-2 text-xs font-bold text-slate-950">Account settings</button>
              <button type="button" onClick={() => setShowProfile(false)} className="rounded-xl bg-slate-700 px-4 py-2 text-xs font-bold">Close</button>
            </div>
          </div>
        </div>
      )}
      {showRole && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4" role="dialog" aria-modal="true" aria-labelledby="role-details-title">
          <div className="w-full max-w-sm rounded-2xl border border-slate-700 bg-slate-900 p-4">
            <h2 id="role-details-title" className="font-bold capitalize text-amber-300">{roleLabel} role</h2>
            <p className="mt-2 text-xs leading-relaxed text-slate-300">Character perks focus on care, synchronization, and progression. They do not bypass the 5% cash-out fee, verification, eligibility, or payout limits.</p>
            <button type="button" onClick={() => setShowRole(false)} className="mt-3 w-full rounded-xl bg-slate-700 py-2 text-xs font-bold">Close</button>
          </div>
        </div>
      )}
    </details>
  );
};
