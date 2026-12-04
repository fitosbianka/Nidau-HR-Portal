'use client'

// Kandidaten Pool: Kandidaten nach Position, mit Alter, Erfahrung,
// Kontakt, Besprechung, Kommentar und Status (direkt änderbar). Zusagen
// stehen unten mit Link in den Onboarding Prozess, der Ordner «Nicht
// geeignet» ist eingeklappt und nur für Admins sichtbar.

import { useState, useTransition } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { kandidatStatusSetzen, kandidatLoeschen } from '@/actions/onboarding'
import {
  KANDIDAT_STATUS, STATUS_LABEL, STATUS_CLS, kandidatenNachPosition, kandidatName, alterText, besprechungText, fmtDatum,
  TABELLE_FEHLT_TEXT, type Kandidat, type KandidatStatus,
} from '@/lib/onboarding'
import KandidatDialog from './KandidatDialog'

type Props = {
  kandidaten: Kandidat[]
  positionen: readonly string[]
  heute: string
  nichtGeeigneteSichtbar: boolean
  tabelleFehlt: boolean
  fehler: string | null
}

export default function PoolClient({ kandidaten, positionen, heute, nichtGeeigneteSichtbar, tabelleFehlt, fehler }: Props) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [dialog, setDialog] = useState<{ offen: boolean; kandidat: Kandidat | null }>({ offen: false, kandidat: null })
  const [filter, setFilter] = useState<string>('Alle')
  const [ordnerOffen, setOrdnerOffen] = useState(false)
  const [offenKommentar, setOffenKommentar] = useState<Set<string>>(new Set())
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)

  const offen = kandidaten.filter(k => k.status === 'kontaktiert' || k.status === 'gespraech')
  const zusagen = kandidaten.filter(k => k.status === 'zusage')
  const abgelehnt = kandidaten.filter(k => k.status === 'nicht_geeignet')
  const gefiltert = filter === 'Alle' ? offen : offen.filter(k => k.position === filter)
  const gruppen = kandidatenNachPosition(gefiltert, positionen)
  const zaehler = (p: string) => offen.filter(k => k.position === p).length

  function statusSetzen(k: Kandidat, status: KandidatStatus) {
    setMsg(null)
    startTransition(async () => {
      const r = await kandidatStatusSetzen(k.id, status)
      if (r.error) { setMsg({ type: 'err', text: r.error }); return }
      if (status === 'zusage') setMsg({ type: 'ok', text: `${kandidatName(k)} ist im Onboarding Prozess. Dort das Personalblatt erzeugen und verschicken.` })
      if (status === 'nicht_geeignet') setMsg({ type: 'ok', text: `${kandidatName(k)} liegt im Ordner «Nicht geeignet».` })
      router.refresh()
    })
  }

  function loeschen(k: Kandidat) {
    if (!confirm(`${kandidatName(k)} endgültig löschen? Die Angaben und ein importiertes Personalblatt gehen verloren.`)) return
    setMsg(null)
    startTransition(async () => {
      const r = await kandidatLoeschen(k.id)
      if (r.error) { setMsg({ type: 'err', text: r.error }); return }
      router.refresh()
    })
  }

  function kommentarUmschalten(id: string) {
    setOffenKommentar(prev => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n })
  }

  const Zeile = ({ k, imOrdner }: { k: Kandidat; imOrdner?: boolean }) => {
    const alter = alterText(k.geburtsdatum, heute)
    const besprechung = besprechungText(k)
    const heuteB = k.besprechung_datum === heute
    const langerKommentar = (k.kommentar ?? '').length > 140
    const kommentarVoll = offenKommentar.has(k.id)
    return (
      <tr className="border-b border-edge-soft last:border-0 align-top">
        <td className="py-2.5 pr-3">
          <p className="font-semibold text-ink">{kandidatName(k)}</p>
          <p className="text-[11.5px] text-ink-4">{alter || (k.geburtsdatum ? '' : 'Alter unbekannt')}{alter && k.geburtsdatum ? ` (${fmtDatum(k.geburtsdatum)})` : ''}</p>
        </td>
        <td className="py-2.5 pr-3 text-ink-2 max-w-[220px]"><p className="whitespace-pre-line break-words">{k.erfahrung || <span className="text-ink-4">–</span>}</p></td>
        <td className="py-2.5 pr-3 text-ink-2">
          {k.email && <p><a href={`mailto:${k.email}`} className="hover:underline break-all">{k.email}</a></p>}
          {k.telefon && <p><a href={`tel:${k.telefon.replace(/\s/g, '')}`} className="hover:underline tnum">{k.telefon}</a></p>}
          {k.adresse && <p className="text-[11.5px] text-ink-4">{k.adresse}</p>}
          {!k.email && !k.telefon && !k.adresse && <span className="text-ink-4">–</span>}
        </td>
        <td className="py-2.5 pr-3 text-ink-2 whitespace-nowrap tnum">
          {besprechung ? <span className={heuteB ? 'font-semibold text-apricot-ink' : ''}>{besprechung}{heuteB ? ' (heute)' : ''}</span> : <span className="text-ink-4">–</span>}
        </td>
        <td className="py-2.5 pr-3 text-ink-2 max-w-[260px]">
          {k.kommentar ? (
            <p className="whitespace-pre-line break-words">
              {langerKommentar && !kommentarVoll ? `${k.kommentar.slice(0, 140)} …` : k.kommentar}
              {langerKommentar && <button type="button" onClick={() => kommentarUmschalten(k.id)} className="ml-1 text-[11px] font-semibold text-ink-4 hover:text-ink-2">{kommentarVoll ? 'weniger' : 'mehr'}</button>}
            </p>
          ) : <span className="text-ink-4">–</span>}
        </td>
        <td className="py-2.5 pr-3">
          <select value={k.status} onChange={ev => statusSetzen(k, ev.target.value as KandidatStatus)} disabled={isPending}
            className={`rounded-full text-[11px] font-semibold px-2.5 py-1 border-0 focus:ring-2 focus:ring-dusk ${STATUS_CLS[k.status]}`}>
            {KANDIDAT_STATUS.filter(s => nichtGeeigneteSichtbar || s !== 'nicht_geeignet' || s === k.status).map(s => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}
          </select>
        </td>
        <td className="py-2.5 whitespace-nowrap">
          <div className="flex items-center gap-1">
            <button type="button" onClick={() => setDialog({ offen: true, kandidat: k })} className="btn-ghost text-xs py-1 px-2">Bearbeiten</button>
            {imOrdner && <button type="button" onClick={() => loeschen(k)} disabled={isPending} className="btn-ghost text-xs py-1 px-2 text-blush-ink">Löschen</button>}
          </div>
        </td>
      </tr>
    )
  }

  const Kopf = () => (
    <thead>
      <tr className="text-[10px] font-semibold uppercase tracking-[.1em] text-ink-4 border-b-[1.5px] border-edge-ctl">
        <th className="text-left py-1.5 pr-3">Name, Alter</th>
        <th className="text-left py-1.5 pr-3">Erfahrung</th>
        <th className="text-left py-1.5 pr-3">Kontakt</th>
        <th className="text-left py-1.5 pr-3">Besprechung</th>
        <th className="text-left py-1.5 pr-3">Kommentar</th>
        <th className="text-left py-1.5 pr-3">Status</th>
        <th className="py-1.5" />
      </tr>
    </thead>
  )

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <p className="eyebrow mb-1"><Link href="/admin/onboarding" className="hover:underline">Onboarding</Link></p>
          <h1 className="page-title">Kandidaten Pool</h1>
          <p className="mt-1.5 text-[12.5px] text-ink-3 max-w-2xl">Alle Bewerbungen nach Position, solange die Personen noch keine Mitarbeitenden sind. Der Status ist direkt in der Zeile änderbar; «Zusage» startet den Onboarding Prozess, «Nicht geeignet» legt die Person in den Ordner unten.</p>
        </div>
        <button onClick={() => setDialog({ offen: true, kandidat: null })} className="btn-primary flex items-center gap-2" disabled={tabelleFehlt}>
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth={2} d="M12 4v16m8-8H4" /></svg>
          Kandidat erfassen
        </button>
      </div>

      {tabelleFehlt && <p className="text-[12.5px] px-3 py-2 rounded-ctl bg-apricot-bg text-apricot-ink">{TABELLE_FEHLT_TEXT}</p>}
      {fehler && <p className="text-[12.5px] px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">Kandidaten konnten nicht geladen werden: {fehler}</p>}
      {msg && <p className={`text-xs px-3 py-2 rounded-ctl ${msg.type === 'ok' ? 'bg-mint-bg text-mint-ink' : 'bg-blush-bg text-blush-ink'}`}>{msg.text}</p>}

      <div className="flex flex-wrap gap-1.5">
        {['Alle', ...positionen].map(p => {
          const n = p === 'Alle' ? offen.length : zaehler(p)
          return (
            <button key={p} type="button" onClick={() => setFilter(p)}
              className={`px-3 py-1 rounded-full text-xs font-semibold border transition-colors ${filter === p ? 'bg-dusk text-white border-dusk' : 'bg-white text-ink-3 border-edge-ctl hover:bg-edge-row'}`}>
              {p} <span className="tnum opacity-70">{n}</span>
            </button>
          )
        })}
      </div>

      {gruppen.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="text-sm text-ink-3">{offen.length === 0 ? 'Noch keine offenen Kandidaten. Mit «Kandidat erfassen» beginnt der Pool.' : 'Keine Kandidaten für diese Position.'}</p>
        </div>
      ) : gruppen.map(g => (
        <div key={g.position} className="card p-5">
          <p className="text-sm font-semibold text-ink mb-3">{g.position} <span className="font-normal text-ink-4 tnum">· {g.kandidaten.length}</span></p>
          <div className="overflow-x-auto">
            <table className="w-full text-[12.5px]">
              <Kopf />
              <tbody>{g.kandidaten.map(k => <Zeile key={k.id} k={k} />)}</tbody>
            </table>
          </div>
        </div>
      ))}

      {zusagen.length > 0 && (
        <div className="card p-5">
          <div className="flex items-center justify-between gap-3 mb-3">
            <p className="text-sm font-semibold text-ink">Zusage, im Onboarding <span className="font-normal text-ink-4 tnum">· {zusagen.length}</span></p>
            <Link href="/admin/onboarding/prozess" className="text-xs font-semibold text-ink-4 hover:text-ink-2 hover:underline underline-offset-2">Onboarding Prozess →</Link>
          </div>
          <ul className="divide-y divide-edge-soft text-[12.5px]">
            {zusagen.map(k => (
              <li key={k.id} className="py-2 flex items-center justify-between gap-3">
                <div>
                  <span className="font-semibold text-ink">{kandidatName(k)}</span> <span className="text-ink-4">· {k.position}</span>
                  <span className="ml-2 text-ink-3">{k.mitarbeiter_id ? 'als Mitarbeiterin angelegt' : k.personalblatt ? 'Personalblatt importiert' : k.personalblatt_erzeugt_am ? 'Personalblatt verschickt' : 'Personalblatt noch nicht erzeugt'}</span>
                </div>
                <div className="flex items-center gap-1">
                  {k.mitarbeiter_id && <Link href={`/admin/employees/${k.mitarbeiter_id}`} className="btn-ghost text-xs py-1 px-2">Personalakte</Link>}
                  <button type="button" onClick={() => setDialog({ offen: true, kandidat: k })} className="btn-ghost text-xs py-1 px-2">Bearbeiten</button>
                </div>
              </li>
            ))}
          </ul>
        </div>
      )}

      {nichtGeeigneteSichtbar && (
        <div id="nicht-geeignet" className="card p-5">
          <button type="button" onClick={() => setOrdnerOffen(o => !o)} className="w-full flex items-center justify-between gap-3 text-left">
            <p className="text-sm font-semibold text-ink flex items-center gap-2">
              <svg className="w-4 h-4 text-ink-4" fill="currentColor" viewBox="0 0 24 24"><path d="M19.5 21a3 3 0 003-3v-4.5a3 3 0 00-3-3h-15a3 3 0 00-3 3V18a3 3 0 003 3h15zM1.5 10.146V6a3 3 0 013-3h5.379a2.25 2.25 0 011.59.659l2.122 2.121c.14.141.331.22.53.22H19.5a3 3 0 013 3v1.146A4.483 4.483 0 0019.5 9h-15a4.483 4.483 0 00-3 1.146z" /></svg>
              Ordner «Nicht geeignet» <span className="font-normal text-ink-4 tnum">· {abgelehnt.length}</span>
              <span className="text-[10.5px] font-semibold px-2 py-0.5 rounded-full bg-edge-row text-ink-3">nur Admins</span>
            </p>
            <span className="text-xs font-semibold text-ink-4">{ordnerOffen ? 'Einklappen' : 'Aufklappen'}</span>
          </button>
          {ordnerOffen && (
            abgelehnt.length === 0 ? <p className="mt-3 text-xs text-ink-4">Der Ordner ist leer.</p> : (
              <div className="overflow-x-auto mt-3">
                <table className="w-full text-[12.5px]">
                  <Kopf />
                  <tbody>{[...abgelehnt].sort((a, b) => kandidatName(a).localeCompare(kandidatName(b), 'de-CH')).map(k => <Zeile key={k.id} k={k} imOrdner />)}</tbody>
                </table>
                <p className="mt-2 text-[11px] text-ink-4">Zurück in den Pool: den Status in der Zeile auf «Kontaktiert» oder «Vorstellungsgespräch vereinbart» setzen.</p>
              </div>
            )
          )}
        </div>
      )}

      {dialog.offen && (
        <KandidatDialog
          kandidat={dialog.kandidat}
          positionen={positionen}
          onClose={() => setDialog({ offen: false, kandidat: null })}
          onSaved={() => { setDialog({ offen: false, kandidat: null }); startTransition(() => router.refresh()) }}
        />
      )}
    </div>
  )
}
