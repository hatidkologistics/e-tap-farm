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
  const hours = Math.max(0, Math.ceil(milliseconds / 3_600_000));
  return hours < 24 ? `${hours}h` : `${Math.floor(hours / 24)}d ${hours % 24}h`;
};

export const FarmPage: React.FC = () => {
  const [slots, setSlots] = useState(EMPTY_SLOTS);
  const [selectedItem, setSelectedItem] = useState<string>(crops[0].key);
  const [busySlot, setBusySlot] = useState<number | null>(null);
  const [now, setNow] = useState(Date.now());
  const [message, setMessage] = useState<string | null>(null);
  const [starterPackClaimed, setStarterPackClaimed] = useState(true);
  const [claimingStarter, setClaimingStarter] = useState(false);
  const [offlineEligible, setOfflineEligible] = useState(false);
  const [isOnline, setIsOnline] = useState(navigator.onLine);
  const [farmUserId, setFarmUserId] = useState<string | null>(null);
  const [offlineQueue, setOfflineQueue] = useState<OfflineFarmAction[]>([]);
  const lastTap = useRef<{ slot: number; at: number } | null>(null);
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
      if (active) {
        setOfflineEligible(Boolean(eligibility));
        if (eligibilityError) console.warn("Offline farm eligibility unavailable:", eligibilityError.message);
        const queued = readOfflineQueue(data.user.id);
        setOfflineQueue(queued);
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
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      active = false;
      window.removeEventListener("online", onOnline);
      window.removeEventListener("offline", onOffline);
      window.clearInterval(timer);
    };
  }, []);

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
        const queued = readOfflineQueue(userId);
        if (queued.length) setMessage("Offline farm queue retained: only verified, eligible non-F2P accounts can reconcile queued actions.");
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
      setMessage(error instanceof Error ? `Offline queue reconciliation paused: ${error.message}` : "Offline queue reconciliation paused.");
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
      setMessage(error instanceof Error ? error.message : "Could not start this farm slot.");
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
      setMessage(error instanceof Error ? error.message : "Could not care for this slot.");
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
      setMessage(error instanceof Error ? error.message : "Could not renew this slot.");
    } finally {
      setBusySlot(null);
    }
  };

  const claimSlotHarvest = async (slot: FarmSlot) => {
    if (!navigator.onLine) {
      setMessage("Harvest claims require an active connection and server validation.");
      return;
    }
    const timestamp = Date.now();
    if (!lastTap.current || lastTap.current.slot !== slot.slot_index || timestamp - lastTap.current.at > 600) {
      lastTap.current = { slot: slot.slot_index, at: timestamp };
      setMessage("Tap the ready plot/pen again within 0.6 seconds to confirm the server-validated weekly harvest.");
      return;
    }
    lastTap.current = null;
    if (claimLock.current) return;
    claimLock.current = true;
    setBusySlot(slot.slot_index);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("claim_harvest", { p_slot_index: slot.slot_index });
      if (error) throw error;
      setSlots((current) => current.map((entry, index) => index === slot.slot_index ? null : entry));
      audioEngine.playSfx("sfx_plant_harvest");
      setMessage(`Harvest claimed: ${data.produce_quantity} ${data.item_key} added to inventory. Soft points: ${Number(data?.soft_points ?? 0)} (not withdrawable).`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not claim harvest.");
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
      setMessage(error instanceof Error ? error.message : "Could not claim the starter farm pack.");
    } finally {
      setClaimingStarter(false);
    }
  };

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
      <div>
        <h2 className="font-bold text-amber-300">Farm Plots & Pens</h2>
        <p className="mt-1 text-xs text-slate-400">Plant or raise crops, stagger timers, and water/feed on care intervals. Each slot renews after its {CYCLE_DAYS}-day season. Harvest is server-locked to one claim per cycle.</p>
        <div className="mt-2 flex flex-wrap gap-2 text-[10px]">
          <span className="rounded-full bg-emerald-500/10 px-2 py-1 font-bold text-emerald-300">Crops · {crops.length}</span>
          <span className="rounded-full bg-sky-500/10 px-2 py-1 font-bold text-sky-300">Livestock · {livestock.length}</span>
          {offlineQueue.length > 0 && <span className="rounded-full bg-amber-500/10 px-2 py-1 font-bold text-amber-200">{offlineQueue.length} queued</span>}
        </div>
      </div>
      <div className="flex items-center gap-2">
        <select value={selectedItem} onChange={(event) => setSelectedItem(event.target.value)} className="min-w-0 flex-1 rounded-xl bg-slate-800 p-2 text-xs">
          <optgroup label="Crops">{crops.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name} · yield {item.yield}</option>)}</optgroup>
          <optgroup label="Livestock">{livestock.map((item) => <option key={item.key} value={item.key}>{item.icon} {item.name} · {item.penType} · yield {item.yield}</option>)}</optgroup>
        </select>
      </div>
      {!starterPackClaimed && (
        <button type="button" disabled={claimingStarter} onClick={claimStarterPack} className="w-full rounded-xl bg-emerald-500/15 px-3 py-2 text-left text-xs font-semibold text-emerald-200 disabled:opacity-50">
          {claimingStarter ? "Claiming..." : "Claim one-time F2P starter pack · 8 soft points"}
        </button>
      )}
      <div className="grid grid-cols-3 gap-2">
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
            <article key={index} className="min-h-32 rounded-xl border border-slate-700 bg-slate-950/60 p-2 text-xs">
              <div className="mb-1 text-[9px] font-bold uppercase tracking-wide text-slate-500">Slot {index + 1}</div>
              <span className={`inline-block rounded-full px-2 py-0.5 text-[9px] font-bold ${statusStyle}`}>{status}</span>
              {slot && item ? (
                <>
                  <div className="font-bold">{item.icon} {item.name}</div>
                  <div className="mt-1 text-[10px] text-slate-400">{expired ? "Season ended · renew" : ready ? "Ready to harvest" : `Ready in ${durationLabel(readyAt - now)}`}</div>
                  <div className="text-[10px] text-slate-500">Growth {item.growthHours}h · 7-day cycle {durationLabel(new Date(slot.cycle_expires_at).getTime() - now)} · care {slot.care_count}/3</div>
                  <div className="text-[10px] text-slate-500">Care interval {careHours}h</div>
                  {slot.last_cared_at && <div className="text-[10px] text-slate-500">{careLocked ? `Water / Feed in ${durationLabel(careHours * 3_600_000 - (now - new Date(slot.last_cared_at).getTime()))}` : "Water / Feed available"}</div>}
                  {expired ? (
                    <button type="button" disabled={busySlot === index} onClick={() => renewSlot(slot)} className="mt-2 w-full rounded-lg bg-sky-500/20 py-1 text-[10px] font-bold text-sky-200 disabled:opacity-50">Renew 7-Day</button>
                  ) : ready ? (
                    <>
                      <button type="button" disabled={busySlot === index || !isOnline} onClick={() => claimSlotHarvest(slot)} className="mt-2 w-full rounded-lg bg-emerald-500 py-1 text-[10px] font-bold text-slate-950 disabled:opacity-50">{busySlot === index ? "Claiming..." : "Claim Harvest"}</button>
                      {!isOnline && <p className="mt-1 text-center text-[9px] text-slate-500">Online connection required</p>}
                    </>
                  ) : (
                    <button type="button" disabled={busySlot === index || Boolean(pending) || slot.care_count >= 3 || careLocked} onClick={() => careForSlot(slot)} className="mt-2 w-full rounded-lg bg-sky-500/20 py-1 text-[10px] font-bold text-sky-200 disabled:opacity-40">{pending ? "Queued offline" : "Water / Feed"}{careLocked ? " · waiting" : ""}</button>
                  )}
                </>
              ) : (
                <button type="button" disabled={busySlot === index || Boolean(pending)} onClick={() => plantOrRaise(index)} className="mt-5 w-full rounded-lg bg-emerald-500/20 py-2 text-[10px] font-bold text-emerald-200 disabled:opacity-50">{pending ? "Queued offline" : "Plant / Raise"}</button>
              )}
            </article>
          );
        })}
      </div>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
