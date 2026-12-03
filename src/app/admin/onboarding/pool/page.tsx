import { redirect } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { ladeKandidaten } from '@/lib/onboarding-data'
import { hatOnboardingZugang, darfNichtGeeigneteSehen, KANDIDAT_POSITIONEN } from '@/lib/onboarding'
import { zurichHeute } from '@/lib/zeitzone'
import { modulAktiv } from '@/config/module'
import PoolClient from '@/components/onboarding/PoolClient'

export const dynamic = 'force-dynamic'

// Mitarbeiter Pool (Admins): Kandidaten nach Position mit Alter, Erfahrung,
// Kontakt, Besprechung, Kommentar und Status; Ordner «Nicht geeignet» nur
// für Admins (darfNichtGeeigneteSehen).
export default async function PoolPage() {
  if (!modulAktiv('onboarding')) redirect('/admin')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  const role = (profile as { role: string } | null)?.role
  if (!hatOnboardingZugang(role)) redirect('/employee')

  const admin = await createAdminClient()
  const stand = await ladeKandidaten(admin)
  return (
    <PoolClient
      kandidaten={stand.kandidaten}
      positionen={KANDIDAT_POSITIONEN}
      heute={zurichHeute()}
      nichtGeeigneteSichtbar={darfNichtGeeigneteSehen(role)}
      tabelleFehlt={stand.tabelleFehlt}
      fehler={stand.fehler}
    />
  )
}
