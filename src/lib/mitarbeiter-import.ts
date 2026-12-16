// Mitarbeiter Import (Bianka, 16.12.2026): die Mitarbeitenden der Praxis
// kommen beim Aufbau des Portals aus einer Import Datei, nicht aus dem Code
// und nicht aus dem Chat. Die Datei ist ein ZIP mit «mitarbeitende.json»
// und einem Ordner pro Person mit ihren Dokumenten (Vertrag, Personalblatt,
// Zeugnisse); eine JSON Datei allein geht auch (dann ohne Dokumente).
// Diese Datei enthält nur die reine Logik (Lesen, Prüfen, Zuordnen), damit
// sie ohne Datenbank testbar ist. Angelegt wird in
// src/actions/mitarbeiter-import.ts, die Dokumente gehen aus dem Browser
// direkt in den Speicher wie beim Upload in der Personalakte.

import { FUNKTIONEN, istFunktion, istVerwaltungsFunktion } from '@/lib/funktionen'

export const IMPORT_FORMAT = 'nidau-mitarbeiter-import-1'
export const IMPORT_DATEINAME = 'mitarbeitende.json'

/** Zivilstände wie in der Personalakte (AccountingSection). */
export const ZIVILSTAENDE = ['Ledig', 'Verheiratet', 'Eingetragene Partnerschaft', 'Getrennt', 'Geschieden', 'Verwitwet'] as const

/** Ordner der Personalakte, die ein importiertes Dokument bekommen kann. */
export const IMPORT_KATEGORIEN = ['vertrag', 'lohn', 'zeiterfassung', 'arztzeugnis', 'allgemein'] as const
export type ImportKategorie = (typeof IMPORT_KATEGORIEN)[number]

export type ImportDokument = {
  /** Dateiname im Ordner der Person (ohne Ordner) */
  datei: string
  /** Bezeichnung in der Personalakte, Standard aus dem Dateinamen */
  bezeichnung: string
  kategorie: ImportKategorie
}

export type ImportPerson = {
  name: string
  funktion: string
  pensum: number | null
  eintritt: string | null
  geburtstag: string | null
  adresse: string | null
  telefon: string | null
  ahv: string | null
  zivilstand: string | null
  kinder: number | null
  bruttolohn100: number | null
  monatslohn: number | null
  /** Ordner im ZIP, Standard der Name */
  ordner: string
  /** Angaben zu einzelnen Dateien (Bezeichnung, Kategorie); fehlt eine Datei hier, gilt der Standard aus dem Dateinamen */
  dokumente: Array<{ datei: string; bezeichnung?: string | null; kategorie?: string | null }>
  /** Hinweise, die beim Lesen aufgefallen sind (nicht blockierend) */
  hinweise: string[]
}

export type ImportDatei = {
  personen: ImportPerson[]
  /** Fehler, die den Import verhindern */
  fehler: string[]
}

const DATUM_RE = /^\d{4}-\d{2}-\d{2}$/
const DATUM_CH_RE = /^(\d{1,2})\.(\d{1,2})\.(\d{4})$/

export const normalisiereName = (s: unknown): string => String(s ?? '').replace(/\s+/g, ' ').trim()

/** Datum als ISO (yyyy-mm-dd) aus ISO oder Schweizer Schreibweise (dd.mm.yyyy); sonst null. */
export function datumIso(v: unknown): string | null {
  if (v == null || v === '') return null
  const s = String(v).trim()
  if (DATUM_RE.test(s)) return gueltigesDatum(s) ? s : null
  const m = s.match(DATUM_CH_RE)
  if (!m) return null
  const iso = `${m[3]}-${m[2].padStart(2, '0')}-${m[1].padStart(2, '0')}`
  return gueltigesDatum(iso) ? iso : null
}

function gueltigesDatum(iso: string): boolean {
  const d = new Date(`${iso}T12:00:00Z`)
  return !isNaN(d.getTime()) && d.toISOString().slice(0, 10) === iso
}

