'use client'

// Auswertung der Zahlungen: Summe der bezahlten Rechnungen pro Monat oder
// pro Kalenderwoche als Säulen (eine Reihe, Hausfarbe Mint), mit
// Zeitraumwahl, Hinweis beim Zeigen, Klick auf eine Säule zeigt die
// Rechnungen dieser Periode, dazu eine Tabellenansicht. Alles live aus den
// Rechnungen gerechnet.

import { useMemo, useState } from 'react'
import { chf, fmtDatum, summenProMonat, summenProWoche, achsenSchritte, type Rechnung, type Periode } from '@/lib/rechnungen'

type Art = 'monate' | 'wochen'
type Ansicht = 'grafik' | 'tabelle'
const BEREICHE: Record<Art, Array<{ n: number | null; label: string }>> = {
  monate: [{ n: 12, label: 'Letzte 12 Monate' }, { n: 24, label: 'Letzte 24 Monate' }, { n: null, label: 'Alle' }],
  wochen: [{ n: 13, label: 'Letzte 13 Wochen' }, { n: 26, label: 'Letzte 26 Wochen' }, { n: 52, label: 'Letzte 52 Wochen' }, { n: null, label: 'Alle' }],
}
const kompakt = (n: number) => (n >= 10_000 ? `${Math.round(n / 1000)}K` : n >= 1000 ? `${(n / 1000).toFixed(n % 1000 === 0 ? 0 : 1).replace('.', ',')}K` : String(Math.round(n)))

