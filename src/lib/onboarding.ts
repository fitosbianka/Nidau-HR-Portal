// Onboarding (Recruiting, seit 03.12.2026): Kandidatinnen und Kandidaten im
// «Mitarbeiter Pool» nach Position, Status (Kontaktiert, Vorstellungsgespräch
// vereinbart, Nicht geeignet, Zusage), Ordner «Nicht geeignet» nur für
// Admins. Erfolgreiche Kandidaten durchlaufen den «Onboarding Prozess»: das
// Portal erzeugt ein ausfüllbares Personalblatt mit dem Logo der Praxis, die
// Person füllt es digital aus, der Import liest die Felder und legt daraus
// das Mitarbeiter Profil samt Personalakte an. Reine Logik ohne Datenbank;
// das PDF steht in onboarding-pdf.ts, die Serverseite in
// actions/onboarding.ts.

import { FUNKTIONEN, VERWALTUNG_FUNKTIONEN } from './funktionen'

// ── Status ────────────────────────────────────────────────────────────

export type KandidatStatus = 'kontaktiert' | 'gespraech' | 'nicht_geeignet' | 'zusage'
export const KANDIDAT_STATUS: readonly KandidatStatus[] = ['kontaktiert', 'gespraech', 'zusage', 'nicht_geeignet']
export const STATUS_LABEL: Record<KandidatStatus, string> = {
  kontaktiert: 'Kontaktiert',
  gespraech: 'Vorstellungsgespräch vereinbart',
  nicht_geeignet: 'Nicht geeignet',
  zusage: 'Zusage, im Onboarding',
}
/** Farben der Status Marken (Tailwind Klassen des Portals) */
export const STATUS_CLS: Record<KandidatStatus, string> = {
  kontaktiert: 'bg-steel-bg text-steel-ink',
  gespraech: 'bg-apricot-bg text-apricot-ink',
  nicht_geeignet: 'bg-edge-row text-ink-3',
  zusage: 'bg-mint-bg text-mint-ink',
}
export const istKandidatStatus = (v: unknown): v is KandidatStatus =>
  typeof v === 'string' && (KANDIDAT_STATUS as readonly string[]).includes(v)

/** Positionen, für die sich jemand bewerben kann: die Funktionen des
 *  Portals ohne Verwaltung (so lässt sich beim Anlegen die Funktion direkt
 *  übernehmen; Admin und HR & Finanzen werden nicht über das Onboarding
 *  angelegt, weil sie die Rolle admin bekommen). */
export const KANDIDAT_POSITIONEN: readonly string[] = FUNKTIONEN.filter(f => !VERWALTUNG_FUNKTIONEN.includes(f))
/** Sammelgruppe für Positionen, die nicht in der Liste stehen */
export const POSITION_WEITERE = 'Weitere'

/** Zugang: die Seiten sind für Admins; der Ordner «Nicht geeignet» ebenso
 *  (Bianka, 03.12.2026: nur für den Admin sichtbar). */
export const hatOnboardingZugang = (role: string | null | undefined): boolean => role === 'admin'
export const darfNichtGeeigneteSehen = (role: string | null | undefined): boolean => role === 'admin'

/** Ablage der importierten Personalblätter im Bucket employee-documents */
export const ONBOARDING_ORDNER = '_onboarding'
export const PERSONALBLATT_MAX_BYTES = 10 * 1024 * 1024
export const PERSONALBLATT_DOKUMENT_LABEL = 'Personalblatt (Onboarding)'

// ── Kandidat ──────────────────────────────────────────────────────────

export type Kandidat = {
  id: string
  vorname: string
  nachname: string
  /** YYYY-MM-DD */
  geburtsdatum: string | null
  position: string
  erfahrung: string | null
  email: string | null
  telefon: string | null
  adresse: string | null
  /** YYYY-MM-DD */
  besprechung_datum: string | null
  /** HH:MM */
  besprechung_zeit: string | null
  kommentar: string | null
  status: KandidatStatus
  personalblatt: Personalblatt | null
  personalblatt_pfad: string | null
  personalblatt_am: string | null
  personalblatt_erzeugt_am: string | null
  mitarbeiter_id: string | null
  created_at: string
  updated_at: string
}

export type KandidatEingabe = {
  vorname: string
  nachname: string
  geburtsdatum: string
  position: string
  erfahrung: string
  email: string
  telefon: string
  adresse: string
  besprechung_datum: string
  besprechung_zeit: string
  kommentar: string
  status: KandidatStatus
}