/** Zahl aus Zahl oder Text («80», «80 %», «5'800.00», «5800,50»); sonst null. */
export function zahl(v: unknown): number | null {
  if (v == null || v === '') return null
  if (typeof v === 'number') return Number.isFinite(v) ? v : null
  const s = String(v).replace(/['’\s%]/g, '').replace(',', '.')
  if (!/^-?\d+(\.\d+)?$/.test(s)) return null
  const n = parseFloat(s)
  return Number.isFinite(n) ? n : null
}

/** Zivilstand auf die Schreibweise der Personalakte bringen; unbekannt bleibt wie getippt. */
export function zivilstandNormalisiert(v: unknown): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const k = s.toLowerCase()
  const treffer = ZIVILSTAENDE.find(z => z.toLowerCase() === k)
  if (treffer) return treffer
  if (/^(ledig|single|unverheiratet)$/.test(k)) return 'Ledig'
  if (/^(verheiratet|verh\.?|married)$/.test(k)) return 'Verheiratet'
  if (/partnerschaft/.test(k)) return 'Eingetragene Partnerschaft'
  if (/^getrennt/.test(k)) return 'Getrennt'
  if (/^geschieden/.test(k)) return 'Geschieden'
  if (/^verwitwet/.test(k)) return 'Verwitwet'
  return s
}

/** AHV Nummer einheitlich mit Punkten (756.1234.5678.97); anderes bleibt wie getippt. */
export function ahvNormalisiert(v: unknown): string | null {
  const s = String(v ?? '').trim()
  if (!s) return null
  const ziffern = s.replace(/\D/g, '')
  if (ziffern.length === 13 && ziffern.startsWith('756')) {
    return `${ziffern.slice(0, 3)}.${ziffern.slice(3, 7)}.${ziffern.slice(7, 11)}.${ziffern.slice(11)}`
  }
  return s
}

const MIME_NACH_ENDUNG: Record<string, string> = {
  pdf: 'application/pdf',
  xls: 'application/vnd.ms-excel',
  xlsx: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
  doc: 'application/msword',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  heic: 'image/heic', heif: 'image/heif',
}

/** MIME Typ aus der Dateiendung, null für Dateien, die die Personalakte nicht kennt. */
export function mimeAusDateiname(name: string): string | null {
  const endung = name.toLowerCase().split('.').pop() ?? ''
  return MIME_NACH_ENDUNG[endung] ?? null
}

/** Ordner der Personalakte aus dem Dateinamen. */
export function kategorieAusDateiname(name: string): ImportKategorie {
  const n = name.toLowerCase()
  if (/vertrag|anstellung|kündigung|kuendigung|zusatzvereinbarung|pensum/.test(n)) return 'vertrag'
  if (/lohn|salär|salaer|gehalt|lohnausweis|bvg|pensionskasse/.test(n)) return 'lohn'
  if (/arzt|zeugnis|unfall|krank|attest/.test(n) && !/arbeitszeugnis/.test(n)) return 'arztzeugnis'
  if (/zeiterfassung|stempel|ferienkonto|arbeitszeit/.test(n)) return 'zeiterfassung'
  return 'allgemein'
}

/** Bezeichnung aus dem Dateinamen: ohne Endung, Unterstriche und Bindestriche als Leerzeichen. */
export function bezeichnungAusDateiname(name: string): string {
  const ohneEndung = name.replace(/\.[^.]+$/, '')
  return ohneEndung.replace(/[_]+/g, ' ').replace(/\s+/g, ' ').trim() || name
}

export const istImportKategorie = (v: unknown): v is ImportKategorie =>
  typeof v === 'string' && (IMPORT_KATEGORIEN as readonly string[]).includes(v)

type Roh = Record<string, unknown>
const feld = (o: Roh, ...namen: string[]): unknown => {
  for (const n of namen) if (o[n] != null && o[n] !== '') return o[n]
  return null
}

/** Die Import Datei lesen und prüfen. Nie werfen: Fehler stehen in `fehler`. */
export function parseImportDatei(text: string): ImportDatei {
  let roh: unknown
  try { roh = JSON.parse(text) } catch {
    return { personen: [], fehler: ['Die Datei mitarbeitende.json ist kein gültiges JSON.'] }
  }
  const o = (roh ?? {}) as Roh
  const liste = Array.isArray(o.mitarbeitende) ? o.mitarbeitende : Array.isArray(roh) ? roh : null
  if (!liste) return { personen: [], fehler: ['In der Datei fehlt die Liste «mitarbeitende».'] }
  if (o.format != null && o.format !== IMPORT_FORMAT) {
    return { personen: [], fehler: [`Unbekanntes Format «${String(o.format)}», erwartet wird «${IMPORT_FORMAT}».`] }
  }
  const fehler: string[] = []
  const personen: ImportPerson[] = []
  const namen = new Set<string>()
  liste.forEach((eintrag, i) => {
    const r = (eintrag ?? {}) as Roh
    const hinweise: string[] = []
    const name = normalisiereName(feld(r, 'name', 'full_name') ?? `${normalisiereName(r.vorname)} ${normalisiereName(r.nachname)}`)
    const nr = `Eintrag ${i + 1}${name ? ` (${name})` : ''}`
    if (name.length < 3) { fehler.push(`${nr}: Name fehlt (Vorname und Nachname).`); return }
    if (namen.has(name.toLowerCase())) { fehler.push(`${nr}: der Name kommt zweimal vor.`); return }
    namen.add(name.toLowerCase())
    const funktion = normalisiereName(feld(r, 'funktion', 'job_title'))
    if (!istFunktion(funktion)) { fehler.push(`${nr}: Funktion «${funktion || 'leer'}» unbekannt, erlaubt sind ${FUNKTIONEN.join(', ')}.`); return }
    if (istVerwaltungsFunktion(funktion)) { fehler.push(`${nr}: Admin und HR & Finanzen werden nicht importiert, sondern unter «Mitarbeiter hinzufügen» angelegt.`); return }
    const pensumRoh = feld(r, 'pensum')
    let pensum = zahl(pensumRoh)
    if (pensumRoh != null && pensum == null) { fehler.push(`${nr}: Pensum «${String(pensumRoh)}» ist keine Zahl.`); return }
    if (pensum != null && pensum > 0 && pensum <= 1) pensum = Math.round(pensum * 100)
    if (pensum != null && (pensum < 0 || pensum > 100)) { fehler.push(`${nr}: Pensum ${pensum} liegt nicht zwischen 0 und 100.`); return }
    if (pensum != null) pensum = Math.round(pensum)
    const datumFeld = (schluessel: string[], text: string): string | null | undefined => {
      const v = feld(r, ...schluessel)
      if (v == null) return null
      const iso = datumIso(v)
      if (!iso) { fehler.push(`${nr}: ${text} «${String(v)}» ist kein Datum (dd.mm.yyyy oder yyyy-mm-dd).`); return undefined }
      return iso
    }
    const eintritt = datumFeld(['eintritt', 'eintrittsdatum'], 'Eintrittsdatum')
    const geburtstag = datumFeld(['geburtstag', 'geburtsdatum', 'birthday'], 'Geburtsdatum')
    if (eintritt === undefined || geburtstag === undefined) return
    const kinderRoh = feld(r, 'kinder', 'children_count')
    const kinder = zahl(kinderRoh)
    if (kinderRoh != null && (kinder == null || kinder < 0 || !Number.isInteger(kinder))) { fehler.push(`${nr}: Anzahl Kinder «${String(kinderRoh)}» ist keine ganze Zahl.`); return }
    const brutto = zahl(feld(r, 'bruttolohn100', 'bruttolohn_100'))
    const monatslohn = zahl(feld(r, 'monatslohn'))
    if (brutto != null && brutto < 0) { fehler.push(`${nr}: Bruttolohn 100 % ist negativ.`); return }
    if (monatslohn != null && monatslohn < 0) { fehler.push(`${nr}: Monatslohn ist negativ.`); return }
    const dokumente: ImportPerson['dokumente'] = []
    const dokRoh = Array.isArray(r.dokumente) ? r.dokumente : []
    for (const d of dokRoh) {
      const dr = (d ?? {}) as Roh
      const datei = normalisiereName(feld(dr, 'datei', 'file'))
      if (!datei) { hinweise.push('Ein Dokument ohne Dateiname wurde übersprungen.'); continue }
      const kategorie = dr.kategorie == null ? null : String(dr.kategorie)
      if (kategorie != null && !istImportKategorie(kategorie)) { hinweise.push(`Dokument «${datei}»: Ordner «${kategorie}» unbekannt, es gilt der Standard aus dem Dateinamen.`) }
      dokumente.push({ datei, bezeichnung: dr.bezeichnung == null ? null : String(dr.bezeichnung), kategorie: istImportKategorie(kategorie) ? kategorie : null })
    }
    if (pensum == null) hinweise.push('Kein Pensum angegeben.')
    if (!eintritt) hinweise.push('Kein Eintrittsdatum angegeben.')
    personen.push({
      name, funktion, pensum, eintritt: eintritt ?? null, geburtstag: geburtstag ?? null,
      adresse: normalisiereName(feld(r, 'adresse', 'address')) || null,
      telefon: normalisiereName(feld(r, 'telefon', 'phone', 'handy')) || null,
      ahv: ahvNormalisiert(feld(r, 'ahv', 'ahv_nummer', 'ahvNummer')),
      zivilstand: zivilstandNormalisiert(feld(r, 'zivilstand', 'marital_status')),
      kinder, bruttolohn100: brutto, monatslohn,
      ordner: normalisiereName(feld(r, 'ordner')) || name,
      dokumente, hinweise,
    })
  })
  if (personen.length === 0 && fehler.length === 0) fehler.push('Die Liste «mitarbeitende» ist leer.')
  return { personen, fehler }
}

/** Dateien im Ordner einer Person den Angaben zuordnen: jede Datei im Ordner
 *  wird ein Dokument, Bezeichnung und Ordner aus den Angaben oder dem
 *  Dateinamen; Dateien mit unbekannter Endung werden gemeldet, nicht
 *  importiert. `dateien` sind die Pfade im ZIP (mit Ordner). */
export function dokumenteZuordnen(person: ImportPerson, dateien: string[]): { dokumente: ImportDokument[]; uebersprungen: string[]; fehlend: string[] } {
  const ordner = person.ordner.replace(/^\/+|\/+$/g, '')
  const praefixe = [`${ordner}/`, `${ordner.toLowerCase()}/`]
  const imOrdner = dateien
    .filter(p => !p.endsWith('/') && !/(^|\/)(\.|__MACOSX)/.test(p))
    .filter(p => praefixe.some(pf => p.toLowerCase().startsWith(pf.toLowerCase())))
  const dokumente: ImportDokument[] = []
  const uebersprungen: string[] = []
  for (const pfad of imOrdner) {
    const datei = pfad.slice(pfad.lastIndexOf('/') + 1)
    if (datei.toLowerCase() === IMPORT_DATEINAME) continue
    if (!mimeAusDateiname(datei)) { uebersprungen.push(datei); continue }
    const angabe = person.dokumente.find(d => d.datei.toLowerCase() === datei.toLowerCase())
    dokumente.push({
      datei: pfad,
      bezeichnung: normalisiereName(angabe?.bezeichnung) || bezeichnungAusDateiname(datei),
      kategorie: angabe?.kategorie && istImportKategorie(angabe.kategorie) ? angabe.kategorie : kategorieAusDateiname(datei),
    })
  }
  const vorhanden = new Set(dokumente.map(d => d.datei.slice(d.datei.lastIndexOf('/') + 1).toLowerCase()))
  const fehlend = person.dokumente.map(d => d.datei).filter(d => !vorhanden.has(d.toLowerCase()) && !uebersprungen.some(u => u.toLowerCase() === d.toLowerCase()))
  return { dokumente, uebersprungen, fehlend }
}

/** Kurzer Text, wie viele Angaben eine Person mitbringt (für die Vorschau). */
export function angabenText(p: ImportPerson): string {
  const teile: string[] = []
  if (p.pensum != null) teile.push(`${p.pensum} %`)
  if (p.eintritt) teile.push(`Eintritt ${p.eintritt.slice(8, 10)}.${p.eintritt.slice(5, 7)}.${p.eintritt.slice(0, 4)}`)
  const persoenlich = [p.geburtstag, p.adresse, p.telefon, p.ahv, p.zivilstand, p.kinder != null ? 'x' : null].filter(Boolean).length
  if (persoenlich > 0) teile.push(`${persoenlich} persönliche Angabe${persoenlich === 1 ? '' : 'n'}`)
  if (p.bruttolohn100 != null || p.monatslohn != null) teile.push('Lohn')
  return teile.join(' · ') || 'nur Name und Funktion'
}
