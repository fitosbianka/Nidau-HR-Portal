'use server'

// Mitarbeiter Import (Bianka, 16.12.2026): legt aus der geprüften Import
// Datei (src/lib/mitarbeiter-import.ts) pro Person ein Profil OHNE Login an,
// genau wie «Mitarbeiter hinzufügen» ohne E-Mail (Platzhalter Adresse,
// unbrauchbares Passwort). Das Konto erstellt der Admin danach in der
// Personalakte unter «Zugriff» mit der E-Mail und dem Startpasswort. Die
// Dokumente gehen aus dem Browser direkt in den Speicher
// (createDocumentUploadUrl, finalizeDocumentUpload in actions/documents.ts).

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import { platzhalterEmail } from '@/lib/konto-status'
import { istFunktion, istVerwaltungsFunktion } from '@/lib/funktionen'
import { normalisiereName, type ImportPerson } from '@/lib/mitarbeiter-import'

const VORLAGE_TEXT = 'Im Vorlage Login kann nichts importiert werden. Bitte mit dem echten Admin Konto anmelden.'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Nicht angemeldet')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if ((profile as { role: string } | null)?.role !== 'admin') throw new Error('Keine Berechtigung')
  const adminClient = await createAdminClient()
  return { adminClient, userId: user.id }
}

/** Zufälliges, nie angezeigtes Passwort für Profile ohne Login. */
function unbrauchbaresPasswort(): string {
  const zeichen = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghjkmnpqrstuvwxyz23456789'
  let s = ''
  for (let i = 0; i < 32; i++) s += zeichen[Math.floor(Math.random() * zeichen.length)]
  return s
}

/** Vor dem Import: welche Namen gibt es schon (aktiv oder ehemalig)? */
export async function importVorpruefen(namen: string[]): Promise<{ vorhanden: Record<string, 'aktiv' | 'inaktiv'>; vorlage: boolean } | { error: string }> {
  const { adminClient } = await requireAdmin()
  const vorlage = await istVorlageAnfrage()
  const { data } = await adminClient.from('profiles').select('full_name, is_active')
  const alle = (data ?? []) as Array<{ full_name: string; is_active: boolean }>
  const vorhanden: Record<string, 'aktiv' | 'inaktiv'> = {}
  for (const n of namen) {
    const k = normalisiereName(n).toLowerCase()
    const p = alle.find(x => normalisiereName(x.full_name).toLowerCase() === k)
    if (p) vorhanden[n] = p.is_active ? 'aktiv' : 'inaktiv'
  }
  return { vorhanden, vorlage }
}

/** Eine Person anlegen: Profil ohne Login mit allen Angaben, dazu der erste
 *  Eintrag im Lohn- und Pensumverlauf (ab Eintritt, sonst ab heute), damit
 *  Pensum und Lohn im Verlauf stehen. Gibt die Profil ID zurück, damit der
 *  Browser die Dokumente anhängen kann. */
export async function mitarbeiterImportieren(p: ImportPerson): Promise<{ id: string; hinweise: string[] } | { error: string }> {
  const { adminClient, userId } = await requireAdmin()
  if (await istVorlageAnfrage()) return { error: VORLAGE_TEXT }
  const fullName = normalisiereName(p.name)
  if (fullName.length < 3) return { error: 'Name fehlt.' }
  const funktion = normalisiereName(p.funktion)
  if (!istFunktion(funktion) || istVerwaltungsFunktion(funktion)) return { error: `Funktion «${funktion}» kann nicht importiert werden.` }
  if (p.pensum != null && (!Number.isFinite(p.pensum) || p.pensum < 0 || p.pensum > 100)) return { error: 'Pensum muss zwischen 0 und 100 liegen.' }
  const datumOk = (d: string | null) => d == null || /^\d{4}-\d{2}-\d{2}$/.test(d)
  if (!datumOk(p.eintritt) || !datumOk(p.geburtstag)) return { error: 'Datum im falschen Format.' }

  const { data: gleich } = await adminClient.from('profiles').select('id, full_name, is_active').ilike('full_name', fullName)
  const andere = ((gleich ?? []) as Array<{ id: string; full_name: string; is_active: boolean }>)[0]
  if (andere) return { error: `Den Namen «${andere.full_name}» gibt es schon${andere.is_active ? '' : ' (inaktiv, unter «Ehemalige Mitarbeitende»)'}; nicht importiert.` }

  const email = platzhalterEmail(fullName)
  const { data: created, error: createError } = await adminClient.auth.admin.createUser({
    email,
    password: unbrauchbaresPasswort(),
    email_confirm: true,
    user_metadata: { full_name: fullName },
  })
  if (createError || !created?.user) return { error: `Konto konnte nicht angelegt werden: ${createError?.message ?? 'unbekannt'}` }
  const id = created.user.id
  const hinweise: string[] = []

  const { error: profileError } = await adminClient.from('profiles').upsert({
    id, full_name: fullName, email, role: 'employee', job_title: funktion, is_active: true,
    birthday: p.geburtstag ?? null,
    address: p.adresse ?? null,
    phone: p.telefon ?? null,
    ahv_nummer: p.ahv ?? null,
    marital_status: p.zivilstand ?? null,
    children_count: p.kinder ?? null,
    pensum: p.pensum ?? null,
    eintrittsdatum: p.eintritt ?? null,
    bruttolohn_100: p.bruttolohn100 ?? null,
    monatslohn: p.monatslohn ?? null,
  }, { onConflict: 'id' })
  if (profileError) {
    // halbes Profil nicht stehen lassen
    await adminClient.auth.admin.deleteUser(id).catch(() => undefined)
    return { error: `Profil konnte nicht gespeichert werden: ${profileError.message}` }
  }

  if (p.pensum != null || p.bruttolohn100 != null || p.monatslohn != null) {
    const heute = new Date().toISOString().slice(0, 10)
    const { error: verlaufError } = await adminClient.from('salary_history').insert({
      employee_id: id,
      effective_date: p.eintritt ?? heute,
      pensum: p.pensum ?? null,
      bruttolohn_100: p.bruttolohn100 ?? null,
      monatslohn: p.monatslohn ?? null,
      notes: 'Import beim Aufbau des Portals',
      created_by: userId,
    })
    if (verlaufError) hinweise.push(`Profil angelegt, aber der Lohn- und Pensumverlauf konnte nicht geschrieben werden: ${verlaufError.message}`)
  }

  revalidatePath('/admin/mitarbeiter')
  revalidatePath('/admin/arbeitsplan')
  revalidatePath('/employee/arbeitsplan')
  revalidatePath(`/admin/employees/${id}`)
  return { id, hinweise }
}
