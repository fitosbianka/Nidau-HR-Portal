import { describe, expect, it } from 'vitest'
import {
  betragLesen, chf, isoWoche, montagVon, wochenLabel, monatLabel, ordnerProMonat, offeneRechnungen,
  summenProMonat, summenProWoche, kennzahlen, achsenSchritte, rechnungAusZeile, dateiTypLabel, type Rechnung,
} from '@/lib/rechnungen'

const r = (id: string, bezahlt: string | null, betrag: number, bezeichnung = `Lieferant ${id}`, rechnungsdatum: string | null = null): Rechnung => ({
  id, bezeichnung, betrag, rechnungsdatum, bezahlt_am: bezahlt, datei_pfad: `p/${id}.pdf`, datei_name: `${id}.pdf`, datei_typ: 'application/pdf',
  datei_groesse: 1000, notiz: null, hochgeladen_von: null, created_at: `2026-10-0${id.length}T08:00:00Z`,
})

describe('Rechnungen: Beträge, Wochen und Monate', () => {
  it('liest Beträge in Schweizer Schreibweise und formatiert mit Apostroph', () => {
    expect(betragLesen("1'234.50")).toBe(1234.5)
    expect(betragLesen('1234,50')).toBe(1234.5)
    expect(betragLesen('CHF 12.–')).toBe(12)
    expect(betragLesen('Fr. 99')).toBe(99)
    expect(betragLesen('abc')).toBeNull()
    expect(betragLesen('-5')).toBeNull()
    expect(chf(12351.5)).toBe("CHF 12'351.50")
    expect(chf(7)).toBe('CHF 7.00')
    expect(chf(1234567.891)).toBe("CHF 1'234'567.89")
  })
  it('rechnet ISO Kalenderwochen auf dem Kalendertag, ohne Zeitzone', () => {
    expect(montagVon('2026-11-24')).toBe('2026-11-23')
    expect(montagVon('2026-11-22')).toBe('2026-11-16')   // Sonntag gehört zur Vorwoche
    expect(isoWoche('2026-11-24')).toEqual({ jahr: 2026, kw: 48 })
    expect(isoWoche('2027-01-01')).toEqual({ jahr: 2026, kw: 53 })   // 1. Januar 2027 ist ein Freitag in KW 53 von 2026
    expect(isoWoche('2026-01-01')).toEqual({ jahr: 2026, kw: 1 })
    expect(isoWoche('2025-12-29')).toEqual({ jahr: 2026, kw: 1 })
    expect(wochenLabel('2026-11-23')).toBe('KW 48, 23.11. bis 29.11.')
    expect(wochenLabel('2026-11-23', true)).toBe('KW 48')
    expect(monatLabel('2026-11')).toBe('November 2026')
    expect(monatLabel('2026-03', true)).toBe('Mär 26')
  })
})

describe('Rechnungen: offene Liste, Ordner und Auswertung', () => {
  const liste: Rechnung[] = [
    r('a', '2026-11-20', 120.5, 'Dental Depot'),
    r('b', '2026-11-03', 2400, 'Miete'),
    r('c', '2026-11-20', 80, 'Apotheke'),
    r('d', '2026-09-15', 310.25, 'Labor'),
    r('e', null, 45.9, 'Reinigung', '2026-11-10'),
    r('f', null, 999, 'Strom', '2026-10-28'),
  ]
  it('offene Rechnungen: älteste zuerst, nach Rechnungsdatum', () => {
    expect(offeneRechnungen(liste).map(x => x.id)).toEqual(['f', 'e'])
  })
  it('Ordner pro Zahlungsmonat, neuester zuerst, darin nach Zahlungstag und Name', () => {
    const o = ordnerProMonat(liste)
    expect(o.map(x => x.schluessel)).toEqual(['2026-11', '2026-09'])
    expect(o[0]).toMatchObject({ label: 'November 2026', anzahl: 3, summe: 2600.5 })
    expect(o[0].rechnungen.map(x => x.id)).toEqual(['b', 'c', 'a'])   // 03.11., dann 20.11. Apotheke vor Dental Depot
    expect(o[1].rechnungen.map(x => x.id)).toEqual(['d'])
  })
  it('Summen pro Monat lückenlos bis heute, pro Woche lückenlos', () => {
    const m = summenProMonat(liste, '2026-12-02')
    expect(m.map(x => [x.schluessel, x.summe, x.anzahl])).toEqual([['2026-09', 310.25, 1], ['2026-10', 0, 0], ['2026-11', 2600.5, 3], ['2026-12', 0, 0]])
    expect(m[0]).toMatchObject({ von: '2026-09-01', bis: '2026-09-30', label: 'September 2026', labelKurz: 'Sep 26' })
    const w = summenProWoche([r('x', '2026-11-03', 10), r('y', '2026-11-20', 5)], '2026-11-24')
    expect(w.map(x => x.schluessel)).toEqual(['2026-11-02', '2026-11-09', '2026-11-16', '2026-11-23'])
    expect(w.map(x => x.summe)).toEqual([10, 0, 5, 0])
    expect(w[2]).toMatchObject({ von: '2026-11-16', bis: '2026-11-22', labelKurz: 'KW 47' })
    expect(summenProMonat([r('z', null, 1)], '2026-11-24')).toEqual([])
  })
  it('Kennzahlen: offen, dieser Monat, dieses Jahr, letzte Zahlung', () => {
    expect(kennzahlen(liste, '2026-11-24')).toEqual({ offenAnzahl: 2, offenSumme: 1044.9, monatSumme: 2600.5, monatAnzahl: 3, jahrSumme: 2910.75, jahrAnzahl: 4, letzteZahlung: '2026-11-20' })
  })
  it('Achsenschritte sind runde Zahlen und reichen über den Höchstwert', () => {
    expect(achsenSchritte(2600.5)).toEqual([0, 1000, 2000, 3000])
    expect(achsenSchritte(80)).toEqual([0, 20, 40, 60, 80])
    expect(achsenSchritte(0)).toEqual([0])
  })
  it('liest Zeilen tolerant (Betrag als Text, Datum mit Zeit) und benennt Dateitypen', () => {
    const z = rechnungAusZeile({ id: 'q', datei_pfad: 'p/q.jpg', datei_name: 'Scan.jpg', betrag: '12.30', bezahlt_am: '2026-11-20T00:00:00', rechnungsdatum: null, created_at: '2026-11-01T10:00:00Z' })
    expect(z).toMatchObject({ betrag: 12.3, bezahlt_am: '2026-11-20', rechnungsdatum: null, bezeichnung: '', datei_name: 'Scan.jpg' })
    expect(rechnungAusZeile({ bezeichnung: 'ohne id' })).toBeNull()
    expect(dateiTypLabel('application/pdf', 'x.pdf')).toBe('PDF')
    expect(dateiTypLabel(null, 'foto.HEIC')).toBe('Bild')
    expect(dateiTypLabel('application/octet-stream', 'rechnung.xyz')).toBe('XYZ')
  })
})
