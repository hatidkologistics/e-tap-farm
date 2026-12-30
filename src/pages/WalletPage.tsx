import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { computeCashOutFee } from "../lib/riskEngine";

export const WalletPage: React.FC = () => {
  const [amount, setAmount] = useState(300);
  const [rail, setRail] = useState<"gcash" | "maya">("gcash");
  const [refNo, setRefNo] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const submitCashIn = async (e: React.FormEvent) => {
    e.preventDefault();
    const { data: auth } = await supabase.auth.getUser();
    if (!auth.user) return;
    const { error } = await supabase.from("cash_in_requests").insert({
      user_id: auth.user.id,
      amount,
      payment_rail: rail,
      reference_no: refNo.trim(),
    });
    setMsg(error ? error.message : "Naisumite ang Cash-In request para sa Admin verification.");
    setRefNo("");
  };

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <h2 className="font-bold text-amber-300">Wallet (GCash / Maya)</h2>
      <p className="text-xs text-slate-400">
        Min Cash-Out: ₱300 • Fee: ₱{computeCashOutFee(amount)} • 2x/week schedule • 20% daily pool cap.
      </p>
      <form onSubmit={submitCashIn} className="space-y-2 text-xs">
        <select value={rail} onChange={(e) => setRail(e.target.value as "gcash" | "maya")} className="w-full rounded-xl bg-slate-800 p-2.5">
          <option value="gcash">GCash</option>
          <option value="maya">Maya</option>
        </select>
        <input type="number" min={50} value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-full rounded-xl bg-slate-800 p-2.5" />
        <input value={refNo} onChange={(e) => setRefNo(e.target.value)} required placeholder="Payment Reference #" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <button type="submit" className="w-full rounded-xl bg-emerald-500 text-slate-950 font-bold py-2.5">Submit Cash-In Proof</button>
      </form>
      {msg && <p className="text-xs text-amber-300">{msg}</p>}
    </div>
  );
};
