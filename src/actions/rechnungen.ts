'use server'

// Rechnungen (Admin Seite): hochladen, erfassen, als bezahlt abhaken,
// wieder öffnen, ändern, löschen. Lesen dürfen nur Admins (Rolle admin,
// also Admin und HR & Finanzen); geschrieben wird mit dem Service Schlüssel.
// Dateien gehen normal direkt vom Browser in den Speicher (signierte
// Upload Adresse, keine Grössengrenze der Server Action); im Vorlage Modus
// und für kleine Dateien über die Server Action.

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import { zurichHeute } from '@/lib/zeitzone'
import { RECHNUNG_BUCKET, RECHNUNG_MAX_BYTES, RECHNUNG_SIZE_ERROR, RECHNUNG_DIREKT_BYTES, DATUM_RE, speicherName, betragLesen } from '@/lib/rechnungen'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^vorlage-[a-z0-9-]+$|^vr-\d+$/i
const PFAD_RE = /^\d{4}\/\d+_[A-Za-z0-9._-]+$/
const SEITE = '/admin/rechnungen'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Nicht authentifiziert')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if ((profile as { role: string } | null)?.role !== 'admin') throw new Error('Keine Berechtigung')
  return { adminClient: await createAdminClient(), adminId: user.id }
}

export type RechnungAngaben = {
  bezeichnung: string
  /** Betrag als Eingabe, zum Beispiel 1'234.50 */
  betrag: string
  rechnungsdatum?: string | null
  notiz?: string | null
  /** Schon bezahlt: Zahlungsdatum yyyy-mm-dd */
  bezahltAm?: string | null
}

type Geprueft = { bezeichnung: string; betrag: number; rechnungsdatum: string | null; notiz: string | null; bezahlt_am: string | null }

function datumPruefen(v: unknown, was: string, hoechstensHeute: boolean): { datum: string | null } | { error: string } {
  if (v == null || v === '') return { datum: null }
  if (typeof v !== 'string' || !DATUM_RE.test(v) || Number.isNaN(new Date(`${v}T12:00:00Z`).getTime())) return { error: `${was}: bitte ein gültiges Datum eingeben.` }
  if (v < '2000-01-01') return { error: `${was}: das Datum liegt zu weit zurück.` }
  if (hoechstensHeute && v > zurichHeute()) return { error: `${was}: das Datum darf nicht in der Zukunft liegen.` }
  return { datum: v }
}

function angabenPruefen(a: RechnungAngaben): { ok: Geprueft } | { error: string } {
  const bezeichnung = (a.bezeichnung ?? '').trim().slice(0, 160)
  if (!bezeichnung) return { error: 'Bitte eine Bezeichnung eingeben (Lieferant oder Zweck).' }
  const betrag = betragLesen(a.betrag ?? '')
  if (betrag == null) return { error: 'Bitte den Betrag als Zahl eingeben, zum Beispiel 1\'234.50.' }
  const rd = datumPruefen(a.rechnungsdatum, 'Rechnungsdatum', false); if ('error' in rd) return rd
  const bz = datumPruefen(a.bezahltAm, 'Bezahlt am', true); if ('error' in bz) return bz
  const notiz = typeof a.notiz === 'string' && a.notiz.trim() ? a.notiz.trim().slice(0, 500) : null
  return { ok: { bezeichnung, betrag, rechnungsdatum: rd.datum, notiz, bezahlt_am: bz.datum } }
}

/** Schritt 1: Upload vorbereiten. Liefert eine signierte Adresse für den
 *  Browser oder sagt, dass die Datei direkt über die Server Action geht
 *  (Vorlage Modus). */
export async function rechnungUploadVorbereiten(dateiName: string, groesse: number) {
  const { adminClient } = await requireAdmin()
  if (!(Number.isFinite(groesse) && groesse >= 0 && groesse <= RECHNUNG_MAX_BYTES)) return { error: RECHNUNG_SIZE_ERROR }
  if (await istVorlageAnfrage()) return { art: 'direkt' as const }
  const pfad = `${zurichHeute().slice(0, 4)}/${speicherName(dateiName || 'rechnung')}`
  const { data, error } = await adminClient.storage.from(RECHNUNG_BUCKET).createSignedUploadUrl(pfad)
  if (error || !data) return { error: `Upload konnte nicht vorbereitet werden: ${error?.message ?? 'unbekannt'}` }
  return { art: 'signiert' as const, pfad: data.path, token: data.token }
}

