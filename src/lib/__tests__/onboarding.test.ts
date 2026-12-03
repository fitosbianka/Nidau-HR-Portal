import { describe, it, expect } from 'vitest'
import {
  kandidatEingabePruefen, kandidatAusZeile, kandidatenNachPosition, kommendeBesprechungen, statusZaehlung,
  alterAm, besprechungText, datumAusText, ahvNormalisieren, ibanAusText, zivilstandNormalisieren,
  profilAusPersonalblatt, personalblattPruefen, personalblattAusKandidat, leeresPersonalblatt,
  personalblattDateiname, personalblattAusJson, tabelleFehlt, KANDIDAT_POSITIONEN, type Kandidat,
} from '../onboarding'
import { erzeugePersonalblatt, lesePersonalblatt, fuellePersonalblatt } from '../onboarding-pdf'
import { PERSONALBLATT_PRAXIS } from '../onboarding-praxis'

const zeile = (extra: Record<string, unknown> = {}) => ({
  id: 'k1', vorname: 'Anna', nachname: 'Muster', position: 'DA', status: 'kontaktiert', created_at: '2026-12-01T10:00:00Z', ...extra,
})

describe('Onboarding, Kandidaten', () => {
  it('prüft die Eingabe und bereinigt sie', () => {
    const r = kandidatEingabePruefen({ vorname: ' Anna ', nachname: 'Muster', position: 'DA', email: 'Anna@Example.ch', besprechung_datum: '2026-12-10', besprechung_zeit: '14.30', status: 'gespraech' })
    expect('ok' in r && r.ok.vorname).toBe('Anna')
    expect('ok' in r && r.ok.email).toBe('anna@example.ch')
    expect('ok' in r && r.ok.besprechung_zeit).toBe('14:30')
    expect(kandidatEingabePruefen({ vorname: 'A', nachname: '', position: 'DA' })).toEqual({ error: 'Bitte Vorname und Nachname eingeben.' })
    expect(kandidatEingabePruefen({ vorname: 'A', nachname: 'B', position: 'Chef' })).toEqual({ error: 'Unbekannte Position.' })
    expect(kandidatEingabePruefen({ vorname: 'A', nachname: 'B', position: 'DA', besprechung_zeit: '9:00' })).toEqual({ error: 'Besprechung: zur Zeit gehört ein Datum.' })
    expect(kandidatEingabePruefen({ vorname: 'A', nachname: 'B', position: 'DA', geburtsdatum: '31.12.1990' })).toEqual({ error: 'Geburtsdatum: bitte ein gültiges Datum eingeben.' })
  })

  it('liest Zeilen tolerant und rechnet das Alter', () => {
    const k = kandidatAusZeile(zeile({ geburtsdatum: '1998-12-04', status: 'unbekannt', personalblatt: { name: 'Muster' } }))
    expect(k.status).toBe('kontaktiert')
    expect(k.personalblatt?.name).toBe('Muster')
    expect(alterAm('1998-12-04', '2026-12-03')).toBe(27)
    expect(alterAm('1998-12-03', '2026-12-03')).toBe(28)
    expect(alterAm(null, '2026-12-03')).toBeNull()
    expect(besprechungText({ besprechung_datum: '2026-12-10', besprechung_zeit: '14:30' })).toBe('10.12.2026, 14.30 Uhr')
    expect(besprechungText({ besprechung_datum: '2026-12-10', besprechung_zeit: null })).toBe('10.12.2026')
  })

  it('gruppiert nach Position in der Reihenfolge des Portals', () => {
    const ks: Kandidat[] = [
      kandidatAusZeile(zeile({ id: 'a', position: 'Lernende', nachname: 'Zeller' })),
      kandidatAusZeile(zeile({ id: 'b', position: 'DA', nachname: 'Berger' })),
      kandidatAusZeile(zeile({ id: 'c', position: 'DA', nachname: 'Aebi', besprechung_datum: '2026-12-15' })),
      kandidatAusZeile(zeile({ id: 'd', position: 'Praxismanagerin' })),
      kandidatAusZeile(zeile({ id: 'e', position: 'ZAZ', status: 'nicht_geeignet' })),
    ]
    const g = kandidatenNachPosition(ks, KANDIDAT_POSITIONEN)
    expect(g.map(x => x.position)).toEqual(['DA', 'ZAZ', 'Lernende', 'Weitere'])
    expect(KANDIDAT_POSITIONEN).not.toContain('Admin')
    expect(KANDIDAT_POSITIONEN).not.toContain('HR & Finanzen')
    // mit Besprechung zuerst, dann nach Name
    expect(g[0].kandidaten.map(k => k.id)).toEqual(['c', 'b'])
    expect(kommendeBesprechungen(ks, '2026-12-03').map(k => k.id)).toEqual(['c'])
    expect(statusZaehlung(ks)).toEqual({ kontaktiert: 4, gespraech: 0, nicht_geeignet: 1, zusage: 0 })
  })

  it('erkennt die fehlende Tabelle', () => {
    expect(tabelleFehlt({ code: 'PGRST205', message: "Could not find the table 'public.kandidaten' in the schema cache" })).toBe(true)
    expect(tabelleFehlt({ code: '42P01', message: 'relation "public.kandidaten" does not exist' })).toBe(true)
    expect(tabelleFehlt({ message: 'permission denied' })).toBe(false)
    expect(tabelleFehlt(null)).toBe(false)
  })
})

