import Link from 'next/link'
import { redirect } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { ladeKandidaten } from '@/lib/onboarding-data'
import {
  hatOnboardingZugang, darfNichtGeeigneteSehen, statusZaehlung, kommendeBesprechungen, kandidatName, alterText,
  besprechungText, STATUS_LABEL, STATUS_CLS, TABELLE_FEHLT_TEXT, fmtDatum,
} from '@/lib/onboarding'
import { zurichHeute } from '@/lib/zeitzone'
import { modulAktiv } from '@/config/module'

export const dynamic = 'force-dynamic'

// Onboarding, Startseite (Admins): Stand des Recruitings mit den zwei
// Unterseiten «Mitarbeiter Pool» (Kandidaten nach Position und Status) und
// «Onboarding Prozess» (Zusagen: Personalblatt erzeugen, Import, Anlegen).

function Zahl({ label, wert, href, cls }: { label: string; wert: number; href: string; cls: string }) {
  return (
    <Link href={href} className="card p-4 hover:border-ink-4 transition-colors">
      <p className="text-[10px] font-semibold uppercase tracking-[.14em] text-ink-4">{label}</p>
      <p className="text-[26px] font-bold text-ink mt-0.5 leading-none tnum">{wert}</p>
      <span className={`inline-block mt-2 px-2 py-0.5 rounded-full text-[10.5px] font-semibold ${cls}`}>{label}</span>
    </Link>
  )
}

