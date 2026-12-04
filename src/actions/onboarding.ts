'use server'

// Onboarding (Recruiting): Kandidaten erfassen, ändern, Status setzen,
// löschen; aus dem importierten Personalblatt das Mitarbeiter Profil samt
// Personalakte anlegen. Nur Admins; geschrieben wird mit dem Service
// Schlüssel. Das Lesen des Formulars (Upload) läuft über die API Route
// /api/admin/onboarding/import. Konten wie bei «Mitarbeiter anlegen»
// dieser Installation: keine Einladungsmail, mit E-Mail ein Startpasswort,
// ohne E-Mail ein Profil ohne Login (Konto später in der Personalakte).

import { revalidatePath } from 'next/cache'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import {
  KANDIDAT_POSITIONEN, PERSONALBLATT_DOKUMENT_LABEL, DATUM_RE, kandidatEingabePruefen, istKandidatStatus,
  profilAusPersonalblatt, tabelleFehlt, TABELLE_FEHLT_TEXT, type KandidatEingabe, type KandidatStatus,
} from '@/lib/onboarding'
import { ladeKandidat } from '@/lib/onboarding-data'
import { erzeugePersonalblatt } from '@/lib/onboarding-pdf'
import { PERSONALBLATT_PRAXIS } from '@/lib/onboarding-praxis'
import { zurichHeute } from '@/lib/zeitzone'
import { EMAIL_RE, platzhalterEmail } from '@/lib/konto-status'
import { istFunktion, istVerwaltungsFunktion } from '@/lib/funktionen'

const ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^vorlage-[a-z0-9-]+$|^vk-\d+$/i
const BUCKET = 'employee-documents'

async function requireAdmin() {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) throw new Error('Nicht authentifiziert')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if ((profile as { role: string } | null)?.role !== 'admin') throw new Error('Keine Berechtigung')
  return { adminClient: await createAdminClient(), userId: user.id }
}

function revalidateOnboarding() {
  for (const p of ['/admin/onboarding', '/admin/onboarding/pool', '/admin/onboarding/prozess']) revalidatePath(p)
}

function fehlerText(error: { code?: string; message: string }): string {
  return tabelleFehlt(error) ? TABELLE_FEHLT_TEXT : error.message
}

/** Lesbares Startpasswort, zum Beispiel «Kc7Rm4Xp» (wie beim Anlegen) */
function generateTempPassword(): string {
  const upper = 'ABCDEFGHJKLMNPQRSTUVWXYZ', lower = 'abcdefghjkmnpqrstuvwxyz', digits = '23456789'
  const pick = (s: string) => s[Math.floor(Math.random() * s.length)]
  const parts = [pick(upper), pick(upper), pick(lower), pick(lower), pick(digits), pick(digits), pick(digits), pick(digits)]
  for (let i = parts.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [parts[i], parts[j]] = [parts[j], parts[i]] }
  return parts.join('')
}

/** Kandidat erfassen (ohne id) oder ändern (mit id). */
export async function kandidatSpeichern(eingabe: Partial<KandidatEingabe>, id?: string | null) {
  const { adminClient, userId } = await requireAdmin()
  const g = kandidatEingabePruefen(eingabe, KANDIDAT_POSITIONEN)
  if ('error' in g) return g
  const e = g.ok
  const zeile = {
    vorname: e.vorname, nachname: e.nachname, position: e.position, status: e.status,
    geburtsdatum: e.geburtsdatum || null, erfahrung: e.erfahrung || null, email: e.email || null,
    telefon: e.telefon || null, adresse: e.adresse || null, besprechung_datum: e.besprechung_datum || null,
    besprechung_zeit: e.besprechung_zeit || null, kommentar: e.kommentar || null, updated_at: new Date().toISOString(),
  }
  if (id) {
    if (!ID_RE.test(id)) return { error: 'Ungültige Angaben.' }
    const { error } = await adminClient.from('kandidaten').update(zeile).eq('id', id)
    if (error) return { error: fehlerText(error) }
    revalidateOnboarding()
    return { ok: true as const, id }
  }
  const { data, error } = await adminClient.from('kandidaten').insert({ ...zeile, erstellt_von: userId }).select('id').single()
  if (error) return { error: fehlerText(error) }
  revalidateOnboarding()
  return { ok: true as const, id: String((data as { id: string }).id) }
}

