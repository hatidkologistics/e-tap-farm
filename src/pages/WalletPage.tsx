import React, { useState } from "react";
import { supabase } from "../lib/supabase";
import { CASH_OUT_FEE_PCT, DAILY_PAYOUT_CAP_PCT, DAILY_PAYOUT_CAP_WINDOW, economyFraming, MIN_CASH_OUT_PHP } from "../config/economy";
import { computeCashOutFee } from "../lib/riskEngine";

export const WalletPage: React.FC = () => {
  const [amount, setAmount] = useState(300);
  const [cashOutAmount, setCashOutAmount] = useState(MIN_CASH_OUT_PHP);
  const [rail, setRail] = useState<"gcash" | "maya">("gcash");
  const [cashOutRail, setCashOutRail] = useState<"gcash" | "maya">("gcash");
  const [refNo, setRefNo] = useState("");
  const [payoutDestination, setPayoutDestination] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const submitCashIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { error } = await supabase.rpc("request_cash_in", {
        p_amount: amount,
        p_payment_rail: rail,
        p_reference_number: refNo.trim(),
      });
      setMsg(error ? error.message : "Naisumite ang Cash-In request para sa Admin verification.");
      if (!error) setRefNo("");
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Cash-in request failed.");
    } finally {
      setBusy(false);
    }
  };

  const submitCashOut = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    try {
      const { data, error } = await supabase.rpc("request_cash_out", {
        p_amount: cashOutAmount,
        p_payment_rail: cashOutRail,
        p_payout_destination: payoutDestination.trim(),
      });
      setMsg(error
        ? error.message
        : `Cash-out request submitted. Estimated net payout: ₱${Number(data?.net_php ?? 0).toFixed(2)}.`);
      if (!error) setPayoutDestination("");
    } catch (error) {
      setMsg(error instanceof Error ? error.message : "Cash-out request failed.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="rounded-2xl bg-slate-900 border border-slate-800 p-4 space-y-3">
      <h2 className="font-bold text-amber-300">Wallet (GCash / Maya)</h2>
      <p className="text-xs text-slate-400">
        Eligible verified accounts only: minimum cash-out ₱{MIN_CASH_OUT_PHP} • {CASH_OUT_FEE_PCT}% service fee
        (₱{computeCashOutFee(cashOutAmount)} estimated fee) • daily cap: {DAILY_PAYOUT_CAP_PCT}% of eligible balance per {DAILY_PAYOUT_CAP_WINDOW}.
      </p>
      <p className="text-[10px] text-slate-500">{economyFraming} Soft points are separate from eligible withdrawable PHP.</p>
      <form onSubmit={submitCashIn} className="space-y-2 text-xs">
        <h3 className="font-semibold text-slate-200">Cash-In</h3>
        <select value={rail} onChange={(e) => setRail(e.target.value as "gcash" | "maya")} className="w-full rounded-xl bg-slate-800 p-2.5">
          <option value="gcash">GCash</option>
          <option value="maya">Maya</option>
        </select>
        <input type="number" min={50} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-full rounded-xl bg-slate-800 p-2.5" />
        <input value={refNo} onChange={(e) => setRefNo(e.target.value)} required placeholder="Payment Reference #" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-emerald-500 text-slate-950 font-bold py-2.5 disabled:opacity-50">Submit Cash-In Proof</button>
      </form>
      <form onSubmit={submitCashOut} className="space-y-2 border-t border-slate-800 pt-3 text-xs">
        <h3 className="font-semibold text-slate-200">Cash-Out Request</h3>
        <input
          type="number"
          min={MIN_CASH_OUT_PHP}
          step="0.01"
          value={cashOutAmount}
          onChange={(e) => setCashOutAmount(Number(e.target.value))}
          className="w-full rounded-xl bg-slate-800 p-2.5"
          aria-label="Cash-out amount in Philippine pesos"
        />
        <select value={cashOutRail} onChange={(e) => setCashOutRail(e.target.value as "gcash" | "maya")} className="w-full rounded-xl bg-slate-800 p-2.5">
          <option value="gcash">GCash payout</option>
          <option value="maya">Maya payout</option>
        </select>
        <input
          value={payoutDestination}
          onChange={(e) => setPayoutDestination(e.target.value)}
          required
          placeholder="GCash / Maya payout number"
          className="w-full rounded-xl bg-slate-800 p-2.5"
        />
        <button type="submit" disabled={busy} className="w-full rounded-xl bg-amber-500 text-slate-950 font-bold py-2.5 disabled:opacity-50">
          Request Eligible Cash-Out
        </button>
      </form>
      {msg && <p role="status" className="text-xs text-amber-300">{msg}</p>}
    </div>
  );
};
