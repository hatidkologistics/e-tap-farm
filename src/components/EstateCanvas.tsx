import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

interface EstateObject {
  id: string;
  object_key: string;
  item_key: string;
  x: number;
  y: number;
  effective_paid_b: number;
  purchased_at: string;
}

interface EstateState {
  objects: EstateObject[];
  parcels: { width: number; height: number };
  has_guild_house: boolean;
}

function isEstateState(data: unknown): data is EstateState {
  if (typeof data !== "object" || data === null) return false;
  const candidate = data as Partial<EstateState>;
  const width = Number(candidate.parcels?.width);
  const height = Number(candidate.parcels?.height);
  return Boolean(
    Array.isArray(candidate.objects)
    && candidate.objects.every((object) =>
      object
      && typeof object === "object"
      && typeof object.id === "string"
      && typeof object.object_key === "string"
      && typeof object.item_key === "string"
      && Number.isFinite(Number(object.x))
      && Number.isFinite(Number(object.y))
      && typeof object.purchased_at === "string"
    )
    && Number.isSafeInteger(width) && width > 0 && width <= 64
    && Number.isSafeInteger(height) && height > 0 && height <= 64
  );
}

const objectPresentation: Record<string, { icon: string; label: string }> = {
  farm_slot: { icon: "🌱", label: "Farm plot / pen" },
  guild_house: { icon: "🏛️", label: "Guild House" },
  mill: { icon: "⚙️", label: "Mill" },
  cannery: { icon: "🥫", label: "Cannery" },
  kitchen: { icon: "🍲", label: "Kitchen" },
  coop_barn: { icon: "🏚️", label: "Kulungan" },
  cold_storage: { icon: "🧊", label: "Cold Storage" },
  flower_bed: { icon: "🌷", label: "Flower bed" },
  lamp: { icon: "🏮", label: "Lamp" },
  fountain: { icon: "⛲", label: "Fountain" },
  tree: { icon: "🌳", label: "Tree" },
  statue: { icon: "🗿", label: "Statue" },
};

const shopItems = [
  { key: "guild_house", label: "Guild House · 750 B💎" },
  { key: "flower_bed", label: "Flower bed · 20 B💎" },
  { key: "lamp", label: "Lamp · 80 B💎" },
  { key: "tree", label: "Tree · 150 B💎" },
  { key: "fountain", label: "Fountain · 500 B💎" },
  { key: "statue", label: "Statue · 1,000 B💎" },
  { key: "mill", label: "Mill · 350 B💎" },
  { key: "coop_barn", label: "Coop / Barn · 400 B💎" },
  { key: "kitchen", label: "Kitchen · 500 B💎" },
  { key: "cannery", label: "Cannery · 700 B💎" },
  { key: "cold_storage", label: "Cold Storage · 2,000 B💎" },
];

