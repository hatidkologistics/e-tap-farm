import React from "react";
import { audioEngine } from "../lib/audioEngine";

export const CityPage: React.FC = () => (
  <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
    <h2 className="font-bold text-amber-300">City Processing & Repair</h2>
    <p className="text-xs text-slate-400">Mill, Cannery, at Kitchen — may machine durability repair burn para malusog ang supply.</p>
    <button
      type="button"
      onClick={() => audioEngine.playSfx("sfx_craft_burn")}
      className="px-4 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold text-xs"
    >
      Process Goods
    </button>
  </div>
);
