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
  mill_rice: { input: "1 Palay", inputKeys: ["palay"], output: "2 Rice" },
  mill_cornmeal: { input: "1 Mais", inputKeys: ["mais"], output: "2 Cornmeal" },
  can_tomato: { input: "1 Kamatis", inputKeys: ["kamatis"], output: "2 Tomato tin" },
  can_mango: { input: "1 Mangga", inputKeys: ["mangga"], output: "2 Preserves" },
  kitchen_meal: { input: "1 Rice + 1 Eggs", inputKeys: ["rice", "eggs"], output: "2 Meals" },
  coop_eggs: { input: "1 Manok", inputKeys: ["manok"], output: "2 Eggs" },
  barn_milk: { input: "1 Baka", inputKeys: ["baka"], output: "2 Milk" },
  cold_milk: { input: "1 Milk", inputKeys: ["milk"], output: "2 Chilled milk" },
  cold_tomato: { input: "1 Tomato tin", inputKeys: ["tomato_tin"], output: "2 Chilled tins" },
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

  return (
    <section className="rounded-2xl border border-slate-800 bg-slate-900 p-4 space-y-3">
      <div>
        <h2 className="font-bold text-amber-300">City Processing & Repair</h2>
        <p className="mt-1 text-xs text-slate-400">Run cross-building recipes and maintain durability. Below 50 durability, production efficiency is reduced; repair uses non-withdrawable soft points.</p>
      </div>
      <div className="space-y-2">
        {buildings.map((building) => {
          const current = buildingState[building.key] ?? building;
          const efficiency = buildingEfficiency(current.durability);
          const isBusy = busy === building.key || (busy?.startsWith(`${building.key}:`) ?? false);
          const selectedRecipe = selectedRecipes[building.key] ?? building.recipes[0].key;
          const selectedDetails = recipeDetails[selectedRecipe];
          const missingInputs = selectedDetails?.inputKeys.filter((inputKey) => (inventory[inputKey] ?? 0) < 1) ?? [];
          const canProcess = inventoryLoaded && missingInputs.length === 0;
          return (
            <article key={building.key} className="rounded-xl border border-slate-700 bg-slate-950/60 p-3">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <h3 className="text-sm font-bold">{building.icon} {building.name} <span className="text-[10px] font-medium text-slate-500">Lv. {current.level}</span></h3>
                </div>
                <span className={`shrink-0 text-[10px] font-bold ${efficiency < 100 ? "text-amber-300" : "text-emerald-300"}`}>{efficiency}% efficiency</span>
              </div>
              <div className="mt-2 flex items-center gap-2">
                <div className="h-2 flex-1 overflow-hidden rounded-full bg-slate-700" role="progressbar" aria-label={`${building.name} durability`} aria-valuenow={current.durability} aria-valuemin={0} aria-valuemax={100}>
                  <div className={`h-full rounded-full ${current.durability < 50 ? "bg-rose-400" : "bg-emerald-400"}`} style={{ width: `${current.durability}%` }} />
                </div>
                <span className="w-8 text-right text-[10px] text-slate-400">{current.durability}%</span>
              </div>
              {current.durability < 50 && <p className="mt-1 text-[10px] font-semibold text-rose-300">Below 50% durability: 50% efficiency penalty; recipe output is reduced to 1 item.</p>}
              {lastProduct[building.key] && <p className="mt-2 text-[10px] text-emerald-300">Latest: {lastProduct[building.key]}</p>}
              <div className="mt-2 space-y-2">
                <select
                  value={selectedRecipe}
                  onChange={(event) => setSelectedRecipes((currentRecipes) => ({ ...currentRecipes, [building.key]: event.target.value }))}
                  className="w-full rounded-lg bg-slate-800 p-2 text-[10px]"
                  aria-label={`${building.name} recipe`}
                >
                  {building.recipes.map((recipe) => <option key={recipe.key} value={recipe.key}>{recipe.label}</option>)}
                </select>
                <p className="text-[10px] text-slate-400">
                  Requires: {selectedDetails.input} · Available: {selectedDetails.inputKeys.map((key) => `${key} ${inventory[key] ?? 0}`).join(", ")}
                </p>
                {!inventoryLoaded
                  ? <p className="text-[10px] text-slate-500">Checking required input…</p>
                  : missingInputs.length > 0
                    ? <p className="text-[10px] text-rose-300">Missing required input: {missingInputs.join(", ")}</p>
                    : <p className="text-[10px] text-emerald-300">Required inputs available.</p>}
                <div className="flex gap-2">
                  <button type="button" disabled={isBusy || !canProcess || current.durability <= 0} onClick={() => performRecipe(building.key, selectedRecipe)} className="flex-1 rounded-lg bg-amber-500/15 px-3 py-1.5 text-[10px] font-bold text-amber-200 disabled:opacity-40">{isBusy ? "Working..." : "Process"}</button>
                  <button type="button" disabled={isBusy || current.durability >= 100} onClick={() => repair(building.key)} className="rounded-lg bg-sky-500/20 px-3 py-1.5 text-[10px] font-bold text-sky-200 disabled:opacity-40">Repair ({building.repairCost} SP)</button>
                </div>
              </div>
            </article>
          );
        })}
      </div>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
