'use client'

// Rechnung hochladen: beliebige Datei (gescannte Rechnung), Bezeichnung,
// Betrag, Rechnungsdatum, Notiz, optional schon bezahlt mit Datum. Die Datei
// geht normal direkt vom Browser in den privaten Speicher (signierte
// Adresse, grosse Scans möglich); im Vorlage Modus über die Server Action.

import { useRef, useState, useTransition } from 'react'
import { useRouter } from 'next/navigation'
import { createClient } from '@/lib/supabase/client'
import { rechnungUploadVorbereiten, rechnungErfassen, rechnungDirektHochladen } from '@/actions/rechnungen'
import { RECHNUNG_BUCKET, RECHNUNG_MAX_BYTES, RECHNUNG_MAX_MB, RECHNUNG_SIZE_ERROR, betragLesen, chf } from '@/lib/rechnungen'

export default function RechnungUpload({ heute }: { heute: string }) {
  const router = useRouter()
  const [isPending, startTransition] = useTransition()
  const [msg, setMsg] = useState<{ type: 'ok' | 'err'; text: string } | null>(null)
  const [dateiName, setDateiName] = useState<string | null>(null)
  const [betrag, setBetrag] = useState('')
  const [bezahlt, setBezahlt] = useState(false)
  const formRef = useRef<HTMLFormElement>(null)
  const betragZahl = betragLesen(betrag)

  function absenden(formData: FormData) {
    setMsg(null)
    startTransition(async () => {
      const datei = formData.get('datei')
      if (!(datei instanceof File) || datei.size === 0) { setMsg({ type: 'err', text: 'Bitte eine Datei wählen.' }); return }
      if (datei.size > RECHNUNG_MAX_BYTES) { setMsg({ type: 'err', text: RECHNUNG_SIZE_ERROR }); return }
      const angaben = {
        bezeichnung: String(formData.get('bezeichnung') ?? ''), betrag: String(formData.get('betrag') ?? ''),
        rechnungsdatum: String(formData.get('rechnungsdatum') ?? ''), notiz: String(formData.get('notiz') ?? ''),
        bezahltAm: bezahlt ? String(formData.get('bezahltAm') ?? '') : '',
      }
      if (!angaben.bezeichnung.trim()) { setMsg({ type: 'err', text: 'Bitte eine Bezeichnung eingeben (Lieferant oder Zweck).' }); return }
      if (betragLesen(angaben.betrag) == null) { setMsg({ type: 'err', text: 'Bitte den Betrag als Zahl eingeben, zum Beispiel 1\'234.50.' }); return }
      try {
        const v = await rechnungUploadVorbereiten(datei.name, datei.size)
        if ('error' in v && v.error) { setMsg({ type: 'err', text: v.error }); return }
        let r: { error?: string } | { success: true }
        if ('art' in v && v.art === 'signiert') {
          const supabase = createClient()
          const { error: upErr } = await supabase.storage.from(RECHNUNG_BUCKET).uploadToSignedUrl(v.pfad, v.token, datei, { contentType: datei.type || 'application/octet-stream' })
          if (upErr) { setMsg({ type: 'err', text: `Upload fehlgeschlagen: ${upErr.message}` }); return }
          r = await rechnungErfassen({ pfad: v.pfad, dateiName: datei.name, dateiTyp: datei.type, groesse: datei.size, angaben })
        } else {
          const fd = new FormData()
          fd.set('datei', datei)
          for (const [k, val] of Object.entries(angaben)) fd.set(k, val)
          r = await rechnungDirektHochladen(fd)
        }
        if ('error' in r && r.error) { setMsg({ type: 'err', text: r.error }); return }
        setMsg({ type: 'ok', text: bezahlt ? 'Rechnung hochgeladen und im Monatsordner abgelegt.' : 'Rechnung hochgeladen, sie steht bei den offenen Rechnungen.' })
        formRef.current?.reset(); setDateiName(null); setBetrag(''); setBezahlt(false)
        router.refresh()
      } catch (e) {
        setMsg({ type: 'err', text: e instanceof Error ? e.message : 'Unbekannter Fehler beim Hochladen.' })
      }
    })
  }

  return (
    <form ref={formRef} action={absenden} className="space-y-4">
      <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
        <div className="md:col-span-2">
          <label className="field-label">Datei (gescannte Rechnung, alle Dateitypen, bis {RECHNUNG_MAX_MB} MB) <span className="text-blush-ink">*</span></label>
          <label className={`flex items-center gap-3 rounded-ctl border border-dashed px-4 py-3 cursor-pointer transition-colors ${dateiName ? 'border-mint-ink/40 bg-mint-head' : 'border-edge-ctl bg-surface hover:bg-edge-row'}`}>
            <input type="file" name="datei" required className="sr-only" onChange={e => { setDateiName(e.target.files?.[0]?.name ?? null); setMsg(null) }} />
            <svg className="w-5 h-5 text-ink-4 flex-shrink-0" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={1.7}><path strokeLinecap="round" strokeLinejoin="round" d="M12 16V4m0 0l-4 4m4-4l4 4M4 16v2a2 2 0 002 2h12a2 2 0 002-2v-2" /></svg>
            <span className="text-[13px] text-ink-2 truncate">{dateiName ?? 'Datei wählen oder hierher ziehen (PDF, Foto, Scan, Word, Excel …)'}</span>
          </label>
        </div>
        <div>
          <label className="field-label">Lieferant oder Zweck <span className="text-blush-ink">*</span></label>
          <input name="bezeichnung" required maxLength={160} placeholder="z. B. Dental Depot, Miete November" className="input-field" />
        </div>
        <div>
          <label className="field-label">Betrag CHF <span className="text-blush-ink">*</span></label>
          <input name="betrag" required inputMode="decimal" value={betrag} onChange={e => setBetrag(e.target.value)} placeholder="z. B. 1'234.50" className="input-field tnum" />
          {betrag.trim() !== '' && <p className={`mt-1 text-[11px] ${betragZahl == null ? 'text-blush-ink' : 'text-ink-4'}`}>{betragZahl == null ? 'Bitte als Zahl eingeben, zum Beispiel 1\'234.50' : chf(betragZahl)}</p>}
        </div>
        <div>
          <label className="field-label">Rechnungsdatum</label>
          <input type="date" name="rechnungsdatum" max={heute} className="input-field" />
        </div>
        <div>
          <label className="field-label">Notiz</label>
          <input name="notiz" maxLength={500} placeholder="optional, z. B. Rechnungsnummer" className="input-field" />
        </div>
        <div className="md:col-span-2 flex flex-wrap items-center gap-3 rounded-ctl bg-surface border border-edge-soft px-4 py-3">
          <label className="flex items-center gap-2 text-[13px] text-ink-2">
            <input type="checkbox" checked={bezahlt} onChange={e => setBezahlt(e.target.checked)} />
            Schon bezahlt
          </label>
          {bezahlt && (
            <label className="flex items-center gap-2 text-[13px] text-ink-2">
              am <input type="date" name="bezahltAm" defaultValue={heute} max={heute} required className="input-field !w-44" />
            </label>
          )}
          <span className="text-[11.5px] text-ink-4">Ohne Haken landet die Rechnung bei den offenen Rechnungen und wird später abgehakt.</span>
        </div>
      </div>
      {msg && <p className={`text-xs px-3 py-2 rounded-ctl inline-block ${msg.type === 'ok' ? 'bg-mint-bg text-mint-ink' : 'bg-blush-bg text-blush-ink'}`}>{msg.type === 'ok' ? '✓ ' : '⚠ '}{msg.text}</p>}
      <div>
        <button type="submit" disabled={isPending} className="btn-primary disabled:opacity-50">{isPending ? 'Wird hochgeladen…' : 'Rechnung hochladen'}</button>
      </div>
    </form>
  )
}