/** Schritt 2 nach dem Browser Upload: Rechnung in der Liste eintragen. */
export async function rechnungErfassen(input: { pfad: string; dateiName: string; dateiTyp: string; groesse: number; angaben: RechnungAngaben }) {
  const { adminClient, adminId } = await requireAdmin()
  const aufraeumen = () => adminClient.storage.from(RECHNUNG_BUCKET).remove([input.pfad])
  if (!PFAD_RE.test(input.pfad)) { await aufraeumen(); return { error: 'Ungültiger Speicherpfad.' } }
  if (!(Number.isFinite(input.groesse) && input.groesse <= RECHNUNG_MAX_BYTES)) { await aufraeumen(); return { error: RECHNUNG_SIZE_ERROR } }
  const g = angabenPruefen(input.angaben)
  if ('error' in g) { await aufraeumen(); return g }
  const { error } = await adminClient.from('rechnungen').insert({
    ...g.ok, datei_pfad: input.pfad, datei_name: (input.dateiName || 'Datei').slice(0, 200), datei_typ: (input.dateiTyp || null)?.slice(0, 120) ?? null,
    datei_groesse: Math.round(input.groesse), hochgeladen_von: adminId,
  })
  if (error) { await aufraeumen(); return { error: `Datenbankfehler: ${error.message}` } }
  revalidatePath(SEITE)
  return { success: true as const }
}

/** Datei und Angaben in einem Schritt über die Server Action (Vorlage
 *  Modus, kleine Dateien). */
export async function rechnungDirektHochladen(formData: FormData) {
  const { adminClient, adminId } = await requireAdmin()
  const datei = formData.get('datei')
  if (!(datei instanceof File) || datei.size === 0) return { error: 'Bitte eine Datei wählen.' }
  if (datei.size > RECHNUNG_MAX_BYTES) return { error: RECHNUNG_SIZE_ERROR }
  if (datei.size > RECHNUNG_DIREKT_BYTES && !(await istVorlageAnfrage())) return { error: 'Diese Datei ist zu gross für den direkten Weg. Bitte die Seite neu laden und erneut hochladen.' }
  const g = angabenPruefen({
    bezeichnung: String(formData.get('bezeichnung') ?? ''), betrag: String(formData.get('betrag') ?? ''),
    rechnungsdatum: String(formData.get('rechnungsdatum') ?? ''), notiz: String(formData.get('notiz') ?? ''), bezahltAm: String(formData.get('bezahltAm') ?? ''),
  })
  if ('error' in g) return g
  const pfad = `${zurichHeute().slice(0, 4)}/${speicherName(datei.name || 'rechnung')}`
  const { error: upErr } = await adminClient.storage.from(RECHNUNG_BUCKET).upload(pfad, datei, { contentType: datei.type || 'application/octet-stream', upsert: false })
  if (upErr) return { error: `Upload fehlgeschlagen: ${upErr.message}` }
  const { error } = await adminClient.from('rechnungen').insert({
    ...g.ok, datei_pfad: pfad, datei_name: (datei.name || 'Datei').slice(0, 200), datei_typ: (datei.type || null)?.slice(0, 120) ?? null,
    datei_groesse: datei.size, hochgeladen_von: adminId,
  })
  if (error) { await adminClient.storage.from(RECHNUNG_BUCKET).remove([pfad]); return { error: `Datenbankfehler: ${error.message}` } }
  revalidatePath(SEITE)
  return { success: true as const }
}

/** Als bezahlt abhaken mit Zahlungsdatum (höchstens heute). */
export async function rechnungBezahlt(id: string, datum: string) {
  const { adminClient } = await requireAdmin()
  if (!UUID_RE.test(id)) return { error: 'Ungültige Angaben.' }
  const d = datumPruefen(datum, 'Bezahlt am', true)
  if ('error' in d) return d
  if (!d.datum) return { error: 'Bitte das Zahlungsdatum eingeben.' }
  const { error } = await adminClient.from('rechnungen').update({ bezahlt_am: d.datum, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(SEITE)
  return { success: true as const }
}

/** Zahlung zurücknehmen: die Rechnung ist wieder offen. */
export async function rechnungOffen(id: string) {
  const { adminClient } = await requireAdmin()
  if (!UUID_RE.test(id)) return { error: 'Ungültige Angaben.' }
  const { error } = await adminClient.from('rechnungen').update({ bezahlt_am: null, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(SEITE)
  return { success: true as const }
}

/** Bezeichnung, Betrag, Rechnungsdatum und Notiz ändern. */
export async function rechnungAendern(id: string, angaben: RechnungAngaben) {
  const { adminClient } = await requireAdmin()
  if (!UUID_RE.test(id)) return { error: 'Ungültige Angaben.' }
  const g = angabenPruefen({ ...angaben, bezahltAm: null })
  if ('error' in g) return g
  const { bezahlt_am: _weg, ...werte } = g.ok
  const { error } = await adminClient.from('rechnungen').update({ ...werte, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: error.message }
  revalidatePath(SEITE)
  return { success: true as const }
}

/** Rechnung samt Datei löschen. */
export async function rechnungLoeschen(id: string) {
  const { adminClient } = await requireAdmin()
  if (!UUID_RE.test(id)) return { error: 'Ungültige Angaben.' }
  const { data } = await adminClient.from('rechnungen').select('datei_pfad').eq('id', id).maybeSingle()
  const pfad = (data as { datei_pfad: string } | null)?.datei_pfad
  const { error } = await adminClient.from('rechnungen').delete().eq('id', id)
  if (error) return { error: error.message }
  if (pfad) await adminClient.storage.from(RECHNUNG_BUCKET).remove([pfad])
  revalidatePath(SEITE)
  return { success: true as const }
}
