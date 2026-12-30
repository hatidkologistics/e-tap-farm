import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { audioEngine } from "../lib/audioEngine";

export const FriendVisitPage: React.FC = () => {
  const [hostId, setHostId] = useState("");
  const [status, setStatus] = useState<string | null>(null);

  const assist = async (action_type: "water_crop" | "check_machine" | "cargo_boost") => {
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user || !hostId.trim()) return;
    const { error } = await supabase.from("friend_visits").insert({
      visitor_id: auth.user.id,
      host_id: hostId.trim(),
      action_type,
    });
    if (error) setStatus(error.message);
    else {
      audioEngine.playSfx("sfx_friend_assist");
      setStatus("Tapos na ang daily friend assist.");
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <h2 className="font-bold text-amber-300">Visit Friend</h2>
      <input value={hostId} onChange={(e) => setHostId(e.target.value)} placeholder="Friend User UUID" className="w-full rounded-xl bg-slate-800 p-2.5 text-xs" />
      <div className="flex gap-2 text-xs">
        <button type="button" onClick={() => assist("water_crop")} className="px-3 py-2 rounded-xl bg-sky-500 text-slate-950 font-bold">Water</button>
        <button type="button" onClick={() => assist("check_machine")} className="px-3 py-2 rounded-xl bg-amber-500 text-slate-950 font-bold">Check</button>
        <button type="button" onClick={() => assist("cargo_boost")} className="px-3 py-2 rounded-xl bg-emerald-500 text-slate-950 font-bold">Boost</button>
      </div>
      {status && <p className="text-xs text-amber-300">{status}</p>}
    </div>
  );
};
