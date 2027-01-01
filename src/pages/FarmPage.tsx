import React, { useEffect, useRef, useState } from "react";
import { audioEngine } from "../lib/audioEngine";
import { supabase } from "../lib/supabase";
import { CYCLE_DAYS } from "../config/economy";
import { crops, getFarmItem, livestock } from "../config/gameCatalog";

interface FarmSlot {
  user_id: string;
  slot_index: number;
  slot_type: "crop" | "livestock";
  item_key: string;
  planted_at: string;
  ready_at: string;
  cycle_expires_at: string;
  care_count: number;
  last_cared_at: string | null;
}
interface OfflineFarmAction {
  client_tx_id: string;
  queued_at: string;
  action: "plant_farm_slot" | "care_farm_slot";
  slot_index: number;
  item_key?: string;
}

const SLOT_COUNT = 9;
const queueStorageKey = (userId: string) => `etap-farm-offline:${userId}`;
const readOfflineQueue = (userId: string): OfflineFarmAction[] => {
  try {
    const data: unknown = JSON.parse(localStorage.getItem(queueStorageKey(userId)) ?? "[]");
    return Array.isArray(data) ? data as OfflineFarmAction[] : [];
  } catch {
    return [];
  }
};
const EMPTY_SLOTS: Array<FarmSlot | null> = Array.from({ length: SLOT_COUNT }, () => null);
const durationLabel = (milliseconds: number) => {
  const seconds = Math.max(0, Math.ceil(milliseconds / 1_000));
  if (seconds < 60) return `${seconds}s`;
  const minutes = Math.ceil(milliseconds / 60_000);
  if (minutes < 60) return `${minutes}m`;
  const hours = Math.max(0, Math.ceil(milliseconds / 3_600_000));
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

const farmErrorMessage = (error: unknown, fallback: string) => {
  const fields = error && typeof error === "object" ? error as Record<string, unknown> : {};
  const message = error instanceof Error
    ? error.message
    : typeof fields.message === "string"
      ? fields.message
      : "";
  const code = typeof fields.code === "string" ? fields.code : "";
  const details = typeof fields.details === "string" ? fields.details : "";
  const hint = typeof fields.hint === "string" ? fields.hint : "";
  const cause = [message, details, hint].filter(Boolean).join(" ");

  if (!cause) return fallback;
  if (code === "42501" || /row-level security|permission denied/i.test(cause)) {
    return `Farm access was denied by row-level security. Confirm you are signed in with the farm owner account. ${message}`;
  }
  if (/(insufficient|not enough).*(soft points|\bsp\b)/i.test(cause)) {
    return `Not enough soft points to start this farm slot. ${message}`;
  }
  if (/(insufficient|not enough).*(energy|stamina)/i.test(cause)) {
    return `Not enough energy to start this farm slot. ${message}`;
  }
  if (/buy this seed or pen start first/i.test(cause)) {
    return "You do not have this seed or livestock start in inventory. Buy it with soft points, then try the plot again.";
  }
  if (/cycle.*expired|expired.*cycle/i.test(cause)) {
    return `This farm cycle has expired. Renew the slot before harvesting or tending it. ${message}`;
  }
  if (/invalid farm slot|unknown (crop or livestock|farm item)/i.test(cause)) {
    return `The selected slot or crop/livestock is invalid. Refresh the farm and try again. ${message}`;
  }
  if (/farm slot is already occupied|duplicate key/i.test(cause)) {
    return `This farm slot is already occupied. Refresh the farm to see its current state. ${message}`;
  }
  return details || hint ? `${message}${details ? ` — ${details}` : ""}${hint ? ` (${hint})` : ""}` : message;
};

export const FarmPage: React.FC = () => {
  const [slots, setSlots] = useState(EMPTY_SLOTS);
  const [selectedItem, setSelectedItem] = useState<string>(crops[0].key);
  const [activeSlot, setActiveSlot] = useState(0);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState<string | null>(null);
  const [starterPackClaimed, setStarterPackClaimed] = useState(true);
  const [claimingStarter, setClaimingStarter] = useState(false);
  const [offlineEligible, setOfflineEligible] = useState(false);
  const [qaTimerEnabled, setQaTimerEnabled] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [farmUserId, setFarmUserId] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineFarmAction[]>([]);
  const claimLock = useRef(false);
  const reconcilingQueue = useRef(false);
  const flushQueueRef = useRef<() => Promise<void>>(async () => undefined);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data, error }) => {
      if (error || !data.user) {
        setMessage(error?.message ?? "Sign in to load your farm.");
        return;
      }
      setFarmUserId(data.user.id);
      const { data: eligibility, error: eligibilityError } = await supabase.rpc("farm_offline_eligible");
      const { data: qaOverride, error: qaOverrideError } = await supabase.rpc("etap_qa_timer_enabled");
      if (active) {
        const eligible = Boolean(eligibility);
        setOfflineEligible(eligible);
        if (eligibilityError) console.warn("Offline farm eligibility unavailable:", eligibilityError.message);
        setQaTimerEnabled(Boolean(qaOverride));
        if (qaOverrideError) console.warn("QA timer override unavailable:", qaOverrideError.message);
        setOfflineQueue(eligible ? readOfflineQueue(data.user.id) : []);
      }
      const { data: rows, error: loadError } = await supabase
        .from("farm_slots")
        .select("user_id,slot_index,slot_type,item_key,planted_at,ready_at,cycle_expires_at,care_count,last_cared_at")
        .eq("user_id", data.user.id);
      if (!active) return;
      if (loadError) {
        setMessage(loadError.message);
        return;
      }
      const { data: character, error: characterError } = await supabase
        .from("character_profiles").select("starter_pack_claimed").eq("user_id", data.user.id).maybeSingle();
      if (characterError) {
        setMessage(characterError.message);
        return;
      }
      setStarterPackClaimed(Boolean(character?.starter_pack_claimed));
      const loaded = [...EMPTY_SLOTS];
      (rows ?? []).forEach((row) => {
        if (row.slot_index >= 0 && row.slot_index < SLOT_COUNT) loaded[row.slot_index] = row as FarmSlot;
      });
      setSlots(loaded);
      if (navigator.onLine) void flushQueueRef.current();
    });
    const onOnline = () => {
      setIsOnline(true);
      void flushQueueRef.current();
    };
    const onOffline = () => setIsOnline(false);
    window.addEventListener("online", onOnline);
    window.addEventListener("offline", onOffline);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), qaTimerEnabled ? 250 : 30_000);
    return () => window.clearInterval(timer);
  }, [qaTimerEnabled]);

  const getUserId = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Sign in to manage your farm.");
    return data.user.id;
  };

  flushQueueRef.current = async () => {
    if (!navigator.onLine || reconcilingQueue.current) return;
    reconcilingQueue.current = true;
    try {
      const userId = await getUserId();
      const { data: eligible, error: eligibilityError } = await supabase.rpc("farm_offline_eligible");
      if (eligibilityError) throw eligibilityError;
      setOfflineEligible(Boolean(eligible));
      if (!eligible) {
        setOfflineQueue([]);
        return;
      }
      let remaining = readOfflineQueue(userId);
      const queued = [...remaining];
      for (const action of queued) {
        const { data, error } = await supabase.rpc("reconcile_farm_action", {
          p_client_tx_id: action.client_tx_id,
          p_queued_at: action.queued_at,
          p_action: action.action,
          p_slot_index: action.slot_index,
          p_item_key: action.item_key ?? null,
        });
        if (error) throw error;
        if (action.action === "plant_farm_slot" || action.action === "care_farm_slot") {
          setSlots((current) => current.map((slot, index) => index === action.slot_index
            ? { ...data, user_id: userId } as FarmSlot
            : slot));
        }
        remaining = remaining.filter((entry) => entry.client_tx_id !== action.client_tx_id);
        localStorage.setItem(queueStorageKey(userId), JSON.stringify(remaining));
        setOfflineQueue(remaining);
      }
      if (queued.length) setMessage("Offline farm actions reconciled with server time.");
    } catch (error) {
      setMessage(`Offline queue reconciliation paused: ${farmErrorMessage(error, "Could not reconcile queued actions.")}`);
    } finally {
      reconcilingQueue.current = false;
    }
  };

  const queueOfflineAction = async (action: Omit<OfflineFarmAction, "client_tx_id" | "queued_at">) => {
    if (!offlineEligible) throw new Error("Offline mutations are only available to verified, eligible non-F2P accounts.");
    const userId = farmUserId;
    if (!userId) throw new Error("Reconnect once to load your account before queuing an offline action.");
    const current = readOfflineQueue(userId);
    if (current.some((entry) => entry.slot_index === action.slot_index)) {
      throw new Error("This slot already has a queued offline action.");
    }
    const queuedAt = Date.now();
    const entry: OfflineFarmAction = {
      ...action,
      client_tx_id: crypto.randomUUID(),
      queued_at: new Date(queuedAt).toISOString(),
    };
    const next = [...current, entry];
    localStorage.setItem(queueStorageKey(userId), JSON.stringify(next));
    setOfflineQueue(next);
    setMessage("Farm action queued locally. It will be server-validated when you reconnect.");
  };

  const plantOrRaise = async (slotIndex: number) => {
    const item = getFarmItem(selectedItem);
    if (!item || slots[slotIndex]) return;
    setBusySlot(slotIndex);
    setMessage(null);
    try {
      if (!navigator.onLine) {
        await queueOfflineAction({ action: "plant_farm_slot", slot_index: slotIndex, item_key: item.key });
        return;
      }
      const userId = await getUserId();
      const { data, error } = await supabase.rpc("plant_farm_slot", { p_slot_index: slotIndex, p_item_key: item.key });
      if (error) throw error;
      setSlots((current) => current.map((entry, index) => index === slotIndex ? { ...data, user_id: userId } as FarmSlot : entry));
    } catch (error) {
      setMessage(farmErrorMessage(error, "Could not start this farm slot."));
    } finally {
      setBusySlot(null);
    }
  };

  const careForSlot = async (slot: FarmSlot) => {
    const item = getFarmItem(slot.item_key);
    if (!item || slot.care_count >= 3) return;
    const careHours = slot.slot_type === "crop" && "careIntervalHours" in item ? item.careIntervalHours : ("feedEveryHours" in item ? item.feedEveryHours : 0);
    if (slot.last_cared_at && now - new Date(slot.last_cared_at).getTime() < careHours * 3_600_000) return;
    setBusySlot(slot.slot_index);
    setMessage(null);
    try {
      if (!navigator.onLine) {
        await queueOfflineAction({ action: "care_farm_slot", slot_index: slot.slot_index });
        return;
      }
      const { data, error } = await supabase.rpc("care_farm_slot", { p_slot_index: slot.slot_index });
      if (error) throw error;
      setSlots((current) => current.map((entry, index) => index === slot.slot_index
        ? data as FarmSlot
        : entry));
      setMessage(`${slot.slot_type === "crop" ? "Watered" : "Fed"} ${item.name}. Ready time reduced by 30 minutes.`);
    } catch (error) {
      setMessage(farmErrorMessage(error, "Could not care for this slot."));
    } finally {
      setBusySlot(null);
    }
  };

  const renewSlot = async (slot: FarmSlot) => {
    const item = getFarmItem(slot.item_key);
    if (!item) return;
    setBusySlot(slot.slot_index);
    try {
      const { data, error } = await supabase.rpc("renew_farm_slot", { p_slot_index: slot.slot_index });
      if (error) throw error;
      setSlots((current) => current.map((entry, index) => index === slot.slot_index ? data as FarmSlot : entry));
    } catch (error) {
      setMessage(farmErrorMessage(error, "Could not renew this slot."));
    } finally {
      setBusySlot(null);
    }
  };

  const claimSlotHarvest = async (slot: FarmSlot) => {
    if (!navigator.onLine) {
      setMessage("Harvest claims require an active connection and server validation.");
      return;
    }
    if (claimLock.current) return;
    claimLock.current = true;
    setBusySlot(slot.slot_index);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("claim_harvest", { p_slot_index: slot.slot_index });
      if (error) throw error;
      setSlots((current) => current.map((entry, index) => index === slot.slot_index ? null : entry));
      audioEngine.playSfx("sfx_plant_harvest");
      setMessage(`Harvest claimed: ${data.produce_quantity} ${data.item_key} added to inventory.`);
    } catch (error) {
      setMessage(farmErrorMessage(error, "Could not claim harvest."));
    } finally {
      claimLock.current = false;
      setBusySlot(null);
    }
  };

  const claimStarterPack = async () => {
    setClaimingStarter(true);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("claim_starter_farm_pack");
      if (error) throw error;
      setStarterPackClaimed(true);
      setMessage(`Starter pack claimed: ${data.soft_points} soft points for F2P seeds and care; not withdrawable.`);
    } catch (error) {
      setMessage(farmErrorMessage(error, "Could not claim the starter farm pack."));
    } finally {
      setClaimingStarter(false);
    }
  };

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div>
        <h2 className="font-bold text-amber-300">Farm Plots & Pens</h2>
        <p className="mt-1 text-xs text-slate-400">Drag the selected seed to a plot, or tap empty land to plant. Water/feed between growth cycles; harvest claims are online and server-validated.</p>
        <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
          <span className="rounded-full bg-emerald-500/10 px-2 py-1 font-bold text-emerald-300">Crops · {crops.length}</span>
          <span className="rounded-full bg-sky-500/10 px-2 py-1 font-bold text-sky-300">Livestock · {livestock.length}</span>
          {qaTimerEnabled && <span className="rounded-full border border-fuchsia-400/40 bg-fuchsia-500/15 px-2 py-1 font-bold text-fuchsia-200">QA / TEST · 1s timer · payouts disabled</span>}
          {offlineQueue.length > 0 && <span className="rounded-full bg-amber-500/10 px-2 py-1 font-bold text-amber-200">{offlineQueue.length} queued</span>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <select value={selectedItem} onChange={(event) => setSelectedItem(event.target.value)} className="min-w-0 flex-1 rounded-xl bg-slate-800 p-2 text-xs">
          <optgroup label="Crops">{crops.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name} · yield {item.yield}</option>)}</optgroup>
          <optgroup label="Livestock">{livestock.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name} · {item.penType} · yield {item.yield}</option>)}</optgroup>
        </select>
        <div
          draggable
          onDragStart={(event) => event.dataTransfer.setData("text/plain", selectedItem)}
          className="flex shrink-0 cursor-grab items-center gap-2 rounded-xl border border-emerald-400/40 bg-emerald-950/60 px-3 py-2 text-xs font-bold text-emerald-100 active:cursor-grabbing"
          aria-label="Drag selected seed or livestock start onto a plot"
        >
          {getFarmItem(selectedItem)?.icon} Drag to plot
        </div>
      </div>
      {!starterPackClaimed && (
        <button type="button" disabled={claimingStarter} onClick={claimStarterPack} className="w-full rounded-xl bg-emerald-500/15 px-3 py-2 text-left text-xs font-semibold text-emerald-200 disabled:opacity-50">
          {claimingStarter ? "Claiming..." : "Claim one-time F2P starter pack · 8 soft points"}
        </button>
      )}
      <div className="relative overflow-hidden rounded-2xl border border-emerald-700/70 bg-gradient-to-b from-sky-900 via-emerald-900 to-lime-950 p-3 sm:p-4">
        <div className="pointer-events-none absolute inset-0 opacity-25" style={{ backgroundImage: "linear-gradient(135deg, transparent 48%, #bef264 49%, #bef264 51%, transparent 52%)", backgroundSize: "34px 34px" }} />
        <div className="relative mb-3 flex items-center justify-between text-[10px] font-bold uppercase tracking-widest text-emerald-100">
          <span>Valley Farm · {CYCLE_DAYS}-day season</span>
          <span>{slots.filter(Boolean).length}/9 plots in use</span>
        </div>
      <div className="relative grid grid-cols-3 gap-2 sm:gap-3">
        {slots.map((slot, index) => {
          const item = slot ? getFarmItem(slot.item_key) : null;
          const readyAt = slot ? new Date(slot.ready_at).getTime() : 0;
          const expired = Boolean(slot && now >= new Date(slot.cycle_expires_at).getTime());
          const ready = Boolean(slot && now >= readyAt && !expired);
          const careHours = slot && item
            ? (slot.slot_type === "crop" && "careIntervalHours" in item ? item.careIntervalHours : ("feedEveryHours" in item ? item.feedEveryHours : 0))
            : 0;
          const careLocked = Boolean(slot?.last_cared_at && now - new Date(slot.last_cared_at).getTime() < careHours * 3_600_000);
          const needsCare = Boolean(slot && item && slot.care_count < 3 && !careLocked && !ready && !expired);
          const status = !slot
            ? "Empty Land"
            : expired
              ? "7-Day Expired"
              : ready
                ? "Ready"
                : needsCare
                  ? "Needs Care"
                  : "Growing";
          const statusStyle = status === "Ready"
            ? "bg-emerald-500/15 text-emerald-200"
            : status === "Needs Care" || status === "7-Day Expired"
              ? "bg-amber-500/15 text-amber-200"
              : status === "Empty Land"
                ? "bg-slate-700 text-slate-300"
                : "bg-sky-500/15 text-sky-200";
          const pending = offlineQueue.find((action) => action.slot_index === index);
          return (
            <article
              key={index}
              onClick={() => {
                setActiveSlot(index);
                if (!slot) void plantOrRaise(index);
              }}
              onDragOver={(event) => event.preventDefault()}
              onDrop={(event) => {
                event.preventDefault();
                setActiveSlot(index);
                const droppedItem = event.dataTransfer.getData("text/plain");
                if (droppedItem) {
                  setSelectedItem(droppedItem);
                  if (!slots[index]) void plantOrRaise(index);
                }
              }}
              className={`relative flex min-h-32 cursor-pointer flex-col overflow-hidden rounded-2xl border p-2 text-xs shadow-lg transition sm:min-h-40 ${
                activeSlot === index ? "border-amber-300 ring-2 ring-amber-300/70" : "border-emerald-200/20"
              } ${slot?.slot_type === "livestock" ? "bg-amber-900/80" : "bg-amber-950/75"}`}
            >
              <div className="absolute inset-0 opacity-25" style={{ backgroundImage: "radial-gradient(ellipse at 30% 25%, #fef3c7 0 2px, transparent 3px), radial-gradient(ellipse at 70% 70%, #84cc16 0 2px, transparent 3px)", backgroundSize: "24px 20px" }} />
              <div className="relative flex items-center justify-between gap-1">
                <span className="text-[9px] font-bold uppercase tracking-wide text-amber-100/70">Plot {index + 1}</span>
                <span className={`rounded-full px-1.5 py-0.5 text-[8px] font-bold ${statusStyle}`}>{status}</span>
              </div>
              {activeSlot === index && <span className="absolute right-2 top-7 z-10 rounded-full border border-amber-200/50 bg-slate-950/80 px-1.5 py-0.5 text-[9px] font-bold text-amber-200">🧑‍🌾 Farmer</span>}
              <div className="relative flex flex-1 flex-col items-center justify-center py-2 text-center">
                <span className="text-3xl drop-shadow sm:text-4xl">{item?.icon ?? (pending ? "🪴" : "🟫")}</span>
                <span className="mt-1 text-[10px] font-bold text-white">{item?.name ?? (pending ? "Queued" : "Open soil")}</span>
                {slot && item && <span className="mt-0.5 text-[9px] text-amber-100/80">{expired ? "Season ended" : ready ? "Ready to harvest" : `${durationLabel(readyAt - now)} to grow`}</span>}
                {!slot && <span className="mt-0.5 text-[9px] text-emerald-100/75">{pending ? "Syncs when online" : "Tap or drop seed"}</span>}
              </div>
              {slot && item && activeSlot === index && (
                <div className="relative rounded-xl border border-white/10 bg-slate-950/85 p-2 shadow-xl" onClick={(event) => event.stopPropagation()}>
                  <div className="mb-1 flex justify-between text-[9px] text-slate-300">
                    <span>{slot.slot_type === "crop" ? "🌱 Crop" : "🐾 Livestock"} · care {slot.care_count}/3</span>
                    <span>{expired ? "Cycle ended" : `${durationLabel(new Date(slot.cycle_expires_at).getTime() - now)} left`}</span>
                  </div>
                  {expired ? (
                    <button type="button" disabled={busySlot === index} onClick={() => renewSlot(slot)} className="w-full rounded-lg bg-sky-400 px-2 py-1.5 text-[10px] font-bold text-slate-950 disabled:opacity-50">Renew 7-Day</button>
                  ) : ready ? (
                    <button type="button" disabled={busySlot === index || !isOnline} onClick={() => claimSlotHarvest(slot)} className="w-full rounded-lg bg-emerald-400 px-2 py-1.5 text-[10px] font-bold text-slate-950 disabled:opacity-50">{busySlot === index ? "Claiming..." : "Claim Harvest"}</button>
                  ) : (
                    <button type="button" disabled={busySlot === index || Boolean(pending) || slot.care_count >= 3 || careLocked} onClick={() => careForSlot(slot)} className="w-full rounded-lg bg-sky-300/20 px-2 py-1.5 text-[10px] font-bold text-sky-100 disabled:opacity-40">{pending ? "Queued offline" : `${slot.slot_type === "crop" ? "💧 Water" : "🌾 Feed"}${careLocked ? ` in ${durationLabel(careHours * 3_600_000 - (now - new Date(slot.last_cared_at ?? "").getTime()))}` : ""}`}</button>
                  )}
                  {ready && !isOnline && <p className="mt-1 text-center text-[9px] text-slate-400">Harvest is online-only</p>}
                  {!ready && !expired && <p className="mt-1 text-center text-[9px] text-slate-400">{item.growthHours}h growth · care interval {careHours}h</p>}
                </div>
              )}
            </article>
          );
        })}
      </div>
      </div>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
