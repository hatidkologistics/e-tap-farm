export const CYCLE_DAYS = 7;
export const CASH_OUT_FEE_PCT = 5;
export const MIN_CASH_OUT_PHP = 100;
export const DAILY_PAYOUT_CAP_PCT = 20;
export const DAILY_PAYOUT_CAP_WINDOW = "UTC day";

export const pureF2pCashOutAllowed = false;
export const economyFraming = "Non-investment game simulation and utility; no guaranteed return on activity or purchases.";
export const requireEmailVerifiedForStarter = true;
export const referralUnlockRequiresCycleOrTopup = true;
export const enforceDailyPayoutCap = true;
export const serverTimeOnlyHarvest = true;

export const currencyRules = {
  soft_points: {
    purpose: "F2P engagement currency",
    uses: ["check-ins", "missions", "visits", "boosts", "cosmetics", "discounts", "starter care"],
    withdrawable: false,
  },
  withdrawable_php: {
    purpose: "Verified and eligible account balance",
    withdrawable: true,
  },
} as const;
