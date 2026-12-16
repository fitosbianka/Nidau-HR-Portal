'use client'

// Mitarbeiter Import: Datei wählen (ZIP oder JSON), Vorschau prüfen,
// importieren. Die Angaben gehen über die Server Action, die Dokumente aus
// dem Browser direkt in den Speicher (gleicher Weg wie der Upload in der
// Personalakte), damit auch grosse Scans durchkommen.

import { useMemo, useState } from 'react'
import Link from 'next/link'
import JSZip from 'jszip'
import { importVorpruefen, mitarbeiterImportieren } from '@/actions/mitarbeiter-import'
import { createDocumentUploadUrl, finalizeDocumentUpload } from '@/actions/documents'
import { createClient } from '@/lib/supabase/client'
import { DOCUMENT_MAX_BYTES, DOCUMENT_MAX_MB, storageUploadFehler } from '@/lib/utils'
import {
  IMPORT_DATEINAME, IMPORT_FORMAT, parseImportDatei, dokumenteZuordnen, angabenText, mimeAusDateiname,
  type ImportDatei, type ImportPerson, type ImportDokument,
} from '@/lib/mitarbeiter-import'

type Zeile = {
  person: ImportPerson
  dokumente: ImportDokument[]
  uebersprungen: string[]
  fehlend: string[]
  vorhanden: 'aktiv' | 'inaktiv' | null
}

type Ergebnis = {
  name: string
  id?: string
  fehler?: string
  dokumenteOk: number
  dokumenteFehler: string[]
  hinweise: string[]
}

const BEISPIEL = `{
  "format": "${IMPORT_FORMAT}",
  "mitarbeitende": [
    {
      "name": "Vorname Nachname",
      "funktion": "DA",
      "pensum": 80,
      "eintritt": "01.08.2024",
      "geburtstag": "12.05.1990",
      "adresse": "Musterstrasse 1, 2560 Nidau",
      "telefon": "079 000 00 00",
      "ahv": "756.0000.0000.00",
      "zivilstand": "Ledig",
      "kinder": 0,
      "bruttolohn100": 5800,
      "monatslohn": 4640,
      "ordner": "Vorname Nachname",
      "dokumente": [
        { "datei": "Arbeitsvertrag.pdf", "bezeichnung": "Arbeitsvertrag 2024", "kategorie": "vertrag" }
      ]
    }
  ]
}`

