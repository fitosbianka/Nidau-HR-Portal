import { NextRequest, NextResponse } from 'next/server'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { hatOnboardingZugang, personalblattAusKandidat, personalblattDateiname } from '@/lib/onboarding'
import { ladeKandidat } from '@/lib/onboarding-data'
import { erzeugePersonalblatt } from '@/lib/onboarding-pdf'
import { PERSONALBLATT_PRAXIS } from '@/lib/onboarding-praxis'
import { zurichHeute } from '@/lib/zeitzone'

// Personalblatt als ausfüllbares PDF (nur Admins): GET ?kandidat=<id> mit
// den Angaben aus dem Pool vorbelegt und der Kandidaten ID als Referenz,
// ohne Kandidat ein leeres Blatt. Mit ausgefuellt=1 kommt das importierte
// Personalblatt zurück (die hochgeladene Datei; fehlt sie wie in der
// Vorlage, wird das Formular mit den gespeicherten Angaben gefüllt). dl=1
// lädt herunter, sonst öffnet es sich im Viewer. Das Erzeugen wird beim
// Kandidaten vermerkt (Schritt 1 erledigt).

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!hatOnboardingZugang((profile as { role: string } | null)?.role)) return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 })

  const kandidatId = req.nextUrl.searchParams.get('kandidat')
  const dl = req.nextUrl.searchParams.get('dl') === '1'
  const heute = zurichHeute()
  let bytes: Uint8Array
  let name = 'Personalblatt.pdf'
  if (kandidatId) {
    if (!/^[A-Za-z0-9-]{3,60}$/.test(kandidatId)) return NextResponse.json({ error: 'Ungültiger Kandidat' }, { status: 400 })
    const admin = await createAdminClient()
    const k = await ladeKandidat(admin, kandidatId)
    if (!k) return NextResponse.json({ error: 'Kandidat nicht gefunden' }, { status: 404 })
    if (req.nextUrl.searchParams.get('ausgefuellt') === '1') {
      if (!k.personalblatt) return NextResponse.json({ error: 'Für diesen Kandidaten ist kein Personalblatt importiert' }, { status: 404 })
      let gespeichert: Uint8Array | null = null
      if (k.personalblatt_pfad) {
        const { data } = await admin.storage.from('employee-documents').download(k.personalblatt_pfad)
        if (data) gespeichert = new Uint8Array(await data.arrayBuffer())
      }
      bytes = gespeichert ?? await erzeugePersonalblatt({ praxis: PERSONALBLATT_PRAXIS, referenz: k.id, vorgabe: k.personalblatt, heute: k.personalblatt_am?.slice(0, 10) ?? heute })
      name = personalblattDateiname(k).replace(/\.pdf$/, '_ausgefuellt.pdf')
    } else {
      bytes = await erzeugePersonalblatt({ praxis: PERSONALBLATT_PRAXIS, referenz: k.id, vorgabe: personalblattAusKandidat(k), heute })
      name = personalblattDateiname(k)
      if (!k.personalblatt_erzeugt_am) {
        await admin.from('kandidaten').update({ personalblatt_erzeugt_am: new Date().toISOString() }).eq('id', k.id)
      }
    }
  } else {
    bytes = await erzeugePersonalblatt({ praxis: PERSONALBLATT_PRAXIS, referenz: null, vorgabe: {}, heute })
  }
  return new NextResponse(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `${dl ? 'attachment' : 'inline'}; filename="${name}"`,
      'Content-Length': String(bytes.length),
      'Cache-Control': 'no-store',
    },
  })
}