const text = (v: unknown): string | null => (typeof v === 'string' && v.trim() ? v : null)
const str = (v: unknown): string => (typeof v === 'string' ? v : '')

export function kandidatAusZeile(z: Record<string, unknown>): Kandidat {
  const status = istKandidatStatus(z.status) ? z.status : 'kontaktiert'
  return {
    id: String(z.id),
    vorname: str(z.vorname),
    nachname: str(z.nachname),
    geburtsdatum: text(z.geburtsdatum),
    position: str(z.position),
    erfahrung: text(z.erfahrung),
    email: text(z.email),
    telefon: text(z.telefon),
    adresse: text(z.adresse),
    besprechung_datum: text(z.besprechung_datum),
    besprechung_zeit: text(z.besprechung_zeit),
    kommentar: text(z.kommentar),
    status,
    personalblatt: personalblattAusJson(z.personalblatt),
    personalblatt_pfad: text(z.personalblatt_pfad),
    personalblatt_am: text(z.personalblatt_am),
    personalblatt_erzeugt_am: text(z.personalblatt_erzeugt_am),
    mitarbeiter_id: text(z.mitarbeiter_id),
    created_at: str(z.created_at),
    updated_at: str(z.updated_at) || str(z.created_at),
  }
}

export const kandidatName = (k: { vorname: string; nachname: string }): string => `${k.vorname} ${k.nachname}`.replace(/\s+/g, ' ').trim()

export const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/
export const ZEIT_RE = /^([01]\d|2[0-3]):[0-5]\d$/
export const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** Prüft die Eingabe eines Kandidaten (Dialog) und liefert die bereinigten
 *  Felder oder eine Fehlermeldung. */
export function kandidatEingabePruefen(e: Partial<KandidatEingabe>, positionen: readonly string[] = KANDIDAT_POSITIONEN): { ok: KandidatEingabe } | { error: string } {
  const vorname = str(e.vorname).replace(/\s+/g, ' ').trim().slice(0, 80)
  const nachname = str(e.nachname).replace(/\s+/g, ' ').trim().slice(0, 80)
  if (!vorname || !nachname) return { error: 'Bitte Vorname und Nachname eingeben.' }
  const position = str(e.position).trim().slice(0, 60)
  if (!position) return { error: 'Bitte die Position wählen, auf die sich die Person bewirbt.' }
  if (!positionen.includes(position) && position !== POSITION_WEITERE) return { error: 'Unbekannte Position.' }
  const geburtsdatum = str(e.geburtsdatum).trim()
  if (geburtsdatum && (!DATUM_RE.test(geburtsdatum) || Number.isNaN(new Date(`${geburtsdatum}T12:00:00Z`).getTime()))) return { error: 'Geburtsdatum: bitte ein gültiges Datum eingeben.' }
  if (geburtsdatum && geburtsdatum < '1900-01-01') return { error: 'Geburtsdatum: das Datum liegt zu weit zurück.' }
  const email = str(e.email).trim().toLowerCase().slice(0, 160)
  if (email && !EMAIL_RE.test(email)) return { error: 'Bitte eine gültige E-Mail-Adresse eingeben oder das Feld leer lassen.' }
  const besprechung_datum = str(e.besprechung_datum).trim()
  if (besprechung_datum && !DATUM_RE.test(besprechung_datum)) return { error: 'Besprechung: bitte ein gültiges Datum eingeben.' }
  let besprechung_zeit = str(e.besprechung_zeit).trim()
  if (besprechung_zeit && /^\d{1,2}[.:]\d{2}$/.test(besprechung_zeit)) besprechung_zeit = besprechung_zeit.replace('.', ':').padStart(5, '0')
  if (besprechung_zeit && !ZEIT_RE.test(besprechung_zeit)) return { error: 'Besprechung: bitte die Zeit als Stunden und Minuten eingeben, zum Beispiel 14:30.' }
  if (besprechung_zeit && !besprechung_datum) return { error: 'Besprechung: zur Zeit gehört ein Datum.' }
  const status = istKandidatStatus(e.status) ? e.status : 'kontaktiert'
  return {
    ok: {
      vorname, nachname, geburtsdatum, position, email, besprechung_datum, besprechung_zeit, status,
      erfahrung: str(e.erfahrung).trim().slice(0, 1000),
      telefon: str(e.telefon).trim().slice(0, 60),
      adresse: str(e.adresse).trim().slice(0, 300),
      kommentar: str(e.kommentar).trim().slice(0, 3000),
    },
  }
}

