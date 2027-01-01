import { CYCLE_DAYS } from "./economy";

export type CropKey =
  | "palay"
  | "kamote"
  | "mais"
  | "kamatis"
  | "sibuyas"
  | "kape"
  | "mangga"
  | "cacao";

export type LivestockKey = "manok" | "pato" | "kambing" | "baboy" | "baka" | "kalabaw" | "pugo";
export type PenType = "coop" | "barn" | "specialty";
export type FarmItemKey = CropKey | LivestockKey;

export interface CropDefinition {
  key: CropKey;
  name: string;
  icon: string;
  growthHours: number;
  careIntervalHours: number;
  yield: number;
  lifespanDays: number;
  shopPrice: number;
}

export interface LivestockDefinition {
  key: LivestockKey;
  name: string;
  icon: string;
  penType: PenType;
  feedEveryHours: number;
  growthHours: number;
  yield: number;
  lifespanDays: number;
  shopPrice: number;
}

export interface BuildingDefinition {
  key: string;
  name: string;
  icon: string;
  level: number;
  durability: number;
  repairCost: number;
  recipes: Array<{ key: string; label: string }>;
}

export const crops: CropDefinition[] = [
  { key: "palay", name: "Palay", icon: "🌾", growthHours: 18, careIntervalHours: 6, yield: 5, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kamote", name: "Kamote", icon: "🍠", growthHours: 12, careIntervalHours: 4, yield: 4, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "mais", name: "Mais", icon: "🌽", growthHours: 15, careIntervalHours: 5, yield: 4, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kamatis", name: "Kamatis", icon: "🍅", growthHours: 10, careIntervalHours: 4, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "sibuyas", name: "Sibuyas", icon: "🧅", growthHours: 14, careIntervalHours: 5, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kape", name: "Kape", icon: "☕", growthHours: 24, careIntervalHours: 8, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "mangga", name: "Mangga", icon: "🥭", growthHours: 28, careIntervalHours: 8, yield: 2, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "cacao", name: "Cacao", icon: "🍫", growthHours: 32, careIntervalHours: 8, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
];

export const livestock: LivestockDefinition[] = [
  { key: "manok", name: "Manok", icon: "🐔", penType: "coop", feedEveryHours: 8, growthHours: 12, yield: 4, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "pato", name: "Pato", icon: "🦆", penType: "coop", feedEveryHours: 8, growthHours: 14, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kambing", name: "Kambing", icon: "🐐", penType: "barn", feedEveryHours: 10, growthHours: 18, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "baboy", name: "Baboy", icon: "🐖", penType: "barn", feedEveryHours: 10, growthHours: 20, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "baka", name: "Baka", icon: "🐄", penType: "barn", feedEveryHours: 12, growthHours: 24, yield: 2, lifespanDays: CYCLE_DAYS, shopPrice: 3 },
  { key: "kalabaw", name: "Kalabaw", icon: "🐃", penType: "specialty", feedEveryHours: 12, growthHours: 26, yield: 2, lifespanDays: CYCLE_DAYS, shopPrice: 3 },
  { key: "pugo", name: "Pugo", icon: "🐦", penType: "specialty", feedEveryHours: 6, growthHours: 8, yield: 5, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
];

export const buildings: BuildingDefinition[] = [
  { key: "mill", name: "Mill", icon: "⚙️", level: 1, durability: 100, repairCost: 3, recipes: [{ key: "mill_rice", label: "Palay → Rice" }, { key: "mill_cornmeal", label: "Mais → Cornmeal" }] },
  { key: "cannery", name: "Cannery", icon: "🥫", level: 1, durability: 100, repairCost: 4, recipes: [{ key: "can_tomato", label: "Kamatis → Tomato tin" }, { key: "can_mango", label: "Mangga → Preserves" }] },
  { key: "kitchen", name: "Kitchen", icon: "🍲", level: 1, durability: 100, repairCost: 3, recipes: [{ key: "kitchen_meal", label: "Rice + Eggs → Meal" }] },
  { key: "coop_barn", name: "Coop / Barn", icon: "🏚️", level: 1, durability: 100, repairCost: 3, recipes: [{ key: "coop_eggs", label: "Manok → Eggs" }, { key: "barn_milk", label: "Baka → Milk" }] },
  { key: "cold_storage", name: "Cold Storage", icon: "🧊", level: 1, durability: 100, repairCost: 5, recipes: [{ key: "cold_milk", label: "Milk → Chilled milk" }, { key: "cold_tomato", label: "Tomato tin → Chilled tin" }] },
];

export const marketGoods = [
  { key: "palay", name: "Palay", unitPrice: 4 },
  { key: "kamote", name: "Kamote", unitPrice: 3 },
  { key: "mais", name: "Mais", unitPrice: 3 },
  { key: "kamatis", name: "Kamatis", unitPrice: 4 },
  { key: "sibuyas", name: "Sibuyas", unitPrice: 3 },
  { key: "kape", name: "Kape", unitPrice: 6 },
  { key: "mangga", name: "Mangga", unitPrice: 5 },
  { key: "cacao", name: "Cacao", unitPrice: 6 },
  { key: "manok", name: "Manok", unitPrice: 4 },
  { key: "pato", name: "Pato", unitPrice: 4 },
  { key: "kambing", name: "Kambing", unitPrice: 6 },
  { key: "baboy", name: "Baboy", unitPrice: 6 },
  { key: "baka", name: "Baka", unitPrice: 8 },
  { key: "kalabaw", name: "Kalabaw", unitPrice: 8 },
  { key: "pugo", name: "Pugo", unitPrice: 3 },
  { key: "rice", name: "Rice", unitPrice: 8 },
  { key: "cornmeal", name: "Cornmeal", unitPrice: 6 },
  { key: "tomato_tin", name: "Tomato tin", unitPrice: 7 },
  { key: "preserves", name: "Fruit preserves", unitPrice: 9 },
  { key: "eggs", name: "Eggs", unitPrice: 4 },
  { key: "milk", name: "Milk", unitPrice: 6 },
  { key: "meal", name: "Kitchen meal", unitPrice: 12 },
  { key: "chilled_milk", name: "Chilled milk", unitPrice: 7 },
  { key: "chilled_tin", name: "Chilled tin", unitPrice: 8 },
] as const;

export function getFarmItem(key: string) {
  return crops.find((item) => item.key === key) ?? livestock.find((item) => item.key === key);
}

export function buildingEfficiency(durability: number): number {
  return durability < 50 ? 50 : 100;
}
