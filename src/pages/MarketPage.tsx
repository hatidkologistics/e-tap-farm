import React, { useEffect, useMemo, useState } from "react";
import { supabase } from "../lib/supabase";
import { crops, livestock, marketGoods } from "../config/gameCatalog";
import { loadWallet } from "../lib/wallet";

type SubTab = "shop" | "sell" | "mayor" | "bmarket";
interface InventoryRow {
  item_key: string;
  inventory_type: "seed" | "produce";
  quantity: number;
}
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

const spcoinPacks = [50, 100, 250, 500, 1000, 2500];

const autopilotCards = [
  { key: "autopilot_scout_24h", name: "Scout Autopilot Card", duration: "24 Hours", price: 35, desc: "Auto-replant + auto-claim (storage-first guard)" },
  { key: "autopilot_estate_7d", name: "Estate Autopilot Card", duration: "7 Days", price: 180, desc: "Scout + auto-feed Live Pen + 1 Factory queue" },
  { key: "autopilot_foreman_30d", name: "Guild Foreman Pass", duration: "30 Days", price: 580, desc: "Smart routing (Katayan/Bakery/Cold) + cap-safe staging" },
];

const bDecorations = [
  { category: "Paths & Fences", items: [
    { key: "dec_wooden_fence", name: "Wooden Fence (4x)", price: 10 },
    { key: "dec_stone_wall", name: "Stone Wall (4x)", price: 15 },
    { key: "dec_brick_walkway", name: "Brick Walkway (6x)", price: 10 },
    { key: "dec_farm_gate", name: "Farm Gate", price: 25 },
    { key: "dec_garden_hedge", name: "Garden Hedge (4x)", price: 12 },
  ]},
  { category: "Nature & Lighting", items: [
    { key: "dec_bamboo_pine", name: "Bamboo / Pine Tree", price: 15 },
    { key: "dec_flower_bed", name: "Flower Bed", price: 12 },
    { key: "dec_koi_pond", name: "Koi Pond / Fountain", price: 40 },
    { key: "dec_solar_lamp", name: "Solar Lamp Post", price: 20 },
    { key: "dec_stone_bench", name: "Stone Bench", price: 10 },
  ]},
  { category: "Farm & Village Props", items: [
    { key: "dec_bahay_kubo", name: "Bahay Kubo Gazebo", price: 60 },
    { key: "dec_scarecrow", name: "Scarecrow", price: 25 },
    { key: "dec_water_well", name: "Water Well (Poso)", price: 35 },
    { key: "dec_hay_bale", name: "Hay Bale / Cart", price: 15 },
    { key: "dec_market_stall", name: "Market Stall", price: 50 },
  ]},
  { category: "City, Prestige & Guild Flex", items: [
    { key: "dec_guild_flag", name: "Guild Flagpole / Banner", price: 45 },
    { key: "dec_golden_statue", name: "Golden Statue", price: 100 },
    { key: "dec_signboard", name: "Estate Signboard", price: 35 },
    { key: "dec_delivery_arch", name: "Delivery Arch", price: 80 },
    { key: "dec_windmill", name: "Windmill (Decorative)", price: 90 },
  ]},
  { category: "Seasonal & Event Limited", items: [
    { key: "dec_banderitas", name: "Fiesta Banderitas (4x)", price: 20 },
    { key: "dec_parol_arch", name: "Parol / Lights Arch", price: 30 },
    { key: "dec_harvest_arch", name: "Harvest Festival Arch", price: 35 },
  ]},
];

