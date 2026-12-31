import React, { useState } from "react";
import { audioEngine } from "../lib/audioEngine";
import { supabase } from "../lib/supabase";
import { CYCLE_DAYS } from "../config/economy";

export const FarmPage: React.FC = () => {
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const claimHarvest = async () => {
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("claim_harvest");
      if (error) {
        setMessage(error.message);
        return;
      }
      audioEngine.playSfx("sfx_plant_harvest");
      setMessage(`Harvest claimed. Soft points: ${Number(data?.soft_points ?? 0)} (not withdrawable).`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not claim harvest.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <h2 className="font-bold text-amber-300">Farm Plots & Daily Quests</h2>
      <p className="text-xs text-slate-400">
        {CYCLE_DAYS}-day rotation: magtanim, mag-ani, at mag-ipon ng raw crops para sa City processing.
        Harvests award soft points only.
      </p>
      <button
        type="button"
        disabled={busy}
        onClick={claimHarvest}
        className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs disabled:opacity-50"
      >
        {busy ? "Claiming..." : "Claim Harvest"}
      </button>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </div>
  );
};
