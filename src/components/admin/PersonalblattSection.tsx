// Abschnitt «Personalblatt» in der Personalakte: die Angaben aus dem im
// Onboarding importierten Personalblatt (alle Felder, auch die, die kein
// eigenes Profilfeld haben: Nationalität, Heimatort, Aufenthaltsbewilligung,
// IBAN und Bank, Datum Hochzeit / Scheidung, Kinderzulagen). Das PDF liegt
// als Dokument in der Akte.

import { PERSONALBLATT_FELDER, type Personalblatt } from '@/lib/onboarding'
import { formatDateTime } from '@/lib/utils'

export default function PersonalblattSection({ kandidatId, daten, importiertAm, position }: { kandidatId: string; daten: Personalblatt; importiertAm: string | null; position: string }) {
  return (
    <div className="card p-6">
      <div className="flex items-center justify-between mb-5 gap-3 flex-wrap">
        <h2 className="text-sm font-semibold text-ink-2">Personalblatt (Onboarding)</h2>
        <div className="flex items-center gap-3">
          <p className="text-[11px] text-ink-4">Beworben als {position}{importiertAm ? ` · importiert am ${formatDateTime(importiertAm)}` : ''}</p>
          <a href={`/api/admin/onboarding/personalblatt?kandidat=${encodeURIComponent(kandidatId)}&ausgefuellt=1`} target="_blank" rel="noopener" className="btn-secondary text-xs py-1.5 px-3">PDF ansehen</a>
        </div>
      </div>
      <div className="grid grid-cols-2 sm:grid-cols-3 gap-x-6 gap-y-4">
        {PERSONALBLATT_FELDER.map(f => (
          <div key={f.key}>
            <p className="text-[10px] font-semibold text-ink-4 uppercase tracking-widest">{f.label}</p>
            <p className="text-sm text-ink mt-1 break-words">{daten[f.key].trim() || '—'}</p>
          </div>
        ))}
      </div>
      <p className="mt-4 text-[11px] text-ink-4">Geburtsdatum, Adresse, Telefon, AHV Nummer, Zivilstand und Anzahl Kinder wurden beim Anlegen in die Abschnitte oben übernommen und werden dort gepflegt; dieser Abschnitt zeigt den Stand des Personalblatts.</p>
    </div>
  )
}
