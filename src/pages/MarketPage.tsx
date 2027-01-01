import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { crops, livestock, marketGoods } from "../config/gameCatalog";

type SubTab = "shop" | "sell" | "mayor";
interface InventoryRow { item_key: string; inventory_type: "seed" | "produce"; quantity: number }
const WEEK_MS = 7 * 86_400_000;

const demandCycle = [
  { tag: "Grain Week", keys: ["palay", "mais", "rice", "cornmeal"] },
  { tag: "Root Crop Week", keys: ["kamote"] },
  { tag: "Garden Week", keys: ["kamatis", "sibuyas", "tomato_tin"] },
  { tag: "Coffee & Cacao Week", keys: ["kape", "cacao"] },
  { tag: "Tropical Fruit Week", keys: ["mangga", "preserves"] },
  { tag: "Fresh Dairy Week", keys: ["baka", "kambing", "milk"] },
  { tag: "Poultry Week", keys: ["manok", "pato", "pugo", "eggs"] },
];

export const MarketPage: React.FC = () => {
  const [active, setActive] = useState<SubTab>("shop");
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [softPoints, setSoftPoints] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [selectedGood, setSelectedGood] = useState<string>(marketGoods[0].key);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());

  const demand = useMemo(() => {
    const date = new Date(now);
    const monday = Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), date.getUTCDate() - ((date.getUTCDay() + 6) % 7));
    return demandCycle[Math.floor(monday / WEEK_MS) % demandCycle.length];
  }, [now]);

  const refresh = async () => {
    const { data: auth, error: authError } = await supabase.auth.getUser();
    if (authError || !auth.user) {
      setMessage(authError?.message ?? "Sign in to use the market.");
      return;
    }
    const [{ data: wallet, error: walletError }, { data: rows, error: inventoryError }] = await Promise.all([
      supabase.from("wallets").select("soft_points").eq("user_id", auth.user.id).maybeSingle(),
      supabase.from("farm_inventory").select("item_key,inventory_type,quantity").eq("user_id", auth.user.id),
    ]);
    if (walletError || inventoryError) {
      setMessage(walletError?.message ?? inventoryError?.message ?? "Could not load market data.");
      return;
    }
    setSoftPoints(Number(wallet?.soft_points ?? 0));
    setInventory((rows ?? []) as InventoryRow[]);
    const produce = (rows ?? []).find((row) => row.inventory_type === "produce" && row.quantity > 0);
    if (produce) setSelectedGood(produce.item_key);
  };

  useEffect(() => {
    void refresh();
    const timer = window.setInterval(() => setNow(Date.now()), 60_000);
    return () => window.clearInterval(timer);
  }, []);

  const buy = async (itemKey: string, amount = 1) => {
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("purchase_farm_item", { p_item_key: itemKey, p_quantity: amount });
      if (error) throw error;
      setSoftPoints(Number(data.soft_points));
      setMessage(data.message);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Purchase could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const sell = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("sell_farm_goods", { p_item_key: selectedGood, p_quantity: quantity });
      if (error) throw error;
      setSoftPoints(Number(data.soft_points));
      setMessage(`Sold ${data.quantity} ${data.item_key}: ${data.seller_points} soft points net. 8% burn (${data.burn_points}) + 2% event pot (${data.event_pot_points}); ${data.demand_multiplier}x Mayor demand.`);
      await refresh();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Sale could not be completed.");
    } finally {
      setBusy(false);
    }
  };

  const produceOptions = inventory.filter((row) => row.inventory_type === "produce" && row.quantity > 0);
  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-bold text-amber-300">Full Market</h2>
          <p className="mt-1 text-xs text-slate-400">Soft-point game trading only. No market action creates withdrawable PHP or promises returns.</p>
        </div>
        <span className="shrink-0 rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300">{softPoints} SP</span>
      </div>
      <nav className="grid grid-cols-3 gap-1 rounded-xl bg-slate-950 p-1" aria-label="Market sections">
        {([["shop", "Seed & Pen Shop"], ["sell", "Sell Board"], ["mayor", "Mayor Demand"]] as const).map(([key, label]) => (
          <button key={key} type="button" onClick={() => setActive(key)} className={`rounded-lg px-2 py-2 text-[10px] font-bold ${active === key ? "bg-amber-500 text-slate-950" : "text-slate-400"}`}>{label}</button>
        ))}
      </nav>

      {active === "shop" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
            <h3 className="text-xs font-bold text-emerald-300">F2P · Soft-point items</h3>
            <p className="mt-1 text-[10px] text-slate-400">Buy seeds and livestock starts with earned soft points. These credits are never withdrawable.</p>
            <button type="button" disabled={busy} onClick={() => buy("mixed_seed_bundle")} className="mt-2 w-full rounded-lg bg-emerald-500/15 px-3 py-2 text-left text-[10px] font-semibold text-emerald-200 disabled:opacity-40">🌱 Mixed crop bundle · 8 seeds · 6 SP</button>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {[...crops, ...livestock].map((item) => (
                <button key={item.key} type="button" disabled={busy} onClick={() => buy(item.key)} className="rounded-lg bg-slate-800 px-2 py-2 text-left text-[10px] text-slate-200 disabled:opacity-40">{item.icon} {item.name} · {item.shopPrice} SP</button>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
            <h3 className="text-xs font-bold text-amber-300">Paid / eligible tier · Separate from F2P</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">Cash-in requests require admin verification. Eligible withdrawable balance is separate from soft points; cash-out still requires verified eligibility, a PHP 100 minimum, 5% fee, and the UTC daily cap. No paid-tier purchase or payout bypass is offered here.</p>
          </div>
          <p className="text-[10px] text-slate-500">Inventory: {inventory.filter((row) => row.inventory_type === "seed").map((row) => `${row.item_key} ×${row.quantity}`).join(" · ") || "No seeds or pen starts yet."}</p>
        </div>
      )}

      {active === "sell" && (
        <div className="space-y-3">
          <p className="text-[10px] leading-relaxed text-slate-400">Each completed sale applies 8% soft-point burn and 2% event-pot contribution. Server limits: 20 units per transaction and 100 units per UTC day.</p>
          <form onSubmit={sell} className="space-y-2">
            <select value={selectedGood} onChange={(event) => setSelectedGood(event.target.value)} className="w-full rounded-xl bg-slate-800 p-2.5 text-xs">
              {produceOptions.length ? produceOptions.map((row) => {
                const definition = [...crops, ...livestock].find((item) => item.key === row.item_key);
                const good = marketGoods.find((item) => item.key === row.item_key);
                return <option key={row.item_key} value={row.item_key}>{definition?.name ?? good?.name ?? row.item_key} · {row.quantity} available · {good?.unitPrice ?? 0} SP</option>;
              }) : <option value={marketGoods[0].key}>No harvested goods available</option>}
            </select>
            <div className="flex gap-2">
              <input aria-label="Quantity to sell" type="number" min={1} max={20} value={quantity} onChange={(event) => setQuantity(Number(event.target.value))} className="min-w-0 flex-1 rounded-xl bg-slate-800 p-2.5 text-xs" />
              <button type="submit" disabled={busy || produceOptions.length === 0} className="rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 disabled:opacity-40">{busy ? "Selling..." : "Sell goods"}</button>
            </div>
          </form>
          <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-400">
            {marketGoods.map((good) => <span key={good.key} className="rounded-lg bg-slate-950 px-2 py-1.5">{good.name}: base {good.unitPrice} SP</span>)}
          </div>
        </div>
      )}

      {active === "mayor" && (
        <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3">
          <div className="text-[10px] font-bold uppercase tracking-wide text-sky-300">Featured 7-day demand</div>
          <h3 className="mt-1 text-lg font-extrabold text-slate-100">{demand.tag}</h3>
          <p className="mt-1 text-xs text-slate-400">Bonus multiplier is capped at 1.25× and is applied by the server only while treasury health allows. A demand tag is not a guaranteed sale or return.</p>
          <div className="mt-3 flex flex-wrap gap-1.5">{demand.keys.map((key) => <span key={key} className="rounded-full bg-sky-400/10 px-2 py-1 text-[10px] text-sky-200">{key}</span>)}</div>
          <p className="mt-3 text-[10px] text-slate-500">Rotation resets weekly on the UTC calendar. Market activity remains a non-investment simulation.</p>
        </div>
      )}
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