export default function ZahlungsCharts({ rechnungen, heute }: { rechnungen: Rechnung[]; heute: string }) {
  const [art, setArt] = useState<Art>('monate')
  const [bereich, setBereich] = useState<number | null>(12)
  const [ansicht, setAnsicht] = useState<Ansicht>('grafik')
  const [aktiv, setAktiv] = useState<string | null>(null)
  const [gezeigt, setGezeigt] = useState<string | null>(null)

  const alle = useMemo(() => (art === 'monate' ? summenProMonat(rechnungen, heute) : summenProWoche(rechnungen, heute)), [rechnungen, heute, art])
  const perioden = useMemo(() => (bereich == null ? alle : alle.slice(-bereich)), [alle, bereich])
  const max = Math.max(0, ...perioden.map(p => p.summe))
  const schritte = achsenSchritte(max)
  const oben = schritte[schritte.length - 1] || 1
  const total = Math.round(perioden.reduce((s, p) => s + p.summe, 0) * 100) / 100
  const anzahl = perioden.reduce((s, p) => s + p.anzahl, 0)
  const durchschnitt = perioden.length > 0 ? Math.round((total / perioden.length) * 100) / 100 : 0
  const hoechste = perioden.reduce<Periode | null>((b, p) => (b == null || p.summe > b.summe ? p : b), null)
  const gewaehlt = perioden.find(p => p.schluessel === aktiv) ?? null
  const hinweis = perioden.find(p => p.schluessel === gezeigt) ?? null
  const wechsel = (a: Art) => { setArt(a); setBereich(a === 'monate' ? 12 : 26); setAktiv(null); setGezeigt(null) }
  const istAktuell = (p: Periode) => heute >= p.von && heute <= p.bis
  // Beschriftung der x Achse: bei vielen Säulen nur jede n-te
  const schrittLabel = perioden.length > 30 ? 4 : perioden.length > 16 ? 2 : 1

  return (
    <div className="card overflow-hidden">
      <div className="px-5 py-4 border-b border-edge-soft flex flex-wrap items-start justify-between gap-3">
        <div>
          <h2 className="text-sm font-semibold text-ink">Auswertung der Zahlungen</h2>
          <p className="text-[11.5px] text-ink-4 mt-0.5">Bezahlte Rechnungen nach Zahlungsdatum, Summe pro {art === 'monate' ? 'Monat' : 'Kalenderwoche'}. Auf eine Säule klicken zeigt die Rechnungen dieser Periode.</p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          {(['monate', 'wochen'] as Art[]).map(a => (
            <button key={a} onClick={() => wechsel(a)} className={`px-2.5 py-1 rounded-full text-[11px] font-semibold border ${art === a ? 'bg-dusk text-white border-dusk' : 'bg-white text-ink-2 border-edge-ctl'}`}>{a === 'monate' ? 'Monate' : 'Wochen'}</button>
          ))}
          <select value={bereich ?? 'alle'} onChange={e => { setBereich(e.target.value === 'alle' ? null : parseInt(e.target.value, 10)); setAktiv(null) }} className="select-field !w-auto !py-1 !text-[11.5px]">
            {BEREICHE[art].map(b => <option key={b.label} value={b.n ?? 'alle'}>{b.label}</option>)}
          </select>
          <button onClick={() => setAnsicht(v => (v === 'grafik' ? 'tabelle' : 'grafik'))} className="btn-secondary !px-2.5 !py-1 !text-[11px]">{ansicht === 'grafik' ? 'Tabelle' : 'Grafik'}</button>
        </div>
      </div>

      {/* Kennzahlen des gewählten Zeitraums */}
      <div className="px-5 py-3 grid grid-cols-2 lg:grid-cols-4 gap-3 border-b border-edge-soft bg-surface text-[12px]">
        <Kachel label="Bezahlt im Zeitraum" wert={chf(total)} sub={`${anzahl} ${anzahl === 1 ? 'Rechnung' : 'Rechnungen'}`} />
        <Kachel label={`Durchschnitt pro ${art === 'monate' ? 'Monat' : 'Woche'}`} wert={chf(durchschnitt)} sub={`${perioden.length} ${art === 'monate' ? (perioden.length === 1 ? 'Monat' : 'Monate') : (perioden.length === 1 ? 'Woche' : 'Wochen')}`} />
        <Kachel label={`Höchste${art === 'monate' ? 'r Monat' : ' Woche'}`} wert={hoechste && hoechste.summe > 0 ? chf(hoechste.summe) : '–'} sub={hoechste && hoechste.summe > 0 ? hoechste.label : 'keine Zahlungen'} />
        <Kachel label="Zeitraum" wert={perioden.length > 0 ? `${fmtDatum(perioden[0].von)} bis ${fmtDatum(perioden[perioden.length - 1].bis)}` : '–'} sub={perioden.length > 0 ? 'nach Zahlungsdatum' : 'noch keine bezahlten Rechnungen'} klein />
      </div>

      {perioden.length === 0 ? (
        <p className="px-5 py-8 text-sm text-ink-4">Noch keine bezahlten Rechnungen. Sobald eine Rechnung als bezahlt abgehakt ist, erscheint sie hier.</p>
      ) : ansicht === 'tabelle' ? (
        <div className="overflow-x-auto">
          <table className="w-full text-[12px] tnum">
            <thead>
              <tr className="text-[10px] font-semibold uppercase tracking-[.1em] text-ink-4 border-b-[1.5px] border-edge-ctl">
                <th className="text-left py-2 pl-5 pr-3">{art === 'monate' ? 'Monat' : 'Woche'}</th><th className="text-left py-2 px-3">Zeitraum</th><th className="text-right py-2 px-3">Rechnungen</th><th className="text-right py-2 px-3">Summe</th><th className="text-right py-2 pl-3 pr-5">Anteil</th>
              </tr>
            </thead>
            <tbody>
              {[...perioden].reverse().map(p => (
                <tr key={p.schluessel} className={`border-b border-edge-row ${istAktuell(p) ? 'bg-mint-col' : ''}`}>
                  <td className="py-1.5 pl-5 pr-3 font-semibold text-ink">{p.label.split(',')[0]}</td>
                  <td className="py-1.5 px-3 text-ink-3">{fmtDatum(p.von)} bis {fmtDatum(p.bis)}</td>
                  <td className="py-1.5 px-3 text-right text-ink-2">{p.anzahl}</td>
                  <td className="py-1.5 px-3 text-right font-semibold text-ink">{chf(p.summe)}</td>
                  <td className="py-1.5 pl-3 pr-5 text-right text-ink-3">{total > 0 ? `${Math.round((p.summe / total) * 100)} %` : '–'}</td>
                </tr>
              ))}
              <tr className="border-t-[1.5px] border-edge-ctl">
                <td className="py-2 pl-5 pr-3 font-semibold text-ink" colSpan={2}>Total</td>
                <td className="py-2 px-3 text-right font-semibold text-ink">{anzahl}</td>
                <td className="py-2 px-3 text-right font-bold text-ink">{chf(total)}</td>
                <td className="py-2 pl-3 pr-5 text-right text-ink-3">100 %</td>
              </tr>
            </tbody>
          </table>
        </div>
      ) : (
        <div className="px-5 pt-5 pb-3">
          <div className="relative" style={{ height: 240 }}>
            {/* Gitter und Achse: ein Schritt neben der Fläche, Haarlinie */}
            {schritte.map(s => {
              const y = oben > 0 ? (1 - s / oben) * 100 : 100
              return (
                <div key={s} className="absolute left-0 right-0 flex items-center" style={{ top: `${y}%` }}>
                  <span className="w-12 pr-2 text-right text-[10px] text-ink-4 tnum -translate-y-1/2">{kompakt(s)}</span>
                  <div className="flex-1 border-t border-edge" />
                </div>
              )
            })}
            {/* Säulen */}
            <div className="absolute inset-y-0 left-12 right-0 flex items-end gap-[2px]" onMouseLeave={() => setGezeigt(null)}>
              {perioden.map((p, i) => {
                const h = oben > 0 ? (p.summe / oben) * 100 : 0
                const an = aktiv === p.schluessel, zeig = gezeigt === p.schluessel
                return (
                  <button key={p.schluessel} type="button"
                    onClick={() => setAktiv(an ? null : p.schluessel)} onMouseEnter={() => setGezeigt(p.schluessel)} onFocus={() => setGezeigt(p.schluessel)} onBlur={() => setGezeigt(null)}
                    className="relative flex-1 h-full flex items-end justify-center outline-none group" aria-label={`${p.label}: ${chf(p.summe)}, ${p.anzahl} Rechnungen`} aria-pressed={an}>
                    <span className="block w-full max-w-[24px] rounded-t-[4px] transition-colors" style={{ height: `${Math.max(h, p.summe > 0 ? 1 : 0)}%`, background: an || zeig ? '#3F6B62' : '#4F8278', boxShadow: an ? '0 0 0 2px #FCFBFA, 0 0 0 3.5px #3F6B62' : undefined }} />
                    {p.summe === 0 && <span className="absolute bottom-0 block w-full max-w-[24px] border-t border-edge-ctl" />}
                    {/* Hinweis beim Zeigen: Wert zuerst, dann die Periode */}
                    {zeig && (
                      <span className="absolute bottom-full mb-1.5 left-1/2 -translate-x-1/2 z-10 whitespace-nowrap rounded-lg bg-dusk-deep text-white px-2.5 py-1.5 text-[11px] shadow-lg pointer-events-none">
                        <span className="block font-bold tnum text-[12px]">{chf(p.summe)}</span>
                        <span className="block text-white/80">{p.label}{p.anzahl > 0 ? ` · ${p.anzahl} ${p.anzahl === 1 ? 'Rechnung' : 'Rechnungen'}` : ' · keine Zahlung'}</span>
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
          {/* x Achse */}
          <div className="ml-12 flex gap-[2px] mt-1.5">
            {perioden.map((p, i) => (
              <div key={p.schluessel} className={`flex-1 text-center text-[10px] tnum truncate ${istAktuell(p) ? 'text-ink font-semibold' : 'text-ink-4'}`}>{i % schrittLabel === 0 || perioden.length - 1 === i ? p.labelKurz : ''}</div>
            ))}
          </div>
          {hinweis == null && gewaehlt == null && <p className="mt-2 text-[10.5px] text-ink-5">Zeigen auf eine Säule nennt Summe und Anzahl, Klicken öffnet die Rechnungen der Periode. Die laufende Periode ist in der Achse hervorgehoben.</p>}
          {/* Rechnungen der gewählten Periode */}
          {gewaehlt && (
            <div className="mt-3 rounded-ctl border border-edge-soft bg-surface">
              <div className="px-4 py-2 flex flex-wrap items-center justify-between gap-2 border-b border-edge-soft">
                <p className="text-[12.5px] font-semibold text-ink">{gewaehlt.label} <span className="font-normal text-ink-3">· {gewaehlt.anzahl} {gewaehlt.anzahl === 1 ? 'Rechnung' : 'Rechnungen'} · {chf(gewaehlt.summe)}</span></p>
                <button onClick={() => setAktiv(null)} className="text-[11px] text-ink-4 hover:text-ink-2">Schliessen</button>
              </div>
              {gewaehlt.rechnungen.length === 0 ? <p className="px-4 py-3 text-[12px] text-ink-4">Keine Zahlung in dieser Periode.</p> : (
                <ul className="divide-y divide-edge-row">
                  {gewaehlt.rechnungen.map(r => (
                    <li key={r.id} className="px-4 py-1.5 flex flex-wrap items-center gap-x-3 text-[12px] tnum">
                      <span className="text-ink-3 w-20">{fmtDatum(r.bezahlt_am!)}</span>
                      <a href={`/api/admin/rechnungen/${r.id}`} target="_blank" rel="noopener noreferrer" className="font-semibold text-ink hover:underline flex-1 min-w-[160px]">{r.bezeichnung}</a>
                      <span className="font-semibold text-ink">{chf(r.betrag)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  )
}

function Kachel({ label, wert, sub, klein }: { label: string; wert: string; sub: string; klein?: boolean }) {
  return (
    <div className="rounded-xl bg-white border border-edge-soft p-3">
      <p className="text-[10px] font-semibold uppercase tracking-wider text-ink-4">{label}</p>
      <p className={`${klein ? 'text-[13px]' : 'text-[18px]'} font-bold text-ink tnum leading-tight mt-0.5`}>{wert}</p>
      <p className="text-[10.5px] text-ink-4 mt-0.5">{sub}</p>
    </div>
  )
}