export async function kandidatStatusSetzen(id: string, status: KandidatStatus) {
  const { adminClient } = await requireAdmin()
  if (!istKandidatStatus(status)) return { error: 'Unbekannter Status.' }
  const k = await ladeKandidat(adminClient, id)
  if (!k) return { error: 'Kandidat nicht gefunden.' }
  if (k.mitarbeiter_id && status !== 'zusage') return { error: 'Diese Person ist bereits als Mitarbeiterin angelegt; der Status bleibt «Zusage».' }
  const { error } = await adminClient.from('kandidaten').update({ status, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: fehlerText(error) }
  revalidateOnboarding()
  return { ok: true as const }
}

/** Kandidat endgültig löschen (samt importiertem Personalblatt). Nach dem
 *  Anlegen als Mitarbeiterin bleibt der Eintrag (Personalblatt in der Akte). */
export async function kandidatLoeschen(id: string) {
  const { adminClient } = await requireAdmin()
  const k = await ladeKandidat(adminClient, id)
  if (!k) return { error: 'Kandidat nicht gefunden.' }
  if (k.mitarbeiter_id) return { error: 'Diese Person ist als Mitarbeiterin angelegt; der Eintrag bleibt als Herkunft des Personalblatts erhalten.' }
  if (k.personalblatt_pfad) await adminClient.storage.from(BUCKET).remove([k.personalblatt_pfad])
  const { error } = await adminClient.from('kandidaten').delete().eq('id', id)
  if (error) return { error: fehlerText(error) }
  revalidateOnboarding()
  return { ok: true as const }
}

/** Importiertes Personalblatt verwerfen (zum Beispiel falsche Datei). */
export async function personalblattEntfernen(id: string) {
  const { adminClient } = await requireAdmin()
  const k = await ladeKandidat(adminClient, id)
  if (!k) return { error: 'Kandidat nicht gefunden.' }
  if (k.mitarbeiter_id) return { error: 'Die Person ist bereits angelegt; das Personalblatt bleibt in der Personalakte.' }
  if (k.personalblatt_pfad) await adminClient.storage.from(BUCKET).remove([k.personalblatt_pfad])
  const { error } = await adminClient.from('kandidaten').update({ personalblatt: null, personalblatt_pfad: null, personalblatt_am: null, updated_at: new Date().toISOString() }).eq('id', id)
  if (error) return { error: fehlerText(error) }
  revalidateOnboarding()
  return { ok: true as const }
}

export type MitarbeiterAnlegenEingabe = {
  kandidatId: string
  /** Funktion im Portal (ZAZ, DH, PA, DA, Leitende DA, Lernende) */
  jobTitle: string
  /** Login E-Mail (aus dem Personalblatt, änderbar; leer = ohne Konto) */
  email: string
  pensum: string
  eintrittsdatum: string
  /** passwort = Konto mit Startpasswort, ohne = Profil ohne Login (Konto später in der Personalakte) */
  zugang: 'passwort' | 'ohne'
}

/** Schritt 3 des Onboardings: aus dem importierten Personalblatt das
 *  Mitarbeiter Profil anlegen (Personalakte mit allen Feldern, Personalblatt
 *  als Dokument in der Akte). Konto wie bei «Mitarbeiter anlegen»: mit
 *  E-Mail ein Startpasswort, ohne E-Mail ein Profil ohne Login. */
export async function mitarbeiterAnlegen(e: MitarbeiterAnlegenEingabe) {
  const { adminClient, userId } = await requireAdmin()
  const k = await ladeKandidat(adminClient, e.kandidatId)
  if (!k) return { error: 'Kandidat nicht gefunden.' }
  if (k.mitarbeiter_id) return { error: 'Diese Person ist bereits angelegt.' }
  if (!k.personalblatt) return { error: 'Zuerst das ausgefüllte Personalblatt importieren.' }
  const jobTitle = (e.jobTitle ?? '').trim()
  if (!istFunktion(jobTitle) || istVerwaltungsFunktion(jobTitle)) return { error: 'Bitte die Funktion wählen (Admin und HR & Finanzen werden unter Mitarbeiter angelegt).' }
  const ohneKonto = e.zugang === 'ohne'
  const email = ohneKonto ? '' : (e.email ?? '').trim().toLowerCase()
  if (!ohneKonto && !EMAIL_RE.test(email)) return { error: 'Bitte eine gültige E-Mail-Adresse eingeben oder «ohne Portal Konto» wählen.' }
  const pensumRoh = (e.pensum ?? '').trim()
  const pensum = pensumRoh === '' ? null : parseInt(pensumRoh, 10)
  if (pensum != null && (!Number.isFinite(pensum) || pensum < 0 || pensum > 100)) return { error: 'Pensum: bitte eine Zahl zwischen 0 und 100 eingeben.' }
  const eintritt = (e.eintrittsdatum ?? '').trim()
  if (eintritt && !DATUM_RE.test(eintritt)) return { error: 'Eintrittsdatum: bitte ein gültiges Datum eingeben.' }

  const profil = profilAusPersonalblatt(k.personalblatt)
  const fullName = profil.full_name || `${k.vorname} ${k.nachname}`.trim()
  if (fullName.length < 3) return { error: 'Name und Vorname fehlen im Personalblatt.' }

  // Name und E-Mail müssen frei sein (Namen sind im Portal Schlüssel)
  const { data: gleich } = await adminClient.from('profiles').select('id, full_name, is_active').ilike('full_name', fullName)
  const andere = ((gleich ?? []) as Array<{ id: string; full_name: string; is_active: boolean }>)[0]
  if (andere) return { error: `Den Namen «${andere.full_name}» gibt es schon${andere.is_active ? '' : ' (inaktiv, unter «Ehemalige Mitarbeitende»)'}. Bitte in der Personalakte dort weiterarbeiten oder den Namen im Personalblatt eindeutig machen.` }
  const vorlage = await istVorlageAnfrage()
  if (email && !vorlage) {
    const { data: { users } } = await adminClient.auth.admin.listUsers({ perPage: 1000 })
    if (users.some(u => u.email?.toLowerCase() === email)) return { error: 'Für diese E-Mail-Adresse existiert bereits ein Konto.' }
    const { data: p } = await adminClient.from('profiles').select('id').ilike('email', email).maybeSingle()
    if (p) return { error: 'Für diese E-Mail-Adresse existiert bereits ein Profil.' }
  }

  const loginEmail = email || platzhalterEmail(fullName)
  const tempPassword = ohneKonto ? undefined : generateTempPassword()
  let authUserId: string
  if (vorlage) {
    // Vorlage Modus: kein Login Konto, nur ein Profil im Beispielbestand
    authUserId = `vorlage-mitarbeiter-${Date.now().toString(36)}`
  } else {
    const { data: created, error: createError } = await adminClient.auth.admin.createUser({
      email: loginEmail,
      password: ohneKonto ? `${generateTempPassword()}${generateTempPassword()}${generateTempPassword()}` : tempPassword,
      email_confirm: true,
      user_metadata: { full_name: fullName },
    })
    if (createError) return { error: createError.message }
    authUserId = created.user.id
  }

  const { error: profileError } = await adminClient.from('profiles').upsert({
    id: authUserId, full_name: fullName, email: loginEmail, role: 'employee', job_title: jobTitle, is_active: true,
    birthday: profil.birthday, address: profil.address, phone: profil.phone,
    ahv_nummer: profil.ahv_nummer, marital_status: profil.marital_status, children_count: profil.children_count,
    pensum, eintrittsdatum: eintritt || null,
  }, { onConflict: 'id' })
  if (profileError) return { error: `Konto angelegt, aber das Profil konnte nicht gespeichert werden: ${profileError.message}` }

  // Personalblatt als Dokument in die Personalakte legen: die hochgeladene
  // Datei; fehlt sie (Vorlage), das Formular mit den gespeicherten Angaben
  const hinweise: string[] = []
  {
    let inhalt: ArrayBuffer | Uint8Array | null = null
    if (k.personalblatt_pfad) {
      const { data: datei } = await adminClient.storage.from(BUCKET).download(k.personalblatt_pfad)
      if (datei) inhalt = await datei.arrayBuffer()
      else hinweise.push('Die hochgeladene Personalblatt Datei wurde nicht gefunden; in der Personalakte liegt das Formular mit den importierten Angaben.')
    }
    if (!inhalt) inhalt = await erzeugePersonalblatt({ praxis: PERSONALBLATT_PRAXIS, referenz: k.id, vorgabe: k.personalblatt, heute: zurichHeute() })
    {
      const ziel = `${authUserId}/${Date.now()}_Personalblatt.pdf`
      const { error: upError } = await adminClient.storage.from(BUCKET).upload(ziel, inhalt, { contentType: 'application/pdf', upsert: false })
      if (upError) hinweise.push(`Die Personalblatt Datei konnte nicht abgelegt werden: ${upError.message}`)
      else {
        const { error: docError } = await adminClient.from('documents').insert({
          employee_id: authUserId, file_name: 'Personalblatt.pdf', label: PERSONALBLATT_DOKUMENT_LABEL,
          file_path: ziel, file_type: 'pdf', category: 'allgemein', uploaded_by: userId,
        })
        if (docError) hinweise.push(`Das Personalblatt konnte nicht als Dokument eingetragen werden: ${docError.message}`)
      }
    }
  }

  const { error: kError } = await adminClient.from('kandidaten').update({ mitarbeiter_id: authUserId, status: 'zusage', updated_at: new Date().toISOString() }).eq('id', k.id)
  if (kError) hinweise.push(`Die Verknüpfung zum Kandidaten konnte nicht gespeichert werden: ${kError.message}`)

  revalidateOnboarding()
  revalidatePath('/admin/mitarbeiter')
  revalidatePath('/admin/arbeitsplan')
  revalidatePath('/employee/arbeitsplan')
  revalidatePath(`/admin/employees/${authUserId}`)
  return { ok: true as const, mitarbeiterId: authUserId, fullName, tempPassword, ohneKonto, hinweise }
}
