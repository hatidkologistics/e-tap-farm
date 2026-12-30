import React from "react";
import { audioEngine } from "../lib/audioEngine";

export const FarmPage: React.FC = () => (
  <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
    <h2 className="font-bold text-amber-300">Farm Plots & Daily Quests</h2>
    <p className="text-xs text-slate-400">7-day rotation: magtanim, mag-ani, at mag-ipon ng raw crops para sa City processing.</p>
    <button
      type="button"
      onClick={() => audioEngine.playSfx("sfx_plant_harvest")}
      className="px-4 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold text-xs"
    >
      Harvest Demo Plot
    </button>
  </div>
);
