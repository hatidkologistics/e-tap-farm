import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

type TreasuryCurrency = "b_tokens" | "rc_credits" | "spcoin";

interface TreasuryOverview {
  pools: Partial<Record<TreasuryCurrency, number>>;
  discounts: Array<{
    item_key: string;
    discount_pct: number;
    active: boolean;
    updated_at: string;
  }>;
  recent_flows: Array<{
    id: string;
    tx_ref: string;
    recipient_user_id: string | null;
    currency: TreasuryCurrency;
    direction: string;
    amount: number;
    flow_type: string;
    reason: string;
    created_at: string;
  }>;
}

const B_MARKET_ITEMS = [
  "guild_house",
  "ilog_trap",
  "asinan",
  "fishing_dock",
  "mill",
  "coop_barn",
  "katayan",
  "bakery",
  "cannery",
  "textile_mill",
  "cold_storage",
  "kitchen",
  "cake_shop",
  "roastery",
  "flower_bed",
  "lamp",
  "tree",
  "fountain",
  "statue",
];

export const AdminTreasuryPanel: React.FC<{ onWalletChange?: () => Promise<void> }> = ({
  onWalletChange,
}) => {
  const [overview, setOverview] = useState<TreasuryOverview | null>(null);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  // Discount form state
  const [discountItem, setDiscountItem] = useState(B_MARKET_ITEMS[0]);
  const [discountPct, setDiscountPct] = useState("0");
  const [discountActive, setDiscountActive] = useState(true);

  // Transfer form state
  const [recipientUserId, setRecipientUserId] = useState("");
  const [currency, setCurrency] = useState<TreasuryCurrency>("b_tokens");
  const [amount, setAmount] = useState("100");
  const [flowType, setFlowType] = useState("cash_in");
  const [reason, setReason] = useState("");
  const [txRef, setTxRef] = useState("");

  const loadOverview = useCallback(async () => {
    setLoading(true);
    setStatusMsg(null);
    const { data, error } = await supabase.rpc("get_admin_treasury_overview", { p_limit: 30 });
    setLoading(false);
    if (error) {
      setStatusMsg(`Treasury load error: ${error.message}`);
      return;
    }
    setOverview((data ?? null) as TreasuryOverview | null);
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const handleSaveDiscount = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const pct = Number(discountPct);
    if (!Number.isFinite(pct) || pct < 0 || pct > 90) {
      setStatusMsg("Discount must be between 0 and 90%.");
      return;
    }
    setBusy(true);
    setStatusMsg(null);
    const { error } = await supabase.rpc("set_b_market_discount", {
      p_item_key: discountItem,
      p_discount_pct: pct,
      p_active: discountActive,
    });
    setBusy(false);
    if (error) {
      setStatusMsg(`Discount error: ${error.message}`);
      return;
    }
    setStatusMsg(`Saved ${pct}% discount for ${discountItem}.`);
    await loadOverview();
  };

  const handleTransfer = async (e: React.FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const amt = Number(amount);
    if (!recipientUserId.trim()) {
      setStatusMsg("Recipient user UUID is required.");
      return;
    }
    if (!Number.isFinite(amt) || amt <= 0) {
      setStatusMsg("Amount must be greater than 0.");
      return;
    }
    const ref =
      txRef.trim() ||
      `adm-${currency}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;

    setBusy(true);
    setStatusMsg(null);
    const { data, error } = await supabase.rpc("admin_transfer_to_user", {
      p_recipient_user_id: recipientUserId.trim(),
      p_currency: currency,
      p_amount: Math.floor(amt),
      p_tx_ref: ref,
      p_flow_type: flowType,
      p_reason: reason.trim(),
    });
    setBusy(false);
    if (error) {
      setStatusMsg(`Transfer error: ${error.message}`);
      return;
    }
    const idempotent = Boolean((data as { idempotent?: boolean } | null)?.idempotent);
    setStatusMsg(
      idempotent
        ? `Idempotent replay: ${ref} already recorded.`
        : `Transferred ${Math.floor(amt).toLocaleString()} ${currency} (ref: ${ref}).`
    );
    setTxRef("");
    await loadOverview();
    if (onWalletChange) await onWalletChange();
  };

  const pools = overview?.pools ?? {};

  return (
    <section className="space-y-4 rounded-2xl border border-amber-400/30 bg-slate-900 p-4 text-xs text-slate-100">
      <header className="flex items-center justify-between gap-2">
        <div>
          <h2 className="text-sm font-bold text-amber-300">Admin Treasury & B💎 Market Controls</h2>
          <p className="text-[11px] text-slate-400">
            9-digit pools · No reverse SPcoin → B💎 swap · Unlimited cash-in/transfer fulfillment
          </p>
        </div>
        <button
          type="button"
          disabled={loading || busy}
          onClick={() => void loadOverview()}
          className="rounded-lg bg-slate-800 px-3 py-1.5 font-semibold text-amber-200 disabled:opacity-50"
        >
          {loading ? "Loading..." : "Refresh"}
        </button>
      </header>

      {/* 3 Pools Monitor */}
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <div className="rounded-xl border border-sky-400/25 bg-slate-950/70 p-3">
          <div className="text-[10px] text-sky-300">Admin B💎 Pool</div>
          <div className="mt-1 text-base font-bold">
            {(pools.b_tokens ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-emerald-400/25 bg-slate-950/70 p-3">
          <div className="text-[10px] text-emerald-300">Admin RC Pool</div>
          <div className="mt-1 text-base font-bold">
            {(pools.rc_credits ?? 0).toLocaleString()}
          </div>
        </div>
        <div className="rounded-xl border border-amber-400/25 bg-slate-950/70 p-3">
          <div className="text-[10px] text-amber-300">Admin SPcoin Pool</div>
          <div className="mt-1 text-base font-bold">
            {(pools.spcoin ?? 0).toLocaleString()}
          </div>
        </div>
      </div>

      {/* Admin -> User Transfer Form */}
      <form onSubmit={(e) => void handleTransfer(e)} className="space-y-2 rounded-xl bg-slate-950/60 p-3">
        <div className="font-bold text-slate-200">Admin → User Transfer</div>
        <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
          <input
            type="text"
            value={recipientUserId}
            onChange={(e) => setRecipientUserId(e.target.value)}
            placeholder="Recipient auth user UUID"
            className="rounded-lg bg-slate-800 px-3 py-2"
          />
          <select
            value={currency}
            onChange={(e) => setCurrency(e.target.value as TreasuryCurrency)}
            className="rounded-lg bg-slate-800 px-3 py-2"
          >
            <option value="b_tokens">B💎 (b_tokens)</option>
            <option value="rc_credits">RC (rc_credits)</option>
            <option value="spcoin">SPcoin (spcoin)</option>
          </select>
          <input
            type="number"
            min={1}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            placeholder="Amount"
            className="rounded-lg bg-slate-800 px-3 py-2"
          />
          <select
            value={flowType}
            onChange={(e) => setFlowType(e.target.value)}
            className="rounded-lg bg-slate-800 px-3 py-2"
          >
            <option value="cash_in">cash_in</option>
            <option value="admin_transfer">admin_transfer</option>
            <option value="rc_quest">rc_quest</option>
            <option value="event_pool">event_pool</option>
            <option value="promo_ads">promo_ads</option>
            <option value="spcoin_settlement">spcoin_settlement</option>
          </select>
          <input
            type="text"
            value={txRef}
            onChange={(e) => setTxRef(e.target.value)}
            placeholder="tx_ref (optional, auto-generated if blank)"
            className="rounded-lg bg-slate-800 px-3 py-2"
          />
          <input
            type="text"
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            placeholder="Reason / GCash ref / notes"
            className="rounded-lg bg-slate-800 px-3 py-2"
          />
        </div>
        <button
          type="submit"
          disabled={busy}
          className="rounded-lg bg-amber-400 px-4 py-2 font-bold text-slate-950 disabled:opacity-50"
        >
          Send Transfer
        </button>
      </form>

      {/* Editable B Market Discounts */}
      <form onSubmit={(e) => void handleSaveDiscount(e)} className="space-y-2 rounded-xl bg-slate-950/60 p-3">
        <div className="font-bold text-slate-200">Editable B💎 Market Discounts</div>
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={discountItem}
            onChange={(e) => setDiscountItem(e.target.value)}
            className="min-w-0 flex-1 rounded-lg bg-slate-800 px-3 py-2"
          >
            {B_MARKET_ITEMS.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
          <input
            type="number"
            min={0}
            max={90}
            step="0.5"
            value={discountPct}
            onChange={(e) => setDiscountPct(e.target.value)}
            className="w-24 rounded-lg bg-slate-800 px-3 py-2"
            placeholder="0-90%"
          />
          <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
            <input
              type="checkbox"
              checked={discountActive}
              onChange={(e) => setDiscountActive(e.target.checked)}
            />
            Active
          </label>
          <button
            type="submit"
            disabled={busy}
            className="rounded-lg bg-sky-500 px-3 py-2 font-bold text-slate-950 disabled:opacity-50"
          >
            Save Discount
          </button>
        </div>

        {(overview?.discounts?.length ?? 0) > 0 && (
          <div className="mt-2 flex flex-wrap gap-1.5">
            {overview!.discounts.map((d) => (
              <span
                key={d.item_key}
                className="rounded-md border border-slate-700 bg-slate-900 px-2 py-1 text-[10px]"
              >
                {d.item_key}: {d.discount_pct}% {d.active ? "(on)" : "(off)"}
              </span>
            ))}
          </div>
        )}
      </form>

      {/* Recent Flows Monitor */}
      <div className="space-y-1.5 rounded-xl bg-slate-950/60 p-3">
        <div className="font-bold text-slate-200">Recent Treasury Flows</div>
        {(overview?.recent_flows?.length ?? 0) === 0 ? (
          <p className="text-[11px] text-slate-400">No transfers recorded yet.</p>
        ) : (
          <div className="max-h-48 space-y-1 overflow-auto">
            {overview!.recent_flows.map((row) => (
              <div
                key={row.id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg bg-slate-900 px-2.5 py-1.5 text-[10px]"
              >
                <span className="font-semibold text-amber-200">
                  {row.flow_type} · {row.currency} · {Number(row.amount).toLocaleString()}
                </span>
                <span className="text-slate-400">{row.tx_ref}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {statusMsg && (
        <p role="status" className="text-xs text-amber-200">
          {statusMsg}
        </p>
      )}
    </section>
  );
};
