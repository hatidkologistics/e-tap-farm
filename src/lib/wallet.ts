import { supabase } from "./supabase";

export interface WalletSnapshot {
  coins: number;
  reward_credits: number;
  b_tokens: number;
  soft_points: number;
  withdrawable_php: number;
  held_php: number;
}

const emptyWallet: WalletSnapshot = {
  coins: 0,
  reward_credits: 0,
  b_tokens: 0,
  soft_points: 0,
  withdrawable_php: 0,
  held_php: 0,
};

export async function loadWallet(): Promise<WalletSnapshot> {
  const { data: auth } = await supabase.auth.getUser();
  const { error: provisionError } = await supabase.rpc("ensure_wallet");
  if (provisionError) console.warn("Could not provision wallet; using available wallet data:", provisionError.message);

  let walletQuery = supabase
    .from("wallets")
    .select("coins,reward_credits,b_tokens,soft_points,withdrawable_php,held_php");
  if (auth.user) walletQuery = walletQuery.eq("user_id", auth.user.id);
  const { data, error } = await walletQuery.maybeSingle();
  if (!error && data) {
    return {
      coins: Number(data.coins ?? 0),
      reward_credits: Number(data.reward_credits ?? 0),
      b_tokens: Number(data.b_tokens ?? 0),
      soft_points: Number(data.soft_points ?? 0),
      withdrawable_php: Number(data.withdrawable_php ?? 0),
      held_php: Number(data.held_php ?? 0),
    };
  }

  if (error) console.warn("Could not load complete wallet snapshot:", error.message);
  let legacyQuery = supabase.from("wallets").select("coins,reward_credits");
  if (auth.user) legacyQuery = legacyQuery.eq("user_id", auth.user.id);
  const legacy = await legacyQuery.maybeSingle();
  if (legacy.error) console.warn("Could not load legacy wallet fields:", legacy.error.message);
  return {
    ...emptyWallet,
    coins: Number(legacy.data?.coins ?? 0),
    reward_credits: Number(legacy.data?.reward_credits ?? 0),
  };
}
