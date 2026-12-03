import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { revalidatePath } from 'next/cache'
import {
  hatOnboardingZugang, kandidatName, personalblattPfad, personalblattPruefen, profilAusPersonalblatt,
  PERSONALBLATT_MAX_BYTES, tabelleFehlt, TABELLE_FEHLT_TEXT,
} from '@/lib/onboarding'
import { ladeKandidat } from '@/lib/onboarding-data'
import { lesePersonalblatt } from '@/lib/onboarding-pdf'

// Ausgefülltes Personalblatt importieren (nur Admins): POST multipart mit
// «datei» (PDF) und optional «kandidat» (ID). Ohne Angabe wird der Kandidat
// über die Referenz im Formular gefunden. Die Felder werden beim Kandidaten
// gespeichert (JSON), die Datei im Bucket unter _onboarding/<id>/ abgelegt;
// angelegt wird die Person erst im nächsten Schritt (Server Action).

export const dynamic = 'force-dynamic'
export const maxDuration = 30

const ID_RE = /^[A-Za-z0-9-]{3,60}$/

export async function POST(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!hatOnboardingZugang((profile as { role: string } | null)?.role)) return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 })

  let form: FormData
  try { form = await req.formData() } catch { return NextResponse.json({ error: 'Keine Datei erhalten.' }, { status: 400 }) }
  const datei = form.get('datei')
  if (!(datei instanceof File) || datei.size === 0) return NextResponse.json({ error: 'Bitte das ausgefüllte Personalblatt als PDF wählen.' }, { status: 400 })
  if (datei.size > PERSONALBLATT_MAX_BYTES) return NextResponse.json({ error: 'Die Datei ist zu gross (höchstens 10 MB).' }, { status: 400 })
  const gewuenscht = typeof form.get('kandidat') === 'string' ? String(form.get('kandidat')) : ''
  if (gewuenscht && !ID_RE.test(gewuenscht)) return NextResponse.json({ error: 'Ungültiger Kandidat.' }, { status: 400 })

  const bytes = new Uint8Array(await datei.arrayBuffer())
  let gelesen
  try {
    gelesen = await lesePersonalblatt(bytes)
  } catch (e) {
    return NextResponse.json({ error: (e as Error).message }, { status: 422 })
  }

  const admin = await createAdminClient()
  const kandidatId = gewuenscht || gelesen.referenz
  if (!kandidatId) {
    return NextResponse.json({ error: 'Das Formular trägt keine Referenz. Bitte den Import direkt beim Kandidaten im Onboarding Prozess auslösen.' }, { status: 422 })
  }
  const k = await ladeKandidat(admin, kandidatId)
  if (!k) {
    const { error } = await admin.from('kandidaten').select('id').limit(1)
    if (tabelleFehlt(error)) return NextResponse.json({ error: TABELLE_FEHLT_TEXT }, { status: 500 })
    return NextResponse.json({ error: gewuenscht ? 'Kandidat nicht gefunden.' : 'Die Referenz im Formular passt zu keinem Kandidaten (vielleicht gelöscht). Bitte den Import beim richtigen Kandidaten auslösen.' }, { status: 404 })
  }
  if (gewuenscht && gelesen.referenz && gelesen.referenz !== k.id) {
    const andere = await ladeKandidat(admin, gelesen.referenz)
    if (andere) return NextResponse.json({ error: `Dieses Formular gehört zu ${kandidatName(andere)}, nicht zu ${kandidatName(k)}. Bitte beim richtigen Kandidaten importieren.` }, { status: 409 })
  }
  if (k.mitarbeiter_id) return NextResponse.json({ error: 'Diese Person ist bereits als Mitarbeiterin angelegt.' }, { status: 409 })
  if (gelesen.ausgefuellt === 0) return NextResponse.json({ error: 'Das Formular ist leer. Bitte das ausgefüllte Personalblatt hochladen.' }, { status: 422 })

  const pfad = personalblattPfad(k.id, Date.now())
  const { error: upError } = await admin.storage.from('employee-documents').upload(pfad, bytes, { contentType: 'application/pdf', upsert: false })
  if (upError) return NextResponse.json({ error: `Die Datei konnte nicht abgelegt werden: ${upError.message}` }, { status: 500 })
  if (k.personalblatt_pfad && k.personalblatt_pfad !== pfad) await admin.storage.from('employee-documents').remove([k.personalblatt_pfad])
  const jetzt = new Date().toISOString()
  const { error } = await admin.from('kandidaten').update({ personalblatt: gelesen.daten, personalblatt_pfad: pfad, personalblatt_am: jetzt, updated_at: jetzt }).eq('id', k.id)
  if (error) return NextResponse.json({ error: error.message }, { status: 500 })

  for (const p of ['/admin/onboarding', '/admin/onboarding/prozess']) revalidatePath(p)
  return NextResponse.json({
    ok: true,
    kandidatId: k.id,
    name: kandidatName(k),
    daten: gelesen.daten,
    ausgefuellt: gelesen.ausgefuellt,
    hinweise: personalblattPruefen(gelesen.daten),
    profil: profilAusPersonalblatt(gelesen.daten),
    importiertAm: jetzt,
  })
}
