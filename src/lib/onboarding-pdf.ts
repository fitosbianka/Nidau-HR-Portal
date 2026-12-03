// Personalblatt als ausfüllbares PDF (Formularfelder) mit dem Logo der
// Praxis, und das Lesen eines digital ausgefüllten Personalblatts. Das
// Formular wird der Kandidatin per E-Mail geschickt, sie füllt es am
// Computer oder Handy aus und schickt es zurück; der Import liest die
// Felder und legt daraus das Profil an. Nur auf dem Server verwenden.

import { PDFDocument, PDFTextField, PDFDropdown, PDFRadioGroup, PDFCheckBox, StandardFonts, rgb } from 'pdf-lib'
import { PERSONALBLATT_FELDER, PERSONALBLATT_KEYS, leeresPersonalblatt, anzahlAusgefuellt, type Personalblatt } from './onboarding'

export type PersonalblattPraxis = { firma: string; kurz: string; domain: string; logoPngBase64: string }

const REFERENZ_FELD = 'referenz'

const hx = (h: string) => rgb(parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255)
const C = {
  page: hx('#FDFDFC'), ink: hx('#4B4653'), gray: hx('#8A8492'), teal: hx('#5F8F86'),
  lineDiv: hx('#D9D4DF'), lineSoft: hx('#EFEDF1'), feldRand: hx('#B9B3C0'), feld: hx('#F6F4F8'),
}
const PW = 595.28, PH = 841.89
const PADX = 42
const CW = PW - 2 * PADX
const LABEL_W = 168

/** Nur Zeichen, die die Standardschrift (WinAnsi) kennt */
const sane = (t: string) => String(t ?? '').replace(/[^\x20-\x7E -ÿ]/g, '')

const fmtHeute = (iso: string) => `${iso.slice(8, 10)}.${iso.slice(5, 7)}.${iso.slice(0, 4)}`

export type PersonalblattErzeugen = {
  praxis: PersonalblattPraxis
  /** Kandidaten ID als Referenz im Formular (null für ein leeres Blatt) */
  referenz: string | null
  /** Vorbelegte Felder (Name, Vorname, E-Mail …) */
  vorgabe: Partial<Personalblatt>
  /** Zürcher Datum YYYY-MM-DD für die Kopfzeile */
  heute: string
}

