# Content Studio — Phase 1 setup

The X-bot Supabase project is connected to the application. This guide records the
live project configuration, database foundation and the remaining owner/worker setup.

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
    KILO_DEFAULT_MODEL=stealth/glyph-cluster
    KILO_MAX_OUTPUT_TOKENS=2048
    WORKFLOW_SECRET=<random worker API secret>

Use the current publishable key (or legacy anon key if the app's variable is named
for the legacy key). Never commit `.env.local`. Never prefix the service-role key
with `NEXT_PUBLIC_`. Keep `WORKFLOW_SECRET` server-side only; it is needed only
when a worker is configured.

## 3. Database migrations applied

The connected project's migration history records these applied migrations:

- `20261225143627` — `initial_content_studio`
- `20261225143634` — `atomic_content_versions`
- `20261225143650` — `tighten_rls_and_function_privileges`
- `20261225160651` — `create_private_content_assets_bucket`
- `20261225162403` — `model_usage_cost_nullable_gateway_request`
- `20261225164249` — `durable_agent_run_queue`
- `20261225164355` — `harden_agent_run_queue_validation`

The corresponding SQL source files are kept in `webapp/supabase/migrations/`.
The schema includes the application tables, owner-scoped RLS policies, atomic post-version
save function, private content assets bucket and persisted run/task lifecycle RPCs.
The run queue migration adds run idempotency, sequential task ordering and expiring
worker leases. Its four invoker-security RPCs are executable only by `service_role`.

## 4. Verification completed

The live database was checked after applying the run queue migrations:

- 11 public application tables exist.
- RLS is enabled on all 11 tables.
- 12 owner-scoped RLS policies exist.
- All seven applied migrations are recorded in Supabase migration history.
- The private `content-assets` bucket allows SVG/PNG only and has owner-folder policies.
- `model_usage.cost_usd` is nullable when the gateway does not return a per-request cost; gateway request IDs have a per-owner unique index.
- The version-save RPC is executable by `service_role`, not by `authenticated`.
- The automatic RLS event-trigger function is not executable by `anon` or
  `authenticated`.
- The current Supabase Auth security check reports leaked-password protection
  disabled; enable it in Authentication → Security & Protection.

The single owner account has been created and login was verified. The content, research,
design and workflow records are created only by real application actions.

## 5. Single workspace owner

Keep `CONTENT_STUDIO_OWNER_EMAIL` set to the exact workspace owner account in local
and Vercel environments. Public sign-up should remain disabled. Use a strong password
and enable MFA when available.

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
`KILO_DEFAULT_MODEL` defaults to `stealth/glyph-cluster`; the optional
`KILO_MAX_OUTPUT_TOKENS` defaults to 2,048.

The Integrations page's Kilo test sends a fixed prompt with a maximum of 16 output
tokens. It can incur a small model charge. On success, token counts, latency, the
gateway request ID, and any reported cost are written to `model_usage`. If Kilo
does not return cost data, the database stores NULL rather than a false zero.
The test does not create content, trigger a workflow, or send Slack messages.

The general server client defaults to `stealth/glyph-cluster` and is capped by
`KILO_MAX_OUTPUT_TOKENS`. Model availability and zero-cost access depend on the Kilo
account and must be confirmed with a real inference test. The client validates request
input, uses a finite timeout and does not automatically retry billable requests. A
daily dollar-budget reservation is not yet implemented. No paid fallback is configured.

## Persisted run queue and worker API

The Runs page now reads only real `agent_runs`, `agent_tasks` and
`workflow_events` rows. **Queue a 7-stage run** creates one run plus seven ordered
tasks and an initial event in one database transaction. Repeating the same
idempotency key returns the existing run instead of inserting duplicates.

Queueing is database-only: it does not call Kilo, generate posts or SVGs, or send Slack.
A worker can claim the next eligible stage using:

    POST /api/internal/agent-tasks/claim
    Authorization: Bearer <WORKFLOW_SECRET>
    Content-Type: application/json

    {"workerId":"worker-01","leaseSeconds":900}

The claim response includes the task input, attempt number, lease expiry and claim token.
Stages are claimed sequentially; later stages remain blocked until earlier stages are
completed or skipped. An expired task lease can be reclaimed by another worker.

To report a task result:

    POST /api/internal/agent-tasks/<taskId>/complete
    Authorization: Bearer <WORKFLOW_SECRET>
    Content-Type: application/json

    {"claimToken":"<claim-token>","status":"completed","output":{"summary":"..."}}

Use `status: "failed"` and `errorMessage` for failures, or `status: "skipped"`
for an intentional skip. Completion is accepted only for the current, unexpired claim
token. This prevents an old worker from overwriting a task after it has been reclaimed.
Failed tasks can be re-queued from the Runs page. A retry resets the run to queued and
keeps the existing task history/attempt counter.

No worker is deployed or configured by this change. Set `WORKFLOW_SECRET` only when
deploying a trusted worker; the internal endpoints return 503 until configured.

## Security notes

- The service-role key bypasses RLS. Server queries must explicitly scope reads and
  writes by the authenticated user's ID.
- Keep the Storage bucket private. Use signed URLs for browser previews/downloads.
- Do not create public policies for generated content or research data.
- Content, research, designs and the calendar read saved Supabase records. Content
  generation, SVG/PNG rendering and Slack delivery are not yet connected to the worker.