export default async function OnboardingPage() {
  if (!modulAktiv('onboarding')) redirect('/admin')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const role = (profile as { role: string } | null)?.role
  if (!hatOnboardingZugang(role)) redirect('/employee')

  const admin = await createAdminClient()
  const stand = await ladeKandidaten(admin)
  const heute = zurichHeute()
  const z = statusZaehlung(stand.kandidaten)
  const besprechungen = kommendeBesprechungen(stand.kandidaten, heute).slice(0, 8)
  const imOnboarding = stand.kandidaten.filter(k => k.status === 'zusage')

  return (
    <div className="space-y-5">
      <div>
        <h1 className="page-title">Onboarding</h1>
        <p className="mt-1.5 text-[12.5px] text-ink-3 max-w-2xl">
          Recruiting an einer Stelle: Kandidatinnen und Kandidaten im Mitarbeiter Pool nach Position, Status und Besprechung.
          Nach der Zusage läuft der Onboarding Prozess mit dem Personalblatt der Praxis, aus dem das Portal die Personalakte anlegt.
        </p>
      </div>

      {stand.tabelleFehlt && <p className="text-[12.5px] px-3 py-2 rounded-ctl bg-apricot-bg text-apricot-ink">{TABELLE_FEHLT_TEXT}</p>}
      {stand.fehler && <p className="text-[12.5px] px-3 py-2 rounded-ctl bg-blush-bg text-blush-ink">Kandidaten konnten nicht geladen werden: {stand.fehler}</p>}

      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
        <Zahl label={STATUS_LABEL.kontaktiert} wert={z.kontaktiert} href="/admin/onboarding/pool" cls={STATUS_CLS.kontaktiert} />
        <Zahl label={STATUS_LABEL.gespraech} wert={z.gespraech} href="/admin/onboarding/pool" cls={STATUS_CLS.gespraech} />
        <Zahl label={STATUS_LABEL.zusage} wert={z.zusage} href="/admin/onboarding/prozess" cls={STATUS_CLS.zusage} />
        {darfNichtGeeigneteSehen(role) && <Zahl label={STATUS_LABEL.nicht_geeignet} wert={z.nicht_geeignet} href="/admin/onboarding/pool#nicht-geeignet" cls={STATUS_CLS.nicht_geeignet} />}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-edge-soft flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink-2">Nächste Besprechungen</h2>
            <Link href="/admin/onboarding/pool" className="text-xs font-semibold text-ink-4 hover:text-ink-2 hover:underline underline-offset-2">Mitarbeiter Pool →</Link>
          </div>
          {besprechungen.length === 0 ? (
            <p className="px-5 py-4 text-xs text-ink-4">Keine Besprechung geplant. Datum und Zeit stehen beim Kandidaten im Pool.</p>
          ) : (
            <ul className="divide-y divide-edge-soft">
              {besprechungen.map(k => (
                <li key={k.id} className="px-5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                  <div className="min-w-0">
                    <p className="font-semibold text-ink truncate">{kandidatName(k)} <span className="font-normal text-ink-4">· {k.position}{alterText(k.geburtsdatum, heute) ? `, ${alterText(k.geburtsdatum, heute)}` : ''}</span></p>
                    <p className="text-ink-3 tnum">{besprechungText(k)}{k.besprechung_datum === heute ? ' (heute)' : ''}</p>
                  </div>
                  <span className={`px-2 py-0.5 rounded-full text-[10.5px] font-semibold whitespace-nowrap ${STATUS_CLS[k.status]}`}>{STATUS_LABEL[k.status]}</span>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="card overflow-hidden">
          <div className="px-5 py-3.5 border-b border-edge-soft flex items-center justify-between gap-3">
            <h2 className="text-sm font-semibold text-ink-2">Im Onboarding</h2>
            <Link href="/admin/onboarding/prozess" className="text-xs font-semibold text-ink-4 hover:text-ink-2 hover:underline underline-offset-2">Onboarding Prozess →</Link>
          </div>
          {imOnboarding.length === 0 ? (
            <p className="px-5 py-4 text-xs text-ink-4">Niemand im Onboarding. Mit dem Status «Zusage» im Pool beginnt der Prozess.</p>
          ) : (
            <ul className="divide-y divide-edge-soft">
              {imOnboarding.map(k => {
                const schritt = k.mitarbeiter_id ? 'Mitarbeiterin angelegt' : k.personalblatt ? 'Personalblatt importiert, anlegen' : k.personalblatt_erzeugt_am ? 'Personalblatt verschickt, Rücklauf offen' : 'Personalblatt erzeugen'
                return (
                  <li key={k.id} className="px-5 py-2.5 flex items-center justify-between gap-3 text-[12.5px]">
                    <div className="min-w-0">
                      <p className="font-semibold text-ink truncate">{kandidatName(k)} <span className="font-normal text-ink-4">· {k.position}</span></p>
                      <p className="text-ink-3">{schritt}{k.personalblatt_am ? ` (${fmtDatum(k.personalblatt_am.slice(0, 10))})` : ''}</p>
                    </div>
                    {k.mitarbeiter_id
                      ? <Link href={`/admin/employees/${k.mitarbeiter_id}`} className="text-xs font-semibold text-mint-ink hover:underline whitespace-nowrap">Personalakte →</Link>
                      : <Link href="/admin/onboarding/prozess" className="text-xs font-semibold text-ink-4 hover:text-ink-2 hover:underline whitespace-nowrap">Weiter →</Link>}
                  </li>
                )
              })}
            </ul>
          )}
        </div>
      </div>

      <div className="card p-5">
        <h2 className="text-sm font-semibold text-ink-2 mb-3">So läuft es</h2>
        <ol className="space-y-2 text-[12.5px] text-ink-2">
          <li className="flex gap-3"><span className="w-5 h-5 rounded-full bg-lilac-bg text-lilac-ink text-[11px] font-bold flex items-center justify-center flex-shrink-0">1</span><span><span className="font-semibold">Mitarbeiter Pool.</span> Bewerbung erfassen: Name, Geburtsdatum, Position, Erfahrung, Kontakt, Datum der Besprechung, Kommentar. Status «Kontaktiert» oder «Vorstellungsgespräch vereinbart»; wer nicht passt, kommt mit «Nicht geeignet» in den Ordner (nur Admins).</span></li>
          <li className="flex gap-3"><span className="w-5 h-5 rounded-full bg-lilac-bg text-lilac-ink text-[11px] font-bold flex items-center justify-center flex-shrink-0">2</span><span><span className="font-semibold">Zusage.</span> Der Status «Zusage» bringt die Person in den Onboarding Prozess. Dort das Personalblatt mit dem Logo der Praxis erzeugen und per E-Mail schicken.</span></li>
          <li className="flex gap-3"><span className="w-5 h-5 rounded-full bg-lilac-bg text-lilac-ink text-[11px] font-bold flex items-center justify-center flex-shrink-0">3</span><span><span className="font-semibold">Rücklauf importieren.</span> Das digital ausgefüllte Personalblatt hochladen; das Portal liest alle Felder und zeigt sie zur Kontrolle.</span></li>
          <li className="flex gap-3"><span className="w-5 h-5 rounded-full bg-lilac-bg text-lilac-ink text-[11px] font-bold flex items-center justify-center flex-shrink-0">4</span><span><span className="font-semibold">Mitarbeiterin anlegen.</span> Funktion, Pensum und Eintritt ergänzen, Portal Konto mit Startpasswort oder ohne Konto. Die Angaben landen in der Personalakte unter Mitarbeiter, das Personalblatt als Dokument.</span></li>
        </ol>
        <p className="mt-3 text-xs text-ink-4">Leeres Personalblatt ohne Kandidat: <a href="/api/admin/onboarding/personalblatt" target="_blank" rel="noopener" className="font-semibold text-ink-3 hover:underline">PDF öffnen</a>.</p>
      </div>
    </div>
  )
}