export default function MitarbeiterImportClient({ vorlage }: { vorlage: boolean }) {
  const [zip, setZip] = useState<JSZip | null>(null)
  const [basis, setBasis] = useState('')
  const [datei, setDatei] = useState<ImportDatei | null>(null)
  const [zeilen, setZeilen] = useState<Zeile[]>([])
  const [leseFehler, setLeseFehler] = useState<string | null>(null)
  const [laeuft, setLaeuft] = useState(false)
  const [fortschritt, setFortschritt] = useState<string | null>(null)
  const [ergebnisse, setErgebnisse] = useState<Ergebnis[] | null>(null)
  const [zeigeAufbau, setZeigeAufbau] = useState(false)

  const neue = useMemo(() => zeilen.filter(z => !z.vorhanden), [zeilen])
  const dokumenteGesamt = useMemo(() => neue.reduce((s, z) => s + z.dokumente.length, 0), [neue])

  async function dateiGewaehlt(f: File | null) {
    setDatei(null); setZeilen([]); setErgebnisse(null); setLeseFehler(null); setZip(null); setBasis('')
    if (!f) return
    try {
      let text: string
      let z: JSZip | null = null
      let b = ''
      let pfade: string[] = []
      if (/\.json$/i.test(f.name)) {
        text = await f.text()
      } else {
        z = await JSZip.loadAsync(await f.arrayBuffer())
        pfade = Object.keys(z.files)
        const jsonPfad = pfade.find(p => p.toLowerCase().endsWith(IMPORT_DATEINAME) && !/(^|\/)__MACOSX\//.test(p))
        if (!jsonPfad) { setLeseFehler(`Im ZIP fehlt die Datei ${IMPORT_DATEINAME}.`); return }
        b = jsonPfad.slice(0, jsonPfad.length - IMPORT_DATEINAME.length)
        text = await z.file(jsonPfad)!.async('string')
      }
      const gelesen = parseImportDatei(text)
      setDatei(gelesen)
      if (gelesen.fehler.length > 0 || gelesen.personen.length === 0) return
      const relativ = pfade.filter(p => p.startsWith(b)).map(p => p.slice(b.length))
      const vorpruefung = await importVorpruefen(gelesen.personen.map(p => p.name))
      if ('error' in vorpruefung) { setLeseFehler(vorpruefung.error); return }
      setZeilen(gelesen.personen.map(p => {
        const z2 = dokumenteZuordnen(p, relativ)
        return { person: p, dokumente: z2.dokumente, uebersprungen: z2.uebersprungen, fehlend: z2.fehlend, vorhanden: vorpruefung.vorhanden[p.name] ?? null }
      }))
      setZip(z); setBasis(b)
    } catch (e) {
      setLeseFehler(`Die Datei konnte nicht gelesen werden: ${e instanceof Error ? e.message : 'unbekannt'}`)
    }
  }

  async function importieren() {
    if (laeuft || neue.length === 0) return
    if (!confirm(`${neue.length} Person${neue.length === 1 ? '' : 'en'} mit ${dokumenteGesamt} Dokument${dokumenteGesamt === 1 ? '' : 'en'} anlegen?\nJede Person wird ohne Portal Konto angelegt; das Konto erstellst du danach in der Personalakte unter «Zugriff».`)) return
    setLaeuft(true)
    const liste: Ergebnis[] = []
    const supabase = createClient()
    for (const z of neue) {
      const e: Ergebnis = { name: z.person.name, dokumenteOk: 0, dokumenteFehler: [], hinweise: [] }
      liste.push(e)
      setFortschritt(`${z.person.name}: Profil wird angelegt …`)
      let r: Awaited<ReturnType<typeof mitarbeiterImportieren>>
      try { r = await mitarbeiterImportieren(z.person) } catch { r = { error: 'Netzwerkfehler, bitte erneut versuchen.' } }
      if ('error' in r) { e.fehler = r.error; setErgebnisse([...liste]); continue }
      e.id = r.id
      e.hinweise.push(...r.hinweise)
      let n = 0
      for (const d of z.dokumente) {
        n++
        setFortschritt(`${z.person.name}: Dokument ${n} von ${z.dokumente.length} (${d.bezeichnung}) …`)
        const dateiName = d.datei.slice(d.datei.lastIndexOf('/') + 1)
        try {
          const eintrag = zip?.file(basis + d.datei)
          if (!eintrag) { e.dokumenteFehler.push(`${dateiName}: nicht im ZIP gefunden`); continue }
          const blob = await eintrag.async('blob')
          const mime = mimeAusDateiname(dateiName) ?? 'application/octet-stream'
          if (blob.size > DOCUMENT_MAX_BYTES) { e.dokumenteFehler.push(`${dateiName}: grösser als ${DOCUMENT_MAX_MB} MB`); continue }
          const auth = await createDocumentUploadUrl(dateiName, r.id)
          if ('error' in auth || !auth.path || !auth.token) { e.dokumenteFehler.push(`${dateiName}: ${'error' in auth ? auth.error : 'Upload nicht vorbereitet'}`); continue }
          const { error: upErr } = await supabase.storage.from('employee-documents').uploadToSignedUrl(auth.path, auth.token, blob, { contentType: mime })
          if (upErr) { e.dokumenteFehler.push(`${dateiName}: ${storageUploadFehler(upErr.message)}`); continue }
          const fin = await finalizeDocumentUpload({ path: auth.path, fileName: dateiName, fileType: mime, fileSize: blob.size, label: d.bezeichnung, category: d.kategorie, employeeId: r.id })
          if (fin && 'error' in fin && fin.error) { e.dokumenteFehler.push(`${dateiName}: ${fin.error}`); continue }
          e.dokumenteOk++
        } catch (err) {
          e.dokumenteFehler.push(`${dateiName}: ${err instanceof Error ? err.message : 'Fehler'}`)
        }
      }
      setErgebnisse([...liste])
    }
    setFortschritt(null)
    setLaeuft(false)
    setErgebnisse([...liste])
  }

  const fmtDatum = (d: string | null) => d ? `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}` : ''

  return (
    <div className="space-y-6">
      {vorlage && (
        <div className="card p-5 border-apricot-ink/25">
          <p className="text-sm font-semibold text-apricot-ink">Vorlage Login</p>
          <p className="text-sm text-ink-3 mt-1">Im Vorlage Login mit Beispieldaten kann nichts importiert werden. Bitte mit dem echten Admin Konto anmelden; die Vorschau funktioniert trotzdem.</p>
        </div>
      )}

      <div className="card p-5 space-y-4">
        <div>
          <p className="text-sm font-semibold text-ink-2">1. Datei wählen</p>
          <p className="text-xs text-ink-4 mt-1">
            Ein ZIP mit der Datei <code>{IMPORT_DATEINAME}</code> und einem Ordner pro Person mit ihren Dokumenten (PDF, Word, Excel, Bilder), oder nur die JSON Datei ohne Dokumente.
            Jede Person wird ohne Portal Konto angelegt; das Konto mit E-Mail und Startpasswort erstellst du danach in ihrer Personalakte unter «Zugriff».
          </p>
        </div>
        <input
          type="file"
          accept=".zip,.json,application/zip,application/json"
          disabled={laeuft}
          onChange={e => dateiGewaehlt(e.target.files?.[0] ?? null)}
          className="block text-sm text-ink-3 file:mr-3 file:px-3 file:py-1.5 file:rounded-lg file:border file:border-edge-ctl file:bg-surface file:text-sm file:font-medium hover:file:bg-edge-row"
        />
        <button type="button" onClick={() => setZeigeAufbau(v => !v)} className="text-xs text-accent-600 hover:underline underline-offset-2">
          {zeigeAufbau ? 'Aufbau der Datei ausblenden' : 'Aufbau der Datei anzeigen'}
        </button>
        {zeigeAufbau && (
          <div className="text-xs text-ink-3 space-y-2">
            <p>
              Pflicht sind <code>name</code> und <code>funktion</code> (DA, Leitende DA, ZAZ, DH, PA, Lernende). Daten als dd.mm.yyyy oder yyyy-mm-dd, Pensum in Prozent.
              Ohne <code>ordner</code> heisst der Ordner wie die Person; ohne <code>dokumente</code> kommen alle Dateien des Ordners in die Personalakte, Bezeichnung und Ordner (vertrag, lohn, zeiterfassung, arztzeugnis, allgemein) aus dem Dateinamen.
            </p>
            <pre className="bg-edge-row rounded-lg p-3 overflow-x-auto text-[11px] leading-relaxed">{BEISPIEL}</pre>
          </div>
        )}
        {leseFehler && <p className="text-sm text-red-600">{leseFehler}</p>}
      </div>

      {datei && datei.fehler.length > 0 && (
        <div className="card p-5 border-red-200">
          <p className="text-sm font-semibold text-red-700">Die Datei hat Fehler, nichts wurde importiert</p>
          <ul className="mt-2 space-y-1 text-sm text-ink-3 list-disc pl-5">
            {datei.fehler.map((f, i) => <li key={i}>{f}</li>)}
          </ul>
        </div>
      )}

      {zeilen.length > 0 && !ergebnisse && (
        <div className="card p-5 space-y-4">
          <div className="flex items-start justify-between gap-4 flex-wrap">
            <div>
              <p className="text-sm font-semibold text-ink-2">2. Vorschau</p>
              <p className="text-xs text-ink-4 mt-1">
                {neue.length} neu, {zeilen.length - neue.length} schon vorhanden (werden übersprungen), {dokumenteGesamt} Dokument{dokumenteGesamt === 1 ? '' : 'e'}.
              </p>
            </div>
            <button type="button" onClick={importieren} disabled={laeuft || neue.length === 0 || vorlage} className="btn-primary">
              {laeuft ? 'Import läuft …' : `${neue.length} Person${neue.length === 1 ? '' : 'en'} importieren`}
            </button>
          </div>
          {fortschritt && <p className="text-sm text-ink-3">{fortschritt}</p>}
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead>
                <tr className="text-left text-xs text-ink-4 border-b border-edge-row">
                  <th className="py-2 pr-3 font-medium">Name</th>
                  <th className="py-2 pr-3 font-medium">Funktion</th>
                  <th className="py-2 pr-3 font-medium">Angaben</th>
                  <th className="py-2 pr-3 font-medium">Dokumente</th>
                  <th className="py-2 pr-3 font-medium">Stand</th>
                </tr>
              </thead>
              <tbody>
                {zeilen.map(z => (
                  <tr key={z.person.name} className="border-b border-edge-row align-top">
                    <td className="py-2 pr-3 font-medium text-ink-2">{z.person.name}</td>
                    <td className="py-2 pr-3 text-ink-3">{z.person.funktion}</td>
                    <td className="py-2 pr-3 text-ink-3">
                      {angabenText(z.person)}
                      {z.person.hinweise.length > 0 && <p className="text-xs text-apricot-ink mt-1">{z.person.hinweise.join(' ')}</p>}
                    </td>
                    <td className="py-2 pr-3 text-ink-3">
                      {z.dokumente.length === 0 ? <span className="text-ink-4">keine</span> : (
                        <ul className="space-y-0.5">
                          {z.dokumente.map(d => <li key={d.datei} className="text-xs">{d.bezeichnung} <span className="text-ink-4">({d.kategorie})</span></li>)}
                        </ul>
                      )}
                      {z.uebersprungen.length > 0 && <p className="text-xs text-apricot-ink mt-1">Nicht importierbar (Dateityp): {z.uebersprungen.join(', ')}</p>}
                      {z.fehlend.length > 0 && <p className="text-xs text-apricot-ink mt-1">In den Angaben genannt, aber nicht im Ordner: {z.fehlend.join(', ')}</p>}
                    </td>
                    <td className="py-2 pr-3">
                      {z.vorhanden
                        ? <span className="inline-flex px-2 py-0.5 rounded-full text-xs bg-edge-row text-ink-3">Gibt es schon{z.vorhanden === 'inaktiv' ? ' (ehemalig)' : ''}</span>
                        : <span className="inline-flex px-2 py-0.5 rounded-full text-xs bg-mint-bg text-mint-ink">Neu</span>}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {ergebnisse && (
        <div className="card p-5 space-y-3">
          <p className="text-sm font-semibold text-ink-2">3. Ergebnis</p>
          {fortschritt && <p className="text-sm text-ink-3">{fortschritt}</p>}
          <ul className="space-y-2">
            {ergebnisse.map(e => (
              <li key={e.name} className="text-sm border-b border-edge-row pb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`inline-flex px-2 py-0.5 rounded-full text-xs ${e.fehler ? 'bg-red-50 text-red-700' : 'bg-mint-bg text-mint-ink'}`}>{e.fehler ? 'Fehler' : 'Angelegt'}</span>
                  {e.id
                    ? <Link href={`/admin/employees/${e.id}`} className="font-medium text-ink-2 hover:underline underline-offset-2">{e.name}</Link>
                    : <span className="font-medium text-ink-2">{e.name}</span>}
                  {!e.fehler && <span className="text-xs text-ink-4">{e.dokumenteOk} Dokument{e.dokumenteOk === 1 ? '' : 'e'} abgelegt</span>}
                </div>
                {e.fehler && <p className="text-xs text-red-600 mt-1">{e.fehler}</p>}
                {e.hinweise.map((h, i) => <p key={i} className="text-xs text-apricot-ink mt-1">{h}</p>)}
                {e.dokumenteFehler.map((h, i) => <p key={i} className="text-xs text-red-600 mt-1">{h}</p>)}
              </li>
            ))}
          </ul>
          {!laeuft && (
            <p className="text-xs text-ink-4">
              Nächster Schritt: in der Personalakte jeder Person unter «Zugriff» die E-Mail eintragen und «Konto erstellen» klicken. Das Portal zeigt einmalig das Startpasswort.
              {' '}<Link href="/admin/mitarbeiter" className="text-accent-600 hover:underline underline-offset-2">Zur Mitarbeiter Übersicht</Link>
            </p>
          )}
        </div>
      )}
    </div>
  )
}