/** Erzeugt das ausfüllbare Personalblatt (eine A4 Seite). */
export async function erzeugePersonalblatt(p: PersonalblattErzeugen): Promise<Uint8Array> {
  const doc = await PDFDocument.create()
  doc.setTitle(`Personalblatt ${p.praxis.kurz}`)
  doc.setAuthor(p.praxis.firma)
  doc.setCreationDate(new Date())
  const reg = await doc.embedFont(StandardFonts.Helvetica)
  const bold = await doc.embedFont(StandardFonts.HelveticaBold)
  const logo = await doc.embedPng(Buffer.from(p.praxis.logoPngBase64, 'base64'))
  const page = doc.addPage([PW, PH])
  page.drawRectangle({ x: 0, y: 0, width: PW, height: PH, color: C.page })
  const form = doc.getForm()

  // Kopf: Logo links, Meta rechts
  const yTop = PH - 34
  const imgW = 96
  const imgH = imgW * logo.height / logo.width
  page.drawImage(logo, { x: PADX - 4, y: yTop - imgH + 6, width: imgW, height: imgH })
  const rechts = (t: string, yy: number, size: number, font = reg, color = C.gray) => {
    const w = font.widthOfTextAtSize(sane(t), size)
    page.drawText(sane(t), { x: PADX + CW - w, y: yy, size, font, color })
  }
  rechts(`Erstellt am ${fmtHeute(p.heute)}`, yTop - 8, 8.25)
  rechts('Vertraulich · Personaldossier', yTop - 20.5, 8.25)

  // Titel
  const eyebrowY = yTop - imgH - 30
  const eyebrow = 'NEUE MITARBEITERIN / NEUER MITARBEITER'
  let cx = PADX
  for (const ch of eyebrow) { page.drawText(ch, { x: cx, y: eyebrowY, size: 8.25, font: bold, color: C.teal }); cx += bold.widthOfTextAtSize(ch, 8.25) + 1.8 }
  const h1Y = eyebrowY - 26
  page.drawText('Personalblatt', { x: PADX, y: h1Y, size: 22.5, font: bold, color: C.ink })
  rechts(p.praxis.firma, h1Y + 1, 11, bold, C.ink)
  page.drawLine({ start: { x: PADX, y: h1Y - 12 }, end: { x: PADX + CW, y: h1Y - 12 }, thickness: 1.5, color: C.lineDiv })

  // Anleitung
  let y = h1Y - 30
  const intro = [
    'Bitte alle Felder direkt am Computer oder Handy ausfüllen, die Datei speichern und',
    `per E-Mail an die Praxis zurücksenden. Die Angaben dienen der Anstellung (Vertrag, Lohn,`,
    'Sozialversicherungen) und werden vertraulich in der Personalakte aufbewahrt.',
  ]
  for (const z of intro) { page.drawText(sane(z), { x: PADX, y, size: 9.5, font: reg, color: C.gray }); y -= 13 }
  y -= 12

  // Felder
  const feldX = PADX + LABEL_W
  const feldW = CW - LABEL_W
  const leer = leeresPersonalblatt()
  for (const f of PERSONALBLATT_FELDER) {
    const wert = (p.vorgabe[f.key] ?? leer[f.key]).trim()
    const h = f.art === 'mehrzeilig' ? 34 : 21
    page.drawText(sane(f.label), { x: PADX, y: y - h + 7, size: 10, font: bold, color: C.ink })
    if (f.art === 'wahl') {
      const rg = form.createRadioGroup(f.key)
      let ox = feldX
      for (const opt of f.optionen ?? []) {
        rg.addOptionToPage(opt, page, { x: ox, y: y - h + 4, width: 13, height: 13, borderWidth: 0.75, borderColor: C.feldRand, backgroundColor: C.feld })
        page.drawText(sane(opt), { x: ox + 18, y: y - h + 7, size: 10, font: reg, color: C.ink })
        ox += 18 + reg.widthOfTextAtSize(opt, 10) + 22
      }
      if (wert && (f.optionen ?? []).includes(wert)) rg.select(wert)
    } else if (f.art === 'auswahl') {
      const dd = form.createDropdown(f.key)
      dd.addOptions([...(f.optionen ?? [])])
      dd.enableEditing()
      dd.addToPage(page, { x: feldX, y: y - h, width: feldW, height: h, borderWidth: 0.75, borderColor: C.feldRand, backgroundColor: C.feld, font: reg })
      dd.setFontSize(10)
      if (wert) dd.select(wert)
    } else {
      const tf = form.createTextField(f.key)
      if (f.art === 'mehrzeilig') tf.enableMultiline()
      tf.addToPage(page, { x: feldX, y: y - h, width: feldW, height: h, borderWidth: 0.75, borderColor: C.feldRand, backgroundColor: C.feld, font: reg })
      tf.setFontSize(10)
      if (wert) tf.setText(sane(wert))
      if (f.hinweis && !wert) page.drawText(sane(f.hinweis), { x: feldX, y: y - h - 8, size: 7, font: reg, color: C.gray })
    }
    y -= h + (f.hinweis && !wert ? 15 : 9)
  }

  // Fuss: Firma links, Referenz rechts (Formularfeld, nur lesbar)
  page.drawLine({ start: { x: PADX, y: 46 }, end: { x: PADX + CW, y: 46 }, thickness: 0.75, color: C.lineSoft })
  page.drawText(sane(`${p.praxis.firma} · `), { x: PADX, y: 32, size: 7.5, font: reg, color: C.gray })
  const w1 = reg.widthOfTextAtSize(sane(`${p.praxis.firma} · `), 7.5)
  page.drawText(sane(p.praxis.domain), { x: PADX + w1, y: 32, size: 7.5, font: reg, color: C.teal })
  if (p.referenz) {
    const rf = form.createTextField(REFERENZ_FELD)
    rf.addToPage(page, { x: PADX + CW - 230, y: 28, width: 230, height: 12, borderWidth: 0, backgroundColor: C.page, textColor: C.gray, font: reg })
    rf.setFontSize(7)
    rf.setText(p.referenz)
    rf.enableReadOnly()
    rechts('Referenz', 42, 7, reg, C.gray)
  }

  form.updateFieldAppearances(reg)
  return doc.save()
}

