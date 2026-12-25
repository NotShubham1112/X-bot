import type { Metadata } from 'next'
import { redirect } from 'next/navigation'
import { LoginForm } from '@/components/auth/login-form'
import { getCurrentUser } from '@/lib/supabase/auth'

export const metadata: Metadata = {
  title: 'Sign in',
  description: 'Private Content Studio workspace sign-in.',
}

export default async function LoginPage() {
  const user = await getCurrentUser()
  const ownerEmail = process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim().toLowerCase()
  if (user?.email && ownerEmail && user.email.toLowerCase() === ownerEmail) redirect('/dashboard')
  const ownerConfigured = Boolean(process.env.CONTENT_STUDIO_OWNER_EMAIL?.trim())
  const supabaseConfigured = Boolean(
    process.env.NEXT_PUBLIC_SUPABASE_URL?.trim() &&
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim() &&
    process.env.SUPABASE_SERVICE_ROLE_KEY?.trim(),
  )

  return (
    <main className="flex min-h-svh items-center justify-center bg-background px-5 py-12">
      <section className="w-full max-w-[390px]">
        <div className="mb-8 flex items-center gap-3">
          <span aria-hidden="true" className="grid size-8 grid-cols-2 gap-[2px] rounded-[8px] bg-foreground p-1">
            <span className="rounded-[2px] bg-background" />
            <span className="rounded-[2px] bg-primary" />
            <span className="rounded-[2px] bg-primary" />
            <span className="rounded-[2px] bg-background" />
          </span>
          <div>
            <p className="text-[15px] font-semibold tracking-tight">Content Studio</p>
            <p className="mt-0.5 text-[11px] text-muted-foreground">Private workspace</p>
          </div>
        </div>

        <div className="rounded-2xl border border-[var(--card-border)] bg-card p-6 shadow-card sm:p-8">
          <p className="label-mono">Workspace access</p>
          <h1 className="mt-2 text-2xl font-semibold tracking-tight">Sign in</h1>
          <p className="mt-2 text-[13px] leading-relaxed text-muted-foreground">
            This workspace is private. Only the configured owner account can access it.
          </p>

          {!supabaseConfigured || !ownerConfigured ? (
            <p className="mt-5 rounded-lg border border-warning/30 bg-warning/10 px-3 py-2.5 text-[12px] leading-relaxed text-warning">
              Setup required: configure the Supabase URL, anon key, service-role key and CONTENT_STUDIO_OWNER_EMAIL in the server environment.
            </p>
          ) : null}

          <LoginForm />
        </div>
        <p className="mt-5 text-center text-[11px] text-muted-foreground">
          Authentication is handled by your Supabase project. No public sign-up is available.
        </p>
      </section>
    </main>
  )
}