export const EstateCanvas: React.FC<{ onWalletChange: () => Promise<void>; onOpenGuildHouse: () => void }> = ({ onWalletChange, onOpenGuildHouse }) => {
  const [estate, setEstate] = useState<EstateState | null>(null);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [shopItem, setShopItem] = useState(shopItems[0].key);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);

  const loadEstate = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_estate");
    if (error) {
      setMessage(error.message);
      return;
    }
    if (!isEstateState(data)) {
      setMessage("The server returned invalid estate data.");
      return;
    }
    setEstate(data);
  }, []);

  useEffect(() => {
    void loadEstate();
  }, [loadEstate]);

  const moveObject = async (x: number, y: number) => {
    if (!selectedId || !moveMode || busy) return;
    setBusy(true);
    setMessage(null);
    const { error } = await supabase.rpc("move_estate_object", {
      p_object_id: selectedId,
      p_x: x,
      p_y: y,
    });
    if (error) setMessage(error.message);
    else {
      setMessage(`Moved to parcel tile ${x + 1}, ${y + 1}. Farm timers were not changed.`);
      setSelectedId(null);
      await loadEstate();
    }
    setBusy(false);
  };

  const purchase = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    const idempotencyKey = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID()
      : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const { error } = await supabase.rpc("buy_estate_object", {
      p_item_key: shopItem,
      p_idempotency_key: idempotencyKey,
    });
    if (error) setMessage(error.message);
    else {
      setMessage(`${objectPresentation[shopItem]?.label ?? shopItem} added to your estate.`);
      await loadEstate();
      await onWalletChange();
    }
    setBusy(false);
  };

  const sellSelected = async () => {
    const object = estate?.objects.find((item) => item.id === selectedId);
    if (!object || busy) return;
    setBusy(true);
    setMessage(null);
    const { data, error } = await supabase.rpc("sell_estate_object", { p_object_id: object.id });
    if (error) setMessage(error.message);
    else {
      if (!data || !Number.isFinite(Number(data.refund_b))) {
        setMessage("The sale completed, but the server returned an invalid refund amount.");
        setSelectedId(null);
        await loadEstate();
        await onWalletChange();
        setBusy(false);
        return;
      }
      setMessage(`Sold for ${Number(data.refund_b).toFixed(0)} B💎. Guild House eligibility: ${data.guild_house_eligibility ? "active" : "revoked"}.`);
      setSelectedId(null);
      await loadEstate();
      await onWalletChange();
    }
    setBusy(false);
  };

  const selected = estate?.objects.find((item) => item.id === selectedId);
  const canSellSelected = Boolean(selected && !selected.object_key.startsWith("farm:") && !selected.object_key.startsWith("city:"));
  const saleCooldownRemaining = selected
    ? new Date(selected.purchased_at).getTime() + 24 * 60 * 60_000 - Date.now()
    : 0;
  const occupied = (x: number, y: number) => estate?.objects.some((item) => item.x === x && item.y === y);

  return (
    <section className="space-y-3 rounded-2xl border border-sky-400/20 bg-slate-900 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-sky-200">Estate</h2>
          <p className="mt-1 text-[10px] text-slate-400">Farm plots, Kulungan, city buildings, and expanded 16×16 land share one server-saved parcel map.</p>
        </div>
        <div className="flex gap-1.5">
          <button type="button" onClick={() => setZoom((value) => Math.max(0.65, value - 0.1))} className="rounded-lg bg-slate-800 px-2.5 py-1.5" aria-label="Zoom out estate">−</button>
          <span className="px-1 py-1.5 text-[10px] text-slate-300">{Math.round(zoom * 100)}%</span>
          <button type="button" onClick={() => setZoom((value) => Math.min(1.5, value + 0.1))} className="rounded-lg bg-slate-800 px-2.5 py-1.5" aria-label="Zoom in estate">+</button>
          <button type="button" aria-pressed={moveMode} onClick={() => { setMoveMode((value) => !value); setSelectedId(null); }} className={`rounded-lg px-3 py-1.5 font-bold ${moveMode ? "bg-amber-400 text-slate-950" : "bg-slate-800 text-slate-200"}`}>{moveMode ? "Exit Move Mode" : "Move Mode"}</button>
        </div>
      </header>
      {moveMode && <p className="rounded-lg bg-amber-500/10 p-2 text-[10px] text-amber-200">Select an estate object, then select an empty tile. Bounds and tile collisions are validated server-side; farm timers remain untouched.</p>}
      <div className="max-h-[390px] overflow-auto rounded-xl border border-emerald-500/20 bg-gradient-to-b from-sky-900/60 via-emerald-900/60 to-emerald-950 p-4">
        <div className="relative mx-auto h-[360px] min-w-[610px] transition-transform" style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}>
          <div className="absolute left-1/2 top-0 h-[345px] w-[600px] -translate-x-1/2 rounded-[45%] border border-emerald-200/20 bg-emerald-700/20" />
          {estate && Array.from({ length: estate.parcels.width * estate.parcels.height }, (_, tile) => {
            const x = tile % estate.parcels.width;
            const y = Math.floor(tile / estate.parcels.width);
            const isOccupied = Boolean(occupied(x, y));
            const left = `calc(50% + ${(x - y) * 18}px - 10px)`;
            const top = `${(x + y) * 9 + 3}px`;
            return (
              <button key={`${x}:${y}`} type="button" aria-label={`Estate tile ${x + 1}, ${y + 1}${isOccupied ? " occupied" : " empty"}`} disabled={isOccupied || !moveMode || !selectedId || busy} onClick={() => void moveObject(x, y)}
                className={`absolute h-5 w-5 rotate-45 border ${isOccupied ? "border-emerald-100/20 bg-emerald-300/10" : moveMode && selectedId ? "border-amber-300/50 bg-amber-300/10 hover:bg-amber-300/40" : "border-white/10 bg-emerald-200/5"}`}
                style={{ left, top }} />
            );
          })}
          {estate?.objects.map((object) => {
            const presentation = object.item_key === "farm_slot" && Number(object.object_key.split(":")[1]) >= 6
              ? { icon: "🐓", label: "Kulungan / livestock pen" }
              : objectPresentation[object.item_key] ?? { icon: "🏠", label: object.item_key };
            const left = `calc(50% + ${(object.x - object.y) * 18}px - 16px)`;
            const top = `${(object.x + object.y) * 9 - 18}px`;
            return (
              <button key={object.id} type="button" onClick={() => setSelectedId(object.id)} aria-pressed={selectedId === object.id}
                title={`${presentation.label} · parcel ${object.x + 1}, ${object.y + 1}`}
                className={`absolute z-10 grid h-9 w-9 place-items-center rounded-lg border text-xl shadow-lg ${selectedId === object.id ? "border-amber-200 bg-amber-400/30 ring-2 ring-amber-200" : "border-white/20 bg-slate-950/75 hover:bg-slate-800"}`}
                style={{ left, top }}>{presentation.icon}</button>
            );
          })}
        </div>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <select value={shopItem} onChange={(event) => setShopItem(event.target.value)} className="min-w-0 flex-1 rounded-lg bg-slate-800 p-2 text-xs" aria-label="Estate shop item">
          {shopItems.map((item) => <option key={item.key} value={item.key}>{item.label}</option>)}
        </select>
        <button type="button" disabled={busy || !estate || (shopItem === "guild_house" && estate.has_guild_house)} onClick={() => void purchase()} className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">Purchase</button>
        {canSellSelected && !moveMode && <button type="button" disabled={busy || saleCooldownRemaining > 0} onClick={() => void sellSelected()} className="rounded-lg bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-50">{saleCooldownRemaining > 0 ? `Sell in ${Math.ceil(saleCooldownRemaining / 3_600_000)}h` : "Sell selected"}</button>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] text-slate-400">{estate?.has_guild_house ? "Guild House eligible · RC🪙 quests, conversion, and cash-out gates enabled." : "No Guild House · RC🪙 quests, conversion, and cash-out requests are server-blocked."} {selected && `Selected: ${objectPresentation[selected.item_key]?.label ?? selected.item_key}.`}</p>
        {estate?.has_guild_house && <button type="button" onClick={onOpenGuildHouse} className="rounded-lg bg-violet-500 px-3 py-2 text-xs font-bold text-slate-950">Enter Guild House</button>}
      </div>
      {message && <p role="status" className="text-xs text-amber-200">{message}</p>}
    </section>
  );
};
