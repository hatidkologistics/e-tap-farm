import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { HowToPlay } from "../components/HowToPlay";

export const SettingsPage: React.FC = () => {
  const [reqType, setReqType] = useState<"change_gmail" | "change_sim" | "change_payout" | "full_recovery">("change_payout");
  const [newVal, setNewVal] = useState("");
  const [note, setNote] = useState<string | null>(null);

  const requestChange = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const masked = newVal.length > 4 ? `***${newVal.slice(-4)}` : newVal;
    const cooldown = new Date(Date.now() + 72 * 3600 * 1000).toISOString();
    const { error } = await supabase.from("recovery_requests").insert({
      user_id: auth.user.id,
      request_type: reqType,
      status: "cooling_off",
      new_value_masked: masked,
      cooldown_until: cooldown,
    });
    setNote(error ? error.message : "Naka-schedule ang change na may 72h payout cooldown para sa security.");
    setNewVal("");
  };

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <h2 className="font-bold text-amber-300">Account Bindings & Recovery</h2>
      <div className="rounded-xl bg-slate-950/60 p-3 text-xs">
        <p className="mb-2 text-slate-400">Game guide and non-investment simulation details.</p>
        <HowToPlay />
      </div>
      <form onSubmit={requestChange} className="space-y-2 text-xs">
        <select value={reqType} onChange={(e) => setReqType(e.target.value as any)} className="w-full rounded-xl bg-slate-800 p-2.5">
          <option value="change_payout">Change GCash / Maya #</option>
          <option value="change_sim">Change SIM Number</option>
          <option value="change_gmail">Change Gmail</option>
          <option value="full_recovery">Full Account Recovery</option>
        </select>
        <input value={newVal} onChange={(e) => setNewVal(e.target.value)} required placeholder="Bagong Gmail / SIM / GCash o Maya #" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <button type="submit" className="w-full rounded-xl bg-amber-500 text-slate-950 font-bold py-2.5">Submit Change Request</button>
      </form>
      <button
        type="button"
        onClick={() => supabase.auth.signOut()}
        className="w-full rounded-xl bg-rose-600 text-white font-bold py-2 text-xs"
      >
        Sign Out
      </button>
      {note && <p className="text-xs text-amber-300">{note}</p>}
    </div>
  );
};
