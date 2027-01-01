import React, { useEffect, useState } from "react";
import { audioEngine } from "../lib/audioEngine";
import { supabase } from "../lib/supabase";
import { buildings, buildingEfficiency } from "../config/gameCatalog";

interface CityBuilding {
  building_key: string;
  level: number;
  durability: number;
}

const recipeDetails: Record<string, { input: string; output: string }> = {
  mill_rice: { input: "1 Palay", output: "2 Rice" },
  mill_cornmeal: { input: "1 Mais", output: "2 Cornmeal" },
  can_tomato: { input: "1 Kamatis", output: "2 Tomato tin" },
  can_mango: { input: "1 Mangga", output: "2 Preserves" },
  kitchen_meal: { input: "1 Rice + 1 Eggs", output: "2 Meals" },
  coop_eggs: { input: "1 Manok", output: "2 Eggs" },
  barn_milk: { input: "1 Baka", output: "2 Milk" },
  cold_milk: { input: "1 Milk", output: "2 Chilled milk" },
  cold_tomato: { input: "1 Tomato tin", output: "2 Chilled tins" },
};

export const CityPage: React.FC = () => {
  const [buildingState, setBuildingState] = useState<Record<string, CityBuilding>>({});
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
              {current.durability < 50 && <p className="mt-1 text-[10px] font-semibold text-rose-300">Durability below 50%: recipe output is reduced to 1 item.</p>}
              {lastProduct[building.key] && <p className="mt-2 text-[10px] text-emerald-300">Latest: {lastProduct[building.key]}</p>}
              <div className="mt-2 flex gap-2">
                <button type="button" disabled={isBusy || current.durability >= 100} onClick={() => repair(building.key)} className="rounded-lg bg-sky-500/20 px-3 py-1.5 text-[10px] font-bold text-sky-200 disabled:opacity-40">Repair · {building.repairCost} SP</button>
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1">
                {building.recipes.map((recipe) => (
                  <button key={recipe.key} type="button" disabled={isBusy || current.durability <= 0} onClick={() => performRecipe(building.key, recipe.key)} className="rounded-lg bg-amber-500/15 px-2 py-1.5 text-left text-[10px] font-semibold text-amber-200 disabled:opacity-40">
                    <span className="block">{isBusy ? "Working..." : recipe.label}</span>
                    <span className="mt-0.5 block text-[9px] font-normal text-slate-400">{recipeDetails[recipe.key].input} → {current.durability < 50 ? recipeDetails[recipe.key].output.replace(/^2/, "1") : recipeDetails[recipe.key].output}</span>
                  </button>
                ))}
              </div>
            </article>
          );
        })}
      </div>
      {message && <p role="status" className="text-xs text-amber-300">{message}</p>}
    </section>
  );
};