// ── Darstellung ───────────────────────────────────────────────────────

export const fmtDatum = (iso: string): string => (DATUM_RE.test(iso) ? `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}` : iso)

/** Zeit in Schweizer Schreibweise: 14:30 → 14.30 Uhr */
export const fmtZeit = (hhmm: string): string => (ZEIT_RE.test(hhmm) ? `${parseInt(hhmm.slice(0, 2), 10)}.${hhmm.slice(3)} Uhr` : hhmm)

/** «10.12.2026, 14.30 Uhr» oder «10.12.2026» oder null */
export function besprechungText(k: { besprechung_datum: string | null; besprechung_zeit: string | null }): string | null {
  if (!k.besprechung_datum) return null
  return k.besprechung_zeit ? `${fmtDatum(k.besprechung_datum)}, ${fmtZeit(k.besprechung_zeit)}` : fmtDatum(k.besprechung_datum)
}

/** Volle Jahre zwischen einem Geburtsdatum und dem Stichtag (beide YYYY-MM-DD). */
export function alterAm(geburtsdatum: string | null, heute: string): number | null {
  if (!geburtsdatum || !DATUM_RE.test(geburtsdatum) || !DATUM_RE.test(heute)) return null
  if (geburtsdatum > heute) return null
  const [y, m, d] = geburtsdatum.split('-').map(Number)
  const [ty, tm, td] = heute.split('-').map(Number)
  let jahre = ty - y
  if (tm < m || (tm === m && td < d)) jahre--
  return jahre
}

export const alterText = (geburtsdatum: string | null, heute: string): string => {
  const a = alterAm(geburtsdatum, heute)
  return a == null ? '' : `${a} Jahre`
}

/** Kandidaten nach Position gruppieren, in der Reihenfolge der Liste;
 *  unbekannte Positionen landen unter «Weitere». Innerhalb der Gruppe
 *  zuerst die mit Besprechung (nach Datum), dann nach Name. */
export function kandidatenNachPosition<K extends Kandidat>(kandidaten: K[], positionen: readonly string[] = KANDIDAT_POSITIONEN): Array<{ position: string; kandidaten: K[] }> {
  const gruppen = new Map<string, K[]>()
  for (const k of kandidaten) {
    const pos = positionen.includes(k.position) ? k.position : POSITION_WEITERE
    if (!gruppen.has(pos)) gruppen.set(pos, [])
    gruppen.get(pos)!.push(k)
  }
  const reihenfolge = [...positionen, POSITION_WEITERE]
  return reihenfolge
    .filter(p => gruppen.has(p))
    .map(position => ({ position, kandidaten: [...gruppen.get(position)!].sort(kandidatenSortierung) }))
}

export function kandidatenSortierung(a: Kandidat, b: Kandidat): number {
  const ba = a.besprechung_datum ? `${a.besprechung_datum} ${a.besprechung_zeit ?? ''}` : null
  const bb = b.besprechung_datum ? `${b.besprechung_datum} ${b.besprechung_zeit ?? ''}` : null
  if (ba && bb && ba !== bb) return ba < bb ? -1 : 1
  if (ba && !bb) return -1
  if (!ba && bb) return 1
  return kandidatName(a).localeCompare(kandidatName(b), 'de-CH')
}

/** Kommende Besprechungen (ab heute), nach Zeitpunkt sortiert. */
export function kommendeBesprechungen<K extends Kandidat>(kandidaten: K[], heute: string): K[] {
  return kandidaten
    .filter(k => k.status !== 'nicht_geeignet' && k.besprechung_datum && k.besprechung_datum >= heute)
    .sort(kandidatenSortierung)
}

/** Anzahl pro Status */
export function statusZaehlung(kandidaten: Kandidat[]): Record<KandidatStatus, number> {
  const z: Record<KandidatStatus, number> = { kontaktiert: 0, gespraech: 0, nicht_geeignet: 0, zusage: 0 }
  for (const k of kandidaten) z[k.status]++
  return z
}

// ── Personalblatt ─────────────────────────────────────────────────────
// Felder wie auf dem Personalblatt für neue Mitarbeitende: Name, Vorname,
// Adresse, PLZ Ort, AHV Nummer, Geburtsdatum, Nationalität, Heimatort,
// Aufenthaltsbewilligung, IBAN und Bank, Handynummer, E-Mail, Zivilstand,
// Datum Hochzeit / Scheidung, Anzahl Kinder, Kinderzulagen benötigt Ja / Nein.

