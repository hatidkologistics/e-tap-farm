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
  coin: {
    label: "Coin",
    purpose: "Non-withdrawable sink and gameplay fuel",
    withdrawable: false,
  },
  rc_coin: {
    label: "RC🪙",
    purpose: "Guild House-gated investor reward credit",
    withdrawable: false,
  },
  b_diamond: {
    label: "B💎",
    purpose: "Premium and utility token",
    withdrawable: false,
  },
  withdrawable_php: {
    label: "Eligible PHP",
    purpose: "Separate verified settlement balance",
    withdrawable: true,
  },
} as const;
