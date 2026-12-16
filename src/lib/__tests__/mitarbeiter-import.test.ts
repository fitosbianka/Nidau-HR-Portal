import { describe, expect, it } from 'vitest'
import {
  parseImportDatei, dokumenteZuordnen, datumIso, zahl, zivilstandNormalisiert, ahvNormalisiert,
  kategorieAusDateiname, bezeichnungAusDateiname, mimeAusDateiname, angabenText, IMPORT_FORMAT,
} from '@/lib/mitarbeiter-import'

describe('Mitarbeiter Import: Datei lesen', () => {
  it('liest Angaben in beiden Datumsformaten, Pensum als Zahl oder Text, Zivilstand und AHV normalisiert', () => {
    const text = JSON.stringify({ format: IMPORT_FORMAT, mitarbeitende: [{
      name: ' Anna  Muster ', funktion: 'DA', pensum: '80 %', eintritt: '01.08.2024', geburtstag: '1990-05-12',
      adresse: 'Musterstrasse 1, 2560 Nidau', telefon: '079 000 00 00', ahv: '7560000000000', zivilstand: 'verheiratet', kinder: 2,
      bruttolohn100: "5'800.00", monatslohn: 4640,
      dokumente: [{ datei: 'Arbeitsvertrag.pdf', bezeichnung: 'Arbeitsvertrag 2024', kategorie: 'vertrag' }, { datei: 'Foto.png', kategorie: 'unbekannt' }],
    }] })
    const d = parseImportDatei(text)
    expect(d.fehler).toEqual([])
    expect(d.personen).toHaveLength(1)
    const p = d.personen[0]
    expect(p.name).toBe('Anna Muster')
    expect(p.pensum).toBe(80)
    expect(p.eintritt).toBe('2024-08-01')
    expect(p.geburtstag).toBe('1990-05-12')
    expect(p.ahv).toBe('756.0000.0000.00')
    expect(p.zivilstand).toBe('Verheiratet')
    expect(p.kinder).toBe(2)
    expect(p.bruttolohn100).toBe(5800)
    expect(p.monatslohn).toBe(4640)
    expect(p.ordner).toBe('Anna Muster')
    expect(p.dokumente).toHaveLength(2)
    expect(p.dokumente[1].kategorie).toBeNull()
    expect(p.hinweise.some(h => h.includes('unbekannt'))).toBe(true)
    expect(angabenText(p)).toContain('80 %')
  })
  it('meldet Fehler statt zu werfen: ungültiges JSON, fehlende Liste, falsches Format, unbekannte Funktion, Verwaltung, doppelte Namen, falsche Daten', () => {
    expect(parseImportDatei('{').fehler[0]).toMatch(/kein gültiges JSON/)
    expect(parseImportDatei('{"x":1}').fehler[0]).toMatch(/fehlt die Liste/)
    expect(parseImportDatei('{"format":"anders","mitarbeitende":[]}').fehler[0]).toMatch(/Unbekanntes Format/)
    expect(parseImportDatei('{"mitarbeitende":[]}').fehler[0]).toMatch(/leer/)
    const d = parseImportDatei(JSON.stringify({ mitarbeitende: [
      { name: 'Eva Test', funktion: 'Zahnarzt' },
      { name: 'Bianka Fitos', funktion: 'Admin' },
      { name: 'Lea Test', funktion: 'DA' },
      { name: 'lea test', funktion: 'DA' },
      { name: 'Mia Test', funktion: 'DA', eintritt: '31.02.2024' },
      { name: 'Pia Test', funktion: 'DA', pensum: 'viel' },
      { name: 'Ida Test', funktion: 'DH', pensum: 0.6, eintritt: '2024-01-01' },
    ] }))
    expect(d.fehler.some(f => f.includes('Eva Test') && f.includes('unbekannt'))).toBe(true)
    expect(d.fehler.some(f => f.includes('Bianka Fitos') && f.includes('nicht importiert'))).toBe(true)
    expect(d.fehler.some(f => f.includes('zweimal'))).toBe(true)
    expect(d.fehler.some(f => f.includes('Mia Test') && f.includes('kein Datum'))).toBe(true)
    expect(d.fehler.some(f => f.includes('Pia Test') && f.includes('keine Zahl'))).toBe(true)
    // Ida ist gültig (0.6 heisst 60 %), steht trotzdem in der Liste; importiert wird wegen der Fehler nichts
    expect(d.personen.map(p => p.name)).toEqual(['Lea Test', 'Ida Test'])
    expect(d.personen[1].pensum).toBe(60)
  })
  it('Hilfsfunktionen: Datum, Zahl, Zivilstand, AHV, MIME', () => {
    expect(datumIso('05.01.2026')).toBe('2026-01-05')
    expect(datumIso('2026-01-05')).toBe('2026-01-05')
    expect(datumIso('30.02.2026')).toBeNull()
    expect(datumIso('')).toBeNull()
    expect(zahl("5'800.50")).toBe(5800.5)
    expect(zahl('80 %')).toBe(80)
    expect(zahl('abc')).toBeNull()
    expect(zivilstandNormalisiert('LEDIG')).toBe('Ledig')
    expect(zivilstandNormalisiert('eingetragene Partnerschaft')).toBe('Eingetragene Partnerschaft')
    expect(zivilstandNormalisiert('anders')).toBe('anders')
    expect(ahvNormalisiert('756.1234.5678.97')).toBe('756.1234.5678.97')
    expect(ahvNormalisiert('123')).toBe('123')
    expect(mimeAusDateiname('Vertrag.PDF')).toBe('application/pdf')
    expect(mimeAusDateiname('Bild.HEIC')).toBe('image/heic')
    expect(mimeAusDateiname('notiz.txt')).toBeNull()
  })
})

