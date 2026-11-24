'use client'

// Seite «Rechnungen» (Admins): Kennzahlen, Rechnung hochladen, offene
// Rechnungen mit Abhaken, Ordner pro Zahlungsmonat (nach Zahlungstag
// sortiert), Auswertung der Zahlungen pro Woche und Monat.

import { useMemo, useState } from 'react'
import RechnungUpload from './RechnungUpload'
import RechnungZeile from './RechnungZeile'
import ZahlungsCharts from './ZahlungsCharts'
import { chf, fmtDatum, offeneRechnungen, ordnerProMonat, kennzahlen, monatSchluessel, type Rechnung } from '@/lib/rechnungen'

export default function RechnungenSeite({ rechnungen, heute, vorlage }: { rechnungen: Rechnung[]; heute: string; vorlage: boolean }) {
  const [fehler, setFehler] = useState<string | null>(null)
  const [offenOrdner, setOffenOrdner] = useState<Record<string, boolean>>({})
  const offen = useMemo(() => offeneRechnungen(rechnungen), [rechnungen])
  const ordner = useMemo(() => ordnerProMonat(rechnungen), [rechnungen])
  const kz = useMemo(() => kennzahlen(rechnungen, heute), [rechnungen, heute])
  const aktuellerMonat = monatSchluessel(heute)
  const istOffen = (schluessel: string, i: number) => offenOrdner[schluessel] ?? (schluessel === aktuellerMonat || i === 0)

  return (
    <div className="space-y-6">
      <div>
        <h1 className="page-title">Rechnungen</h1>
        <p className="page-subtitle">Gescannte Rechnungen hochladen, bezahlte abhaken, Ordner pro Zahlungsmonat und die Auswertung der Zahlungen.{vorlage ? ' Vorlage Modus mit Beispielrechnungen, nichts davon ist echt.' : ''}</p>
      </div>

      {/* Kennzahlen */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Kachel label="Offen" wert={chf(kz.offenSumme)} sub={`${kz.offenAnzahl} ${kz.offenAnzahl === 1 ? 'Rechnung' : 'Rechnungen'} noch zu bezahlen`} cls={kz.offenAnzahl > 0 ? 'text-apricot-ink' : 'text-mint-ink'} />
        <Kachel label="Bezahlt diesen Monat" wert={chf(kz.monatSumme)} sub={`${kz.monatAnzahl} ${kz.monatAnzahl === 1 ? 'Rechnung' : 'Rechnungen'}`} />
        <Kachel label={`Bezahlt ${heute.slice(0, 4)}`} wert={chf(kz.jahrSumme)} sub={`${kz.jahrAnzahl} ${kz.jahrAnzahl === 1 ? 'Rechnung' : 'Rechnungen'}`} />
        <Kachel label="Letzte Zahlung" wert={kz.letzteZahlung ? fmtDatum(kz.letzteZahlung) : '–'} sub={ordner.length > 0 ? `${ordner.length} ${ordner.length === 1 ? 'Monatsordner' : 'Monatsordner'}` : 'noch kein Ordner'} />
      </div>

      {/* Hochladen */}
      <div className="card p-6">
        <h2 className="text-sm font-semibold text-ink mb-1">Rechnung hochladen</h2>
        <p className="text-[11.5px] text-ink-4 mb-4">Gescannte Rechnung als Datei wählen (alle Dateitypen), Lieferant und Betrag eingeben. Ist sie schon bezahlt, gleich das Zahlungsdatum setzen, sonst später bei den offenen Rechnungen abhaken.</p>
        <RechnungUpload heute={heute} />
      </div>

      {fehler && <p className="text-xs px-3 py-2 rounded-ctl inline-block bg-blush-bg text-blush-ink">⚠ {fehler}</p>}

      {/* Offene Rechnungen */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-edge-soft flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="text-sm font-semibold text-ink">Offene Rechnungen <span className="font-normal text-ink-4 tnum">· {offen.length} · {chf(kz.offenSumme)}</span></h2>
            <p className="text-[11.5px] text-ink-4 mt-0.5">Älteste zuerst. Zahlungsdatum setzen und «Bezahlt» drücken, die Rechnung wandert dann in den Ordner ihres Zahlungsmonats.</p>
          </div>
        </div>
        {offen.length === 0 ? <p className="px-5 py-6 text-sm text-ink-4">Keine offenen Rechnungen.</p> : (
          <ul className="divide-y divide-edge-row">
            {offen.map(r => <RechnungZeile key={r.id} r={r} heute={heute} onFehler={setFehler} />)}
          </ul>
        )}
      </div>

      {/* Ordner pro Zahlungsmonat */}
      <div className="card overflow-hidden">
        <div className="px-5 py-4 border-b border-edge-soft">
          <h2 className="text-sm font-semibold text-ink">Bezahlte Rechnungen nach Monat <span className="font-normal text-ink-4 tnum">· {ordner.length} {ordner.length === 1 ? 'Ordner' : 'Ordner'}</span></h2>
          <p className="text-[11.5px] text-ink-4 mt-0.5">Ein Ordner pro Zahlungsmonat, darin die Rechnungen nach Zahlungstag. Neuester Monat zuerst.</p>
        </div>
        {ordner.length === 0 ? <p className="px-5 py-6 text-sm text-ink-4">Noch keine bezahlten Rechnungen.</p> : (
          <div className="divide-y divide-edge-soft">
            {ordner.map((o, i) => {
              const auf = istOffen(o.schluessel, i)
              return (
                <div key={o.schluessel}>
                  <button type="button" onClick={() => setOffenOrdner(s => ({ ...s, [o.schluessel]: !auf }))} className="w-full flex items-center justify-between gap-3 px-5 py-3 text-left hover:bg-hovrow" aria-expanded={auf}>
                    <span className="flex items-center gap-3 min-w-0">
                      <svg className="w-5 h-5 text-apricot-mid flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}><path strokeLinecap="round" strokeLinejoin="round" d="M3 7a2 2 0 012-2h4l2 2h8a2 2 0 012 2v9a2 2 0 01-2 2H5a2 2 0 01-2-2V7z" /></svg>
                      <span className="text-[13.5px] font-semibold text-ink">{o.label}</span>
                      <span className="text-[11.5px] text-ink-4 tnum">{o.anzahl} {o.anzahl === 1 ? 'Rechnung' : 'Rechnungen'}</span>
                      {o.schluessel === aktuellerMonat && <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded-full bg-mint-bg text-mint-ink">laufender Monat</span>}
                    </span>
                    <span className="flex items-center gap-3">
                      <span className="text-[13.5px] font-bold text-ink tnum">{chf(o.summe)}</span>
                      <svg className={`w-4 h-4 text-ink-4 transition-transform ${auf ? 'rotate-180' : ''}`} fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M19 9l-7 7-7-7" /></svg>
                    </span>
                  </button>
                  {auf && (
                    <ul className="divide-y divide-edge-row border-t border-edge-soft bg-surface/60">
                      {o.rechnungen.map(r => <RechnungZeile key={r.id} r={r} heute={heute} onFehler={setFehler} />)}
                    </ul>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </div>

      <ZahlungsCharts rechnungen={rechnungen} heute={heute} />
    </div>
  )
}

function Kachel({ label, wert, sub, cls = 'text-ink' }: { label: string; wert: string; sub: string; cls?: string }) {
  return (
    <div className="card p-4">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-4">{label}</p>
      <p className={`text-[20px] font-bold tnum leading-tight mt-1 ${cls}`}>{wert}</p>
      <p className="text-[11px] text-ink-4 mt-0.5">{sub}</p>
    </div>
  )
}
