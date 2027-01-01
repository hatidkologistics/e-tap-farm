import React, { useEffect, useState } from "react";
import { audioEngine } from "../lib/audioEngine";
import { supabase } from "../lib/supabase";
import { buildings, buildingEfficiency } from "../config/gameCatalog";

interface CityBuilding {
  building_key: string;
  level: number;
  durability: number;
}

const recipeDetails: Record<string, { input: string; inputKeys: string[]; output: string }> = {
  mill_rice: { input: "Palay", inputKeys: ["palay"], output: "Rice" },
  mill_cornmeal: { input: "Mais", inputKeys: ["mais"], output: "Cornmeal" },
  can_tomato: { input: "Kamatis", inputKeys: ["kamatis"], output: "Tomato tin" },
  can_mango: { input: "Mangga", inputKeys: ["mangga"], output: "Preserves" },
  kitchen_meal: { input: "Rice + Eggs", inputKeys: ["rice", "eggs"], output: "Meals" },
  coop_eggs: { input: "Manok", inputKeys: ["manok"], output: "Eggs" },
  barn_milk: { input: "Baka", inputKeys: ["baka"], output: "Milk" },
  cold_milk: { input: "Milk", inputKeys: ["milk"], output: "Chilled milk" },
  cold_tomato: { input: "Tomato tin", inputKeys: ["tomato_tin"], output: "Chilled tins" },
};

