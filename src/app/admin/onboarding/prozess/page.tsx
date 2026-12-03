import { redirect } from 'next/navigation'
import { createClient, createAdminClient } from '@/lib/supabase/server'
import { ladeKandidaten } from '@/lib/onboarding-data'
import { hatOnboardingZugang, KANDIDAT_POSITIONEN } from '@/lib/onboarding'
import { zurichHeute } from '@/lib/zeitzone'
import { modulAktiv } from '@/config/module'
import ProzessClient from '@/components/onboarding/ProzessClient'

export const dynamic = 'force-dynamic'

// Onboarding Prozess (Admins): die Kandidaten mit Zusage, je drei Schritte:
// Personalblatt erzeugen und verschicken, ausgefülltes Personalblatt
// importieren, Mitarbeiterin anlegen (Profil, Personalakte, Dokument).
export default async function ProzessPage() {
  if (!modulAktiv('onboarding')) redirect('/admin')
  const supabase = await createClient()
  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login')
  const { data: profile } = await supabase.from('profiles').select('role').eq('id', user.id).single()
  if (!hatOnboardingZugang((profile as { role: string } | null)?.role)) redirect('/employee')

  const admin = await createAdminClient()
  const stand = await ladeKandidaten(admin)
  return (
    <ProzessClient
      kandidaten={stand.kandidaten.filter(k => k.status === 'zusage')}
      kategorien={KANDIDAT_POSITIONEN}
      heute={zurichHeute()}
      tabelleFehlt={stand.tabelleFehlt}
      fehler={stand.fehler}
    />
  )
}
