// Datei einer Rechnung anzeigen oder herunterladen (nur Admins). Die Datei
// kommt aus dem privaten Speicher über den Server; im Vorlage Modus, wo
// die Beispielrechnungen keine echte Datei haben, entsteht eine kleine
// Beispiel PDF mit den Angaben der Rechnung.

import { NextRequest, NextResponse } from 'next/server'
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import { RECHNUNG_BUCKET, chf, fmtDatum, rechnungAusZeile } from '@/lib/rechnungen'

export const dynamic = 'force-dynamic'

const sane = (s: string) => s.replace(/[^\x20-\x7E -ÿ]/g, '?')

async function beispielPdf(r: { bezeichnung: string; betrag: number; rechnungsdatum: string | null; bezahlt_am: string | null; datei_name: string }): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const seite = pdf.addPage([595.28, 841.89])
  const fett = await pdf.embedFont(StandardFonts.HelveticaBold)
  const normal = await pdf.embedFont(StandardFonts.Helvetica)
  const ink = rgb(0.24, 0.23, 0.27), grau = rgb(0.54, 0.52, 0.57)
  seite.drawText('Beispielrechnung (Vorlage)', { x: 56, y: 760, size: 20, font: fett, color: ink })
  seite.drawText('Diese Datei ist ein Platzhalter des Vorlage Modus. In der echten Installation', { x: 56, y: 732, size: 10.5, font: normal, color: grau })
  seite.drawText('erscheint hier die gescannte Rechnung, so wie sie hochgeladen wurde.', { x: 56, y: 717, size: 10.5, font: normal, color: grau })
  const zeilen: Array<[string, string]> = [
    ['Lieferant / Zweck', r.bezeichnung], ['Betrag', chf(r.betrag)],
    ['Rechnungsdatum', r.rechnungsdatum ? fmtDatum(r.rechnungsdatum) : 'ohne Angabe'],
    ['Bezahlt am', r.bezahlt_am ? fmtDatum(r.bezahlt_am) : 'offen'], ['Dateiname', r.datei_name],
  ]
  let y = 660
  for (const [k, v] of zeilen) {
    seite.drawText(sane(k), { x: 56, y, size: 11, font: fett, color: ink })
    seite.drawText(sane(v), { x: 220, y, size: 11, font: normal, color: ink })
    y -= 22
  }
  return pdf.save()
}

export async function GET(request: NextRequest, { params }: { params: { id: string } }) {
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) return NextResponse.json({ error: 'Nicht angemeldet' }, { status: 401 })
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if ((profile as { role: string } | null)?.role !== 'admin') return NextResponse.json({ error: 'Keine Berechtigung' }, { status: 403 })

  const id = params.id
  if (!/^[A-Za-z0-9-]{3,60}$/.test(id)) return NextResponse.json({ error: 'Ungültige Rechnung' }, { status: 400 })
  const admin = await createAdminClient()
  const { data } = await admin.from('rechnungen').select('*').eq('id', id).maybeSingle()
  const r = data ? rechnungAusZeile(data as Record<string, unknown>) : null
  if (!r) return NextResponse.json({ error: 'Rechnung nicht gefunden' }, { status: 404 })

  const herunterladen = request.nextUrl.searchParams.get('dl') === '1'
  let bytes: Uint8Array
  let typ = r.datei_typ || 'application/octet-stream'
  let name = r.datei_name
  const { data: datei, error } = await admin.storage.from(RECHNUNG_BUCKET).download(r.datei_pfad)
  if (!error && datei) {
    bytes = new Uint8Array(await datei.arrayBuffer())
  } else if (await istVorlageAnfrage()) {
    bytes = await beispielPdf(r)
    typ = 'application/pdf'
    name = name.replace(/\.[A-Za-z0-9]+$/, '') + '.pdf'
  } else {
    return NextResponse.json({ error: `Datei nicht gefunden: ${error?.message ?? 'unbekannt'}` }, { status: 404 })
  }
  const ascii = name.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9._-]/g, '_')
  return new NextResponse(new Blob([bytes as BlobPart], { type: typ }), {
    status: 200,
    headers: {
      'Content-Type': typ,
      'Content-Length': String(bytes.byteLength),
      'Content-Disposition': `${herunterladen ? 'attachment' : 'inline'}; filename="${ascii}"; filename*=UTF-8''${encodeURIComponent(name)}`,
      'Cache-Control': 'private, no-store',
    },
  })
}
