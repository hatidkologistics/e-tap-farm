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
  growthTier: "Quick" | "Medium" | "Long";
  growthMinutes: number;
  careIntervalMinutes: number;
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
  { key: "palay", name: "Palay", icon: "🌾", growthTier: "Quick", growthMinutes: 20, careIntervalMinutes: 10, yield: 5, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kamote", name: "Kamote", icon: "🍠", growthTier: "Quick", growthMinutes: 15, careIntervalMinutes: 8, yield: 4, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "mais", name: "Mais", icon: "🌽", growthTier: "Quick", growthMinutes: 30, careIntervalMinutes: 15, yield: 4, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kamatis", name: "Kamatis", icon: "🍅", growthTier: "Medium", growthMinutes: 60, careIntervalMinutes: 30, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "sibuyas", name: "Sibuyas", icon: "🧅", growthTier: "Medium", growthMinutes: 120, careIntervalMinutes: 45, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kape", name: "Kape", icon: "☕", growthTier: "Medium", growthMinutes: 180, careIntervalMinutes: 60, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "mangga", name: "Mangga", icon: "🥭", growthTier: "Long", growthMinutes: 360, careIntervalMinutes: 120, yield: 2, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "cacao", name: "Cacao", icon: "🍫", growthTier: "Long", growthMinutes: 720, careIntervalMinutes: 240, yield: 3, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
];

export const livestock: LivestockDefinition[] = [
  { key: "manok", name: "Manok", icon: "🐔", penType: "coop", feedEveryHours: 8, growthHours: 12, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "pato", name: "Pato", icon: "🦆", penType: "coop", feedEveryHours: 8, growthHours: 14, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
  { key: "kambing", name: "Kambing", icon: "🐐", penType: "barn", feedEveryHours: 10, growthHours: 18, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "baboy", name: "Baboy", icon: "🐖", penType: "barn", feedEveryHours: 10, growthHours: 20, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 2 },
  { key: "baka", name: "Baka", icon: "🐄", penType: "barn", feedEveryHours: 12, growthHours: 24, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 3 },
  { key: "kalabaw", name: "Kalabaw", icon: "🐃", penType: "specialty", feedEveryHours: 12, growthHours: 26, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 3 },
  { key: "pugo", name: "Pugo", icon: "🐦", penType: "specialty", feedEveryHours: 6, growthHours: 8, yield: 1, lifespanDays: CYCLE_DAYS, shopPrice: 1 },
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
