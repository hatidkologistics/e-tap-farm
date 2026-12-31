import { CASH_OUT_FEE_PCT } from "../config/economy";

export function computeCashOutFee(amount: number): number {
  return Number(((amount * CASH_OUT_FEE_PCT) / 100).toFixed(2));
}

export function evaluateRiskBand(params: {
  hasCooldown: boolean;
  accountAgeDays: number;
  failedOtpCount: number;
}): { score: number; band: "clean" | "soft_hold" | "hard_lock" } {
  let score = 0;
  if (params.hasCooldown) score += 45;
  if (params.accountAgeDays < 3) score += 25;
  score += Math.min(40, params.failedOtpCount * 15);
  if (score >= 70) return { score, band: "hard_lock" };
  if (score >= 40) return { score, band: "soft_hold" };
  return { score, band: "clean" };
}
