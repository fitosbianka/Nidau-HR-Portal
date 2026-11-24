// Rechnungen (Admin Seite «Rechnungen»): reine Logik ohne Datenbank.
// Eine Rechnung ist eine hochgeladene Datei (beliebiger Typ) mit
// Bezeichnung und Betrag; sobald sie bezahlt ist, trägt sie das
// Zahlungsdatum. Ordner gibt es pro Zahlungsmonat, darin nach Zahlungstag
// sortiert. Die Auswertung summiert die Zahlungen pro Kalenderwoche (ISO)
// und pro Monat. Alle Daten sind Zürcher Kalendertage als yyyy-mm-dd.

export type Rechnung = {
  id: string
  bezeichnung: string
  betrag: number
  rechnungsdatum: string | null
  bezahlt_am: string | null
  datei_pfad: string
  datei_name: string
  datei_typ: string | null
  datei_groesse: number | null
  notiz: string | null
  hochgeladen_von: string | null
  created_at: string
}

export const RECHNUNG_BUCKET = 'rechnungen'
export const RECHNUNG_MAX_MB = 50
export const RECHNUNG_MAX_BYTES = RECHNUNG_MAX_MB * 1024 * 1024
export const RECHNUNG_SIZE_ERROR = `Die Datei darf höchstens ${RECHNUNG_MAX_MB} MB gross sein.`
/** Bis zu dieser Grösse geht die Datei direkt über die Server Action (Vorlage Modus) */
export const RECHNUNG_DIREKT_BYTES = 3.5 * 1024 * 1024

export const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/

