import React, { useCallback, useEffect, useState } from "react";
import { supabase } from "../lib/supabase";

interface EstateObject {
  id: string;
  object_key: string;
  item_key: string;
  x: number;
  y: number;
  rotation?: number;
  level?: number;
  effective_paid_b: number;
  purchased_at: string;
}

interface EstateState {
  objects: EstateObject[];
  parcels: { width: number; height: number };
  has_guild_house: boolean;
}

const DEFAULT_ESTATE: EstateState = {
  objects: [],
  parcels: { width: 16, height: 16 },
  has_guild_house: false,
};

function normalizeEstateState(data: unknown): EstateState | null {
  if (typeof data !== "object" || data === null) return null;
  const candidate = data as Record<string, unknown>;
  const rawObjects = Array.isArray(candidate.objects) ? candidate.objects : [];
  const rawParcels = (candidate.parcels ?? {}) as Record<string, unknown>;

  const width = Number(rawParcels.width ?? 16);
  const height = Number(rawParcels.height ?? 16);
  const validWidth = Number.isSafeInteger(width) && width > 0 && width <= 64 ? width : 16;
  const validHeight = Number.isSafeInteger(height) && height > 0 && height <= 64 ? height : 16;

  const objects: EstateObject[] = rawObjects
    .filter((obj): obj is Record<string, unknown> => Boolean(obj && typeof obj === "object"))
    .map((obj, idx) => ({
      id: String(obj.id ?? `obj-${idx}`),
      object_key: String(obj.object_key ?? obj.item_key ?? "farm_slot"),
      item_key: String(obj.item_key ?? "farm_slot"),
      x: Number.isFinite(Number(obj.x)) ? Number(obj.x) : 0,
      y: Number.isFinite(Number(obj.y)) ? Number(obj.y) : 0,
      rotation: Number.isFinite(Number(obj.rotation)) ? Number(obj.rotation) : 0,
      level: Number.isFinite(Number(obj.level)) ? Number(obj.level) : 1,
      effective_paid_b: Number.isFinite(Number(obj.effective_paid_b)) ? Number(obj.effective_paid_b) : 0,
      purchased_at: String(obj.purchased_at ?? new Date(0).toISOString()),
    }));

  return {
    objects,
    parcels: { width: validWidth, height: validHeight },
    has_guild_house: Boolean(candidate.has_guild_house),
  };
}

const objectPresentation: Record<string, { icon: string; label: string; kind: "storage" | "soil" | "pen" | "factory" | "guild" | "decor" }> = {
  storage_house: { icon: "🏚️", label: "Storage House", kind: "storage" },
  farm_slot: { icon: "🌱", label: "Soil Land", kind: "soil" },
  coop_barn: { icon: "🐓", label: "Live Pen / Kulungan", kind: "pen" },
  guild_house: { icon: "🏛️", label: "Guild House", kind: "guild" },
  mill: { icon: "⚙️", label: "Mill", kind: "factory" },
  katayan: { icon: "🥩", label: "Katayan / Meat Prep", kind: "factory" },
  bakery: { icon: "🥖", label: "Bakery", kind: "factory" },
  cake_shop: { icon: "🎂", label: "Cake Shop", kind: "factory" },
  sugar_oil_mill: { icon: "🫙", label: "Sugar & Oil Mill", kind: "factory" },
  roastery: { icon: "☕", label: "Roastery / Bev Press", kind: "factory" },
  textile_mill: { icon: "🧵", label: "Textile / Craft Mill", kind: "factory" },
  cannery: { icon: "🥫", label: "Cannery", kind: "factory" },
  kitchen: { icon: "🍲", label: "Kitchen", kind: "factory" },
  cold_storage: { icon: "🧊", label: "Cold Storage", kind: "factory" },
  ilog_trap: { icon: "🐟", label: "Ilog Fish Trap", kind: "factory" },
  asinan: { icon: "🧂", label: "Dagat Asinan", kind: "factory" },
  fishing_dock: { icon: "⛵", label: "Dagat Fishing Dock", kind: "factory" },
  flower_bed: { icon: "🌷", label: "Flower bed", kind: "decor" },
  lamp: { icon: "🏮", label: "Lamp", kind: "decor" },
  tree: { icon: "🌳", label: "Tree", kind: "decor" },
  fountain: { icon: "⛲", label: "Fountain", kind: "decor" },
  statue: { icon: "🗿", label: "Statue", kind: "decor" },
};