export const ZIVILSTAENDE: readonly string[] = ['Ledig', 'Verheiratet', 'Eingetragene Partnerschaft', 'Getrennt', 'Geschieden', 'Verwitwet']

export type PersonalblattFeldArt = 'text' | 'mehrzeilig' | 'auswahl' | 'wahl'
export type PersonalblattFeld = {
  key: PersonalblattKey
  label: string
  art: PersonalblattFeldArt
  /** Platzhalter oder Hinweis im Formular */
  hinweis?: string
  optionen?: readonly string[]
  /** Pflichtfeld für das Anlegen des Profils */
  pflicht?: boolean
}

export type PersonalblattKey =
  | 'name' | 'vorname' | 'adresse' | 'plz_ort' | 'ahv_nummer' | 'geburtsdatum' | 'nationalitaet' | 'heimatort'
  | 'aufenthaltsbewilligung' | 'iban_bank' | 'handynummer' | 'email' | 'zivilstand' | 'datum_hochzeit_scheidung'
  | 'anzahl_kinder' | 'kinderzulagen'

export const PERSONALBLATT_FELDER: readonly PersonalblattFeld[] = [
  { key: 'name', label: 'Name', art: 'text', pflicht: true },
  { key: 'vorname', label: 'Vorname', art: 'text', pflicht: true },
  { key: 'adresse', label: 'Adresse', art: 'text', hinweis: 'Strasse und Hausnummer', pflicht: true },
  { key: 'plz_ort', label: 'PLZ, Ort', art: 'text', pflicht: true },
  { key: 'ahv_nummer', label: 'AHV Nummer', art: 'text', hinweis: '756.1234.5678.97', pflicht: true },
  { key: 'geburtsdatum', label: 'Geburtsdatum', art: 'text', hinweis: 'TT.MM.JJJJ', pflicht: true },
  { key: 'nationalitaet', label: 'Nationalität', art: 'text', pflicht: true },
  { key: 'heimatort', label: 'Heimatort', art: 'text' },
  { key: 'aufenthaltsbewilligung', label: 'Aufenthaltsbewilligung', art: 'text', hinweis: 'zum Beispiel B, C oder keine' },
  { key: 'iban_bank', label: 'IBAN und Bank', art: 'text', hinweis: 'CH.. und Name der Bank', pflicht: true },
  { key: 'handynummer', label: 'Handynummer', art: 'text', pflicht: true },
  { key: 'email', label: 'E-Mail', art: 'text', pflicht: true },
  { key: 'zivilstand', label: 'Zivilstand', art: 'auswahl', optionen: ZIVILSTAENDE },
  { key: 'datum_hochzeit_scheidung', label: 'Datum Hochzeit / Scheidung', art: 'text', hinweis: 'TT.MM.JJJJ, falls zutreffend' },
  { key: 'anzahl_kinder', label: 'Anzahl Kinder', art: 'text' },
  { key: 'kinderzulagen', label: 'Kinderzulagen benötigt', art: 'wahl', optionen: ['Ja', 'Nein'] },
]

export const PERSONALBLATT_KEYS: readonly PersonalblattKey[] = PERSONALBLATT_FELDER.map(f => f.key)

export type Personalblatt = Record<PersonalblattKey, string>

export function leeresPersonalblatt(): Personalblatt {
  const pb = {} as Personalblatt
  for (const k of PERSONALBLATT_KEYS) pb[k] = ''
  return pb
}

/** Gespeichertes JSON zurück in ein Personalblatt (unbekannte Schlüssel
 *  werden ignoriert, fehlende sind leer). */
export function personalblattAusJson(v: unknown): Personalblatt | null {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return null
  const pb = leeresPersonalblatt()
  const o = v as Record<string, unknown>
  let gefuellt = 0
  for (const k of PERSONALBLATT_KEYS) {
    if (typeof o[k] === 'string') { pb[k] = o[k] as string; if (pb[k].trim()) gefuellt++ }
  }
  return gefuellt > 0 ? pb : null
}

