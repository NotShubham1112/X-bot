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
    KILO_API_KEY=<Kilo personal or service-account key>
    KILO_DEFAULT_MODEL=anthropic/claude-sonnet-4.6
    KILO_MAX_OUTPUT_TOKENS=2048

Use the current publishable key (or legacy anon key if the app's variable is named
for the legacy key). Never commit `.env.local`. Never prefix the service-role key
with `NEXT_PUBLIC_`.

## 3. Database migrations applied

The following migrations have been applied to the connected X-bot project, in order:

    supabase/migrations/202612250001_initial_content_studio.sql
    supabase/migrations/202612250002_atomic_content_versions.sql
    supabase/migrations/20261225143650_tighten_rls_and_function_privileges.sql
    supabase/migrations/20261225160651_create_private_content_assets_bucket.sql
    supabase/migrations/20261225162403_model_usage_cost_nullable_gateway_request.sql

They create the application tables, indexes, timestamp triggers, owner-scoped RLS
policies, and an atomic database function for saving post edits with a version
snapshot. The third migration hardens function privileges, optimizes RLS policy
evaluation, and adds supporting foreign-key indexes.

## 4. Verification completed

The live database was checked after migration:

- 11 public application tables exist.
- RLS is enabled on all 11 tables.
- 12 owner-scoped RLS policies exist.
- All five migrations are recorded in Supabase migration history.
- The private `content-assets` bucket allows SVG/PNG only and has owner-folder policies.
- `model_usage.cost_usd` is nullable when the gateway does not return a per-request cost; gateway request IDs have a per-owner unique index.
- The version-save RPC is executable by `service_role`, not by `authenticated`.
- The automatic RLS event-trigger function is not executable by `anon` or
  `authenticated`.
- Database RLS/function hardening checks were clean after the third migration.
- The current Supabase Auth security check reports leaked-password protection
  disabled; this is an account security setting and remains to be enabled in
  Authentication → Security & Protection.

The single owner account has been created and login was verified. The content, research,
design and workflow tables are still empty until real generation and upload workflows run.

## 5. Single workspace owner

The single owner account has been created and login has been verified. Keep
`CONTENT_STUDIO_OWNER_EMAIL` set to that exact account in local and Vercel environments.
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

## Kilo AI Gateway smoke test

The app uses the fixed OpenAI-compatible endpoint
`https://ai-gateway.kilo.ai/api/v1/chat/completions`. Add `KILO_API_KEY` as a
server-side Vercel environment variable (never `NEXT_PUBLIC_*`). The optional
`KILO_DEFAULT_MODEL` defaults to `anthropic/claude-sonnet-4.6`; the optional
`KILO_MAX_OUTPUT_TOKENS` defaults to 2,048.

The Integrations page's Kilo test sends a fixed prompt with a maximum of 16 output
tokens. It can incur a small model charge. On success, token counts, latency, the
gateway request ID, and any reported cost are written to `model_usage`. If Kilo
does not return cost data, the database stores NULL rather than a false zero.
The test does not create content, trigger a workflow, or send Slack messages.

The general server client is capped by `KILO_MAX_OUTPUT_TOKENS`, validates model
request input, uses a finite timeout and does not automatically retry billable
requests. A daily dollar-budget reservation and the full generation workflow are
not yet implemented.

## Security notes

- The service-role key bypasses RLS. Server queries must explicitly scope reads and
  writes by the authenticated user's ID.
- Keep the Storage bucket private. Use signed URLs for browser previews/downloads.
- Do not create public policies for generated content or research data.
- Content, research, designs and the calendar now read saved Supabase records.
  Agent orchestration, scheduled execution, SVG/PNG generation and Slack delivery
  are still not connected to the Kilo client.
