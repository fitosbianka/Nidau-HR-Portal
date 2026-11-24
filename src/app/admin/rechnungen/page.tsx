import { createClient } from '@/lib/supabase/server'
import { istVorlageAnfrage } from '@/lib/demo/anfrage'
import { zurichHeute } from '@/lib/zeitzone'
import { rechnungAusZeile, type Rechnung } from '@/lib/rechnungen'
import RechnungenSeite from '@/components/admin/rechnungen/RechnungenSeite'

export const dynamic = 'force-dynamic'

export default async function RechnungenPage() {
  const supabase = await createClient()
  const { data } = await supabase.from('rechnungen').select('*').order('created_at', { ascending: false })
  const rechnungen = ((data ?? []) as Record<string, unknown>[]).map(rechnungAusZeile).filter((r): r is Rechnung => r !== null)
  return <RechnungenSeite rechnungen={rechnungen} heute={zurichHeute()} vorlage={await istVorlageAnfrage()} />
}