/** Vorbelegung des Formulars aus den Angaben im Pool */
export function personalblattAusKandidat(k: Pick<Kandidat, 'vorname' | 'nachname' | 'geburtsdatum' | 'email' | 'telefon' | 'adresse'>): Partial<Personalblatt> {
  const pb: Partial<Personalblatt> = { name: k.nachname, vorname: k.vorname }
  if (k.geburtsdatum) pb.geburtsdatum = fmtDatum(k.geburtsdatum)
  if (k.email) pb.email = k.email
  if (k.telefon) pb.handynummer = k.telefon
  if (k.adresse) {
    // «Hauptstrasse 1, 2560 Nidau» → Adresse und PLZ, Ort getrennt
    const m = /^(.*?),\s*(\d{4}\s+.+)$/.exec(k.adresse.trim())
    if (m) { pb.adresse = m[1].trim(); pb.plz_ort = m[2].trim() } else pb.adresse = k.adresse.trim()
  }
  return pb
}

export const anzahlAusgefuellt = (pb: Personalblatt): number => PERSONALBLATT_KEYS.filter(k => pb[k].trim() !== '').length

/** Datum aus Freitext: 14.03.1990, 14.3.1990, 1990-03-14, 14/03/1990 → 1990-03-14, sonst null */
export function datumAusText(t: string): string | null {
  const s = t.trim()
  if (!s) return null
  let y: number, m: number, d: number
  let r = /^(\d{1,2})[./](\d{1,2})[./](\d{4})$/.exec(s)
  if (r) { d = +r[1]; m = +r[2]; y = +r[3] } else {
    r = /^(\d{4})-(\d{1,2})-(\d{1,2})$/.exec(s)
    if (!r) return null
    y = +r[1]; m = +r[2]; d = +r[3]
  }
  if (y < 1900 || y > 2100 || m < 1 || m > 12 || d < 1 || d > 31) return null
  const iso = `${y}-${String(m).padStart(2, '0')}-${String(d).padStart(2, '0')}`
  const probe = new Date(`${iso}T12:00:00Z`)
  if (Number.isNaN(probe.getTime()) || probe.getUTCDate() !== d) return null
  return iso
}

/** AHV Nummer (13 Stellen, beginnt mit 756, EAN-13 Prüfziffer). Liefert die
 *  normierte Schreibweise 756.1234.5678.97 oder null, wenn ungültig. */
export function ahvNormalisieren(t: string): string | null {
  const ziffern = t.replace(/\D/g, '')
  if (ziffern.length !== 13 || !ziffern.startsWith('756')) return null
  let summe = 0
  for (let i = 0; i < 12; i++) summe += parseInt(ziffern[i], 10) * (i % 2 === 0 ? 1 : 3)
  const pruef = (10 - (summe % 10)) % 10
  if (pruef !== parseInt(ziffern[12], 10)) return null
  return `${ziffern.slice(0, 3)}.${ziffern.slice(3, 7)}.${ziffern.slice(7, 11)}.${ziffern.slice(11)}`
}

/** IBAN aus «CH93 0076 2011 6238 5295 7, Raiffeisen» herausziehen (Schweizer
 *  oder liechtensteinische IBAN, 21 Stellen), sonst null. */
export function ibanAusText(t: string): string | null {
  const m = /\b((?:CH|LI)\s?\d{2}(?:\s?[0-9A-Za-z]){17})\b/.exec(t.toUpperCase().replace(/\s+/g, ' '))
  if (!m) return null
  const roh = m[1].replace(/\s/g, '')
  if (roh.length !== 21) return null
  return roh.replace(/(.{4})/g, '$1 ').trim()
}

export function zivilstandNormalisieren(t: string): string | null {
  const s = t.trim().toLowerCase()
  if (!s) return null
  const treffer = ZIVILSTAENDE.find(z => z.toLowerCase() === s)
  if (treffer) return treffer
  if (s.startsWith('ledig') || s === 'single') return 'Ledig'
  if (s.startsWith('verh') || s === 'married') return 'Verheiratet'
  if (s.startsWith('eingetr') || s.includes('partnerschaft')) return 'Eingetragene Partnerschaft'
  if (s.startsWith('getrennt')) return 'Getrennt'
  if (s.startsWith('gesch')) return 'Geschieden'
  if (s.startsWith('verw')) return 'Verwitwet'
  return t.trim()
}

export type ProfilVorschlag = {
  full_name: string
  email: string
  birthday: string | null
  address: string | null
  phone: string | null
  ahv_nummer: string | null
  marital_status: string | null
  children_count: number | null
}

/** Profilfelder aus dem Personalblatt (die Felder der Personalakte);
 *  alles Übrige bleibt im Personalblatt selbst (Abschnitt in der Akte). */
