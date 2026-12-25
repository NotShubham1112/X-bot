# Content Studio — Phase 1 setup

This branch adds the Supabase foundation. It does not provision a Supabase project
or contain production credentials.

## 1. Create the Supabase project

1. Create a new project in the Supabase dashboard.
2. Choose a strong database password and save it in your password manager.
3. Choose a region close to your application audience. Mumbai (ap-south-1) is a
   sensible starting point for an India-based deployment, subject to current
   Supabase region availability and your Vercel deployment region.
4. In Project Settings → API, copy the project URL, anon key, and service-role key.

## 2. Configure local environment

From the webapp directory:

    Copy-Item .env.example .env.local

Set all four values in .env.local, including CONTENT_STUDIO_OWNER_EMAIL. Never commit .env.local.
The service-role key is privileged and must only be used by server-side modules.

## 3. Apply the database migration

Open Supabase → SQL Editor and run both migration files in numeric order:

    supabase/migrations/202612250001_initial_content_studio.sql
    supabase/migrations/202612250002_atomic_content_versions.sql

They create user-scoped tables, indexes, update timestamps, Row Level Security policies,
and an atomic database function for saving post edits with a matching version snapshot.
They do not create a user or enable public access.

## 4. Verify connectivity

Start the application:

    pnpm install
    pnpm dev

Open http://localhost:3000/api/health.

- HTTP 200 with status "ok": Supabase health endpoint is reachable.
- HTTP 503 with needs_configuration: environment variables are missing.
- HTTP 503 with degraded: configuration exists but Supabase did not respond successfully.

The endpoint intentionally never returns keys, project secrets, or raw provider errors.

## 5. Single-user authentication

Create the owner user manually in Supabase → Authentication → Users and confirm the email.
Set CONTENT_STUDIO_OWNER_EMAIL to that exact email. Public sign-up should remain disabled.
The login page uses Supabase password authentication, and the application proxy validates
and refreshes the owner's session. The owner email is checked both at login and on every
protected workspace request.

## Security notes

- RLS is enabled on every application table in the migrations.
- The service-role key bypasses RLS. Server queries must explicitly scope reads and
  writes by the authenticated user's ID; the current content and brand-memory queries do so.
- Do not put service-role credentials in NEXT_PUBLIC_* variables.
- Keep the Storage bucket private. Use signed URLs for browser previews/downloads.
- Do not create a public policy for generated content or research data.


## 6. Configure the single workspace owner

Add this server-side environment variable locally and in Vercel:

    CONTENT_STUDIO_OWNER_EMAIL=the-email-of-your-supabase-user

The value must exactly match the email of the user you create in Supabase Authentication.
The login action checks this allowlist, and the application proxy verifies the Supabase
session before allowing access to workspace routes. Public sign-up is not implemented.
Use a strong password and enable MFA on the Supabase account when available.

The application stores access and refresh tokens in HttpOnly, Secure (production),
SameSite=Lax cookies. Tokens are never written to localStorage or exposed to client
JavaScript. The proxy refreshes expired access tokens and rejects any account other
than the configured owner.


## 7. What is persistent in this phase

- Brand Memory reads from and upserts into `brand_memory` for the signed-in owner.
- Content Library reads rows from `content_posts`; saved post edits create a
  `content_versions` snapshot atomically.
- If no content rows exist yet, the UI deliberately shows the labelled demo dataset.
- Agent definitions, run history, research, analytics, integrations, scheduling and
  Slack delivery remain demo-only. The workspace displays a prototype-data notice.
