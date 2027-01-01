# e-tap-farm

E-TAP Farm is a non-investment farming and city-processing simulation. Game activity and purchases do not guarantee returns. F2P `soft_points` are engagement credits and remain separate from verified, eligible `withdrawable_php`.

## Economy rules

The shared rules are configured in `src/config/economy.ts`: seven-day cycles, a 5% cash-out fee, a PHP 100 minimum, and a 20% daily payout cap measured by UTC day. Pure-F2P cash-out remains disabled. Cash-out eligibility and all payout limits are enforced by the existing Supabase RPCs, not by the UI.

## Full content migration

Apply `supabase/migrations/20270101010000_etap_farm_full_content.sql` after the existing rules migration. It adds owner-scoped farm, city, character, and inventory state; server-validated gameplay RPCs; market transaction limits; and read-only super-admin audit access. Standard authenticated clients receive no direct write grants on wallets or the treasury ledger.

The game catalog in `src/config/gameCatalog.ts` defines the eight crops, seven livestock types, five city buildings, and market goods shared by the playable Farm, City, and Market tabs.

The Wallet reads only payment-rail names and QR metadata; account names and numbers are never rendered, and `hide_account_details` is enforced as `true`. Apply `supabase/migrations/20270101033000_payment_qr_privacy.sql`, `supabase/migrations/20270101043000_enforce_payment_qr_privacy.sql`, and `supabase/migrations/20270101050000_cash_settlement_admin_rpcs.sql`. Built-in QR paths are `public/payments/gcash-qr.png` and `public/payments/maya-qr.png`; missing files show a clean upload-pending state. Alternatively, upload the images to a public Supabase Storage bucket named `payment-qrs` at `payment-qrs/gcash-qr.png` and `payment-qrs/maya-qr.png`, then configure their public URLs:

```sql
update public.payment_rails_config
set qr_image_url = 'https://<PROJECT_REF>.supabase.co/storage/v1/object/public/payment-qrs/gcash-qr.png'
where rail = 'gcash';

update public.payment_rails_config
set qr_image_url = 'https://<PROJECT_REF>.supabase.co/storage/v1/object/public/payment-qrs/maya-qr.png'
where rail = 'maya';
```

Replace `<PROJECT_REF>` with the Supabase project reference. The migration forces `hide_account_details = true` for every configured rail.

## Super Admin dashboard and QA timer

Apply `supabase/migrations/20270101070000_super_admin_dashboard.sql` after the existing migrations. It adds the email-guarded admin dashboard RPCs, audio upload permissions, campaign workflow, and the `farm_offline_eligible()` compatibility definition; the QA account remains ineligible for offline actions and payouts. `pureF2pCashOutAllowed` remains `false`.

The one-second farm timer is disabled by default. To enable it only in a QA or staging Supabase project, use a trusted database/service-role connection to configure:

```sql
insert into public.etap_runtime_settings (key, value_json)
values ('runtime', '{"environment":"staging","qa_timer_override":true}'::jsonb)
on conflict (key) do update
set value_json = excluded.value_json, updated_at = now();
```

Use `"environment":"qa"` for a QA project. Do not set this flag in production. The override applies only to `monskiealala@gmail.com`, is visibly badged in the client, never enables offline actions, and is explicitly blocked from cash-out even if its eligibility row is accidentally changed.

## Final economy, unified estate, and speed PvP

After applying the existing migrations through `20270101080000_farm_progression_and_player_rules.sql`, apply `supabase/migrations/20270101100000_finalized_economy_estate_pvp.sql`. It is additive: it preserves existing tables and rows, including `admin_audit_logs` data, and does not create, drop, or rewrite `qa_test_accounts`.

The wallet HUD separates non-withdrawable Coin, Guild-House-gated `RC🪙`, premium `B💎`, and eligible PHP. The database enforces Guild House ownership for RC quest awards, capped RC-to-B conversion, and cash-out requests; the existing email-verification, pure-F2P, ₱100 minimum, 5% fee, 20% UTC daily cap, online-only harvest, and QA timer rules remain in force. Crop timers and care costs are server-catalogued by Quick (15–30 minutes), Medium (1–3 hours), and Long (6–12 hours) tiers.

The Farm and City tabs share a 16×16 isometric estate map. Move Mode persists validated tile positions separately from farm timers. Estate purchases and sell-backs run through guarded RPCs; Guild House sale removes its eligibility gate. The Super Admin dashboard includes audited, idempotent decoration vouchers (maximum 25% discount) and a three-color treasury-health indicator. Events includes the one-minute B💎 sprint; server-recorded plant, harvest, and craft events feed scores, and settlement is atomic and idempotent with the specified 5% burn.
