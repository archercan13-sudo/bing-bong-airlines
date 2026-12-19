# Bing Bong Airlines

A static GitHub Pages site with a Supabase-backed pilot portal, staff console, and Stratos ACARS-compatible Edge Function.

## Preview

Without Supabase settings, the site runs in demo mode. The staff portal has sample tickets, training requests, flights, roster records, aircraft, and bookings; edits are only held in memory for the current page view.

## Supabase setup

1. Create a Supabase project.
2. In the Supabase SQL Editor, run `supabase/migrations/202612190001_initial_schema.sql`.
3. Set `url` and the project's **anon/public key** in `supabase-config.js`. Never put the service-role key in this file or any browser code.
4. Sign up through the website. New pilot applications start as `pending`.
5. Promote the first staff account in the SQL Editor, replacing the email:

   ```sql
   update public.profiles p
      set role = 'admin', status = 'active'
     from auth.users u
    where p.user_id = u.id
      and u.email = 'your-admin-email@example.com';
   ```

6. Deploy the Stratos function with the Supabase CLI:

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push
   supabase functions deploy stratos-api
   ```

   The function's `verify_jwt = false` setting is intentional: it accepts Stratos pilot API tokens and validates them itself. Do not remove the token checks in the function.

7. In Stratos Console, configure the API base URL as:

   ```text
   https://YOUR_PROJECT_REF.supabase.co/functions/v1/stratos-api/api/stratos
   ```

   Test the connection first. Staff must add aircraft and assign a booking to an approved pilot before Stratos can start that pilot's flight.

The API is an independent compatibility implementation based on the published StratosCore contract, not the official phpVMS module. Verify the Console handshake and a test flight before using it for real operations. Optional batched position updates require `STRATOS_BATCH_SECRET` to be set in Supabase Function Secrets and configured in Stratos Console.

## Publish with GitHub Pages

The workflow in `.github/workflows/pages.yml` deploys the site on pushes to `main`. Enable **Settings → Pages → Build and deployment → GitHub Actions** once. Custom domains additionally need DNS records and a `CNAME` file.

## Current boundaries

- The Supabase-backed pilot, staff, and flight screens activate after `supabase-config.js` is configured and the migration is applied.
- Stratos bookings require approved pilot accounts and aircraft entered by staff.
- Live ACARS, authentication, and shared records are not available in the static demo mode.
- SimBrief is linked for dispatch planning; importing SimBrief plans requires a separate API integration.
