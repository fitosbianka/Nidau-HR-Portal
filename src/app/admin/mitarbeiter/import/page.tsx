import Link from 'next/link'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import MitarbeiterImportClient from './MitarbeiterImportClient'

export const dynamic = 'force-dynamic'

// Mitarbeiter Import beim Aufbau des Portals (Bianka, 16.12.2026): eine ZIP
// Datei mit mitarbeitende.json und einem Ordner pro Person mit Dokumenten.
// Nur Admins (Layout), im Vorlage Login nur ein Hinweis.

export default async function MitarbeiterImportPage() {
  const vorlage = await istVorlageAnfrage()
  return (
    <div className="space-y-6">
      <div>
        <Link href="/admin/mitarbeiter" className="inline-flex items-center gap-1.5 text-sm text-ink-4 hover:text-accent-600 transition-colors font-medium">
          <svg className="w-4 h-4" fill="none" viewBox="0 0 24 24" stroke="currentColor" strokeWidth={2}><path strokeLinecap="round" strokeLinejoin="round" d="M15 19l-7-7 7-7" /></svg>
          Mitarbeiter
        </Link>
        <h1 className="page-title mt-2">Mitarbeitende importieren</h1>
        <p className="page-subtitle">Mehrere Personen auf einmal aus einer Import Datei anlegen, mit ihren Dokumenten in der Personalakte</p>
      </div>
      <MitarbeiterImportClient vorlage={vorlage} />
    </div>
  )
}