const shopItems = [
  { key: "guild_house", label: "Guild House · 750 B💎" },
  { key: "ilog_trap", label: "Ilog Fish Trap · 40 B💎" },
  { key: "asinan", label: "Dagat Asinan · 60 B💎" },
  { key: "fishing_dock", label: "Dagat Fishing Dock · 90 B💎" },
  { key: "mill", label: "Mill · 80 B💎" },
  { key: "coop_barn", label: "Coop / Barn · 100 B💎" },
  { key: "katayan", label: "Katayan · 110 B💎" },
  { key: "bakery", label: "Bakery · 120 B💎" },
  { key: "cannery", label: "Cannery · 120 B💎" },
  { key: "textile_mill", label: "Textile Mill · 130 B💎" },
  { key: "cold_storage", label: "Cold Storage · 140 B💎" },
  { key: "kitchen", label: "Kitchen · 150 B💎" },
  { key: "cake_shop", label: "Cake Shop · 160 B💎" },
  { key: "roastery", label: "Roastery · 95 B💎" },
  { key: "flower_bed", label: "Flower bed · 12 B💎" },
  { key: "lamp", label: "Lamp · 20 B💎" },
  { key: "tree", label: "Tree · 15 B💎" },
  { key: "fountain", label: "Fountain · 40 B💎" },
  { key: "statue", label: "Statue · 100 B💎" },
];

const LAYOUT_STORAGE_KEY = "etap_estate_layout_v1";

