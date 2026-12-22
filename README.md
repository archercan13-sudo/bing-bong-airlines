# Bing Bong Airlines

A static GitHub Pages site with a Supabase-backed pilot portal, staff console, and Stratos ACARS-compatible Edge Function.

The Routes tab lists 50 KCLT destinations grouped by haul length and minimum pilot rank.
Active staff approve schedules, assign one pilot and a rank, and can edit upcoming bookings. Pilot qualifications are set by training staff; both the site and database reject assignments below route, pilot, or aircraft requirements.

## Preview

Without Supabase settings, public sign-up, shared records, and live staff sign-in are unavailable. Demo submissions are saved in this browser's local storage, not sent to Supabase. The interactive sample staff console is available only on localhost during development and is disabled on the public site; never enter real pilot or support information in demo mode.

## VATSIM VA Partner Policy

The site now displays the official VATSIM VA Partner logo linked to vatsim.net, identifies `BBA` as the airline callsign ICAO, encourages network flying, and provides a visible privacy notice, consent checkbox, and full privacy policy. New Supabase accounts are rejected unless the signup includes consent; the accepted policy version and timestamp are stored separately from public profile data.

The public flight board lists accepted PIREPs with callsign, origin/destination ICAOs, UTC flight date, aircraft type, and whether the flight was reported as flown on VATSIM. Account deletion removes profile and support data; accepted PIREPs are separated from the pilot profile, stripped of ACARS positions and free-text remarks, and retained for 12 months. Enable `pg_cron` in Supabase and schedule the cleanup function:

```sql
select cron.schedule(
  'bba-expired-pirep-cleanup',
  '0 3 * * *',
  'select public.purge_expired_pireps();'
);
```

The site cannot establish VAP eligibility by itself. The airline must meet the six-month operating-history requirement, the 50 VATSIM flights by 15 pilots in 90 days requirement, and the other program requirements; provide the `BBA` callsign ICAO list and maintain the active contact address in its VATSIM application. Review VATSIM's current brand guide before publishing the logo.

## Supabase setup

1. Create a Supabase project.
2. Apply the migrations in order: run `202612190001_initial_schema.sql`, then `202612190002_scheduling_eligibility.sql`. Use either the SQL Editor or `supabase db push`; do not apply the same migrations twice.
3. Set `url` and the project's **anon/public key** in `supabase-config.js`. Never put the service-role key in this file or any browser code.
4. Sign up through the website. New pilot applications start as `pending`.
5. Promote the first staff account in the SQL Editor, replacing the email. The role protection trigger blocks this until an admin exists, so switch it off inside one transaction and run the whole block together:

   ```sql
   begin;
   alter table public.profiles disable trigger protect_profile_privileges;
   update public.profiles p
      set role = 'admin', status = 'active'
     from auth.users u
    where p.user_id = u.id
      and u.email = 'your-admin-email@example.com'
   returning p.callsign, p.role, p.status;
   alter table public.profiles enable trigger protect_profile_privileges;
   commit;
   ```

    Active staff accounts are the training staff for rank and schedule management. In the Staff Portal, set each pilot's earned training rank before approving routes for them; new pilots default to `New Hire` and are not eligible for any route.

6. Deploy the Stratos function with the Supabase CLI:

   ```sh
   supabase link --project-ref YOUR_PROJECT_REF
   supabase db push # Skip if you already applied both migration files in the SQL Editor.
   supabase functions deploy stratos-api
   ```

   The function's `verify_jwt = false` setting is intentional: it accepts Stratos pilot API tokens and validates them itself. Do not remove the token checks in the function.

   Optional: to run the Stratos sign-in rate limit on Upstash Redis, create a database at Upstash, copy its **REST** URL and token (not the read-only token), and set them as function secrets:

   ```sh
   supabase secrets set UPSTASH_REDIS_REST_URL=YOUR_REST_URL UPSTASH_REDIS_REST_TOKEN=YOUR_REST_TOKEN
   ```

   Never put these values in `supabase-config.js` or commit them. Without them, or if Redis is unreachable, the function uses the database limiter.

7. In Stratos Console, configure the API base URL as:

   ```text
   https://YOUR_PROJECT_REF.supabase.co/functions/v1/stratos-api/api/stratos
   ```

   Test the connection first. Training staff must approve a scheduled KCLT route, assign an active pilot a rank at or above the route minimum, and choose an aircraft the pilot is qualified to fly before Stratos can start the flight.

The API is an independent compatibility implementation based on the published StratosCore contract, not the official phpVMS module. Verify the Console handshake and a test flight before using it for real operations. Optional batched position updates require `STRATOS_BATCH_SECRET` to be set in Supabase Function Secrets and configured in Stratos Console.

## Password reset and maintenance mode

Run `supabase/migrations/202612200003_maintenance.sql` once in the SQL Editor. In Supabase, add `https://bingbongairlines.us/reset/` under **Authentication → URL Configuration → Redirect URLs**. Admins turn maintenance on and off at `/maintenance/`. It only redirects website visitors; it does not block the database or the Stratos API.

## Staff areas

`/staff/` is Operations. `/staff/website/` is for active admins: maintenance mode and the site announcement. Run `202612210004_announcement.sql` after the maintenance SQL.

## Page layout

Each section has its own page (`index.html`, `flights/`, `routes/`, `roster/`, `help/`, `staff/`, `privacy/`). They share `assets/styles.css` and `assets/app.js`. The header and footer are repeated in each page, so change them in all seven.

## Publish with GitHub Pages and Cloudflare SSL

The workflow in `.github/workflows/pages.yml` deploys the site on pushes to `main`. Enable **Settings → Pages → Build and deployment → GitHub Actions** once, then enter `bingbongairlines.us` under **Settings → Pages → Custom domain**. GitHub ignores the `CNAME` file for Actions deployments, so this setting is required.

In Cloudflare DNS, set every record below to **DNS only** (grey cloud) at first. Point the apex (`@`) to GitHub Pages with these A records:

```text
185.199.108.153
185.199.109.153
185.199.110.153
185.199.111.153
```

For IPv6, also add these AAAA records:

```text
2606:50c0:8000::153
2606:50c0:8001::153
2606:50c0:8002::153
2606:50c0:8003::153
```

Optionally, add a `www` CNAME record pointing to `archercan13-sudo.github.io`. Remove any other A, AAAA, or CNAME records for `@` and `www`.

1. Wait for GitHub to issue its certificate, then enable **Enforce HTTPS** in GitHub Pages settings.
2. In Cloudflare, switch the records to **Proxied** (orange cloud).
3. Set **SSL/TLS → Overview** to **Full (strict)**. Do not use **Flexible**, which causes a redirect loop with GitHub's HTTPS enforcement.
4. Enable **SSL/TLS → Edge Certificates → Always Use HTTPS**.
5. In Supabase, set **Authentication → URL Configuration → Site URL** to `https://bingbongairlines.us`.

If GitHub later fails to renew its certificate (Cloudflare shows error 526), set the records to **DNS only**, remove and re-add the custom domain in GitHub, wait for the new certificate, then turn the proxy back on.

## Current boundaries

- The Supabase-backed pilot, staff, and flight screens activate after `supabase-config.js` is configured and both migrations are applied.
- Schedule qualification is enforced by the website, Supabase database trigger, and Stratos flight-start check.
- Live ACARS, authentication, and shared records are not available in the static demo mode.
- SimBrief is linked for dispatch planning; importing SimBrief plans requires a separate API integration.
