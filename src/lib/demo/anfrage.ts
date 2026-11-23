// Server-Helfer: ist die laufende Anfrage im Vorlage-Modus? (Nur auf dem
// Server verwenden — liest das Cookie über next/headers.)

import { cookies } from 'next/headers'
import { VORLAGE_COOKIE, vorlageCookieGueltig } from './konfig'

export async function istVorlageAnfrage(): Promise<boolean> {
  try {
    const cookieStore = await cookies()
    return vorlageCookieGueltig(cookieStore.get(VORLAGE_COOKIE)?.value)
  } catch {
    // Ausserhalb eines Anfrage-Kontexts (z.B. Build) gibt es kein Cookie
    return false
  }
}
