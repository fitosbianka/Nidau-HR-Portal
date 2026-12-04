'use client'

// Onboarding Prozess: pro Kandidat mit Zusage drei Schritte. 1 Personalblatt
// erzeugen (PDF mit Logo, vorbelegt) und per E-Mail verschicken, 2 das
// digital ausgefüllte Personalblatt importieren (alle Felder zur Kontrolle),
// 3 Mitarbeiterin anlegen (Profil mit allen Angaben, Personalblatt als
// Dokument in der Personalakte, Login per Einladung oder Einmalpasswort).

import { useRef, useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { mitarbeiterAnlegen, personalblattEntfernen, type MitarbeiterAnlegenEingabe } from '@/actions/onboarding'
import {
  PERSONALBLATT_FELDER, kandidatName, alterText, fmtDatum, personalblattPruefen, profilAusPersonalblatt, personalblattDateiname,
  TABELLE_FEHLT_TEXT, type Kandidat, type Personalblatt,
} from '@/lib/onboarding'

type Props = {
  kandidaten: Kandidat[]
  kategorien: readonly string[]
  heute: string
  tabelleFehlt: boolean
  fehler: string | null
}

/** Ergebnis von «Mitarbeiterin anlegen»; bleibt sichtbar, bis die Seite neu
 *  geladen wird (Startpasswort muss lesbar bleiben). */
type Ergebnis = { mitarbeiterId: string; fullName: string; tempPassword?: string; ohneKonto: boolean; hinweise: string[] }

type ImportAntwort = { ok?: boolean; error?: string; kandidatId?: string; name?: string; daten?: Personalblatt; hinweise?: string[] }

const fmtZeitpunkt = (iso: string) => {
  const d = new Date(iso)
  const datum = d.toLocaleDateString('de-CH', { day: '2-digit', month: '2-digit', year: 'numeric', timeZone: 'Europe/Zurich' })
  const zeit = d.toLocaleTimeString('de-CH', { hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Zurich' }).replace(':', '.')
  return `${datum}, ${zeit} Uhr`
}

function Schritt({ nr, titel, erledigt, children }: { nr: number; titel: string; erledigt: boolean; children: React.ReactNode }) {
  return (
    <div className="flex gap-3">
      <span className={`w-6 h-6 rounded-full text-[11px] font-bold flex items-center justify-center flex-shrink-0 ${erledigt ? 'bg-mint-bg text-mint-ink' : 'bg-lilac-bg text-lilac-ink'}`}>{erledigt ? '✓' : nr}</span>
      <div className="flex-1 min-w-0">
        <p className="text-[12.5px] font-semibold text-ink">{titel}</p>
        <div className="mt-1.5">{children}</div>
      </div>
    </div>
  )
}

function PersonalblattTabelle({ daten }: { daten: Personalblatt }) {
  return (
    <div className="grid grid-cols-1 sm:grid-cols-2 gap-x-6 gap-y-1.5 text-[12px]">
      {PERSONALBLATT_FELDER.map(f => (
        <div key={f.key} className="flex gap-2">
          <span className="w-44 flex-shrink-0 text-ink-4">{f.label}</span>
          <span className={`break-words ${daten[f.key].trim() ? 'text-ink' : 'text-ink-4 italic'}`}>{daten[f.key].trim() || 'leer'}</span>
        </div>
      ))}
    </div>
  )
}

function KandidatKarte({ k, kategorien, heute, ergebnis, onErgebnis, onChanged }: { k: Kandidat; kategorien: readonly string[]; heute: string; ergebnis: Ergebnis | null; onErgebnis: (e: Ergebnis) => void; onChanged: () => void }) {
  const [isPending, startTransition] = useTransition()
  const [laedt, setLaedt] = useState(false)
  const [importFehler, setImportFehler] = useState<string | null>(null)
  const [importOk, setImportOk] = useState<string | null>(null)
  const [fehler, setFehler] = useState<string | null>(null)
  const [kopiert, setKopiert] = useState(false)
  const dateiRef = useRef<HTMLInputElement>(null)
  const profil = k.personalblatt ? profilAusPersonalblatt(k.personalblatt) : null
  const [e, setE] = useState<Omit<MitarbeiterAnlegenEingabe, 'kandidatId'>>({
    jobTitle: kategorien.includes(k.position) ? k.position : '',
    email: profil?.email || k.email || '',
    pensum: '',
    eintrittsdatum: '',
    zugang: 'passwort',
  })
  const hinweise = k.personalblatt ? personalblattPruefen(k.personalblatt) : []
  const pdfUrl = `/api/admin/onboarding/personalblatt?kandidat=${encodeURIComponent(k.id)}`
  const mailBetreff = encodeURIComponent('Personalblatt für die Anstellung')
  const mailText = encodeURIComponent(`Guten Tag ${k.vorname}\n\nWir freuen uns auf die Zusammenarbeit. Im Anhang findest du unser Personalblatt. Bitte fülle es direkt am Computer oder Handy aus, speichere die Datei und schicke sie uns per E-Mail zurück.\n\nHerzliche Grüsse`)

  async function importieren(datei: File) {
    setLaedt(true); setImportFehler(null); setImportOk(null)
    try {
      const fd = new FormData()
      fd.append('datei', datei)
      fd.append('kandidat', k.id)
      const res = await fetch('/api/admin/onboarding/import', { method: 'POST', body: fd })
      const j = await res.json().catch(() => ({})) as ImportAntwort
      if (!res.ok || j.error) { setImportFehler(j.error ?? `Fehler ${res.status}`); return }
      setImportOk(`Personalblatt gelesen (${j.name}). Bitte die Angaben unten prüfen.`)
      if (j.daten) {
        const p = profilAusPersonalblatt(j.daten)
        setE(prev => ({ ...prev, email: p.email || prev.email }))
      }
      onChanged()
    } catch (err) {
      setImportFehler((err as Error).message)
    } finally {
      setLaedt(false)
      if (dateiRef.current) dateiRef.current.value = ''
    }
  }

  function entfernen() {
    if (!confirm('Importiertes Personalblatt verwerfen? Die Datei wird gelöscht, der Kandidat bleibt.')) return
    startTransition(async () => {
      const r = await personalblattEntfernen(k.id)
      if (r.error) { setFehler(r.error); return }
      onChanged()
    })
  }

  function anlegen(ev: React.FormEvent) {
    ev.preventDefault()
    setFehler(null)
    startTransition(async () => {
      const r = await mitarbeiterAnlegen({ kandidatId: k.id, ...e })
      if (r.error || !r.ok) { setFehler(r.error ?? 'Unbekannter Fehler'); return }
      onErgebnis({ mitarbeiterId: r.mitarbeiterId, fullName: r.fullName, tempPassword: r.tempPassword, ohneKonto: r.ohneKonto, hinweise: r.hinweise })
      onChanged()
    })
  }

  async function kopieren(text: string) {
    await navigator.clipboard.writeText(text)
    setKopiert(true)
    setTimeout(() => setKopiert(false), 2500)
  }

  const angelegt = !!k.mitarbeiter_id || !!ergebnis
  const alter = alterText(k.geburtsdatum, heute)

  return (
    <div className="card p-5 space-y-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="text-base font-semibold text-ink">{kandidatName(k)}</p>
          <p className="text-[12px] text-ink-4">{k.position}{alter ? ` · ${alter}` : ''}{k.email ? ` · ${k.email}` : ''}{k.telefon ? ` · ${k.telefon}` : ''}</p>
        </div>
        {angelegt
          ? <Link href={`/admin/employees/${k.mitarbeiter_id ?? ergebnis?.mitarbeiterId}`} className="badge badge-green">Angelegt · Personalakte →</Link>
          : <span className="badge badge-teal">Im Onboarding</span>}
      </div>

      {ergebnis && (
        <div className="rounded-ctl bg-mint-bg text-mint-ink px-3 py-2.5 text-xs space-y-1.5">
          <p className="font-semibold">{ergebnis.fullName} ist angelegt. Alle Angaben aus dem Personalblatt stehen in der Personalakte, das Personalblatt liegt dort als Dokument.</p>
          {ergebnis.ohneKonto && <p>Profil ohne Portal Konto. Das Konto entsteht später in der Personalakte unter «Zugriff» mit E-Mail und Startpasswort.</p>}
          {ergebnis.tempPassword && (
            <div>
              <p>Es wurde keine E-Mail verschickt. Startpasswort für das Login (der Person direkt weitergeben, sie darf es behalten):</p>
              <div className="flex items-center gap-3 mt-1">
                <span className="text-lg font-mono font-bold tracking-widest select-all">{ergebnis.tempPassword}</span>
                <button type="button" onClick={() => kopieren(ergebnis.tempPassword!)} className="btn-secondary text-xs py-1 px-2">{kopiert ? 'Kopiert' : 'Kopieren'}</button>
              </div>
            </div>
          )}
          {ergebnis.hinweise.map((h, i) => <p key={i} className="text-apricot-ink">{h}</p>)}
        </div>
      )}

      <Schritt nr={1} titel="Personalblatt erzeugen und verschicken" erledigt={!!k.personalblatt_erzeugt_am || !!k.personalblatt}>
        <p className="text-[12px] text-ink-3 mb-2">Das PDF trägt das Logo der Praxis, ist mit Name, Vorname und Kontakt vorbelegt und am Computer ausfüllbar. Herunterladen, der E-Mail anhängen, abschicken.</p>
        <div className="flex flex-wrap items-center gap-2">
          <a href={pdfUrl} target="_blank" rel="noopener" className="btn-secondary text-xs py-1.5 px-3">Personalblatt ansehen</a>
          <a href={`${pdfUrl}&dl=1`} className="btn-primary text-xs py-1.5 px-3" download={personalblattDateiname(k)}>Herunterladen</a>
          {k.email && <a href={`mailto:${k.email}?subject=${mailBetreff}&body=${mailText}`} className="btn-secondary text-xs py-1.5 px-3">E-Mail an {k.vorname} öffnen</a>}
          {k.personalblatt_erzeugt_am && <span className="text-[11px] text-ink-4">Erzeugt am {fmtZeitpunkt(k.personalblatt_erzeugt_am)}</span>}
        </div>
        {!k.email && <p className="text-[11px] text-ink-4 mt-1.5">Ohne E-Mail im Pool bleibt der Versand von Hand; die Adresse lässt sich im Pool ergänzen.</p>}
      </Schritt>

      <Schritt nr={2} titel="Ausgefülltes Personalblatt importieren" erledigt={!!k.personalblatt}>
        {k.personalblatt ? (
          <div className="space-y-2">
            <div className="flex flex-wrap items-center gap-2 text-[12px] text-ink-3">
              <span>Importiert am {k.personalblatt_am ? fmtZeitpunkt(k.personalblatt_am) : '–'}.</span>
              <a href={`${pdfUrl}&ausgefuellt=1`} target="_blank" rel="noopener" className="btn-secondary text-xs py-1 px-2">Ausgefülltes Personalblatt ansehen</a>
              {!angelegt && <label className="btn-ghost text-xs py-1 px-2 cursor-pointer">Neu importieren<input ref={dateiRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={ev => { const f = ev.target.files?.[0]; if (f) void importieren(f) }} /></label>}
              {!angelegt && <button type="button" onClick={entfernen} disabled={isPending} className="btn-ghost text-xs py-1 px-2 text-blush-ink">Verwerfen</button>}
            </div>
            {laedt && <p className="text-xs text-ink-4">Liest das Formular …</p>}
            {importOk && <p className="text-xs px-3 py-2 rounded-ctl bg-mint-bg text-mint-ink">{importOk}</p>}
            {importFehler && <p className="text-xs px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">{importFehler}</p>}
            <div className="rounded-ctl border border-edge-soft p-3"><PersonalblattTabelle daten={k.personalblatt} /></div>
            {hinweise.length > 0 && (
              <ul className="text-xs px-3 py-2 rounded-ctl bg-apricot-bg text-apricot-ink list-disc pl-7 space-y-0.5">
                {hinweise.map((h, i) => <li key={i}>{h}</li>)}
              </ul>
            )}
          </div>
        ) : (
          <div className="space-y-2">
            <p className="text-[12px] text-ink-3">Die zurückgeschickte PDF Datei hier hochladen. Das Portal liest alle Felder; das Formular muss digital ausgefüllt sein (nicht gedruckt oder gescannt).</p>
            <div className="flex flex-wrap items-center gap-2">
              <label className={`btn-primary text-xs py-1.5 px-3 cursor-pointer ${laedt ? 'opacity-50 pointer-events-none' : ''}`}>
                {laedt ? 'Liest das Formular …' : 'PDF wählen und importieren'}
                <input ref={dateiRef} type="file" accept="application/pdf,.pdf" className="hidden" onChange={ev => { const f = ev.target.files?.[0]; if (f) void importieren(f) }} />
              </label>
            </div>
            {importFehler && <p className="text-xs px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">{importFehler}</p>}
          </div>
        )}
      </Schritt>

      <Schritt nr={3} titel="Mitarbeiterin anlegen" erledigt={angelegt}>
        {angelegt ? (
          <p className="text-[12px] text-ink-3">Profil und Personalakte sind angelegt. Pensum, Lohn und Ferienanspruch werden in der Personalakte gepflegt.</p>
        ) : !k.personalblatt ? (
          <p className="text-[12px] text-ink-4">Zuerst das ausgefüllte Personalblatt importieren.</p>
        ) : (
          <form onSubmit={anlegen} className="space-y-3">
            <p className="text-[12px] text-ink-3">
              Angelegt wird <span className="font-semibold text-ink">{profil?.full_name || kandidatName(k)}</span> mit Geburtsdatum, Adresse, Telefon, AHV Nummer, Zivilstand und Anzahl Kinder aus dem Personalblatt. Das Personalblatt wird als Dokument in der Personalakte abgelegt.
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3">
              <div>
                <label className="block text-xs font-medium text-ink-2 mb-1">Funktion <span className="text-red-500">*</span></label>
                <select value={e.jobTitle} onChange={ev => setE(p => ({ ...p, jobTitle: ev.target.value }))} className="select-field" required>
                  <option value="">Bitte wählen …</option>
                  {kategorien.map(c => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-2 mb-1">Login E-Mail {e.zugang === 'passwort' && <span className="text-red-500">*</span>}</label>
                <input type="email" value={e.email} onChange={ev => setE(p => ({ ...p, email: ev.target.value }))} className="input-field" required={e.zugang === 'passwort'} disabled={e.zugang === 'ohne'} />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-2 mb-1">Pensum in %</label>
                <input type="number" min={0} max={100} value={e.pensum} onChange={ev => setE(p => ({ ...p, pensum: ev.target.value }))} className="input-field" placeholder="zum Beispiel 80" />
              </div>
              <div>
                <label className="block text-xs font-medium text-ink-2 mb-1">Eintrittsdatum</label>
                <input type="date" value={e.eintrittsdatum} onChange={ev => setE(p => ({ ...p, eintrittsdatum: ev.target.value }))} className="input-field" />
              </div>
            </div>
            <div className="flex flex-wrap gap-4 text-[12.5px] text-ink-2">
              <label className="flex items-center gap-2"><input type="radio" name={`zugang-${k.id}`} checked={e.zugang === 'passwort'} onChange={() => setE(p => ({ ...p, zugang: 'passwort' }))} /> Portal Konto mit Startpasswort (keine Einladungsmail)</label>
              <label className="flex items-center gap-2"><input type="radio" name={`zugang-${k.id}`} checked={e.zugang === 'ohne'} onChange={() => setE(p => ({ ...p, zugang: 'ohne' }))} /> Ohne Portal Konto (Konto später in der Personalakte)</label>
            </div>
            {fehler && <p className="text-xs px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">{fehler}</p>}
            <button type="submit" disabled={isPending} className="btn-primary">{isPending ? 'Legt an …' : 'Mitarbeiterin anlegen'}</button>
          </form>
        )}
      </Schritt>
    </div>
  )
}

export default function ProzessClient({ kandidaten, kategorien, heute, tabelleFehlt, fehler }: Props) {
  const router = useRouter()
  const [, startTransition] = useTransition()
  const [sammelFehler, setSammelFehler] = useState<string | null>(null)
  const [sammelOk, setSammelOk] = useState<string | null>(null)
  const [laedt, setLaedt] = useState(false)
  const [ergebnisse, setErgebnisse] = useState<Record<string, Ergebnis>>({})
  // Eben angelegte Personen bleiben oben stehen, damit Ergebnis und Startpasswort lesbar bleiben
  const offen = kandidaten.filter(k => !k.mitarbeiter_id || ergebnisse[k.id])
  const fertig = kandidaten.filter(k => !!k.mitarbeiter_id && !ergebnisse[k.id])
  const [fertigOffen, setFertigOffen] = useState(false)
  const refresh = () => startTransition(() => router.refresh())

  async function sammelImport(datei: File) {
    setLaedt(true); setSammelFehler(null); setSammelOk(null)
    try {
      const fd = new FormData()
      fd.append('datei', datei)
      const res = await fetch('/api/admin/onboarding/import', { method: 'POST', body: fd })
      const j = await res.json().catch(() => ({})) as ImportAntwort
      if (!res.ok || j.error) { setSammelFehler(j.error ?? `Fehler ${res.status}`); return }
      setSammelOk(`Personalblatt von ${j.name} gelesen und zugeordnet.`)
      refresh()
    } catch (err) {
      setSammelFehler((err as Error).message)
    } finally {
      setLaedt(false)
    }
  }

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-1"><Link href="/admin/onboarding" className="hover:underline">Onboarding</Link></p>
          <h1 className="page-title">Onboarding Prozess</h1>
          <p className="mt-1.5 text-[12.5px] text-ink-3 max-w-2xl">Für jede Zusage: Personalblatt verschicken, den Rücklauf importieren, die Person als Mitarbeiterin anlegen. Die Daten landen in der Personalakte unter Mitarbeiter.</p>
        </div>
        <label className={`btn-secondary text-xs cursor-pointer ${laedt ? 'opacity-50 pointer-events-none' : ''}`} title="Erkennt den Kandidaten an der Referenz im Formular">
          {laedt ? 'Liest das Formular …' : 'Rücklauf importieren (beliebiger Kandidat)'}
          <input type="file" accept="application/pdf,.pdf" className="hidden" onChange={ev => { const f = ev.target.files?.[0]; if (f) void sammelImport(f); ev.target.value = '' }} />
        </label>
      </div>

      {tabelleFehlt && <p className="text-[12.5px] px-3 py-2 rounded-ctl bg-apricot-bg text-apricot-ink">{TABELLE_FEHLT_TEXT}</p>}
      {fehler && <p className="text-[12.5px] px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">Kandidaten konnten nicht geladen werden: {fehler}</p>}
      {sammelOk && <p className="text-xs px-3 py-2 rounded-ctl bg-mint-bg text-mint-ink">{sammelOk}</p>}
      {sammelFehler && <p className="text-xs px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">{sammelFehler}</p>}

      {offen.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink-3">Niemand im Onboarding. Im <Link href="/admin/onboarding/pool" className="font-semibold hover:underline">Kandidaten Pool</Link> den Status einer Person auf «Zusage» setzen, dann erscheint sie hier.</p>
        </div>
      ) : offen.map(k => <KandidatKarte key={k.id} k={k} kategorien={kategorien} heute={heute} ergebnis={ergebnisse[k.id] ?? null} onErgebnis={e => setErgebnisse(prev => ({ ...prev, [k.id]: e }))} onChanged={refresh} />)}

      {fertig.length > 0 && (
        <div className="card p-5">
          <button type="button" onClick={() => setFertigOffen(o => !o)} className="w-full flex items-center justify-between gap-3 text-left">
            <p className="text-sm font-semibold text-ink">Abgeschlossen <span className="font-normal text-ink-4 tnum">· {fertig.length}</span></p>
            <span className="text-xs font-semibold text-ink-4">{fertigOffen ? 'Einklappen' : 'Aufklappen'}</span>
          </button>
          {fertigOffen && (
            <ul className="mt-3 divide-y divide-edge-soft text-[12.5px]">
              {fertig.map(k => (
                <li key={k.id} className="py-2 flex items-center justify-between gap-3">
                  <span><span className="font-semibold text-ink">{kandidatName(k)}</span> <span className="text-ink-4">· {k.position}{k.personalblatt_am ? ` · Personalblatt vom ${fmtDatum(k.personalblatt_am.slice(0, 10))}` : ''}</span></span>
                  <Link href={`/admin/employees/${k.mitarbeiter_id}`} className="btn-ghost text-xs py-1 px-2">Personalakte</Link>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </div>
  )
}
