'use server'

import { createClient, createAdminClient } from '@/lib/supabase/server'
import { redirect } from 'next/navigation'
import { cookies } from 'next/headers'
import { VORLAGE_AKTIV, VORLAGE_EMAIL, VORLAGE_PASSWORT, VORLAGE_COOKIE, VORLAGE_COOKIE_WERT } from '@/lib/demo/konfig'

export async function signIn(formData: FormData): Promise<void> {
  // Vorlage-Login: allgemeiner Zugang ohne Mitarbeiterbezug, zeigt
  // ausschliesslich die Beispieldaten. Zurückschalten über VORLAGE_AKTIV
  // in src/lib/demo/konfig.ts
  const eingabeEmail = (formData.get('email') as string | null)?.trim().toLowerCase()
  const eingabePasswort = formData.get('password') as string | null
  // Leerzeichen am Rand (Handy Tastatur) stören das Vorlage Login nicht
  if (VORLAGE_AKTIV && eingabeEmail === VORLAGE_EMAIL && eingabePasswort?.trim() === VORLAGE_PASSWORT) {
    const cookieStore = await cookies()
    cookieStore.set(VORLAGE_COOKIE, VORLAGE_COOKIE_WERT, {
      path: '/', maxAge: 60 * 60 * 12, httpOnly: false, sameSite: 'lax',
    })
    redirect('/admin')
  }

  const supabase = await createClient()

  const { error } = await supabase.auth.signInWithPassword({
    email: formData.get('email') as string,
    password: formData.get('password') as string,
  })

  if (error) {
    redirect('/login?error=credentials')
  }

  const { data: { user } } = await supabase.auth.getUser()
  if (!user) redirect('/login?error=credentials')

  const admin = await createAdminClient()

  await admin
    .from('profiles')
    .update({ last_login: new Date().toISOString() })
    .eq('id', user.id)

  const { data: profile } = await supabase
    .from('profiles')
    .select('role')
    .eq('id', user.id)
    .single()

  const role = (profile as { role: string } | null)?.role
  redirect(role === 'admin' ? '/admin' : '/employee')
}
