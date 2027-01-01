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

const SLOT_COUNT = 9;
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
  const lastTap = useRef<{ slot: number; at: number } | null>(null);
  const claimLock = useRef(false);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data, error }) => {
      if (error || !data.user) {
        setMessage(error?.message ?? "Sign in to load your farm.");
        return;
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
    });
    const timer = window.setInterval(() => setNow(Date.now()), 30_000);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, []);

  const getUserId = async () => {
    const { data, error } = await supabase.auth.getUser();
    if (error) throw error;
    if (!data.user) throw new Error("Sign in to manage your farm.");
    return data.user.id;
  };

  const plantOrRaise = async (slotIndex: number) => {
    const item = getFarmItem(selectedItem);
    if (!item || slots[slotIndex]) return;
    setBusySlot(slotIndex);
    setMessage(null);
    try {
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
          return (
            <article key={index} className="min-h-32 rounded-xl border border-slate-700 bg-slate-950/60 p-2 text-xs">
              <div className="mb-1 text-[9px] font-bold uppercase tracking-wide text-slate-500">Slot {index + 1}</div>
              {slot && item ? (
                <>
                  <div className="font-bold">{item.icon} {item.name}</div>
                  <div className="mt-1 text-[10px] text-slate-400">{expired ? "Season ended · renew" : ready ? "Ready to harvest" : `Ready in ${durationLabel(readyAt - now)}`}</div>
                  <div className="text-[10px] text-slate-500">Season {durationLabel(new Date(slot.cycle_expires_at).getTime() - now)} · care {slot.care_count}/3</div>
                  {expired ? (
                    <button type="button" disabled={busySlot === index} onClick={() => renewSlot(slot)} className="mt-2 w-full rounded-lg bg-sky-500/20 py-1 text-[10px] font-bold text-sky-200 disabled:opacity-50">Renew 7-day cycle</button>
                  ) : ready ? (
                    <button type="button" disabled={busySlot === index} onClick={() => claimSlotHarvest(slot)} className="mt-2 w-full rounded-lg bg-emerald-500 py-1 text-[10px] font-bold text-slate-950 disabled:opacity-50">{busySlot === index ? "Claiming..." : "Double-tap harvest"}</button>
                  ) : (
                    <button type="button" disabled={busySlot === index || slot.care_count >= 3 || careLocked} onClick={() => careForSlot(slot)} className="mt-2 w-full rounded-lg bg-sky-500/20 py-1 text-[10px] font-bold text-sky-200 disabled:opacity-40">{slot.slot_type === "crop" ? "Water" : "Feed"}{careLocked ? " · waiting" : ""}</button>
                  )}
                </>
              ) : (
                <button type="button" disabled={busySlot === index} onClick={() => plantOrRaise(index)} className="mt-5 w-full rounded-lg bg-emerald-500/20 py-2 text-[10px] font-bold text-emerald-200 disabled:opacity-50">Plant / Raise</button>
              )}
            </article>
          );
        })}
      </div>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