export type GelesenesPersonalblatt = {
  /** Kandidaten ID aus dem Formular, wenn vorhanden */
  referenz: string | null
  daten: Personalblatt
  ausgefuellt: number
}

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$|^vorlage-[a-z0-9-]+$|^vk-\d+$/i

/** Liest ein ausgefülltes Personalblatt. Wirft einen Fehler mit deutscher
 *  Meldung, wenn die Datei kein PDF oder kein Formular des Portals ist. */
export async function lesePersonalblatt(bytes: Uint8Array): Promise<GelesenesPersonalblatt> {
  let doc: PDFDocument
  try {
    doc = await PDFDocument.load(bytes, { ignoreEncryption: true, updateMetadata: false })
  } catch {
    throw new Error('Die Datei konnte nicht als PDF gelesen werden. Bitte das ausgefüllte Personalblatt als PDF hochladen.')
  }
  let form
  try { form = doc.getForm() } catch { form = null }
  const felder = form ? form.getFields() : []
  if (!form || felder.length === 0) {
    throw new Error('Die Datei enthält keine Formularfelder. Das Personalblatt muss digital ausgefüllt und als PDF gespeichert werden (nicht gedruckt, gescannt oder fotografiert).')
  }
  const namen = new Set(felder.map(f => f.getName()))
  const bekannt = PERSONALBLATT_KEYS.filter(k => namen.has(k)).length
  if (bekannt < 3) {
    throw new Error('Das ist kein Personalblatt dieses Portals: die Formularfelder passen nicht. Bitte das Formular aus dem Onboarding Prozess verwenden.')
  }
  const daten = leeresPersonalblatt()
  for (const k of PERSONALBLATT_KEYS) {
    const feld = form.getFieldMaybe(k)
    if (!feld) continue
    if (feld instanceof PDFTextField) daten[k] = (feld.getText() ?? '').trim()
    else if (feld instanceof PDFDropdown) daten[k] = (feld.getSelected()[0] ?? '').trim()
    else if (feld instanceof PDFRadioGroup) daten[k] = (feld.getSelected() ?? '').trim()
    else if (feld instanceof PDFCheckBox) daten[k] = feld.isChecked() ? 'Ja' : ''
  }
  let referenz: string | null = null
  const rf = form.getFieldMaybe(REFERENZ_FELD)
  if (rf instanceof PDFTextField) {
    const t = (rf.getText() ?? '').trim()
    if (UUID_RE.test(t)) referenz = t
  }
  return { referenz, daten, ausgefuellt: anzahlAusgefuellt(daten) }
}

/** Zum Testen und für die Vorlage: ein Formular mit Werten füllen, wie es
 *  eine Kandidatin am Computer tut. */
export async function fuellePersonalblatt(bytes: Uint8Array, werte: Partial<Personalblatt>): Promise<Uint8Array> {
  const doc = await PDFDocument.load(bytes)
  const form = doc.getForm()
  for (const [k, v] of Object.entries(werte)) {
    const feld = form.getFieldMaybe(k)
    if (!feld || v == null) continue
    if (feld instanceof PDFTextField) feld.setText(v)
    else if (feld instanceof PDFDropdown) feld.select(v)
    else if (feld instanceof PDFRadioGroup) feld.select(v)
  }
  return doc.save()
}
