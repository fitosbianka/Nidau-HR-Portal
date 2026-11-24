'use client'

// Eine Rechnung in der Liste: Datei öffnen, Angaben, abhaken mit
// Zahlungsdatum (offene) oder zurück zu offen und Zahlungsdatum ändern
// (bezahlte), Angaben ändern, löschen.

import { useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { rechnungBezahlt, rechnungOffen, rechnungAendern, rechnungLoeschen } from '@/actions/rechnungen'
import { chf, fmtDatum, dateiTypLabel, betragLesen, type Rechnung } from '@/lib/rechnungen'

const groesse = (b: number | null) => (b == null ? '' : b < 1024 * 1024 ? `${Math.max(1, Math.round(b / 1024))} KB` : `${(b / 1024 / 1024).toFixed(1).replace('.', ',')} MB`)

export default function RechnungZeile({ r, heute, onFehler }: { r: Rechnung; heute: string; onFehler: (text: string | null) => void }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [datum, setDatum] = useState(r.bezahlt_am ?? heute)
  const [bearbeiten, setBearbeiten] = useState(false)
  const [form, setForm] = useState({ bezeichnung: r.bezeichnung, betrag: String(r.betrag.toFixed(2)), rechnungsdatum: r.rechnungsdatum ?? '', notiz: r.notiz ?? '' })

  const lauf = (fn: () => Promise<{ error?: string } | { success: true }>) => {
    onFehler(null)
    startTransition(async () => {
      const x = await fn()
      if ('error' in x && x.error) { onFehler(x.error); return }
      setBearbeiten(false)
      router.refresh()
    })
  }
  const loeschen = () => {
    if (!confirm(`«${r.bezeichnung}» (${chf(r.betrag)}) samt Datei löschen?`)) return
    lauf(() => rechnungLoeschen(r.id))
  }

  return (
    <li className={`px-5 py-2.5 ${isPending ? 'opacity-60' : ''}`}>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1.5">
        {r.bezahlt_am && <span className="text-[12px] font-semibold text-ink tnum w-[72px]">{fmtDatum(r.bezahlt_am)}</span>}
        <a href={`/api/admin/rechnungen/${r.id}`} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-lilac-soft text-lilac-ink hover:bg-lilac-bg" title={`${r.datei_name}${r.datei_groesse ? `, ${groesse(r.datei_groesse)}` : ''}, in neuem Tab öffnen`}>
          <svg className="w-3 h-3" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8l-5-5zM14 3v5h5" /></svg>
          {dateiTypLabel(r.datei_typ, r.datei_name)}
        </a>
        <div className="min-w-[180px] flex-1">
          <p className="text-[13px] font-semibold text-ink leading-tight">{r.bezeichnung}</p>
          <p className="text-[11px] text-ink-4 tnum">{r.rechnungsdatum ? `Rechnung vom ${fmtDatum(r.rechnungsdatum)}` : 'ohne Rechnungsdatum'}{r.notiz ? ` · ${r.notiz}` : ''}</p>
        </div>
        <span className="text-[13.5px] font-bold text-ink tnum ml-auto whitespace-nowrap">{chf(r.betrag)}</span>
        <div className="flex flex-wrap items-center justify-end gap-2 w-full xl:w-auto">
          {r.bezahlt_am ? (
            <>
              <label className="flex items-center gap-1 text-[11px] text-ink-4">bezahlt am
                <input type="date" value={datum} max={heute} onChange={e => setDatum(e.target.value)} onBlur={() => { if (datum && datum !== r.bezahlt_am) lauf(() => rechnungBezahlt(r.id, datum)) }} className="input-field !py-0.5 !px-1.5 !text-[11.5px] !w-36" title="Zahlungsdatum ändern" />
              </label>
              <button onClick={() => lauf(() => rechnungOffen(r.id))} disabled={isPending} className="btn-ghost !px-2 !py-1 !text-[11.5px]" title="Zahlung zurücknehmen, die Rechnung ist wieder offen">Zurück zu offen</button>
            </>
          ) : (
            <>
              <label className="flex items-center gap-1 text-[11px] text-ink-4">bezahlt am
                <input type="date" value={datum} max={heute} onChange={e => setDatum(e.target.value)} className="input-field !py-0.5 !px-1.5 !text-[11.5px] !w-36" />
              </label>
              <button onClick={() => lauf(() => rechnungBezahlt(r.id, datum))} disabled={isPending || !datum} className="btn-primary !px-3 !py-1 !text-[11.5px] disabled:opacity-50" title="Als bezahlt abhaken und in den Monatsordner legen">✓ Bezahlt</button>
            </>
          )}
          <a href={`/api/admin/rechnungen/${r.id}?dl=1`} className="btn-ghost !px-2 !py-1 !text-[11.5px]" title="Datei herunterladen">Laden</a>
          <button onClick={() => setBearbeiten(b => !b)} className="btn-ghost !px-2 !py-1 !text-[11.5px]" title="Bezeichnung, Betrag, Rechnungsdatum und Notiz ändern">✎</button>
          <button onClick={loeschen} disabled={isPending} className="text-[11.5px] text-ink-4 hover:text-blush-ink px-1" title="Rechnung samt Datei löschen">Löschen</button>
        </div>
      </div>
      {bearbeiten && (
        <div className="mt-2 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-2 items-end rounded-ctl bg-surface border border-edge-soft p-3">
          <label className="lg:col-span-2"><span className="field-label">Lieferant oder Zweck</span><input value={form.bezeichnung} onChange={e => setForm({ ...form, bezeichnung: e.target.value })} maxLength={160} className="input-field !py-1 text-[12.5px]" /></label>
          <label><span className="field-label">Betrag CHF</span><input value={form.betrag} inputMode="decimal" onChange={e => setForm({ ...form, betrag: e.target.value })} className={`input-field !py-1 text-[12.5px] tnum ${betragLesen(form.betrag) == null ? 'border-blush-ink' : ''}`} /></label>
          <label><span className="field-label">Rechnungsdatum</span><input type="date" value={form.rechnungsdatum} max={heute} onChange={e => setForm({ ...form, rechnungsdatum: e.target.value })} className="input-field !py-1 text-[12.5px]" /></label>
          <label><span className="field-label">Notiz</span><input value={form.notiz} maxLength={500} onChange={e => setForm({ ...form, notiz: e.target.value })} className="input-field !py-1 text-[12.5px]" /></label>
          <div className="lg:col-span-5 flex gap-2">
            <button onClick={() => lauf(() => rechnungAendern(r.id, form))} disabled={isPending || betragLesen(form.betrag) == null || !form.bezeichnung.trim()} className="btn-primary !px-3 !py-1 !text-[11.5px] disabled:opacity-50">Speichern</button>
            <button onClick={() => setBearbeiten(false)} className="btn-ghost !px-2 !py-1 !text-[11.5px]">Abbrechen</button>
          </div>
        </div>
      )}
    </li>
  )
}