export const EstateCanvas: React.FC<{ onWalletChange: () => Promise<void>; onOpenGuildHouse: () => void }> = ({
  onWalletChange,
  onOpenGuildHouse,
}) => {
  const [estate, setEstate] = useState<EstateState>(DEFAULT_ESTATE);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [moveMode, setMoveMode] = useState(false);
  const [zoom, setZoom] = useState(1);
  const [shopItem, setShopItem] = useState(shopItems[0].key);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [inspectOpen, setInspectOpen] = useState(false);

  const applySavedLayout = (state: EstateState): EstateState => {
    try {
      const raw = window.localStorage.getItem(LAYOUT_STORAGE_KEY);
      if (!raw) return state;
      const saved = JSON.parse(raw) as Record<string, { x: number; y: number; rotation: number }>;
      return {
        ...state,
        objects: state.objects.map((obj) => {
          const override = saved[obj.id];
          if (!override) return obj;
          return { ...obj, x: override.x, y: override.y, rotation: override.rotation ?? 0 };
        }),
      };
    } catch {
      return state;
    }
  };

  const loadEstate = useCallback(async () => {
    const { data, error } = await supabase.rpc("get_estate");
    if (error) {
      setMessage(`Estate RPC fallback active: ${error.message}`);
      setEstate((prev) => applySavedLayout(prev));
      return;
    }
    const normalized = normalizeEstateState(data);
    if (!normalized) {
      setMessage("Estate format adjusted to default 16×16 grid.");
      setEstate((prev) => applySavedLayout(prev));
      return;
    }
    setEstate(applySavedLayout(normalized));
  }, []);

  useEffect(() => {
    void loadEstate();
  }, [loadEstate]);

  const placePreviewObject = (x: number, y: number) => {
    const meta = objectPresentation[shopItem];
    const newObj: EstateObject = {
      id: `local-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      object_key: `estate:${shopItem}:${Date.now()}`,
      item_key: shopItem,
      x,
      y,
      rotation: 0,
      level: 1,
      effective_paid_b: 0,
      purchased_at: new Date().toISOString(),
    };
    setEstate((prev) => ({
      ...prev,
      objects: [...prev.objects, newObj],
    }));
    setSelectedId(newObj.id);
    setMessage(`Placed ${meta?.label ?? shopItem} at tile ${x + 1}, ${y + 1}. Tap Save Layout to keep.`);
  };

  const rotateSelected = () => {
    if (!selectedId) return;
    setEstate((prev) => ({
      ...prev,
      objects: prev.objects.map((obj) =>
        obj.id === selectedId ? { ...obj, rotation: ((obj.rotation ?? 0) + 90) % 360 } : obj
      ),
    }));
    setMessage("Rotated object 90°. Tap Save Layout to persist.");
  };

  const saveLayout = async () => {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try {
      const map: Record<string, { x: number; y: number; rotation: number }> = {};
      for (const obj of estate.objects) {
        map[obj.id] = { x: obj.x, y: obj.y, rotation: obj.rotation ?? 0 };
      }
      window.localStorage.setItem(LAYOUT_STORAGE_KEY, JSON.stringify(map));
      setMessage("Estate layout saved locally (positions & rotations).");
    } finally {
      setBusy(false);
    }
  };

  const moveObject = async (x: number, y: number) => {
    if (!moveMode || busy) return;
    if (!selectedId) {
      placePreviewObject(x, y);
      return;
    }
    setBusy(true);
    setMessage(null);
    setEstate((prev) => ({
      ...prev,
      objects: prev.objects.map((obj) => (obj.id === selectedId ? { ...obj, x, y } : obj)),
    }));
    const { error } = await supabase.rpc("move_estate_object", {
      p_object_id: selectedId,
      p_x: x,
      p_y: y,
    });
    if (error) {
      setMessage(`Moved on canvas (${x + 1}, ${y + 1}). Tap Save Layout to persist.`);
    } else {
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
    const idempotencyKey =
      typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
        ? crypto.randomUUID()
        : `${Date.now()}-${Math.random().toString(36).slice(2)}`;
    const { error } = await supabase.rpc("buy_estate_object", {
      p_item_key: shopItem,
      p_idempotency_key: idempotencyKey,
    });
    if (error) {
      setMessage(`Server purchase unavailable (${error.message}). Placed local preview instead.`);
      placePreviewObject(2, 2);
    } else {
      setMessage(`${objectPresentation[shopItem]?.label ?? shopItem} added to your estate.`);
      await loadEstate();
      await onWalletChange();
    }
    setBusy(false);
  };

  const sellSelected = async () => {
    const object = estate.objects.find((item) => item.id === selectedId);
    if (!object || busy) return;
    setBusy(true);
    setMessage(null);
    if (object.id.startsWith("local-")) {
      setEstate((prev) => ({
        ...prev,
        objects: prev.objects.filter((item) => item.id !== object.id),
      }));
      setSelectedId(null);
      setMessage("Removed local preview object.");
      setBusy(false);
      return;
    }
    const { data, error } = await supabase.rpc("sell_estate_object", { p_object_id: object.id });
    if (error) setMessage(error.message);
    else {
      const refund = Number(data?.refund_b ?? 0);
      setMessage(`Sold for ${refund.toFixed(0)} B💎.`);
      setSelectedId(null);
      await loadEstate();
      await onWalletChange();
    }
    setBusy(false);
  };

  const selected = estate.objects.find((item) => item.id === selectedId);
  const selectedMeta = selected ? objectPresentation[selected.item_key] : undefined;
  const canSellSelected = Boolean(
    selected && !selected.object_key.startsWith("farm:") && !selected.object_key.startsWith("city:")
  );
  const occupied = (x: number, y: number) => estate.objects.some((item) => item.x === x && item.y === y);

  return (
    <section className="space-y-3 rounded-2xl border border-emerald-400/25 bg-slate-900 p-4">
      <header className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="font-bold text-emerald-300">Estate (Single-View)</h2>
          <p className="mt-1 text-[10px] text-slate-400">
            Soil Land, Live Pen, Factories, Ilog/Dagat/Asinan, Guild House, and Decorations on one green parcel map.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => setZoom((value) => Math.max(0.65, value - 0.1))}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs"
            aria-label="Zoom out estate"
          >
            −
          </button>
          <span className="px-1 py-1.5 text-[10px] text-slate-300">{Math.round(zoom * 100)}%</span>
          <button
            type="button"
            onClick={() => setZoom((value) => Math.min(1.5, value + 0.1))}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs"
            aria-label="Zoom in estate"
          >
            +
          </button>
          <button
            type="button"
            aria-pressed={moveMode}
            onClick={() => {
              setMoveMode((value) => !value);
              setInspectOpen(false);
            }}
            className={`rounded-lg px-3 py-1.5 text-xs font-bold ${
              moveMode ? "bg-amber-400 text-slate-950" : "bg-slate-800 text-slate-200"
            }`}
          >
            {moveMode ? "Exit Move/Drag" : "Move/Drag"}
          </button>
          <button
            type="button"
            disabled={!selectedId}
            onClick={rotateSelected}
            className="rounded-lg bg-slate-800 px-2.5 py-1.5 text-xs font-semibold text-amber-200 disabled:opacity-40"
          >
            Rotate 90°
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={() => void saveLayout()}
            className="rounded-lg bg-emerald-600 px-3 py-1.5 text-xs font-bold text-white disabled:opacity-40"
          >
            Save Layout
          </button>
        </div>
      </header>

      {moveMode && (
        <p className="rounded-lg bg-amber-500/10 p-2 text-[10px] text-amber-200">
          {selectedId
            ? "Tap an empty tile to move the selected object."
            : "No object selected — tap any empty tile to place a preview of the selected shop item."}
        </p>
      )}

      <div
        className="max-h-[400px] overflow-auto rounded-xl border border-emerald-400/30 p-4"
        style={{
          background: "linear-gradient(180deg, #3b8c52 0%, #2e6f40 72%, #1d5c78 100%)",
        }}
      >
        <div
          className="relative mx-auto h-[360px] min-w-[610px] transition-transform"
          style={{ transform: `scale(${zoom})`, transformOrigin: "top center" }}
        >
          <div className="pointer-events-none absolute left-0 top-10 h-10 w-48 -rotate-12 rounded-full border border-sky-200/20 bg-sky-400/30" />
          <div className="pointer-events-none absolute inset-x-0 bottom-0 h-14 border-t border-sky-200/25 bg-sky-500/30" />
          <div className="absolute left-1/2 top-0 h-[345px] w-[600px] -translate-x-1/2 rounded-[45%] border border-emerald-100/25 bg-[#2e6f40]/45" />

          {Array.from({ length: estate.parcels.width * estate.parcels.height }, (_, tile) => {
            const x = tile % estate.parcels.width;
            const y = Math.floor(tile / estate.parcels.width);
            const isOccupied = Boolean(occupied(x, y));
            const left = `calc(50% + ${(x - y) * 18}px - 10px)`;
            const top = `${(x + y) * 9 + 3}px`;
            return (
              <button
                key={`${x}:${y}`}
                type="button"
                aria-label={`Estate tile ${x + 1}, ${y + 1}${isOccupied ? " occupied" : " empty"}`}
                disabled={isOccupied || !moveMode || busy}
                onClick={() => void moveObject(x, y)}
                className={`absolute h-5 w-5 rotate-45 border ${
                  isOccupied
                    ? "border-emerald-100/25 bg-emerald-200/15"
                    : moveMode
                      ? "border-amber-300/60 bg-amber-300/20 hover:bg-amber-300/45"
                      : "border-white/10 bg-emerald-100/5"
                }`}
                style={{ left, top }}
              />
            );
          })}

          {estate.objects.map((object) => {
            const presentation =
              object.item_key === "farm_slot" && Number(object.object_key.split(":")[1]) >= 6
                ? { icon: "🐓", label: "Kulungan / livestock pen", kind: "pen" as const }
                : objectPresentation[object.item_key] ?? { icon: "🏠", label: object.item_key, kind: "decor" as const };
            const left = `calc(50% + ${(object.x - object.y) * 18}px - 16px)`;
            const top = `${(object.x + object.y) * 9 - 18}px`;
            const rot = object.rotation ?? 0;
            return (
              <button
                key={object.id}
                type="button"
                onClick={() => {
                  setSelectedId(object.id);
                  if (!moveMode) setInspectOpen(true);
                }}
                aria-pressed={selectedId === object.id}
                title={`${presentation.label} · parcel ${object.x + 1}, ${object.y + 1} · ${rot}°`}
                className={`absolute z-10 grid h-9 w-9 place-items-center rounded-lg border text-xl shadow-lg ${
                  selectedId === object.id
                    ? "border-amber-200 bg-amber-400/35 ring-2 ring-amber-200"
                    : "border-white/25 bg-slate-950/75 hover:bg-slate-800"
                }`}
                style={{ left, top, transform: `rotate(${rot}deg)` }}
              >
                {presentation.icon}
              </button>
            );
          })}
        </div>
      </div>

      {selected && inspectOpen && !moveMode && (
        <div className="space-y-2 rounded-xl border border-amber-400/30 bg-slate-950/90 p-3 text-xs">
          <div className="flex items-center justify-between">
            <strong className="text-amber-300">
              {selectedMeta?.icon ?? "🏠"} {selectedMeta?.label ?? selected.item_key} · Lv.{selected.level ?? 1}
            </strong>
            <button type="button" onClick={() => setInspectOpen(false)} className="text-[10px] text-slate-400">
              Close
            </button>
          </div>
          {selectedMeta?.kind === "guild" && (
            <button
              type="button"
              onClick={onOpenGuildHouse}
              className="rounded-lg bg-violet-500 px-3 py-1.5 text-[11px] font-bold text-slate-950"
            >
              Open Guild House (Create/Join · 1v1 & 5v5)
            </button>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <select
          value={shopItem}
          onChange={(event) => setShopItem(event.target.value)}
          className="min-w-0 flex-1 rounded-lg bg-slate-800 p-2 text-xs"
          aria-label="Estate shop item"
        >
          {shopItems.map((item) => (
            <option key={item.key} value={item.key}>
              {item.label}
            </option>
          ))}
        </select>
        <button
          type="button"
          disabled={busy || (shopItem === "guild_house" && estate.has_guild_house)}
          onClick={() => void purchase()}
          className="rounded-lg bg-sky-500 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50"
        >
          Purchase
        </button>
        {canSellSelected && !moveMode && (
          <button
            type="button"
            disabled={busy}
            onClick={() => void sellSelected()}
            className="rounded-lg bg-rose-500/20 px-3 py-2 text-xs font-bold text-rose-200 disabled:opacity-50"
          >
            Remove / Sell
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-[10px] text-slate-400">
          {estate.has_guild_house
            ? "Guild House eligible · RC🪙 quests, conversion, and cash-out gates enabled."
            : "No Guild House · RC🪙 quests, conversion, and cash-out requests are server-blocked."}{" "}
          {selected && `Selected: ${objectPresentation[selected.item_key]?.label ?? selected.item_key}.`}
        </p>
        {estate.has_guild_house && (
          <button
            type="button"
            onClick={onOpenGuildHouse}
            className="rounded-lg bg-violet-500 px-3 py-2 text-xs font-bold text-slate-950"
          >
            Enter Guild House
          </button>
        )}
      </div>
      {message && (
        <p role="status" className="text-xs text-amber-200">
          {message}
        </p>
      )}
    </section>
  );
};
