import { createServerClient } from '@supabase/ssr'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { cookies } from 'next/headers'
import { VORLAGE_COOKIE, vorlageCookieGueltig } from '@/lib/demo/konfig'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import { vorlageClient } from '@/lib/demo/mock'
import { holeVorlageBestand } from '@/lib/demo/daten'

type CookieItem = { name: string; value: string; options?: Record<string, unknown> }

export async function createClient() {
  const cookieStore = await cookies()

  // Vorlage-Modus: Beispieldaten statt Datenbank — zurückschalten über
  // VORLAGE_AKTIV in src/lib/demo/konfig.ts
  if (vorlageCookieGueltig(cookieStore.get(VORLAGE_COOKIE)?.value)) {
    return vorlageClient(holeVorlageBestand()) as unknown as ReturnType<typeof createServerClient>
  }

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll()
        },
        setAll(cookiesToSet: CookieItem[]) {
          try {
            cookiesToSet.forEach(({ name, value, options }) =>
              cookieStore.set(name, value, options as Record<string, unknown>)
            )
          } catch {
            // Called from a Server Component — safe to ignore
          }
        },
      },
    }
  )
}

/**
 * Service-role client — bypasses RLS entirely.
 * Uses the plain @supabase/supabase-js createClient (no SSR/cookie context)
 * so the service-role key is never overridden by the user's session cookies.
 * Only call this from trusted server-side code after verifying the caller's
 * permissions with createClient() first.
 */
export async function createAdminClient() {
  // Vorlage-Modus: auch der Service-Client läuft gegen die Beispieldaten
  if (await istVorlageAnfrage()) {
    return vorlageClient(holeVorlageBestand()) as unknown as ReturnType<typeof createSupabaseClient>
  }

  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!key) {
    throw new Error(
      'SUPABASE_SERVICE_ROLE_KEY is not set. ' +
      'Add it to your .env.local and Vercel environment variables.'
    )
  }
  return createSupabaseClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    key,
    { auth: { autoRefreshToken: false, persistSession: false } }
  )
}
