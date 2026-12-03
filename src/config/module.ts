// Module dieser Installation. Abgeschaltete Module verschwinden aus dem Menü,
// ihre Seiten leiten um. Einschalten heisst, das Modul aus MODULE_AUS nehmen.
//   hrDokumente  Admin Seite «HR Dokumente» (allgemeine Vorlagen); die
//                Dokumente in der Personalakte und «Meine Dokumente» bleiben
//   kontrolle    «Kontrolle Vormonat» samt Kontroll-Regeln
//   anwesend     «Jetzt anwesend» (braucht den TimeMoto Webhook)
//   lohn         Lohnabrechnungen
//   rechnungen   Admin Seite «Rechnungen» (gescannte Rechnungen, Zahlungen)
//   onboarding   Recruiting: Mitarbeiter Pool und Onboarding Prozess mit
//                Personalblatt

export type Modul = 'hrDokumente' | 'kontrolle' | 'anwesend' | 'lohn' | 'rechnungen' | 'onboarding'

export const MODULE_AUS: ReadonlySet<Modul> = new Set<Modul>(['hrDokumente', 'kontrolle', 'anwesend', 'lohn'])

export const modulAktiv = (m: Modul) => !MODULE_AUS.has(m)

/** Menüpunkte (exakte Pfade) der Module */
const MODUL_PFADE: Record<Modul, string[]> = {
  hrDokumente: ['/admin/hr-dokumente'],
  kontrolle: ['/admin/zeiterfassung/kontrolle', '/admin/zeiterfassung/korrekturen/regeln'],
  anwesend: ['/admin/zeiterfassung'],
  lohn: ['/admin/lohn'],
  rechnungen: ['/admin/rechnungen'],
  onboarding: ['/admin/onboarding', '/admin/onboarding/pool', '/admin/onboarding/prozess'],
}

export const pfadGesperrt = (href: string) => Array.from(MODULE_AUS).some(m => MODUL_PFADE[m].includes(href))