describe('Onboarding, Personalblatt', () => {
  it('liest Datum, AHV Nummer, IBAN und Zivilstand aus Freitext', () => {
    expect(datumAusText('14.03.1990')).toBe('1990-03-14')
    expect(datumAusText('4.3.1990')).toBe('1990-03-04')
    expect(datumAusText('1990-03-14')).toBe('1990-03-14')
    expect(datumAusText('31.02.1990')).toBeNull()
    expect(datumAusText('März 1990')).toBeNull()
    expect(ahvNormalisieren('756.1234.5678.97')).toBe('756.1234.5678.97')
    expect(ahvNormalisieren('7561234567897')).toBe('756.1234.5678.97')
    expect(ahvNormalisieren('756.1234.5678.90')).toBeNull()
    expect(ahvNormalisieren('123.4567.8901.23')).toBeNull()
    expect(ibanAusText('CH93 0076 2011 6238 5295 7, Raiffeisen')).toBe('CH93 0076 2011 6238 5295 7')
    expect(ibanAusText('ch9300762011623852957 UBS')).toBe('CH93 0076 2011 6238 5295 7')
    expect(ibanAusText('Raiffeisen Bern')).toBeNull()
    expect(zivilstandNormalisieren('verheiratet')).toBe('Verheiratet')
    expect(zivilstandNormalisieren('ledig')).toBe('Ledig')
    expect(zivilstandNormalisieren('')).toBeNull()
  })

  it('leitet die Profilfelder ab und meldet Lücken', () => {
    const pb = { ...leeresPersonalblatt(), name: 'Muster', vorname: 'Anna', adresse: 'Hauptstrasse 1', plz_ort: '2560 Nidau', ahv_nummer: '756.1234.5678.97', geburtsdatum: '14.03.1990', nationalitaet: 'Schweiz', iban_bank: 'CH93 0076 2011 6238 5295 7 Raiffeisen', handynummer: '079 123 45 67', email: 'Anna@Example.ch', zivilstand: 'Ledig', anzahl_kinder: '2', kinderzulagen: 'Ja' }
    const profil = profilAusPersonalblatt(pb)
    expect(profil).toEqual({ full_name: 'Anna Muster', email: 'anna@example.ch', birthday: '1990-03-14', address: 'Hauptstrasse 1, 2560 Nidau', phone: '079 123 45 67', ahv_nummer: '756.1234.5678.97', marital_status: 'Ledig', children_count: 2 })
    expect(personalblattPruefen(pb)).toEqual([])
    const luecken = personalblattPruefen({ ...pb, ahv_nummer: '756.1234.5678.90', iban_bank: '', geburtsdatum: 'März 1990', anzahl_kinder: 'zwei' })
    expect(luecken[0]).toBe('Nicht ausgefüllt: IBAN und Bank.')
    expect(luecken.some(h => h.startsWith('Geburtsdatum'))).toBe(true)
    expect(luecken.some(h => h.startsWith('AHV Nummer'))).toBe(true)
    expect(luecken.some(h => h.startsWith('Anzahl Kinder'))).toBe(true)
  })

  it('belegt das Formular aus dem Pool vor und bildet den Dateinamen', () => {
    const v = personalblattAusKandidat({ vorname: 'Anna', nachname: 'Müller', geburtsdatum: '1990-03-14', email: 'a@b.ch', telefon: '079', adresse: 'Hauptstrasse 1, 2560 Nidau' })
    expect(v).toEqual({ name: 'Müller', vorname: 'Anna', geburtsdatum: '14.03.1990', email: 'a@b.ch', handynummer: '079', adresse: 'Hauptstrasse 1', plz_ort: '2560 Nidau' })
    expect(personalblattDateiname({ vorname: 'Anna', nachname: 'Müller' })).toBe('Personalblatt_Muller_Anna.pdf')
    expect(personalblattAusJson({ name: 'X', fremd: 1 })?.name).toBe('X')
    expect(personalblattAusJson({ fremd: 1 })).toBeNull()
    expect(personalblattAusJson('nein')).toBeNull()
  })

  it('erzeugt ein ausfüllbares PDF und liest es nach dem Ausfüllen zurück', async () => {
    const referenz = '11111111-2222-3333-4444-555555555555'
    const leer = await erzeugePersonalblatt({ praxis: PERSONALBLATT_PRAXIS, referenz, vorgabe: { name: 'Muster', vorname: 'Anna', email: 'anna@example.ch' }, heute: '2026-12-03' })
    expect(leer.length).toBeGreaterThan(1000)
    const vorab = await lesePersonalblatt(leer)
    expect(vorab.referenz).toBe(referenz)
    expect(vorab.daten.name).toBe('Muster')
    expect(vorab.daten.email).toBe('anna@example.ch')
    expect(vorab.ausgefuellt).toBe(3)

    const voll = await fuellePersonalblatt(leer, { adresse: 'Hauptstrasse 1', plz_ort: '2560 Nidau', ahv_nummer: '756.1234.5678.97', geburtsdatum: '14.03.1990', nationalitaet: 'Schweiz', zivilstand: 'Verheiratet', anzahl_kinder: '1', kinderzulagen: 'Ja', iban_bank: 'CH93 0076 2011 6238 5295 7 Raiffeisen', handynummer: '079 123 45 67' })
    const gelesen = await lesePersonalblatt(voll)
    expect(gelesen.referenz).toBe(referenz)
    expect(gelesen.daten.zivilstand).toBe('Verheiratet')
    expect(gelesen.daten.kinderzulagen).toBe('Ja')
    expect(gelesen.daten.plz_ort).toBe('2560 Nidau')
    expect(gelesen.ausgefuellt).toBe(13)
    expect(personalblattPruefen(gelesen.daten)).toEqual([])
    expect(profilAusPersonalblatt(gelesen.daten).birthday).toBe('1990-03-14')
  })

  it('weist fremde Dateien ab', async () => {
    await expect(lesePersonalblatt(new TextEncoder().encode('kein pdf'))).rejects.toThrow(/nicht als PDF/)
    const { PDFDocument } = await import('pdf-lib')
    const ohne = await PDFDocument.create(); ohne.addPage()
    await expect(lesePersonalblatt(await ohne.save())).rejects.toThrow(/keine Formularfelder/)
    const fremd = await PDFDocument.create(); const s = fremd.addPage(); fremd.getForm().createTextField('irgendwas').addToPage(s, { x: 10, y: 10, width: 100, height: 20 })
    await expect(lesePersonalblatt(await fremd.save())).rejects.toThrow(/kein Personalblatt/)
    const leerOhneReferenz = await erzeugePersonalblatt({ praxis: PERSONALBLATT_PRAXIS, referenz: null, vorgabe: {}, heute: '2026-12-03' })
    const r = await lesePersonalblatt(leerOhneReferenz)
    expect(r.referenz).toBeNull()
    expect(r.ausgefuellt).toBe(0)
  })
})
