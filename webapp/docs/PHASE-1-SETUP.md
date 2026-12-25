# Content Studio — Phase 1 setup

The X-bot Supabase project is now connected and the database foundation has been
applied to it. This guide records the live project configuration and the remaining
owner/Vercel setup.

## 1. Connected Supabase project

- Project name: X-bot
- Project ref: `aocjnlzucwxhmkswwfzl`
- Region: `eu-west-1`
- Project URL: `https://aocjnlzucwxhmkswwfzl.supabase.co`
- Database status at setup: `ACTIVE_HEALTHY`

Use the project URL and publishable key from Supabase Project Settings → API Keys.
The service-role key is privileged and must only be used by server-side modules.

## 2. Configure local environment

From the webapp directory:

    Copy-Item .env.example .env.local

Set the following values in `.env.local` and in Vercel's server/runtime environment:

    NEXT_PUBLIC_SUPABASE_URL=https://aocjnlzucwxhmkswwfzl.supabase.co
    NEXT_PUBLIC_SUPABASE_ANON_KEY=<Supabase publishable key>
    SUPABASE_SERVICE_ROLE_KEY=<Supabase service-role secret>
    CONTENT_STUDIO_OWNER_EMAIL=<exact owner email>
    NEXT_PUBLIC_APP_URL=<your deployed app URL>

Use the current publishable key (or legacy anon key if the app's variable is named
for the legacy key). Never commit `.env.local`. Never prefix the service-role key
with `NEXT_PUBLIC_`.

## 3. Database migrations applied

The following migrations have been applied to the connected X-bot project, in order:

    supabase/migrations/202612250001_initial_content_studio.sql
    supabase/migrations/202612250002_atomic_content_versions.sql
    supabase/migrations/20261225143650_tighten_rls_and_function_privileges.sql

They create the application tables, indexes, timestamp triggers, owner-scoped RLS
policies, and an atomic database function for saving post edits with a version
snapshot. The third migration hardens function privileges, optimizes RLS policy
evaluation, and adds supporting foreign-key indexes.

## 4. Verification completed

The live database was checked after migration:

- 11 public application tables exist.
- RLS is enabled on all 11 tables.
- 12 owner-scoped RLS policies exist.
- All three migrations are recorded in Supabase migration history.
- The version-save RPC is executable by `service_role`, not by `authenticated`.
- The automatic RLS event-trigger function is not executable by `anon` or
  `authenticated`.
- Supabase security, performance and health issue checks returned no findings
  at warning severity after hardening.

The database currently contains zero Auth users and zero application rows. No owner
account has been created yet.

## 5. Create the single workspace owner

Create the owner manually in Supabase → Authentication → Users and confirm the email.
Set `CONTENT_STUDIO_OWNER_EMAIL` to that exact email in local and Vercel environments.
Public sign-up should remain disabled. Use a strong password and enable MFA when available.

The login page uses Supabase password authentication. The application proxy validates
and refreshes the owner's session and rejects any account other than the configured
owner. Access and refresh tokens are stored in HttpOnly cookies, never localStorage.

## 6. Verify app connectivity

Start the application:

    pnpm install
    pnpm dev

Open `http://localhost:3000/api/health`.

- HTTP 200 with status `ok`: Supabase health endpoint is reachable.
- HTTP 503 with `needs_configuration`: environment variables are missing.
- HTTP 503 with `degraded`: configuration exists but Supabase did not respond successfully.

The endpoint intentionally never returns keys, project secrets, or raw provider errors.

## Security notes

- The service-role key bypasses RLS. Server queries must explicitly scope reads and
  writes by the authenticated user's ID.
- Keep the Storage bucket private. Use signed URLs for browser previews/downloads.
- Do not create public policies for generated content or research data.
- Agent definitions, run history, research, analytics, integrations, scheduling and
  Slack delivery are not fully operational yet; the app's prototype-data notice
  remains accurate until those phases are implemented.
