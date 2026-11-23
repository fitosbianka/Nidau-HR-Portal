import { createBrowserClient } from '@supabase/ssr'
import { VORLAGE_AKTIV, VORLAGE_COOKIE, VORLAGE_COOKIE_WERT } from '@/lib/demo/konfig'
import { vorlageClient } from '@/lib/demo/mock'
import { holeVorlageBestand } from '@/lib/demo/daten'

// Browser-side Supabase client — used in Client Components
export function createClient() {
  // Vorlage-Modus: Beispieldaten statt Datenbank; Abmelden löscht das
  // Vorlage-Cookie. Zurückschalten über VORLAGE_AKTIV in
  // src/lib/demo/konfig.ts
  if (
    VORLAGE_AKTIV &&
    typeof document !== 'undefined' &&
    document.cookie.split('; ').includes(`${VORLAGE_COOKIE}=${VORLAGE_COOKIE_WERT}`)
  ) {
    return vorlageClient(holeVorlageBestand(), () => {
      document.cookie = `${VORLAGE_COOKIE}=; path=/; max-age=0`
    }) as unknown as ReturnType<typeof createBrowserClient>
  }

  return createBrowserClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY!
  )
}
