import React, { useEffect, useState } from "react";
import { supabase } from "../lib/supabase";
import { CASH_OUT_FEE_PCT, DAILY_PAYOUT_CAP_PCT, DAILY_PAYOUT_CAP_WINDOW, economyFraming, MIN_CASH_OUT_PHP } from "../config/economy";
import { computeCashOutFee } from "../lib/riskEngine";

interface PaymentRailConfig {
  rail: string;
  qr_image_url: string;
  hide_account_details: boolean;
}

const fallbackPaymentRails: PaymentRailConfig[] = [
  { rail: "gcash", qr_image_url: "/payments/gcash-qr.png", hide_account_details: true },
  { rail: "maya", qr_image_url: "/payments/maya-qr.png", hide_account_details: true },
];
const cashInPresets = [100, 300, 500, 1000, 2500];
const cashOutPresets = [100, 200, 500, 1000];

export const WalletPage: React.FC = () => {
  const [amount, setAmount] = useState(300);
  const [cashOutAmount, setCashOutAmount] = useState(MIN_CASH_OUT_PHP);
  const [rail, setRail] = useState("");
  const [cashOutRail, setCashOutRail] = useState<"gcash" | "maya">("gcash");
  const [paymentRails, setPaymentRails] = useState<PaymentRailConfig[]>([]);
  const [unavailableQrRails, setUnavailableQrRails] = useState<Record<string, boolean>>({});
  const [refNo, setRefNo] = useState("");
  const [payoutDestination, setPayoutDestination] = useState("");
  const [eligibleBalance, setEligibleBalance] = useState(0);
  const [dailyCapUsed, setDailyCapUsed] = useState(0);
  const [capacityLoaded, setCapacityLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  const dailyCap = Number((eligibleBalance * DAILY_PAYOUT_CAP_PCT / 100).toFixed(2));
  const remainingDailyCap = Math.max(0, Number((dailyCap - dailyCapUsed).toFixed(2)));
  const cashOutFee = computeCashOutFee(cashOutAmount);
  const estimatedNetPayout = Number((cashOutAmount - cashOutFee).toFixed(2));

  const loadCashOutCapacity = async () => {
    setCapacityLoaded(false);
    const { data: wallet, error: walletError } = await supabase
      .from("wallets")
      .select("withdrawable_php")
      .maybeSingle();
    if (walletError) {
      setMsg(walletError.message);
      return;
    }

    const now = new Date();
    const utcDayStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
    const { data: requests, error: requestsError } = await supabase
      .from("cash_out_requests")
      .select("amount_php,status")
      .gte("created_at", utcDayStart.toISOString());
    if (requestsError) {
      setMsg(requestsError.message);
      return;
    }

    setEligibleBalance(Number(wallet?.withdrawable_php ?? 0));
    setDailyCapUsed((requests ?? []).reduce((total, request) => (
      ["rejected", "cancelled"].includes(String(request.status))
        ? total
        : total + Number(request.amount_php ?? 0)
    ), 0));
    setCapacityLoaded(true);
  };

  useEffect(() => {
    const loadPaymentRails = async () => {
      const { data, error } = await supabase
        .from("payment_rails_config")
        .select("rail,qr_image_url,hide_account_details,is_active")
        .eq("is_active", true)
        .order("rail");
      if (error) {
        setPaymentRails(fallbackPaymentRails);
        setRail((currentRail) => fallbackPaymentRails.some((item) => item.rail === currentRail) ? currentRail : "gcash");
        setMsg(`Payment-rail settings unavailable; showing built-in QR codes. ${error.message}`);
        return;
      }

      const activeRails = (data ?? [])
        .map((row) => {
          const configured = row as Pick<PaymentRailConfig, "rail" | "qr_image_url" | "hide_account_details">;
          const railName = String(configured.rail).toLowerCase();
          const fallback = fallbackPaymentRails.find((item) => item.rail === railName);
          return fallback
            ? {
                rail: railName,
                qr_image_url: configured.qr_image_url || fallback.qr_image_url,
                hide_account_details: configured.hide_account_details ?? true,
              }
            : null;
        })
        .filter((item): item is PaymentRailConfig => item !== null);
      const railsToShow = activeRails.length ? activeRails : fallbackPaymentRails;
      setPaymentRails(railsToShow);
      setRail((currentRail) => (
        railsToShow.some((item) => item.rail === currentRail)
          ? currentRail
          : railsToShow[0]?.rail ?? ""
      ));
    };

    void loadPaymentRails();
    void loadCashOutCapacity();
  }, []);

  const submitCashIn = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!refNo.trim()) {
      setMsg("Enter a non-empty payment reference number.");
      return;
    }
    if (!rail) {
      setMsg("There are no active payment rails available.");
      return;
    }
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
    if (!capacityLoaded || cashOutAmount > remainingDailyCap) {
      setMsg("Cash-out amount exceeds the remaining UTC daily cap.");
      return;
    }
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
      if (!error) {
        setPayoutDestination("");
        await loadCashOutCapacity();
      }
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
        <div className="rounded-xl border border-emerald-500/30 bg-slate-950/70 p-3 space-y-2">
          {paymentRails.length ? paymentRails.map((paymentRail) => (
            <div key={paymentRail.rail} className="flex flex-col items-center gap-2 rounded-lg bg-slate-900 p-3">
              <span className="rounded-full bg-sky-500/15 px-3 py-1 font-bold uppercase text-sky-200">{paymentRail.rail}</span>
              {unavailableQrRails[paymentRail.rail]
                ? <p role="status" className="flex h-52 w-52 items-center justify-center rounded-lg border border-dashed border-slate-600 px-4 text-center text-[10px] text-slate-400">QR image unavailable.</p>
                : <img
                    src={paymentRail.qr_image_url || fallbackPaymentRails.find((item) => item.rail === paymentRail.rail)?.qr_image_url}
                    alt={`${paymentRail.rail} payment QR code`}
                    className="h-52 w-52 rounded-lg bg-white object-contain p-1"
                    loading="lazy"
                    onError={() => setUnavailableQrRails((current) => ({ ...current, [paymentRail.rail]: true }))}
                  />}
              <p className="text-center text-[10px] text-amber-200">Include your unique reference number with your payment proof.</p>
            </div>
          )) : <p className="text-slate-400">No payment QR codes are currently available.</p>}
        </div>
        <select
          value={rail}
          onChange={(e) => setRail(e.target.value)}
          required
          disabled={!paymentRails.length}
          className="w-full rounded-xl bg-slate-800 p-2.5 disabled:opacity-50"
          aria-label="Cash-in payment rail"
        >
          {paymentRails.map((paymentRail) => <option key={paymentRail.rail} value={paymentRail.rail}>{paymentRail.rail}</option>)}
        </select>
        <input type="number" min={50} step="0.01" value={amount} onChange={(e) => setAmount(Number(e.target.value))} className="w-full rounded-xl bg-slate-800 p-2.5" />
        <div className="flex flex-wrap gap-1.5" aria-label="Cash-in amount presets">
          {cashInPresets.map((preset) => (
            <button key={preset} type="button" onClick={() => setAmount(preset)} className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200">
              ₱{preset.toLocaleString("en-PH")}
            </button>
          ))}
        </div>
        <input value={refNo} onChange={(e) => setRefNo(e.target.value)} required minLength={1} placeholder="Unique payment reference #" autoComplete="off" className="w-full rounded-xl bg-slate-800 p-2.5" />
        <button type="submit" disabled={busy || !paymentRails.length} className="w-full rounded-xl bg-emerald-500 text-slate-950 font-bold py-2.5 disabled:opacity-50">Submit Cash-In Proof</button>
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
        <div className="flex flex-wrap gap-1.5" aria-label="Cash-out amount presets">
          {cashOutPresets.map((preset) => (
            <button key={preset} type="button" onClick={() => setCashOutAmount(preset)} className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-slate-200">
              ₱{preset.toLocaleString("en-PH")}
            </button>
          ))}
          <button type="button" onClick={() => setCashOutAmount(remainingDailyCap)} className="rounded-lg bg-amber-500/20 px-2.5 py-1.5 text-amber-200">
            20% Cap
          </button>
        </div>
        <div className="rounded-xl bg-slate-950/70 p-2.5 text-slate-300 space-y-1" aria-live="polite">
          <p>5% fee: ₱{cashOutFee.toFixed(2)}</p>
          <p>Estimated net payout: ₱{estimatedNetPayout.toFixed(2)}</p>
          <p>Remaining UTC daily cap: {capacityLoaded ? `₱${remainingDailyCap.toFixed(2)}` : "Loading..."}</p>
        </div>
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
        <button type="submit" disabled={busy || !capacityLoaded || cashOutAmount < MIN_CASH_OUT_PHP || cashOutAmount > eligibleBalance || cashOutAmount > remainingDailyCap} className="w-full rounded-xl bg-amber-500 text-slate-950 font-bold py-2.5 disabled:opacity-50">
          Request Eligible Cash-Out
        </button>
      </form>
      {msg && <p role="status" className="text-xs text-amber-300">{msg}</p>}
    </div>
  );
};