/** Betrag aus der Eingabe lesen: 1'234.50, 1234,50, CHF 12.– */
export function betragLesen(eingabe: string): number | null {
  const roh = eingabe.replace(/CHF|Fr\.?|\s|'|’|\.–|\.-$/gi, '').replace(',', '.')
  if (!/^\d+(\.\d{1,2})?$/.test(roh)) return null
  const n = Math.round(parseFloat(roh) * 100) / 100
  return Number.isFinite(n) && n >= 0 && n <= 10_000_000 ? n : null
}

/** CHF mit Apostroph und zwei Stellen, zum Beispiel CHF 12'351.50 */
export function chf(n: number): string {
  const r = Math.round(Math.abs(n) * 100) / 100
  const [ganz, dez] = r.toFixed(2).split('.')
  return `${n < 0 ? '-' : ''}CHF ${ganz.replace(/\B(?=(\d{3})+(?!\d))/g, "'")}.${dez}`
}

export const fmtDatum = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.${d.slice(0, 4)}`
const kurz = (d: string) => `${d.slice(8, 10)}.${d.slice(5, 7)}.`

export const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']
export const MONATE_KURZ = ['Jan', 'Feb', 'Mär', 'Apr', 'Mai', 'Jun', 'Jul', 'Aug', 'Sep', 'Okt', 'Nov', 'Dez']

export const monatSchluessel = (datum: string) => datum.slice(0, 7)
export function monatLabel(schluessel: string, kurzForm = false): string {
  const m = parseInt(schluessel.slice(5, 7), 10) - 1
  return kurzForm ? `${MONATE_KURZ[m]} ${schluessel.slice(2, 4)}` : `${MONATE[m]} ${schluessel.slice(0, 4)}`
}
function monatPlus(schluessel: string, n: number): string {
  const j = parseInt(schluessel.slice(0, 4), 10), m = parseInt(schluessel.slice(5, 7), 10) - 1 + n
  const jahr = j + Math.floor(m / 12), monat = ((m % 12) + 12) % 12
  return `${jahr}-${String(monat + 1).padStart(2, '0')}`
}

// ── Kalenderwochen (ISO 8601), gerechnet auf dem Kalendertag ohne Zeitzone ──
const utc = (d: string) => new Date(`${d}T12:00:00Z`)
const iso = (d: Date) => d.toISOString().slice(0, 10)
export function tagPlus(datum: string, n: number): string {
  const d = utc(datum); d.setUTCDate(d.getUTCDate() + n); return iso(d)
}
/** Montag der Woche eines Tags */
export function montagVon(datum: string): string {
  const d = utc(datum)
  const wd = (d.getUTCDay() + 6) % 7   // 0 = Montag
  return tagPlus(datum, -wd)
}
/** ISO Wochenjahr und Kalenderwoche */
export function isoWoche(datum: string): { jahr: number; kw: number } {
  const d = utc(datum)
  const wd = (d.getUTCDay() + 6) % 7
  d.setUTCDate(d.getUTCDate() - wd + 3)   // Donnerstag derselben Woche entscheidet über das Jahr
  const jahr = d.getUTCFullYear()
  const ersterDo = new Date(Date.UTC(jahr, 0, 4, 12))
  const kw = 1 + Math.round(((d.getTime() - ersterDo.getTime()) / 86400000 - 3 + ((ersterDo.getUTCDay() + 6) % 7)) / 7)
  return { jahr, kw }
}
/** Schlüssel einer Woche ist ihr Montag (yyyy-mm-dd) */
export const wochenSchluessel = (datum: string) => montagVon(datum)
export function wochenLabel(montag: string, kurzForm = false): string {
  const { kw } = isoWoche(montag)
  return kurzForm ? `KW ${kw}` : `KW ${kw}, ${kurz(montag)} bis ${kurz(tagPlus(montag, 6))}`
}

// ── Listen ─────────────────────────────────────────────────────────────

const nachName = (a: Rechnung, b: Rechnung) => a.bezeichnung.localeCompare(b.bezeichnung, 'de-CH') || a.created_at.localeCompare(b.created_at)

/** Offene Rechnungen: älteste Rechnung zuerst (Rechnungsdatum, sonst Eingang) */
export function offeneRechnungen(liste: Rechnung[]): Rechnung[] {
  return liste.filter(r => !r.bezahlt_am).sort((a, b) => (a.rechnungsdatum ?? a.created_at.slice(0, 10)).localeCompare(b.rechnungsdatum ?? b.created_at.slice(0, 10)) || nachName(a, b))
}

export type MonatsOrdner = { schluessel: string; label: string; rechnungen: Rechnung[]; summe: number; anzahl: number }

/** Ordner pro Zahlungsmonat, neuester Monat zuerst, darin nach Zahlungstag aufsteigend */
export function ordnerProMonat(liste: Rechnung[]): MonatsOrdner[] {
  const m = new Map<string, Rechnung[]>()
  for (const r of liste) {
    if (!r.bezahlt_am) continue
    const k = monatSchluessel(r.bezahlt_am)
    m.set(k, [...(m.get(k) ?? []), r])
  }
  return Array.from(m.entries()).sort((a, b) => b[0].localeCompare(a[0])).map(([schluessel, rs]) => {
    const rechnungen = [...rs].sort((a, b) => a.bezahlt_am!.localeCompare(b.bezahlt_am!) || nachName(a, b))
    return { schluessel, label: monatLabel(schluessel), rechnungen, summe: summe(rechnungen), anzahl: rechnungen.length }
  })
}

export const summe = (liste: Rechnung[]) => Math.round(liste.reduce((s, r) => s + r.betrag, 0) * 100) / 100

// ── Auswertung ─────────────────────────────────────────────────────────

export type Periode = { schluessel: string; label: string; labelKurz: string; von: string; bis: string; summe: number; anzahl: number; rechnungen: Rechnung[] }

/** Zahlungen pro Monat, lückenlos vom ersten bis zum letzten Zahlungsmonat
 *  (mindestens bis zum Monat von `heute`), älteste zuerst. */
export function summenProMonat(liste: Rechnung[], heute: string): Periode[] {
  const bezahlt = liste.filter(r => r.bezahlt_am)
  if (bezahlt.length === 0) return []
  const monate = bezahlt.map(r => monatSchluessel(r.bezahlt_am!)).sort()
  const erster = monate[0]
  const letzter = [monate[monate.length - 1], monatSchluessel(heute)].sort()[1]
  const out: Periode[] = []
  for (let k = erster; k <= letzter; k = monatPlus(k, 1)) {
    const rs = bezahlt.filter(r => monatSchluessel(r.bezahlt_am!) === k).sort((a, b) => a.bezahlt_am!.localeCompare(b.bezahlt_am!) || nachName(a, b))
    const bis = tagPlus(`${monatPlus(k, 1)}-01`, -1)
    out.push({ schluessel: k, label: monatLabel(k), labelKurz: monatLabel(k, true), von: `${k}-01`, bis, summe: summe(rs), anzahl: rs.length, rechnungen: rs })
  }
  return out
}

/** Zahlungen pro Kalenderwoche, lückenlos von der ersten bis zur letzten
 *  Zahlungswoche (mindestens bis zur Woche von `heute`), älteste zuerst. */
export function summenProWoche(liste: Rechnung[], heute: string): Periode[] {
  const bezahlt = liste.filter(r => r.bezahlt_am)
  if (bezahlt.length === 0) return []
  const wochen = bezahlt.map(r => wochenSchluessel(r.bezahlt_am!)).sort()
  const erste = wochen[0]
  const letzte = [wochen[wochen.length - 1], wochenSchluessel(heute)].sort()[1]
  const out: Periode[] = []
  for (let k = erste; k <= letzte; k = tagPlus(k, 7)) {
    const rs = bezahlt.filter(r => wochenSchluessel(r.bezahlt_am!) === k).sort((a, b) => a.bezahlt_am!.localeCompare(b.bezahlt_am!) || nachName(a, b))
    out.push({ schluessel: k, label: wochenLabel(k), labelKurz: wochenLabel(k, true), von: k, bis: tagPlus(k, 6), summe: summe(rs), anzahl: rs.length, rechnungen: rs })
  }
  return out
}

export type Kennzahlen = {
  offenAnzahl: number; offenSumme: number
  monatSumme: number; monatAnzahl: number
  jahrSumme: number; jahrAnzahl: number
  letzteZahlung: string | null
}
export function kennzahlen(liste: Rechnung[], heute: string): Kennzahlen {
  const offen = liste.filter(r => !r.bezahlt_am)
  const monat = liste.filter(r => r.bezahlt_am && monatSchluessel(r.bezahlt_am) === monatSchluessel(heute))
  const jahr = liste.filter(r => r.bezahlt_am && r.bezahlt_am.slice(0, 4) === heute.slice(0, 4))
  const letzte = liste.filter(r => r.bezahlt_am).map(r => r.bezahlt_am!).sort().pop() ?? null
  return { offenAnzahl: offen.length, offenSumme: summe(offen), monatSumme: summe(monat), monatAnzahl: monat.length, jahrSumme: summe(jahr), jahrAnzahl: jahr.length, letzteZahlung: letzte }
}

/** Schöne Achsenschritte: 0, 500, 1'000 … bis über den Höchstwert */
export function achsenSchritte(max: number, zielAnzahl = 4): number[] {
  if (max <= 0) return [0]
  const roh = max / zielAnzahl
  const zehner = Math.pow(10, Math.floor(Math.log10(roh)))
  const schritt = [1, 2, 2.5, 5, 10].map(f => f * zehner).find(s => s >= roh) ?? zehner * 10
  const out: number[] = []
  for (let v = 0; v <= max + 1e-9; v += schritt) out.push(Math.round(v * 100) / 100)
  if (out[out.length - 1] < max) out.push(Math.round((out[out.length - 1] + schritt) * 100) / 100)
  return out
}

/** Dateiname für den Speicher: Zeitstempel plus bereinigter Name */
export function speicherName(dateiName: string): string {
  const sauber = dateiName.normalize('NFKD').replace(/[̀-ͯ]/g, '').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-120)
  return `${Date.now()}_${sauber || 'datei'}`
}

/** Zeile aus der Datenbank tolerant lesen (Betrag kann als Text kommen) */
export function rechnungAusZeile(z: Record<string, unknown>): Rechnung | null {
  if (typeof z.id !== 'string' || typeof z.datei_pfad !== 'string') return null
  const betrag = typeof z.betrag === 'number' ? z.betrag : parseFloat(String(z.betrag ?? ''))
  const datum = (v: unknown) => (typeof v === 'string' && DATUM_RE.test(v.slice(0, 10)) ? v.slice(0, 10) : null)
  return {
    id: z.id,
    bezeichnung: typeof z.bezeichnung === 'string' ? z.bezeichnung : '',
    betrag: Number.isFinite(betrag) ? Math.round(betrag * 100) / 100 : 0,
    rechnungsdatum: datum(z.rechnungsdatum),
    bezahlt_am: datum(z.bezahlt_am),
    datei_pfad: z.datei_pfad,
    datei_name: typeof z.datei_name === 'string' ? z.datei_name : 'Datei',
    datei_typ: typeof z.datei_typ === 'string' ? z.datei_typ : null,
    datei_groesse: typeof z.datei_groesse === 'number' ? z.datei_groesse : null,
    notiz: typeof z.notiz === 'string' && z.notiz.trim() ? z.notiz : null,
    hochgeladen_von: typeof z.hochgeladen_von === 'string' ? z.hochgeladen_von : null,
    created_at: typeof z.created_at === 'string' ? z.created_at : '',
  }
}

/** Kurzer Typ für die Anzeige (PDF, Bild, Word …) aus MIME Typ oder Endung */
export function dateiTypLabel(mime: string | null, name: string): string {
  const m = (mime ?? '').toLowerCase(), e = (name.match(/\.([a-z0-9]+)$/i)?.[1] ?? '').toLowerCase()
  if (m.includes('pdf') || e === 'pdf') return 'PDF'
  if (m.startsWith('image/') || ['jpg', 'jpeg', 'png', 'heic', 'gif', 'webp', 'tif', 'tiff'].includes(e)) return 'Bild'
  if (m.includes('word') || ['doc', 'docx'].includes(e)) return 'Word'
  if (m.includes('sheet') || m.includes('excel') || ['xls', 'xlsx', 'csv'].includes(e)) return 'Excel'
  if (['zip', 'rar', '7z'].includes(e)) return 'Archiv'
  return e ? e.toUpperCase() : 'Datei'
}
