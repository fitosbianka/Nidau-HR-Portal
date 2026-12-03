// Onboarding, Serverseite: Kandidaten aus der Tabelle kandidaten lesen (nur
// mit dem Service Schlüssel nach Prüfung der Admin Rolle). Fehlt die Tabelle
// (SQL noch nicht ausgeführt), kommt `tabelleFehlt` zurück statt eines
// Fehlers, damit die Seiten den Hinweis zeigen.

import type { SupabaseClient } from '@supabase/supabase-js'
import { kandidatAusZeile, tabelleFehlt, type Kandidat } from './onboarding'

export type KandidatenStand = { kandidaten: Kandidat[]; tabelleFehlt: boolean; fehler: string | null }

type Admin = SupabaseClient

export async function ladeKandidaten(admin: Admin): Promise<KandidatenStand> {
  const { data, error } = await admin.from('kandidaten').select('*').order('created_at', { ascending: false })
  if (error) {
    if (tabelleFehlt(error)) return { kandidaten: [], tabelleFehlt: true, fehler: null }
    return { kandidaten: [], tabelleFehlt: false, fehler: error.message }
  }
  return { kandidaten: ((data ?? []) as Record<string, unknown>[]).map(kandidatAusZeile), tabelleFehlt: false, fehler: null }
}

export async function ladeKandidat(admin: Admin, id: string): Promise<Kandidat | null> {
  const { data } = await admin.from('kandidaten').select('*').eq('id', id).maybeSingle()
  return data ? kandidatAusZeile(data as Record<string, unknown>) : null
}

/** Das importierte Personalblatt einer angelegten Mitarbeiterin (für den
 *  Abschnitt in der Personalakte), null ohne Onboarding oder ohne Tabelle. */
export async function ladePersonalblattFuerMitarbeiter(admin: Admin, mitarbeiterId: string): Promise<Kandidat | null> {
  const { data, error } = await admin.from('kandidaten').select('*').eq('mitarbeiter_id', mitarbeiterId).order('updated_at', { ascending: false }).limit(1)
  if (error || !data || (data as unknown[]).length === 0) return null
  const k = kandidatAusZeile((data as Record<string, unknown>[])[0])
  return k.personalblatt ? k : null
}
