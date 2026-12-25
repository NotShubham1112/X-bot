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

Set the three Supabase values in .env.local. Never commit .env.local.
The service-role key is privileged and must only be used by server-side modules.

## 3. Apply the database migration

Open Supabase → SQL Editor, create a new query, and run the complete contents of:

    supabase/migrations/202612250001_initial_content_studio.sql

The migration creates user-scoped tables, indexes, update timestamps, and Row Level
Security policies. It does not create a user or enable public access.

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

Create the first user manually in Supabase → Authentication → Users.
Public sign-up should remain disabled for this private workspace. The next phase will
wire the login/session flow and enforce authentication on application routes before
the service-role repository is connected to user data.

## Security notes

- RLS is enabled on every application table in this migration.
- The service-role key bypasses RLS. Every future admin query must therefore scope
  reads and writes by the authenticated user's ID.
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
