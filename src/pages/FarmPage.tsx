import React, { useEffect, useRef, useState } from "react";
import { audioEngine } from "../lib/audioEngine";
import { supabase } from "../lib/supabase";
import { CYCLE_DAYS } from "../config/economy";
import { crops, getFarmItem, livestock } from "../config/gameCatalog";

interface FarmSlot {
  slot_index: number;
  slot_type: "crop" | "livestock";
  item_key: string;
  ready_at: string;
  cycle_expires_at: string;
  care_count: number;
  last_cared_at: string | null;
  item_count: number;
  durability: number;
}

interface SlotEntitlement {
  slot_index: number;
  slot_type: "crop" | "livestock";
  access_type: "owned" | "rented";
  lease_expires_at: string | null;
}

interface OfflineFarmAction {
  client_tx_id: string;
  queued_at: string;
  action: "plant_farm_slot" | "care_farm_slot";
  slot_index: number;
  item_key?: string;
}

const CROP_SLOTS = Array.from({ length: 6 }, (_, index) => index);
const PEN_SLOTS = Array.from({ length: 3 }, (_, index) => index + 6);
const offlineQueueKey = (userId: string) => `etap-farm-offline:${userId}`;
const durationLabel = (milliseconds: number) => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.ceil(seconds / 60);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.ceil(minutes / 60);
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

