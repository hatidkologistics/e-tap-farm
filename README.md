# E-TAP FARM

## Deployment setup

1. In Supabase SQL Editor, run `supabase/schema.sql`, then `supabase/rls_policies.sql`, then `supabase/seed_super_admin.sql` (replace the example admin email in the seed script first).
2. `supabase/rls_policies.sql` creates the `audio-assets` public bucket and `proofs` private bucket with their Storage policies. Verify both buckets and access settings in Supabase Storage after running the script.
3. Configure the Supabase Auth Site URL and Redirect URLs for the deployed Vercel origin.
4. Set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` in Vercel and redeploy.

Copy `.env.example` to `.env.local` for local development and use the project's Supabase URL and publishable/anon key.