export const CityPage: React.FC = () => {
  const [buildingState, setBuildingState] = useState<Record<string, CityBuilding>>({});
  const [inventory, setInventory] = useState<Record<string, number>>({});
  const [inventoryLoaded, setInventoryLoaded] = useState(false);
  const [selectedRecipes, setSelectedRecipes] = useState<Record<string, string>>(
    Object.fromEntries(buildings.map((building) => [building.key, building.recipes[0].key])),
  );
  const [busy, setBusy] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);
  const [lastProduct, setLastProduct] = useState<Record<string, string>>({});
  const [activeBuildingKey, setActiveBuildingKey] = useState(buildings[0].key);

  useEffect(() => {
    let active = true;
    supabase.auth.getUser().then(async ({ data, error }) => {
      if (error || !data.user) {
        setMessage(error?.message ?? "Sign in to load your city.");
        return;
      }
      const { data: rows, error: loadError } = await supabase.from("city_buildings")
        .select("building_key,level,durability").eq("user_id", data.user.id);
      if (!active) return;
      if (loadError) {
        setMessage(loadError.message);
        return;
      }
      const state: Record<string, CityBuilding> = {};
      (rows ?? []).forEach((row) => { state[row.building_key] = row as CityBuilding; });
      setBuildingState(state);
      const { data: stocks, error: inventoryError } = await supabase.from("farm_inventory")
        .select("item_key,quantity").eq("user_id", data.user.id).eq("inventory_type", "produce");
      if (!active) return;
      if (inventoryError) {
        setMessage(inventoryError.message);
        return;
      }
      setInventory(Object.fromEntries((stocks ?? []).map((stock) => [stock.item_key, Number(stock.quantity)])));
      setInventoryLoaded(true);
    });
    return () => { active = false; };
  }, []);

  const performRecipe = async (buildingKey: string, recipeKey: string) => {
    setBusy(`${buildingKey}:${recipeKey}`);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("process_city_recipe", { p_building_key: buildingKey, p_recipe_key: recipeKey });
      if (error) throw error;
      setBuildingState((current) => ({ ...current, [buildingKey]: data.building }));
      setLastProduct((current) => ({ ...current, [buildingKey]: data.product }));
      audioEngine.playSfx("sfx_craft_burn");
      const { data: auth, error: authError } = await supabase.auth.getUser();
      if (authError || !auth.user) throw authError ?? new Error("Sign in to refresh city inventory.");
      const { data: stocks, error: inventoryError } = await supabase.from("farm_inventory")
        .select("item_key,quantity").eq("user_id", auth.user.id).eq("inventory_type", "produce");
      if (inventoryError) throw new Error(`Recipe processed, but inventory refresh failed: ${inventoryError.message}`);
      setInventory(Object.fromEntries((stocks ?? []).map((stock) => [stock.item_key, Number(stock.quantity)])));
      setMessage(`${data.quantity} ${data.product} processed. City recipes are a non-investment game simulation.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not process this recipe.");
    } finally {
      setBusy(null);
    }
  };

  const repair = async (buildingKey: string) => {
    setBusy(buildingKey);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("repair_city_building", { p_building_key: buildingKey });
      if (error) throw error;
      setBuildingState((current) => ({ ...current, [buildingKey]: data.building }));
      setMessage(`${data.building_key.replace("_", " ")} repaired to 100 durability for ${data.cost} soft points.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not repair this building.");
    } finally {
      setBusy(null);
    }
  };

  const upgrade = async (buildingKey: string) => {
    setBusy(buildingKey);
    setMessage(null);
    try {
      const { data, error } = await supabase.rpc("upgrade_city_building", { p_building_key: buildingKey });
      if (error) throw error;
      setBuildingState((current) => ({ ...current, [buildingKey]: data.building }));
      setMessage(`${buildingKey.replace("_", " ")} upgraded to level ${data.building.level} for ${data.cost} soft points.`);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "Could not upgrade this building.");
    } finally {
      setBusy(null);
    }
  };

  const activeBuilding = buildings.find((building) => building.key === activeBuildingKey) ?? buildings[0];
  const activeState = buildingState[activeBuilding.key] ?? activeBuilding;
  const activeEfficiency = buildingEfficiency(activeState.durability);
  const activeBusy = busy === activeBuilding.key || (busy?.startsWith(`${activeBuilding.key}:`) ?? false);
  const activeRecipe = selectedRecipes[activeBuilding.key] ?? activeBuilding.recipes[0].key;
  const activeDetails = recipeDetails[activeRecipe];
  const activeMissingInputs = activeDetails?.inputKeys.filter((inputKey) => (inventory[inputKey] ?? 0) < activeState.level) ?? [];
  const canProcess = inventoryLoaded && activeMissingInputs.length === 0;

  return (
    <section className="space-y-3 rounded-2xl border border-slate-800 bg-slate-900 p-4">
      <div>
        <h2 className="font-bold text-amber-300">Harvest City</h2>
        <p className="mt-1 text-xs text-slate-400">Choose a district to process farm goods. Levels increase output and matching input use; repair and upgrade costs scale with level.</p>
      </div>
      <div className="relative overflow-hidden rounded-2xl border border-sky-300/20 bg-gradient-to-b from-sky-700 via-cyan-800 to-emerald-950 p-3 sm:p-4">
        <div className="pointer-events-none absolute inset-x-0 bottom-0 h-1/3 bg-emerald-800/60" />
        <div className="relative grid grid-cols-2 gap-2 sm:grid-cols-5 sm:gap-3" role="group" aria-label="City districts">
          {buildings.map((building, index) => {
            const state = buildingState[building.key] ?? building;
            const selected = building.key === activeBuilding.key;
            return (
              <button
                key={building.key}
                type="button"
                onClick={() => setActiveBuildingKey(building.key)}
                aria-pressed={selected}
                className={`relative flex min-h-28 flex-col items-center justify-center overflow-hidden rounded-2xl border px-2 py-3 text-center transition sm:min-h-36 ${
                  selected ? "border-amber-200 bg-amber-300/20 ring-2 ring-amber-200/70" : "border-white/15 bg-slate-950/45 hover:bg-slate-950/65"
                }`}
              >
                <span className="absolute inset-x-2 bottom-2 h-3 rounded-full bg-slate-950/50 shadow-inner" />
                <span className="relative text-3xl drop-shadow sm:text-4xl">{building.icon}</span>
                <span className="relative mt-2 text-[10px] font-bold text-white">{building.name}</span>
                <span className={`relative mt-1 text-[9px] font-bold ${state.durability < 50 ? "text-rose-200" : "text-emerald-200"}`}>{state.durability}% · Lv.{state.level}</span>
                {index === 0 && <span className="absolute right-2 top-1 text-[9px] text-sky-100">🏘️</span>}
              </button>
            );
          })}
        </div>
        <div className="relative mt-3 flex items-center justify-between rounded-xl bg-slate-950/65 px-3 py-2 text-[10px] text-slate-200">
          <span>District network · farm-to-market goods route</span>
          <span>📦 {Object.values(inventory).reduce((sum, quantity) => sum + quantity, 0)} goods</span>
        </div>
      </div>
      <article className="rounded-2xl border border-slate-700 bg-slate-950/75 p-3">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="text-sm font-bold">{activeBuilding.icon} {activeBuilding.name}</h3>
            <p className="text-[10px] text-slate-400">District level {activeState.level} · {activeEfficiency}% efficiency · output {activeState.durability < 50 ? activeState.level : activeState.level * 2}</p>
          </div>
          <span className="text-2xl">{lastProduct[activeBuilding.key] ? "✨" : "🏭"}</span>
        </div>
        <div className="mt-3 flex items-center gap-2">
          <div className="h-2.5 flex-1 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label={`${activeBuilding.name} durability`} aria-valuenow={activeState.durability} aria-valuemin={0} aria-valuemax={100}>
            <div className={`h-full rounded-full transition-all ${activeState.durability < 50 ? "bg-rose-400" : "bg-emerald-400"}`} style={{ width: `${activeState.durability}%` }} />
          </div>
          <span className="w-10 text-right text-[10px] text-slate-300">{activeState.durability}%</span>
        </div>
        {activeState.durability < 50 && <p className="mt-2 rounded-lg bg-rose-500/10 px-2 py-1.5 text-[10px] font-semibold text-rose-300">Below 50% durability: 50% efficiency penalty; recipe output is reduced to 1 item.</p>}
        {lastProduct[activeBuilding.key] && <p className="mt-2 text-[10px] text-emerald-300">Latest: {lastProduct[activeBuilding.key]}</p>}
        <div className="mt-3 space-y-2">
          <select
            value={activeRecipe}
            onChange={(event) => setSelectedRecipes((current) => ({ ...current, [activeBuilding.key]: event.target.value }))}
            className="w-full rounded-lg bg-slate-800 p-2.5 text-xs"
            aria-label={`${activeBuilding.name} recipe`}
          >
            {activeBuilding.recipes.map((recipe) => <option key={recipe.key} value={recipe.key}>{recipe.label}</option>)}
          </select>
          <p className="text-[10px] text-slate-400">Requires: {activeState.level} × {activeDetails.input} · Available: {activeDetails.inputKeys.map((key) => `${key} ${inventory[key] ?? 0}`).join(", ")}</p>
          {!inventoryLoaded
            ? <p className="text-[10px] text-slate-500">Checking required input…</p>
            : activeMissingInputs.length > 0
              ? <p className="text-[10px] text-rose-300">Missing required input: {activeMissingInputs.join(", ")}</p>
              : <p className="text-[10px] text-emerald-300">Required inputs available.</p>}
          <div className="grid grid-cols-3 gap-2">
            <button type="button" disabled={activeBusy || !canProcess || activeState.durability <= 0} onClick={() => performRecipe(activeBuilding.key, activeRecipe)} className="rounded-lg bg-amber-400 px-2 py-2 text-xs font-bold text-slate-950 disabled:opacity-40">{activeBusy ? "Working..." : "Process"}</button>
            <button type="button" disabled={activeBusy || activeState.durability >= 100} onClick={() => repair(activeBuilding.key)} className="rounded-lg bg-sky-500/20 px-2 py-2 text-[10px] font-bold text-sky-200 disabled:opacity-40">Repair ({activeBuilding.repairCost * activeState.level} SP)</button>
            <button type="button" disabled={activeBusy} onClick={() => upgrade(activeBuilding.key)} className="rounded-lg bg-violet-500/20 px-2 py-2 text-[10px] font-bold text-violet-200 disabled:opacity-40">Upgrade ({10 * activeState.level * activeState.level} SP)</button>
          </div>
        </div>
      </article>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