export const FarmPage: React.FC = () => {
  const [slots, setSlots] = useState<Array<FarmSlot | null>>(Array(9).fill(null));
  const [entitlements, setEntitlements] = useState<Record<number, SlotEntitlement>>({});
  const [selectedItem, setSelectedItem] = useState<string>(crops[0].key);
  const [actionSlot, setActionSlot] = useState<number | null>(null);
  const [level, setLevel] = useState(1);
  const [starterPackClaimed, setStarterPackClaimed] = useState(true);
  const [claimingStarter, setClaimingStarter] = useState(false);
  const [now, setNow] = useState(Date.now());
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [online, setOnline] = useState(navigator.onLine);
  const [farmUserId, setFarmUserId] = useState<string | null>(null);
  const [offlineEligible, setOfflineEligible] = useState(false);
  const [offlineQueue, setOfflineQueue] = useState<OfflineFarmAction[]>([]);
  const reconciling = useRef(false);

  useEffect(() => {
    let active = true;
    const loadFarm = async () => {
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) {
        if (active) setMessage(authError?.message ?? "Sign in to load your farm.");
        return;
      }
      setFarmUserId(auth.user.id);
      const { data: eligibility, error: eligibilityError } = await supabase.rpc("farm_offline_eligible");
      if (!active) return;
      if (eligibilityError) {
        console.warn("Offline farm eligibility unavailable:", eligibilityError.message);
      } else {
        setOfflineEligible(Boolean(eligibility));
        if (eligibility) {
          try {
            const queued: unknown = JSON.parse(localStorage.getItem(offlineQueueKey(auth.user.id)) ?? "[]");
            if (Array.isArray(queued)) setOfflineQueue(queued as OfflineFarmAction[]);
          } catch {
            setMessage("Saved offline farm actions could not be read; new actions are still available.");
          }
        }
      }
      const [slotResult, accessResult, characterResult] = await Promise.all([
        supabase.from("farm_slots").select("slot_index,slot_type,item_key,ready_at,cycle_expires_at,care_count,last_cared_at,item_count,durability").eq("user_id", auth.user.id),
        supabase.from("farm_slot_entitlements").select("slot_index,slot_type,access_type,lease_expires_at").eq("user_id", auth.user.id),
        supabase.from("character_profiles").select("character_level,starter_pack_claimed").eq("user_id", auth.user.id).maybeSingle(),
      ]);
      if (!active) return;
      if (slotResult.error || accessResult.error || characterResult.error) {
        setMessage(slotResult.error?.message ?? accessResult.error?.message ?? characterResult.error?.message ?? "Could not load farm.");
        return;
      }
      const currentSlots = Array<FarmSlot | null>(9).fill(null);
      (slotResult.data ?? []).forEach((row) => {
        if (row.slot_index >= 0 && row.slot_index < currentSlots.length) currentSlots[row.slot_index] = row as FarmSlot;
      });
      setSlots(currentSlots);
      setEntitlements(Object.fromEntries((accessResult.data ?? []).map((row) => [row.slot_index, row as SlotEntitlement])));
      setLevel(Number(characterResult.data?.character_level ?? 1));
      setStarterPackClaimed(Boolean(characterResult.data?.starter_pack_claimed));
    };
    void loadFarm();
    const refresh = window.setInterval(() => setNow(Date.now()), 30_000);
    const onOnline = () => setOnline(true);
    const onOffline = () => setOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      active = false;
      window.clearInterval(refresh);
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    if (!online || !offlineEligible || !farmUserId || !offlineQueue.length || reconciling.current) return;
    reconciling.current = true;
    void (async () => {
      try {
        for (const action of offlineQueue) {
          const { data, error } = await supabase.rpc("reconcile_farm_action", {
            p_client_tx_id: action.client_tx_id,
            p_queued_at: action.queued_at,
            p_action: action.action,
            p_slot_index: action.slot_index,
            p_item_key: action.item_key ?? null,
          });
          if (error) throw error;
          if (action.action === "plant_farm_slot") {
            setSlots((current) => current.map((slot, index) => index === action.slot_index ? data as FarmSlot : slot));
          } else {
            setSlots((current) => current.map((slot, index) => index === action.slot_index ? data as FarmSlot : slot));
          }
          setOfflineQueue((current) => {
            const next = current.filter((entry) => entry.client_tx_id !== action.client_tx_id);
            localStorage.setItem(offlineQueueKey(farmUserId), JSON.stringify(next));
            return next;
          });
        }
        setMessage("Queued farm actions were validated and reconciled with server time.");
      } catch (error) {
        setMessage(error instanceof Error ? `Offline queue reconciliation paused: ${error.message}` : "Offline queue reconciliation paused.");
      } finally {
        reconciling.current = false;
      }
    })();
  }, [farmUserId, offlineEligible, offlineQueue, online]);

  const runSlotAction = async (action: string) => {
    if (actionSlot === null || busy) return;
    const index = actionSlot;
    if (!online && (action === "plant" || action === "care")) {
      if (!offlineEligible || !farmUserId) {
        setMessage("Offline mutations require a verified, eligible non-F2P account.");
        return;
      }
      if (offlineQueue.some((entry) => entry.slot_index === index)) {
        setMessage("This slot already has a queued offline action.");
        return;
      }
      const queuedAction: OfflineFarmAction = {
        client_tx_id: crypto.randomUUID(),
        queued_at: new Date().toISOString(),
        action: action === "plant" ? "plant_farm_slot" : "care_farm_slot",
        slot_index: index,
        ...(action === "plant" ? { item_key: selectedItem } : {}),
      };
      const next = [...offlineQueue, queuedAction];
      localStorage.setItem(offlineQueueKey(farmUserId), JSON.stringify(next));
      setOfflineQueue(next);
      setActionSlot(null);
      setMessage("Farm action queued locally. It will be server-validated when you reconnect.");
      return;
    }
    setBusy(true);
    setMessage(null);
    try {
      if (action === "buy" || action === "rent") {
        const type = slotTypeAt(index);
        const { data, error } = await supabase.rpc("purchase_farm_slot", {
          p_slot_index: index,
          p_slot_type: type,
          p_access_type: action === "buy" ? "owned" : "rented",
        });
        if (error) throw error;
        setEntitlements((current) => ({ ...current, [index]: data as SlotEntitlement }));
        setMessage(data.message ?? `Slot ${action === "buy" ? "purchased" : "rented"}.`);
      } else if (action === "plant") {
        const { data, error } = await supabase.rpc("plant_farm_slot", { p_slot_index: index, p_item_key: selectedItem });
        if (error) throw error;
        setSlots((current) => current.map((slot, slotIndex) => slotIndex === index ? data as FarmSlot : slot));
        setMessage(`Added ${getFarmItem(selectedItem)?.name ?? selectedItem} to the slot.`);
      } else if (action === "care") {
        const { data, error } = await supabase.rpc("care_farm_slot", { p_slot_index: index });
        if (error) throw error;
        setSlots((current) => current.map((slot, slotIndex) => slotIndex === index ? data as FarmSlot : slot));
        setMessage("Care completed.");
      } else if (action === "harvest") {
        if (!online) throw new Error("Harvest claims require an active connection and server validation.");
        const { data, error } = await supabase.rpc("claim_harvest", { p_slot_index: index });
        if (error) throw error;
        setSlots((current) => current.map((slot, slotIndex) => slotIndex === index ? null : slot));
        audioEngine.playSfx("sfx_plant_harvest");
        setMessage(`Harvest claimed: ${data.produce_quantity} ${data.item_key} added to inventory.`);
      } else if (action === "renew") {
        const { data, error } = await supabase.rpc("renew_farm_slot", { p_slot_index: index });
        if (error) throw error;
        setSlots((current) => current.map((slot, slotIndex) => slotIndex === index ? data as FarmSlot : slot));
        setMessage("Farm cycle renewed.");
      }
      setActionSlot(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not complete the farm action.");
    } finally {
      setBusy(false);
    }
  };

  const slotTypeAt = (index: number): "crop" | "livestock" => entitlements[index]?.slot_type ?? slots[index]?.slot_type ?? (index < 6 ? "crop" : "livestock");
  const cropIndices = [...CROP_SLOTS, ...PEN_SLOTS].filter((index) => slotTypeAt(index) === "crop");
  const penIndices = [...CROP_SLOTS, ...PEN_SLOTS].filter((index) => slotTypeAt(index) === "livestock");
  const slotCapacity = (index: number) => slotTypeAt(index) === "crop"
    ? 4 + Math.min(2, Math.floor((level - 1) / 2))
    : 1 + Math.min(2, Math.floor((level - 1) / 2));
  const slotBuyCost = (index: number) => 10 + index * 5 + level * 2;
  const slotRentCost = (index: number) => 3 + index * 2 + level;
  const claimStarterPack = async () => {
    setClaimingStarter(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("claim_starter_farm_pack");
      if (error) throw error;
      setStarterPackClaimed(true);
      setMessage(`Starter pack claimed: ${data.soft_points} soft points for F2P seeds and care; not withdrawable.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not claim the starter farm pack.");
    } finally {
      setClaimingStarter(false);
    }
  };
  const renderZone = (indices: number[], type: "crop" | "livestock") => (
    <div className={`rounded-2xl border p-3 ${type === "crop" ? "border-emerald-500/30 bg-emerald-950/30" : "border-amber-500/30 bg-amber-950/25"}`}>
      <div className="mb-3 flex items-center justify-between gap-2">
        <div>
          <h3 className={`font-bold ${type === "crop" ? "text-emerald-200" : "text-amber-200"}`}>{type === "crop" ? "🌱 Crop Plots" : "🐓 Kulungan / Livestock Pens"}</h3>
          <p className="mt-0.5 text-[10px] text-slate-400">{type === "crop" ? `4–6 seeds per plot · Lv. ${level}` : `1–3 animals per pen · Lv. ${level}`}</p>
        </div>
        <span className="text-[10px] text-slate-400">{indices.filter((index) => entitlements[index] && (entitlements[index].access_type === "owned" || !entitlements[index].lease_expires_at || new Date(entitlements[index].lease_expires_at).getTime() > now)).length}/{indices.length} unlocked</span>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {indices.map((index) => {
          const slot = slots[index];
          const item = slot ? getFarmItem(slot.item_key) : null;
          const lease = entitlements[index];
          const unlocked = Boolean(lease && (lease.access_type === "owned" || !lease.lease_expires_at || new Date(lease.lease_expires_at).getTime() > now));
          const expired = Boolean(slot && now >= new Date(slot.cycle_expires_at).getTime());
          const ready = Boolean(slot && now >= new Date(slot.ready_at).getTime() && !expired);
          const crop = type === "crop";
          return (
            <button key={index} type="button" onClick={() => { setActionSlot(index); setSelectedItem(type === "crop" ? crops[0].key : livestock[0].key); setMessage(null); }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                const dropped = event.dataTransfer.getData("text/plain");
                if (!unlocked || slot || !dropped) return;
                setSelectedItem(dropped);
                setActionSlot(index);
              }}
              className={`relative min-h-32 overflow-hidden rounded-xl border p-3 text-left transition hover:brightness-110 ${
                crop ? "border-emerald-200/20 bg-gradient-to-br from-lime-900 to-emerald-950" : "border-amber-200/20 bg-gradient-to-br from-amber-900 to-stone-950"
              }`}>
              <span className="text-[9px] font-bold uppercase tracking-wide text-slate-300">{crop ? "Plot" : "Pen"} {index + 1}</span>
              <div className="my-2 flex min-h-12 items-center justify-center gap-1">
                {slot && item
                  ? Array.from({ length: Math.min(slot.item_count ?? 1, 6) }, (_, seed) => <span key={seed} className="text-xl">{item.icon}</span>)
                  : <span className="text-3xl">{crop ? "🟫" : "🛖"}</span>}
              </div>
              <p className="text-center text-[10px] font-bold text-white">{item?.name ?? (unlocked ? "Open slot" : "Locked slot")}</p>
              <p className="mt-1 text-center text-[9px] text-slate-300">
                {slot ? expired ? "Cycle expired · renew" : ready ? "Ready · claim harvest" : `${durationLabel(new Date(slot.ready_at).getTime() - now)} remaining`
                  : unlocked ? `${crop ? "Capacity" : "Capacity"} ${slotCapacity(index)} · tap for actions` : "Tap to buy or rent"}
              </p>
              {slot && <p className="mt-1 text-center text-[8px] text-slate-400">Plot condition {slot.durability}%</p>}
              {lease?.access_type === "rented" && <span className="absolute right-2 top-2 rounded-full bg-sky-500/20 px-1.5 py-0.5 text-[8px] text-sky-200">RENTED</span>}
            </button>
          );
        })}
      </div>
    </div>
  );

  const selectedSlot = actionSlot === null ? null : slots[actionSlot];
  const selectedItemType = actionSlot === null ? "crop" : slotTypeAt(actionSlot);
  const selectedItems = selectedItemType === "crop" ? crops : livestock;
  const slotAccess = actionSlot === null ? null : entitlements[actionSlot];
  const accessActive = Boolean(slotAccess && (slotAccess.access_type === "owned" || !slotAccess.lease_expires_at || new Date(slotAccess.lease_expires_at).getTime() > now));
  const selectedFarmItem = selectedSlot ? getFarmItem(selectedSlot.item_key) : null;
  const careIntervalMs = selectedFarmItem
    ? selectedSlot?.slot_type === "crop" && "careIntervalMinutes" in selectedFarmItem
      ? selectedFarmItem.careIntervalMinutes * 60_000
      : "feedEveryHours" in selectedFarmItem ? selectedFarmItem.feedEveryHours * 3_600_000 : 0
    : 0;
  const careWait = selectedSlot?.last_cared_at
    ? careIntervalMs - (now - new Date(selectedSlot.last_cared_at).getTime())
    : 0;
  const canCare = Boolean(selectedSlot && selectedSlot.care_count < 3 && careWait <= 0
    && now < new Date(selectedSlot.ready_at).getTime()
    && now < new Date(selectedSlot.cycle_expires_at).getTime());

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div>
        <h2 className="font-bold text-amber-300">Farmstead</h2>
        <p className="mt-1 text-xs text-slate-400">Farm plots and Kulungan share the isometric estate above. Tap a slot for its action sheet; dragging a seed onto an open plot remains a shortcut.</p>
        <p className="mt-1 text-[10px] text-slate-500">Each plot holds 4–6 seeds, each pen holds 1–3 animals. Capacity grows at levels 3 and 5. Season length: {CYCLE_DAYS} days.</p>
      </div>
      <div className="flex items-center gap-2">
        <select value={selectedItem} onChange={(event) => setSelectedItem(event.target.value)} className="min-w-0 flex-1 rounded-xl bg-slate-800 p-2 text-xs" aria-label="Select seed or livestock start">
          <optgroup label="Crop seeds">{crops.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name} · {item.growthTier} {item.growthMinutes < 60 ? `${item.growthMinutes}m` : `${item.growthMinutes / 60}h`}</option>)}</optgroup>
          <optgroup label="Livestock starts">{livestock.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name}</option>)}</optgroup>
        </select>
        <span draggable onDragStart={(event) => event.dataTransfer.setData("text/plain", selectedItem)} className="cursor-grab rounded-xl border border-emerald-400/40 bg-emerald-950/60 px-3 py-2 text-xs font-bold text-emerald-100" aria-label="Drag selected seed or animal to an open slot">Drag shortcut</span>
      </div>
      {!starterPackClaimed && <button type="button" disabled={claimingStarter} onClick={() => void claimStarterPack()} className="w-full rounded-xl bg-emerald-500/15 px-3 py-2 text-left text-xs font-semibold text-emerald-200 disabled:opacity-50">{claimingStarter ? "Claiming..." : "Claim one-time F2P starter pack · 8 soft points"}</button>}
      {offlineQueue.length > 0 && <p className="text-[10px] text-amber-200">{offlineQueue.length} farm action{offlineQueue.length === 1 ? "" : "s"} queued for server validation.</p>}
      <div className="space-y-3">
        {renderZone(cropIndices, "crop")}
        {renderZone(penIndices, "livestock")}
      </div>
      {!online && <p className="text-[10px] text-amber-200">Offline mode: harvest claims are unavailable until you reconnect.</p>}
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
      {actionSlot !== null && (
        <div className="fixed inset-0 z-50 grid place-items-center bg-slate-950/80 p-4" role="presentation" onClick={() => setActionSlot(null)}>
          <div className="w-full max-w-sm space-y-3 rounded-2xl border border-slate-700 bg-slate-900 p-4 shadow-2xl" role="dialog" aria-modal="true" aria-labelledby="farm-actions-title" onClick={(event) => event.stopPropagation()}>
            <div className="flex items-center justify-between">
              <h3 id="farm-actions-title" className="font-bold text-amber-200">{selectedItemType === "crop" ? "Crop Plot" : "Kulungan"} {actionSlot + 1}</h3>
              <button type="button" onClick={() => setActionSlot(null)} className="rounded-lg bg-slate-800 px-2 py-1 text-xs" aria-label="Close slot actions">Close</button>
            </div>
            <p className="text-[10px] text-slate-400">{selectedSlot ? `${getFarmItem(selectedSlot.item_key)?.name ?? selectedSlot.item_key} · ${selectedSlot.item_count ?? 1}/${slotCapacity(actionSlot)} units` : `${slotCapacity(actionSlot)} capacity · Level ${level}`}</p>
            {slotAccess?.access_type === "rented" && slotAccess.lease_expires_at && <p className="text-[10px] text-sky-200">Rent ends {new Date(slotAccess.lease_expires_at).toLocaleString()}</p>}
            {!accessActive ? (
              <div className="grid grid-cols-1 gap-2">
                <button type="button" disabled={busy || !online} onClick={() => void runSlotAction("buy")} className="rounded-xl bg-emerald-500/20 px-3 py-2 text-xs font-bold text-emerald-200 disabled:opacity-50">Buy · {slotBuyCost(actionSlot)} SP</button>
                <button type="button" disabled={busy || !online} onClick={() => void runSlotAction("rent")} className="rounded-xl bg-sky-500/20 px-3 py-2 text-xs font-bold text-sky-200 disabled:opacity-50">Rent 7d · {slotRentCost(actionSlot)} SP</button>
              </div>
            ) : (
              <>
                {!selectedSlot && (
                  <div className="space-y-2">
                    <select value={selectedItem} onChange={(event) => setSelectedItem(event.target.value)} className="w-full rounded-xl bg-slate-800 p-2 text-xs" aria-label="Select item to plant or assign">
                      {selectedItems.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name}</option>)}
                    </select>
                    <button type="button" disabled={busy} onClick={() => void runSlotAction("plant")} className="w-full rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">Assign / Plant</button>
                  </div>
                )}
                {selectedSlot && (
                  <div className="grid grid-cols-2 gap-2">
                    {now >= new Date(selectedSlot.cycle_expires_at).getTime()
                      ? <button type="button" disabled={busy || !online} onClick={() => void runSlotAction("renew")} className="rounded-xl bg-sky-500/20 px-3 py-2 text-xs font-bold text-sky-200 disabled:opacity-50">Repair / Renew</button>
                      : now >= new Date(selectedSlot.ready_at).getTime()
                        ? <button type="button" disabled={busy || !online} onClick={() => void runSlotAction("harvest")} className="rounded-xl bg-emerald-500 px-3 py-2 text-xs font-bold text-slate-950 disabled:opacity-50">Claim Harvest</button>
                        : <button type="button" disabled={busy || !canCare} onClick={() => void runSlotAction("care")} className="rounded-xl bg-sky-500/20 px-3 py-2 text-xs font-bold text-sky-200 disabled:opacity-50">{selectedSlot.slot_type === "crop" ? "Water" : "Feed"}{careWait > 0 ? ` in ${durationLabel(careWait)}` : selectedSlot.care_count >= 3 ? " · limit reached" : ""}</button>}
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
};