describe('Mitarbeiter Import: Dokumente zuordnen', () => {
  const person = parseImportDatei(JSON.stringify({ mitarbeitende: [{
    name: 'Anna Muster', funktion: 'DA', dokumente: [{ datei: 'Arbeitsvertrag.pdf', bezeichnung: 'Arbeitsvertrag 2024' }, { datei: 'Fehlt.pdf' }],
  }] })).personen[0]
  it('nimmt jede bekannte Datei im Ordner der Person, Bezeichnung aus den Angaben oder dem Dateinamen, Ordner aus dem Dateinamen', () => {
    const z = dokumenteZuordnen(person, [
      'Anna Muster/', 'Anna Muster/Arbeitsvertrag.pdf', 'Anna Muster/Lohnausweis_2025.pdf', 'Anna Muster/Arztzeugnis Juni.jpg',
      'Anna Muster/Notizen.txt', 'Anna Muster/.DS_Store', '__MACOSX/Anna Muster/._Arbeitsvertrag.pdf', 'Beat Test/Vertrag.pdf', 'mitarbeitende.json',
    ])
    expect(z.dokumente.map(d => [d.datei, d.bezeichnung, d.kategorie])).toEqual([
      ['Anna Muster/Arbeitsvertrag.pdf', 'Arbeitsvertrag 2024', 'vertrag'],
      ['Anna Muster/Lohnausweis_2025.pdf', 'Lohnausweis 2025', 'lohn'],
      ['Anna Muster/Arztzeugnis Juni.jpg', 'Arztzeugnis Juni', 'arztzeugnis'],
    ])
    expect(z.uebersprungen).toEqual(['Notizen.txt'])
    expect(z.fehlend).toEqual(['Fehlt.pdf'])
  })
  it('Kategorie und Bezeichnung aus dem Dateinamen', () => {
    expect(kategorieAusDateiname('Arbeitsvertrag_2024.pdf')).toBe('vertrag')
    expect(kategorieAusDateiname('Lohnausweis 2025.pdf')).toBe('lohn')
    expect(kategorieAusDateiname('Arztzeugnis.pdf')).toBe('arztzeugnis')
    expect(kategorieAusDateiname('Arbeitszeugnis.pdf')).toBe('allgemein')
    expect(kategorieAusDateiname('Ferienkonto 2025.pdf')).toBe('zeiterfassung')
    expect(kategorieAusDateiname('Personalblatt.pdf')).toBe('allgemein')
    expect(bezeichnungAusDateiname('Personalblatt_Anna_Muster.pdf')).toBe('Personalblatt Anna Muster')
  })
})