export function profilAusPersonalblatt(pb: Personalblatt): ProfilVorschlag {
  const adresse = [pb.adresse.trim(), pb.plz_ort.trim()].filter(Boolean).join(', ')
  const kinderRoh = pb.anzahl_kinder.trim()
  const kinder = /^\d{1,2}$/.test(kinderRoh) ? parseInt(kinderRoh, 10) : (/^(keine|kein|nein|-|–|0)$/i.test(kinderRoh) ? 0 : null)
  return {
    full_name: `${pb.vorname.trim()} ${pb.name.trim()}`.replace(/\s+/g, ' ').trim(),
    email: pb.email.trim().toLowerCase(),
    birthday: datumAusText(pb.geburtsdatum),
    address: adresse || null,
    phone: pb.handynummer.trim() || null,
    ahv_nummer: ahvNormalisieren(pb.ahv_nummer) ?? (pb.ahv_nummer.trim() || null),
    marital_status: zivilstandNormalisieren(pb.zivilstand),
    children_count: kinder,
  }
}

/** Hinweise zur Prüfung eines importierten Personalblatts (leere
 *  Pflichtfelder, unlesbares Datum, ungültige AHV Nummer oder IBAN). Leer
 *  heisst: alles in Ordnung. Hinweise verhindern das Anlegen nicht, der
 *  Admin entscheidet. */
export function personalblattPruefen(pb: Personalblatt): string[] {
  const hinweise: string[] = []
  const fehlend = PERSONALBLATT_FELDER.filter(f => f.pflicht && !pb[f.key].trim()).map(f => f.label)
  if (fehlend.length > 0) hinweise.push(`Nicht ausgefüllt: ${fehlend.join(', ')}.`)
  if (pb.geburtsdatum.trim() && !datumAusText(pb.geburtsdatum)) hinweise.push(`Geburtsdatum «${pb.geburtsdatum.trim()}» ist nicht als Datum lesbar (erwartet TT.MM.JJJJ).`)
  if (pb.ahv_nummer.trim() && !ahvNormalisieren(pb.ahv_nummer)) hinweise.push(`AHV Nummer «${pb.ahv_nummer.trim()}» ist nicht gültig (13 Stellen, beginnt mit 756, Prüfziffer).`)
  if (pb.iban_bank.trim() && !ibanAusText(pb.iban_bank)) hinweise.push('IBAN nicht erkannt (Schweizer IBAN mit 21 Stellen, zum Beispiel CH93 0076 2011 6238 5295 7).')
  if (pb.email.trim() && !EMAIL_RE.test(pb.email.trim())) hinweise.push(`E-Mail «${pb.email.trim()}» ist keine gültige Adresse.`)
  if (pb.datum_hochzeit_scheidung.trim() && !datumAusText(pb.datum_hochzeit_scheidung)) hinweise.push('Datum Hochzeit / Scheidung ist nicht als Datum lesbar.')
  if (pb.anzahl_kinder.trim() && profilAusPersonalblatt(pb).children_count == null) hinweise.push(`Anzahl Kinder «${pb.anzahl_kinder.trim()}» ist keine Zahl.`)
  return hinweise
}

/** Dateiname des Formulars: Personalblatt_Muster_Anna.pdf */
export function personalblattDateiname(k: { vorname: string; nachname: string }): string {
  const teil = (s: string) => s.normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[^A-Za-z0-9]+/g, '_').replace(/^_+|_+$/g, '')
  const name = [teil(k.nachname), teil(k.vorname)].filter(Boolean).join('_')
  return `Personalblatt${name ? `_${name}` : ''}.pdf`
}

/** Speicherpfad eines importierten Personalblatts */
export const personalblattPfad = (kandidatId: string, zeitstempel: number): string => `${ONBOARDING_ORDNER}/${kandidatId}/${zeitstempel}_Personalblatt.pdf`

/** Fehlt die Tabelle (SQL noch nicht ausgeführt)? PostgREST meldet
 *  PGRST205 («Could not find the table … in the schema cache»), Postgres
 *  42P01. */
export function tabelleFehlt(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false
  if (error.code === 'PGRST205' || error.code === '42P01') return true
  const m = (error.message ?? '').toLowerCase()
  return m.includes('kandidaten') && (m.includes('schema cache') || m.includes('does not exist'))
}

export const TABELLE_FEHLT_TEXT = 'Die Tabelle für das Onboarding fehlt noch. Bitte einmal supabase/onboarding.sql im SQL Editor von Supabase ausführen, danach erscheinen hier die Kandidaten.'
