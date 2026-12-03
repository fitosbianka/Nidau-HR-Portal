'use client'

// Dialog «Kandidat erfassen» und «Kandidat bearbeiten» (Mitarbeiter Pool).

import { useState, useTransition } from 'react'
import { kandidatSpeichern } from '@/actions/onboarding'
import { KANDIDAT_STATUS, STATUS_LABEL, POSITION_WEITERE, type Kandidat, type KandidatEingabe } from '@/lib/onboarding'

type Props = {
  kandidat: Kandidat | null
  positionen: readonly string[]
  onClose: () => void
  onSaved: () => void
}

function leer(positionen: readonly string[]): KandidatEingabe {
  return { vorname: '', nachname: '', geburtsdatum: '', position: positionen[0] ?? '', erfahrung: '', email: '', telefon: '', adresse: '', besprechung_datum: '', besprechung_zeit: '', kommentar: '', status: 'kontaktiert' }
}

function ausKandidat(k: Kandidat): KandidatEingabe {
  return {
    vorname: k.vorname, nachname: k.nachname, geburtsdatum: k.geburtsdatum ?? '', position: k.position, erfahrung: k.erfahrung ?? '',
    email: k.email ?? '', telefon: k.telefon ?? '', adresse: k.adresse ?? '', besprechung_datum: k.besprechung_datum ?? '',
    besprechung_zeit: k.besprechung_zeit ?? '', kommentar: k.kommentar ?? '', status: k.status,
  }
}

export default function KandidatDialog({ kandidat, positionen, onClose, onSaved }: Props) {
  const [e, setE] = useState<KandidatEingabe>(kandidat ? ausKandidat(kandidat) : leer(positionen))
  const [error, setError] = useState<string | null>(null)
  const [isPending, startTransition] = useTransition()
  const set = <K extends keyof KandidatEingabe>(k: K, v: KandidatEingabe[K]) => setE(prev => ({ ...prev, [k]: v }))
  const angelegt = !!kandidat?.mitarbeiter_id

  function speichern(ev: React.FormEvent) {
    ev.preventDefault()
    setError(null)
    startTransition(async () => {
      const r = await kandidatSpeichern(e, kandidat?.id ?? null)
      if ('error' in r) { setError(r.error); return }
      onSaved()
    })
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4">
      <div className="absolute inset-0 bg-black/40" onClick={onClose} />
      <div className="relative bg-white rounded-xl shadow-xl w-full max-w-2xl p-6 z-10 max-h-[92vh] overflow-y-auto">
        <div className="flex items-center justify-between mb-4">
          <h2 className="text-lg font-semibold text-ink">{kandidat ? 'Kandidat bearbeiten' : 'Kandidat erfassen'}</h2>
          <button onClick={onClose} className="text-ink-4 hover:text-ink-2" aria-label="Schliessen">
            <svg className="w-5 h-5" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M6 18L18 6M6 6l12 12" /></svg>
          </button>
        </div>

        <form onSubmit={speichern} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Vorname <span className="text-red-500">*</span></label>
              <input value={e.vorname} onChange={ev => set('vorname', ev.target.value)} className="input-field" required autoFocus />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Nachname <span className="text-red-500">*</span></label>
              <input value={e.nachname} onChange={ev => set('nachname', ev.target.value)} className="input-field" required />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Geburtsdatum</label>
              <input type="date" value={e.geburtsdatum} onChange={ev => set('geburtsdatum', ev.target.value)} className="input-field" />
              <p className="text-[11px] text-ink-4 mt-1">Daraus rechnet der Pool das Alter.</p>
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Position <span className="text-red-500">*</span></label>
              <select value={e.position} onChange={ev => set('position', ev.target.value)} className="select-field" required>
                {positionen.map(p => <option key={p} value={p}>{p}</option>)}
                <option value={POSITION_WEITERE}>{POSITION_WEITERE}</option>
              </select>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-2 mb-1">Erfahrung</label>
            <textarea value={e.erfahrung} onChange={ev => set('erfahrung', ev.target.value)} className="input-field resize-none" rows={2} placeholder="Ausbildung, bisherige Stellen, Jahre" maxLength={1000} />
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">E-Mail</label>
              <input type="email" value={e.email} onChange={ev => set('email', ev.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Telefon</label>
              <input type="tel" value={e.telefon} onChange={ev => set('telefon', ev.target.value)} className="input-field" />
            </div>
            <div className="sm:col-span-2">
              <label className="block text-xs font-medium text-ink-2 mb-1">Adresse</label>
              <input value={e.adresse} onChange={ev => set('adresse', ev.target.value)} className="input-field" placeholder="Hauptstrasse 1, 2560 Nidau" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Besprechung, Datum</label>
              <input type="date" value={e.besprechung_datum} onChange={ev => set('besprechung_datum', ev.target.value)} className="input-field" />
            </div>
            <div>
              <label className="block text-xs font-medium text-ink-2 mb-1">Besprechung, Zeit</label>
              <input type="time" value={e.besprechung_zeit} onChange={ev => set('besprechung_zeit', ev.target.value)} className="input-field" />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-2 mb-1">Kommentar</label>
            <textarea value={e.kommentar} onChange={ev => set('kommentar', ev.target.value)} className="input-field resize-none" rows={3} placeholder="Eindruck, offene Fragen, nächste Schritte" maxLength={3000} />
          </div>

          <div>
            <label className="block text-xs font-medium text-ink-2 mb-1">Status</label>
            <select value={e.status} onChange={ev => set('status', ev.target.value as KandidatEingabe['status'])} className="select-field" disabled={angelegt}>
              {KANDIDAT_STATUS.map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
            </select>
            {angelegt && <p className="text-[11px] text-ink-4 mt-1">Die Person ist als Mitarbeiterin angelegt; der Status bleibt «Zusage».</p>}
          </div>

          {error && <p className="text-xs px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">{error}</p>}

          <div className="flex gap-2 pt-1">
            <button type="button" onClick={onClose} className="btn-secondary flex-1 sm:flex-none sm:px-5">Abbrechen</button>
            <button type="submit" disabled={isPending} className="btn-primary flex-1 sm:flex-none sm:px-5">{isPending ? 'Speichern …' : 'Speichern'}</button>
          </div>
        </form>
      </div>
    </div>
  )
}
