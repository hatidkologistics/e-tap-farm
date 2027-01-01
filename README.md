# e-tap-farm

E-TAP Farm is a non-investment farming and city-processing simulation. Game activity and purchases do not guarantee returns. F2P `soft_points` are engagement credits and remain separate from verified, eligible `withdrawable_php`.

## Economy rules

The shared rules are configured in `src/config/economy.ts`: seven-day cycles, a 5% cash-out fee, a PHP 100 minimum, and a 20% daily payout cap measured by UTC day. Pure-F2P cash-out remains disabled. Cash-out eligibility and all payout limits are enforced by the existing Supabase RPCs, not by the UI.

## Full content migration

Apply `supabase/migrations/20270101010000_etap_farm_full_content.sql` after the existing rules migration. It adds owner-scoped farm, city, character, and inventory state; server-validated gameplay RPCs; market transaction limits; and read-only super-admin audit access. Standard authenticated clients receive no direct write grants on wallets or the treasury ledger.

The game catalog in `src/config/gameCatalog.ts` defines the eight crops, seven livestock types, five city buildings, and market goods shared by the playable Farm, City, and Market tabs.