export const MarketPage: React.FC = () => {
  const [active, setActive] = useState<SubTab>("shop");
  const [inventory, setInventory] = useState<InventoryRow[]>([]);
  const [softPoints, setSoftPoints] = useState(0);
  const [bTokens, setBTokens] = useState(0);
  const [quantity, setQuantity] = useState(1);
  const [customSpPack, setCustomSpPack] = useState(50);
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
    const [wallet, { data: rows, error: inventoryError }] = await Promise.all([
      loadWallet(),
      supabase.from("farm_inventory").select("item_key,inventory_type,quantity").eq("user_id", auth.user.id),
    ]);
    if (inventoryError) {
      setMessage(inventoryError.message ?? "Could not load market data.");
      return;
    }
    setSoftPoints(wallet.soft_points);
    setBTokens(wallet.b_tokens);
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

  const buySpcoinPack = async (amount: number) => {
    const validAmount = Math.max(50, Math.min(2500, Math.floor(amount)));
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("convert_b_to_spcoin", {
        p_amount: validAmount,
        p_tx_ref: `sp_${Date.now()}`,
      });
      if (error) throw error;
      if (data?.soft_points !== undefined) setSoftPoints(Number(data.soft_points));
      if (data?.b_tokens !== undefined) setBTokens(Number(data.b_tokens));
      setMessage(`Purchased ${validAmount} SPcoin using ${validAmount} B💎. Non-withdrawable progression credit.`);
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "B💎 to SPcoin pack requires the convert_b_to_spcoin Supabase RPC."
      );
    } finally {
      setBusy(false);
    }
  };

  const buyBMarketItem = async (itemKey: string, name: string, price: number) => {
    setBusy(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("purchase_b_market_item", {
        p_item_key: itemKey,
        p_quantity: 1,
        p_price_b: price,
      });
      if (error) throw error;
      if (data?.b_tokens !== undefined) setBTokens(Number(data.b_tokens));
      setMessage(`Purchased ${name} (${price} B💎). Sent to Storage House.`);
      await refresh();
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "B💎 Market item purchase requires the purchase_b_market_item Supabase RPC."
      );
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
      setMessage(
        `Sold ${data.quantity} ${data.item_key}: ${data.seller_points} SPcoin net. 8% burn (${data.burn_points}) + 2% event pot (${data.event_pot_points}); ${data.demand_multiplier}x Mayor demand.`
      );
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
          <p className="mt-1 text-xs text-slate-400">
            SPcoin game trading only. RC and B💎 remain strictly separated from withdrawable cash-out.
          </p>
        </div>
        <div className="flex shrink-0 flex-col items-end gap-1">
          <span className="rounded-lg bg-emerald-500/10 px-2 py-1 text-[10px] font-bold text-emerald-300">
            {softPoints} SPcoin
          </span>
          <span className="rounded-lg bg-sky-500/10 px-2 py-1 text-[10px] font-bold text-sky-300">
            {bTokens} B💎
          </span>
        </div>
      </div>

      <nav className="grid grid-cols-4 gap-1 rounded-xl bg-slate-950 p-1" aria-label="Market sections">
        {(
          [
            ["shop", "Seed & Pen"],
            ["sell", "Sell Board"],
            ["mayor", "Mayor"],
            ["bmarket", "B💎 Market"],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setActive(key)}
            className={`rounded-lg px-2 py-2 text-[10px] font-bold ${
              active === key ? "bg-amber-500 text-slate-950" : "text-slate-400"
            }`}
          >
            {label}
          </button>
        ))}
      </nav>

      {active === "shop" && (
        <div className="space-y-3">
          <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 p-3">
            <h3 className="text-xs font-bold text-emerald-300">F2P · SPcoin items</h3>
            <p className="mt-1 text-[10px] text-slate-400">
              Buy seeds and livestock starts with earned SPcoin. These credits are never withdrawable.
            </p>
            <button
              type="button"
              disabled={busy}
              onClick={() => buy("mixed_seed_bundle")}
              className="mt-2 w-full rounded-lg bg-emerald-500/15 px-3 py-2 text-left text-[10px] font-semibold text-emerald-200 disabled:opacity-40"
            >
              🌱 Mixed crop bundle · 8 seeds · 6 SPcoin
            </button>
            <div className="mt-2 grid grid-cols-2 gap-1.5">
              {[...crops, ...livestock].map((item) => (
                <button
                  key={item.key}
                  type="button"
                  disabled={busy}
                  onClick={() => buy(item.key)}
                  className="rounded-lg bg-slate-800 px-2 py-2 text-left text-[10px] text-slate-200 disabled:opacity-40"
                >
                  {item.icon} {item.name} · {item.shopPrice} SPcoin
                </button>
              ))}
            </div>
          </div>
          <div className="rounded-xl border border-amber-500/20 bg-amber-500/5 p-3">
            <h3 className="text-xs font-bold text-amber-300">Paid / eligible tier · Separate from F2P</h3>
            <p className="mt-1 text-[10px] leading-relaxed text-slate-400">
              Cash-in requests require admin verification. Eligible withdrawable balance (RC) is separate from SPcoin and
              B💎; cash-out still requires verified eligibility, a PHP 100 minimum, 5% fee, and the UTC daily cap.
            </p>
          </div>
          <p className="text-[10px] text-slate-500">
            Inventory:{" "}
            {inventory
              .filter((row) => row.inventory_type === "seed")
              .map((row) => `${row.item_key} ×${row.quantity}`)
              .join(" · ") || "No seeds or pen starts yet."}
          </p>
        </div>
      )}

      {active === "sell" && (
        <div className="space-y-3">
          <p className="text-[10px] leading-relaxed text-slate-400">
            Each completed sale applies 8% SPcoin burn and 2% event-pot contribution. Server limits: 20 units per
            transaction and 100 units per UTC day.
          </p>
          <form onSubmit={sell} className="space-y-2">
            <select
              value={selectedGood}
              onChange={(event) => setSelectedGood(event.target.value)}
              className="w-full rounded-xl bg-slate-800 p-2.5 text-xs"
            >
              {produceOptions.length ? (
                produceOptions.map((row) => {
                  const definition = [...crops, ...livestock].find((item) => item.key === row.item_key);
                  const good = marketGoods.find((item) => item.key === row.item_key);
                  return (
                    <option key={row.item_key} value={row.item_key}>
                      {definition?.name ?? good?.name ?? row.item_key} · {row.quantity} available ·{" "}
                      {good?.unitPrice ?? 0} SPcoin
                    </option>
                  );
                })
              ) : (
                <option value={marketGoods[0].key}>No harvested goods available</option>
              )}
            </select>
            <div className="flex gap-2">
              <input
                aria-label="Quantity to sell"
                type="number"
                min={1}
                max={20}
                value={quantity}
                onChange={(event) => setQuantity(Number(event.target.value))}
                className="min-w-0 flex-1 rounded-xl bg-slate-800 p-2.5 text-xs"
              />
              <button
                type="submit"
                disabled={busy || produceOptions.length === 0}
                className="rounded-xl bg-amber-500 px-4 text-xs font-bold text-slate-950 disabled:opacity-40"
              >
                {busy ? "Selling..." : "Sell goods"}
              </button>
            </div>
          </form>
          <div className="grid grid-cols-2 gap-1 text-[10px] text-slate-400">
            {marketGoods.map((good) => (
              <span key={good.key} className="rounded-lg bg-slate-950 px-2 py-1.5">
                {good.name}: base {good.unitPrice} SPcoin
              </span>
            ))}
          </div>
        </div>
      )}

      {active === "mayor" && (
        <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 p-3">
          <div className="text-[10px] font-bold uppercase tracking-wide text-sky-300">Featured 7-day demand</div>
          <h3 className="mt-1 text-lg font-extrabold text-slate-100">{demand.tag}</h3>
          <p className="mt-1 text-xs text-slate-400">
            Bonus multiplier is capped at 1.25× and is applied by the server only while treasury health allows. A demand
            tag is not a guaranteed sale or return.
          </p>
          <div className="mt-3 flex flex-wrap gap-1.5">
            {demand.keys.map((key) => (
              <span key={key} className="rounded-full bg-sky-400/10 px-2 py-1 text-[10px] text-sky-200">
                {key}
              </span>
            ))}
          </div>
          <p className="mt-3 text-[10px] text-slate-500">
            Rotation resets weekly on the UTC calendar. Market activity remains a non-investment simulation.
          </p>
        </div>
      )}

      {active === "bmarket" && (
        <div className="space-y-4">
          <div className="rounded-xl border border-sky-500/25 bg-sky-500/5 p-3 space-y-2">
            <h3 className="text-xs font-bold text-sky-300">SPcoin Top-Up Packs (One-Way: B💎 → SPcoin)</h3>
            <p className="text-[10px] text-slate-400">
              Minimum 50 SPcoin = 50 B💎 up to 2500 SPcoin = 2500 B💎. SPcoin is non-withdrawable and cannot be
              converted back to B💎 or RC.
            </p>
            <div className="grid grid-cols-3 gap-1.5">
              {spcoinPacks.map((amt) => (
                <button
                  key={amt}
                  type="button"
                  disabled={busy}
                  onClick={() => buySpcoinPack(amt)}
                  className="rounded-lg bg-slate-800 px-2 py-2 text-center text-[10px] font-bold text-amber-300 disabled:opacity-40"
                >
                  {amt} SPcoin · {amt} B💎
                </button>
              ))}
            </div>
            <div className="flex gap-2 pt-1">
              <input
                aria-label="Custom SPcoin pack amount"
                type="number"
                min={50}
                max={2500}
                value={customSpPack}
                onChange={(e) => setCustomSpPack(Number(e.target.value))}
                className="min-w-0 flex-1 rounded-xl bg-slate-800 p-2 text-xs"
              />
              <button
                type="button"
                disabled={busy || customSpPack < 50 || customSpPack > 2500}
                onClick={() => buySpcoinPack(customSpPack)}
                className="rounded-xl bg-sky-500 px-3 text-[11px] font-bold text-slate-950 disabled:opacity-40"
              >
                Buy Custom
              </button>
            </div>
          </div>

          <div className="rounded-xl border border-amber-500/20 bg-slate-950/60 p-3 space-y-2">
            <h3 className="text-xs font-bold text-amber-300">Autopilot Cards</h3>
            <div className="space-y-1.5">
              {autopilotCards.map((card) => (
                <div
                  key={card.key}
                  className="flex items-center justify-between gap-2 rounded-lg bg-slate-900 p-2 text-[10px]"
                >
                  <div>
                    <div className="font-bold text-slate-100">
                      {card.name} · {card.duration}
                    </div>
                    <div className="text-slate-400">{card.desc}</div>
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => buyBMarketItem(card.key, card.name, card.price)}
                    className="shrink-0 rounded-lg bg-sky-500 px-2.5 py-1.5 font-bold text-slate-950 disabled:opacity-40"
                  >
                    {card.price} B💎
                  </button>
                </div>
              ))}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-slate-950/60 p-3 space-y-3">
            <h3 className="text-xs font-bold text-emerald-300">Estate Decorations (Drag, Rotate & Save)</h3>
            {bDecorations.map((group) => (
              <div key={group.category} className="space-y-1.5">
                <div className="text-[10px] font-bold text-slate-400">{group.category}</div>
                <div className="grid grid-cols-2 gap-1.5">
                  {group.items.map((item) => (
                    <button
                      key={item.key}
                      type="button"
                      disabled={busy}
                      onClick={() => buyBMarketItem(item.key, item.name, item.price)}
                      className="rounded-lg bg-slate-800 px-2 py-2 text-left text-[10px] text-slate-200 disabled:opacity-40"
                    >
                      <span className="block font-semibold">{item.name}</span>
                      <span className="text-sky-300">{item.price} B💎</span>
                    </button>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {message && (
        <p role="status" className="text-xs text-amber-300">
          {message}
        </p>
      )}
    </section>
  );
};
