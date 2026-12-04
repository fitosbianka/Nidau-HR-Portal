// Vorlage-Modus: Beispieldaten für das Portal Nidau. Alle Namen und
// Zahlen sind frei erfunden — kein Bezug zu echten Personen oder einer
// anderen Praxis. Aufbau nach den Konventionen dieses Portals
// (Arbeitsplan-Codes, Standardwochen, Speicherformate der
// zeiterfassung_comments-Zeilen).
//
// Der Bestand wird einmal pro Prozess erzeugt (relativ zum heutigen Zürcher
// Datum) und lebt veränderbar im Speicher: Änderungen in der Präsentation
// wirken sofort, ein Neustart setzt alles zurück.

import { zurichHeute, zurichZuIso } from '@/lib/zeitzone'
import { istFeiertag } from '@/lib/feiertage'
import type { Datenbestand } from './mock'
import { VORLAGE_EMAIL, VORLAGE_USER_ID, VORLAGE_USER_NAME } from './konfig'

const JAHR = 2026
const LIVE_START = '2026-07-01'

// ── Beispielteam (frei erfunden) ─────────────────────────────────────────

type DemoPerson = {
  id: string
  name: string
  titel: 'ZAZ' | 'DH' | 'PA' | 'DA' | 'Leitende DA' | 'Lernende'
  pensum: number
  kuerzel: string
  reihe: number
  geburtstag: string
  monatslohn: number | null
  /** Standardwoche: ISO-Wochentag '1' (Mo) … '5' (Fr) → Arbeitsplan-Code.
   *  Behandler (ZAZ, DH, PA): fehlender Tag = freier Tag (nie «%»).
   *  Assistenz: «%» = frei, fehlend = keine Vorgabe. */
  woche: Record<string, string>
  /** Stempelt an der Stempeluhr (gemäss PRAXIS.zeiterfassungFunktionen:
   *  DA, Leitende DA, Lernende) */
  stempelt: boolean
  adresse: string
  telefon: string
  ferienStart: number | null
}

const TEAM: DemoPerson[] = [
  {
    id: 'demo-e1', name: 'Nina Nussbaum', titel: 'ZAZ', pensum: 80, kuerzel: 'NN', reihe: 1,
    geburtstag: '1988-03-14', monatslohn: null,
    woche: { '1': '1f', '2': '1t', '3': '1f', '4': '1f' },
    stempelt: false, adresse: 'Seestrasse 12, 2560 Nidau', telefon: '032 331 11 01',
    ferienStart: null,
  },
  {
    id: 'demo-e2', name: 'Marco Hofer', titel: 'ZAZ', pensum: 60, kuerzel: 'MH', reihe: 2,
    geburtstag: '1979-06-02', monatslohn: null,
    woche: { '2': '2t', '4': '2t', '5': '2f' },
    stempelt: false, adresse: 'Hauptstrasse 44, 2503 Biel', telefon: '032 331 11 02',
    ferienStart: null,
  },
  {
    id: 'demo-e3', name: 'Petra Keller', titel: 'DH', pensum: 80, kuerzel: 'PK', reihe: 3,
    geburtstag: '1990-02-21', monatslohn: 6900,
    woche: { '1': '4f', '2': '4t', '4': '4f', '5': '4f' },
    stempelt: false, adresse: 'Gartenweg 5, 2560 Nidau', telefon: '032 331 11 03',
    ferienStart: null,
  },
  {
    id: 'demo-e4', name: 'Sofia Ricci', titel: 'PA', pensum: 60, kuerzel: 'SR', reihe: 4,
    geburtstag: '1994-09-15', monatslohn: 5100,
    woche: { '1': '5t', '3': '5f', '5': '5t' },
    stempelt: false, adresse: 'Bahnhofstrasse 9, 2502 Biel', telefon: '032 331 11 04',
    ferienStart: null,
  },
  {
    id: 'demo-e5', name: 'Carla Steiner', titel: 'Leitende DA', pensum: 100, kuerzel: 'CS', reihe: 5,
    geburtstag: '1986-05-08', monatslohn: 5600,
    woche: { '1': '8', '2': '8', '3': '8', '4': '8', '5': '8' },
    stempelt: true, adresse: 'Lindenweg 2, 2560 Nidau', telefon: '032 331 11 05',
    ferienStart: 12,
  },
  {
    id: 'demo-e6', name: 'Aylin Demir', titel: 'DA', pensum: 100, kuerzel: 'AD', reihe: 6,
    geburtstag: '1998-07-30', monatslohn: 4800,
    woche: { '1': '1', '2': '1', '3': '1', '4': '2', '5': '2' },
    stempelt: true, adresse: 'Mattenstrasse 18, 2560 Nidau', telefon: '032 331 11 06',
    ferienStart: 10,
  },
  {
    id: 'demo-e7', name: 'Jana Vogel', titel: 'DA', pensum: 80, kuerzel: 'JV', reihe: 7,
    geburtstag: '1996-04-11', monatslohn: 3900,
    woche: { '1': '6', '2': '2', '3': '7', '4': '1', '5': '%' },
    stempelt: true, adresse: 'Dorfgasse 7, 2572 Sutz', telefon: '032 331 11 07',
    ferienStart: 8,
  },
  {
    id: 'demo-e8', name: 'Melanie Graf', titel: 'DA', pensum: 60, kuerzel: 'MG', reihe: 8,
    geburtstag: '1992-08-25', monatslohn: 2950,
    woche: { '1': '%', '2': '6', '3': '6', '4': '7', '5': '%' },
    stempelt: true, adresse: 'Schulweg 14, 2560 Nidau', telefon: '032 331 11 08',
    ferienStart: 6,
  },
  {
    id: 'demo-e9', name: 'Elif Kaya', titel: 'Lernende', pensum: 80, kuerzel: 'EK', reihe: 9,
    geburtstag: '2007-01-19', monatslohn: 1100,
    woche: { '1': '7', '2': '7', '3': 'S', '4': '6', '5': '6/7' },
    stempelt: true, adresse: 'Ringstrasse 3, 2560 Nidau', telefon: '032 331 11 09',
    ferienStart: 5,
  },
]

/** Absenzen im Plan (nur auf Tagen, an denen die Person laut Standardwoche
 *  arbeitet — Behandler-Freitage bleiben leer, «%» bleibt «%»). */
const ABSENZEN: Array<{ emp: string; von: string; bis: string; code: string }> = [
  { emp: 'demo-e1', von: '2026-07-20', bis: '2026-07-24', code: 'F' },
  { emp: 'demo-e1', von: '2026-12-28', bis: '2026-12-31', code: 'F' },
  { emp: 'demo-e2', von: '2026-08-10', bis: '2026-08-14', code: 'F' },
  { emp: 'demo-e2', von: '2026-09-17', bis: '2026-09-17', code: 'WB' },
  { emp: 'demo-e3', von: '2026-07-27', bis: '2026-07-31', code: 'F' },
  { emp: 'demo-e3', von: '2026-10-06', bis: '2026-10-06', code: 'K' },
  { emp: 'demo-e4', von: '2026-08-03', bis: '2026-08-07', code: 'F' },
  { emp: 'demo-e4', von: '2026-11-04', bis: '2026-11-04', code: 'K' },
  { emp: 'demo-e5', von: '2026-08-17', bis: '2026-08-28', code: 'F' },
  { emp: 'demo-e5', von: '2026-11-13', bis: '2026-11-13', code: 'KO' },
  { emp: 'demo-e6', von: '2026-07-13', bis: '2026-07-17', code: 'F' },
  { emp: 'demo-e6', von: '2026-09-22', bis: '2026-09-24', code: 'U' },
  { emp: 'demo-e6', von: '2026-12-21', bis: '2026-12-24', code: 'F' },
  { emp: 'demo-e7', von: '2026-08-24', bis: '2026-08-28', code: 'F' },
  { emp: 'demo-e7', von: '2026-11-05', bis: '2026-11-05', code: 'WB' },
  { emp: 'demo-e8', von: '2026-09-07', bis: '2026-09-11', code: 'F' },
  { emp: 'demo-e8', von: '2026-11-17', bis: '2026-11-17', code: 'K' },
  { emp: 'demo-e9', von: '2026-08-03', bis: '2026-08-07', code: 'F' },
  { emp: 'demo-e9', von: '2026-10-22', bis: '2026-10-22', code: 'ÜK' },
]

// ── Kleine Helfer ────────────────────────────────────────────────────────

const MONATE = ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember']

function isoWochentag(datum: string): number {
  const d = new Date(`${datum}T12:00:00Z`).getUTCDay()
  return d === 0 ? 7 : d
}

function istWerktag(datum: string): boolean {
  const wt = isoWochentag(datum)
  return wt >= 1 && wt <= 5 && !istFeiertag(datum)
}

function tagPlus(datum: string, tage: number): string {
  const d = new Date(`${datum}T12:00:00Z`)
  d.setUTCDate(d.getUTCDate() + tage)
  return d.toISOString().slice(0, 10)
}

/** Deterministische «Zufalls»-Minuten 0…(spanne−1) aus einem Schlüssel. */
function jitter(schluessel: string, spanne: number): number {
  let h = 2166136261
  for (let i = 0; i < schluessel.length; i++) {
    h ^= schluessel.charCodeAt(i)
    h = Math.imul(h, 16777619)
  }
  return Math.abs(h) % spanne
}

function zeitPlus(zeit: string, minuten: number): string {
  const [h, m] = zeit.split(':').map(n => parseInt(n, 10))
  const t = h * 60 + m + minuten
  return `${String(Math.floor(t / 60)).padStart(2, '0')}:${String(t % 60).padStart(2, '0')}`
}

/** Stempelzeiten je Schicht-Buchstabe (zwei Blöcke, zusammen 8:30). */
function stempelBloecke(code: string): Array<{ rein: string; raus: string }> {
  const letzter = code[code.length - 1]
  if (letzter === 'f') return [{ rein: '07:00', raus: '12:00' }, { rein: '12:30', raus: '16:00' }]
  if (letzter === 't') return [{ rein: '07:45', raus: '12:00' }, { rein: '13:00', raus: '17:15' }]
  if (letzter === 's') return [{ rein: '09:00', raus: '13:00' }, { rein: '13:30', raus: '18:00' }]
  return [{ rein: '07:30', raus: '12:00' }, { rein: '12:45', raus: '16:45' }]
}

const ABSENZ_CODES = new Set(['F', 'K', 'U', 'KO', 'TE', 'ÜK', 'UK', 'BF', 'UF', 'WB'])

function emailFuer(name: string): string {
  return `${name.toLowerCase().replace(/\s+/g, '.').replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue')}@dentalpraxisnidau.ch`
}

// ── Bestand erzeugen ─────────────────────────────────────────────────────

function erzeugeBestand(heute: string): Datenbestand {
  const bestand: Datenbestand = {
    profiles: [], work_schedule: [], attendance_events: [],
    zeiterfassung_comments: [], documents: [], salary_history: [],
    schedule_publications: [], schedule_review_days: [], rechnungen: [], kandidaten: [],
  }
  const kommentar = (name: string, datum: string, inhalt: unknown) => {
    bestand.zeiterfassung_comments.push({
      user_full_name: name, schedule_date: datum,
      comment: typeof inhalt === 'string' ? inhalt : JSON.stringify(inhalt),
      created_at: '2026-07-01T06:00:00Z',
    })
  }

  // ── Profile ──
  bestand.profiles.push({
    id: VORLAGE_USER_ID, full_name: VORLAGE_USER_NAME, email: VORLAGE_EMAIL,
    role: 'admin', job_title: null, is_active: true,
    last_login: new Date().toISOString(), created_at: '2026-06-01T08:00:00Z',
    birthday: null, address: null, phone: null,
    ahv_nummer: null, children_count: null, marital_status: null,
    pensum: null, eintrittsdatum: null, bruttolohn_100: null, monatslohn: null,
    abbreviation: null, schedule_order: null, show_in_schedule: false,
  })
  TEAM.forEach((p, i) => {
    bestand.profiles.push({
      id: p.id, full_name: p.name, email: emailFuer(p.name),
      role: 'employee', job_title: p.titel, is_active: true,
      last_login: zurichZuIso(tagPlus(heute, -1 - (i % 3)), '18:05'),
      created_at: '2026-06-15T08:00:00Z',
      birthday: p.geburtstag, address: p.adresse, phone: p.telefon,
      ahv_nummer: `756.0000.11${String(i + 1).padStart(2, '0')}.0${i}`,
      children_count: i === 2 ? 2 : i === 4 ? 1 : 0,
      marital_status: i === 2 || i === 4 ? 'verheiratet' : 'ledig',
      pensum: p.pensum, eintrittsdatum: LIVE_START,
      bruttolohn_100: p.monatslohn != null ? Math.round((p.monatslohn * 100) / p.pensum) : null,
      monatslohn: p.monatslohn,
      abbreviation: p.kuerzel, schedule_order: p.reihe, show_in_schedule: true,
    })
  })

  // ── Standardwochen ──
  for (const p of TEAM) kommentar(`__std_woche_${p.id}`, '1970-01-01', p.woche)

  // ── Arbeitsplan Juli bis Dezember 2026 (+ akzeptierte Ferienwoche 2027) ──
  const absenzAm = new Map<string, string>()
  for (const a of ABSENZEN) {
    for (let d = a.von; d <= a.bis; d = tagPlus(d, 1)) absenzAm.set(`${a.emp}|${d}`, a.code)
  }
  for (let d = LIVE_START; d <= '2026-12-31'; d = tagPlus(d, 1)) {
    if (!istWerktag(d)) continue
    const wt = String(isoWochentag(d))
    for (const p of TEAM) {
      const standard = p.woche[wt]
      if (standard === undefined) continue   // Behandler: frei · Assistenz: keine Vorgabe
      const absenz = absenzAm.get(`${p.id}|${d}`)
      // Absenz nur auf Arbeitstagen laut Standardwoche («%» und Schule bleiben)
      const eintrag = absenz && standard !== '%' && standard !== 'S' ? absenz : standard
      bestand.work_schedule.push({ employee_id: p.id, schedule_date: d, entry: eintrag })
    }
  }
  // Akzeptierter Ferienwunsch 2027 (Nina): Woche vom 08.02.2027 als F im Plan
  const nina = TEAM[0]
  const ninaFerien2027: string[] = []
  for (let d = '2027-02-08'; d <= '2027-02-12'; d = tagPlus(d, 1)) {
    if (!istWerktag(d) || nina.woche[String(isoWochentag(d))] === undefined) continue
    ninaFerien2027.push(d)
    bestand.work_schedule.push({ employee_id: nina.id, schedule_date: d, entry: 'F' })
  }

  // ── Plan veröffentlicht: Juli bis Dezember 2026 ──
  for (let m = 7; m <= 12; m++) bestand.schedule_publications.push({ year: JAHR, month: m })
  // Dezember zusätzlich für die Leitende freigegeben
  kommentar('__plan_leitende__', '2026-12-01', '1')

  // ── Stempelungen Juli bis heute (DA, Leitende DA, Lernende) ──
  let eventNr = 0
  for (let d = LIVE_START; d <= heute; d = tagPlus(d, 1)) {
    if (!istWerktag(d)) continue
    const wt = String(isoWochentag(d))
    const heuteTag = d === heute
    for (const p of TEAM) {
      if (!p.stempelt) continue
      const code = absenzAm.get(`${p.id}|${d}`) && p.woche[wt] && p.woche[wt] !== '%' && p.woche[wt] !== 'S'
        ? absenzAm.get(`${p.id}|${d}`)!
        : p.woche[wt]
      if (!code || code === '%' || code === 'S' || ABSENZ_CODES.has(code)) continue
      const bloecke = stempelBloecke(code)
      for (let b = 0; b < bloecke.length; b++) {
        const paarId = `vp-${p.id}-${d}-${b + 1}`
        const reinZeit = zeitPlus(bloecke[b].rein, jitter(`${p.id}${d}in${b}`, 9) - 4)
        const rausZeit = zeitPlus(bloecke[b].raus, jitter(`${p.id}${d}out${b}`, 9) - 4)
        bestand.attendance_events.push({
          timemoto_event_id: `vorlage-${++eventNr}`, user_full_name: p.name,
          clocking_type: 'In', time_logged: zurichZuIso(d, reinZeit),
          clocking_pair_id: paarId, deleted_at: null, location_name: 'Dentalpraxis Nidau',
        })
        if (heuteTag) break                   // heute: eingestempelt, noch kein Out
        bestand.attendance_events.push({
          timemoto_event_id: `vorlage-${++eventNr}`, user_full_name: p.name,
          clocking_type: 'Out', time_logged: zurichZuIso(d, rausZeit),
          clocking_pair_id: paarId, deleted_at: null, location_name: 'Dentalpraxis Nidau',
        })
      }
    }
  }

  // ── Konto: Ferien-Startguthaben ──
  for (const p of TEAM) {
    if (p.ferienStart != null) kommentar(`__konto_start__${p.id}`, '1970-01-01', String(p.ferienStart))
  }

  // ── Dokumente: kontrollierte Zeiterfassungs-Monate + Verträge ──
  let dokNr = 0
  const dok = (empId: string | null, label: string, dateiname: string, kategorie: string, am: string) => {
    bestand.documents.push({
      id: `vdok-${++dokNr}`, employee_id: empId, file_name: dateiname, label,
      file_path: `vorlage/${dateiname}`, file_type: 'application/pdf',
      category: kategorie, uploaded_by: VORLAGE_USER_NAME, viewed_at: null,
      created_at: zurichZuIso(am, '17:00'),
    })
  }
  const heuteMonat = parseInt(heute.slice(5, 7), 10)
  const kontrolliertBis = Math.min(10, heuteMonat - 1)
  for (let m = 7; m <= kontrolliertBis; m++) {
    const mm = String(m).padStart(2, '0')
    for (const p of TEAM.filter(x => x.stempelt)) {
      dok(p.id, `Zeiterfassung ${MONATE[m - 1]} ${JAHR}`, `zeiterfassung-${p.kuerzel.toLowerCase()}-${JAHR}-${mm}.pdf`, 'zeiterfassung', `${JAHR}-${String(Math.min(m + 1, 12)).padStart(2, '0')}-03`)
    }
  }
  for (const p of TEAM) dok(p.id, 'Arbeitsvertrag', `vertrag-${p.kuerzel.toLowerCase()}.pdf`, 'vertrag', '2026-06-20')

  // ── Bestellungen ──
  kommentar('__bestell_firmen__', '2000-01-01', ['Kaladent', 'Curaden', 'DentalVersender', 'OrthoDepot'])
  const produkte: Array<[string, string, string, string, string | null, number, number, number]> = [
    // id, name, artikelNr, firma, menge, intervallWochen, bestellCount, zuletzt vor Tagen
    ['vp1', 'Handschuhe Nitril Gr. M', 'KAL-88341', 'Kaladent', '4 Boxen', 2, 14, 9],
    ['vp2', 'Mundspülbecher blau', 'KAL-20115', 'Kaladent', '2 Pack', 4, 8, 20],
    ['vp3', 'Abformmaterial A-Silikon', 'DV-55210', 'DentalVersender', '1 Set', 6, 5, 31],
    ['vp4', 'Watterollen Gr. 2', 'CUR-10448', 'Curaden', '3 Pack', 3, 9, 16],
    ['vp5', 'Flächendesinfektion 5 l', 'KAL-70023', 'Kaladent', '2 Kanister', 4, 7, 24],
    ['vp6', 'Prophylaxepaste Mint', 'CUR-33812', 'Curaden', '6 Tuben', 8, 4, 38],
  ]
  for (const [id, name, artikelNr, firma, menge, intervall, anzahl, vorTagen] of produkte) {
    kommentar(`__bestell_produkt__${id}`, '2000-01-01', {
      name, artikelNr, firma, menge, intervallWochen: intervall,
      bestellCount: anzahl, zuletztBestellt: tagPlus(heute, -vorTagen),
      abgelehntAm: null, erstellt: '2026-07-06',
    })
  }
  kommentar('__bestell_liste__vl1', tagPlus(heute, -2), {
    typ: 'normal', status: 'offen',
    items: [
      { produktId: 'vp1', name: 'Handschuhe Nitril Gr. M', artikelNr: 'KAL-88341', firma: 'Kaladent', menge: '4 Boxen', quelle: 'empfehlung' },
      { produktId: 'vp4', name: 'Watterollen Gr. 2', artikelNr: 'CUR-10448', firma: 'Curaden', menge: '3 Pack', quelle: 'empfehlung' },
      { produktId: null, name: 'Patientenservietten grün', artikelNr: 'KAL-41200', firma: 'Kaladent', menge: '1 Karton', quelle: 'manuell' },
    ],
    erstellt: tagPlus(heute, -2), geschlossenAm: null, geschlossenVon: null,
  })
  kommentar('__bestell_liste__vl0', '2026-10-14', {
    typ: 'normal', status: 'geschlossen',
    items: [
      { produktId: 'vp2', name: 'Mundspülbecher blau', artikelNr: 'KAL-20115', firma: 'Kaladent', menge: '2 Pack', quelle: 'empfehlung' },
      { produktId: 'vp5', name: 'Flächendesinfektion 5 l', artikelNr: 'KAL-70023', firma: 'Kaladent', menge: '2 Kanister', quelle: 'manuell' },
    ],
    erstellt: '2026-10-14', geschlossenAm: '2026-10-16', geschlossenVon: 'Carla Steiner',
  })
  kommentar('__bestell_log__vlog1', '2026-10-16', { am: '2026-10-16', von: 'Carla Steiner', text: 'Bestellung bei Kaladent ausgelöst (2 Positionen)' })
  kommentar('__bestell_log__vlog2', tagPlus(heute, -2), { am: tagPlus(heute, -2), von: 'Carla Steiner', text: 'Neue Bestellliste eröffnet' })
  // «Im Auge behalten» — bewusst OHNE Erinnerung (keine neuen Erinnerungen in der Vorlage)
  kommentar('__bestell_beobachten__vb1', '2000-01-01', {
    name: 'Ersatzbürsten Prophylaxe-Winkelstück', artikelNr: 'CUR-77109', firma: 'Curaden',
    menge: '1 Pack', erstellt: '2026-10-20T09:00:00Z', erstelltVon: 'Carla Steiner', erinnerung: null,
  })

  // ── Ferienplanung 2027: Phasen und Wünsche ──
  kommentar('__ferien_phasen__', '2027-01-01', {
    zahnaerzte: '2026-10-15', dhpa: '2026-11-28', da: '2026-12-18',
    zahnaerzteStart: '2026-09-24', dhpaStart: '2026-10-20', daStart: '2026-12-01',
  })
  kommentar(`__ferienwunsch__${nina.id}`, '2027-02-08', {
    to: '2027-02-12', art: 'ferien', prio: 1, status: 'akzeptiert',
    createdAt: '2026-09-25T08:12:00Z', decidedAt: '2026-10-02T10:30:00Z',
    decidedBy: VORLAGE_USER_NAME, tage: ninaFerien2027, bemerkung: 'Sportferien',
  })
  kommentar('__ferienwunsch__demo-e2', '2027-07-12', {
    to: '2027-07-23', art: 'ferien', prio: 2, status: 'offen',
    createdAt: '2026-10-01T14:40:00Z', bemerkung: 'Sommerferien, zwei Wochen',
  })
  kommentar('__ferienwunsch__demo-e3', '2027-04-06', {
    to: '2027-04-09', art: 'ferien', prio: 1, status: 'offen',
    createdAt: '2026-10-22T09:05:00Z', bemerkung: 'Familienbesuch nach Ostern',
  })
  kommentar('__ferienwunsch__demo-e4', '2027-02-08', {
    to: '2027-02-12', art: 'ferien', prio: 3, status: 'abgelehnt',
    createdAt: '2026-10-25T16:20:00Z', decidedAt: '2026-11-02T11:00:00Z',
    decidedBy: VORLAGE_USER_NAME, grund: 'Sportferienwoche bereits doppelt besetzt — bitte Alternative wählen',
  })

  // ── Korrektur-Meldungen ──
  kommentar('__korrektur__vk1', '2026-11-10', {
    name: 'Aylin Demir', zeit: '16.45 Uhr',
    text: 'Ausstempeln vergessen — Praxis um 16.45 Uhr verlassen',
    am: '2026-11-11', done: '2026-11-12',
  })
  kommentar('__korrektur__vk2', tagPlus(heute, -4), {
    name: 'Jana Vogel', zeit: '7.32 Uhr',
    text: 'Stempeluhr hat erst um 7.45 Uhr registriert, gekommen um 7.32 Uhr',
    am: tagPlus(heute, -3),
  })

  // ── Personal-Änderungen ──
  bestand.salary_history.push({
    id: 'vsal-1', employee_id: 'demo-e7', effective_date: '2027-01-01',
    pensum: 100, monatslohn: 4850, bruttolohn_100: 4850,
    notes: 'Pensumserhöhung auf 100%', created_by: null, created_at: '2026-11-10T09:00:00Z',
  })
  kommentar('__personal__vper1', '2026-12-15', {
    typ: 'Sonstiges', emp: 'Elif Kaya', text: 'Zwischenzeugnis für das Lehrjahr vorbereiten',
    erledigt: false, by: VORLAGE_USER_NAME,
  })

  // ── Rechnungen (Admin Seite «Rechnungen») ──
  // Frei erfundene Lieferanten und Beträge, Zahlungen über die letzten
  // Monate relativ zu heute, drei offene Rechnungen. Keine echten Dateien:
  // die Route zeigt dafür eine Beispiel PDF mit diesen Angaben.
  RECHNUNGEN_BEISPIELE.forEach((b, i) => {
    const bezahlt = b.vorTagen == null ? null : tagPlus(heute, -b.vorTagen)
    const rechnungsdatum = tagPlus(bezahlt ?? heute, -(12 + (i * 7) % 16))
    bestand.rechnungen.push({
      id: `vr-${i + 1}`, bezeichnung: b.name, betrag: b.betrag, rechnungsdatum, bezahlt_am: bezahlt,
      datei_pfad: `vorlage/rechnung-${i + 1}.pdf`, datei_name: `${b.name.replace(/[^A-Za-z0-9]+/g, '_')}_${rechnungsdatum}.pdf`,
      datei_typ: 'application/pdf', datei_groesse: 180_000 + (i * 37_000) % 420_000, notiz: b.notiz ?? null,
      hochgeladen_von: VORLAGE_USER_ID, created_at: zurichZuIso(rechnungsdatum, '09:15'), updated_at: zurichZuIso(bezahlt ?? rechnungsdatum, '09:20'),
    })
  })

  // ── Onboarding (Kandidaten Pool und Onboarding Prozess) ──
  // Frei erfundene Kandidatinnen, Besprechungen relativ zu heute; eine
  // Zusage mit bereits importiertem Personalblatt, damit alle drei
  // Schritte des Prozesses sichtbar sind. Dazu ein abgeschlossenes
  // Onboarding: die Lernende (demo-e9) wurde über den Prozess angelegt, ihr
  // ausgefülltes Personalblatt steht in der Personalakte (Abschnitt
  // «Personalblatt (Onboarding)» und Dokument im Ordner Allgemeines).
  const lernende = TEAM.find(p => p.id === 'demo-e9')!
  const [lernendeVorname, lernendeNachname] = lernende.name.split(' ')
  bestand.kandidaten.push({
    id: 'vk-0', vorname: lernendeVorname, nachname: lernendeNachname, geburtsdatum: lernende.geburtstag, position: lernende.titel,
    erfahrung: 'Schnupperlehre im Frühling, Lehrbeginn August', email: emailFuer(lernende.name), telefon: lernende.telefon, adresse: lernende.adresse,
    besprechung_datum: '2026-05-12', besprechung_zeit: '16:00', kommentar: 'Zusage nach dem Gespräch, Lehrvertrag unterschrieben.', status: 'zusage',
    personalblatt: beispielPersonalblatt({ vorname: lernendeVorname, nachname: lernendeNachname, geburtsdatum: lernende.geburtstag, position: lernende.titel, erfahrung: '', telefon: lernende.telefon, adresse: lernende.adresse, besprechungInTagen: null, kommentar: null, status: 'zusage' }, emailFuer(lernende.name)),
    personalblatt_pfad: null, personalblatt_am: zurichZuIso('2026-06-18', '09:05'), personalblatt_erzeugt_am: zurichZuIso('2026-06-12', '14:30'),
    mitarbeiter_id: lernende.id, erstellt_von: VORLAGE_USER_ID, created_at: zurichZuIso('2026-05-04', '10:00'), updated_at: zurichZuIso('2026-06-20', '11:15'),
  })
  // dieselbe AHV Nummer wie im Profil, damit Akte und Personalblatt übereinstimmen
  const profilLernende = bestand.profiles.find(p => p.id === lernende.id)
  if (profilLernende?.ahv_nummer) bestand.kandidaten[bestand.kandidaten.length - 1].personalblatt.ahv_nummer = profilLernende.ahv_nummer
  dok(lernende.id, 'Personalblatt (Onboarding)', `personalblatt-${lernende.kuerzel.toLowerCase()}.pdf`, 'allgemein', '2026-06-20')
  KANDIDATEN_BEISPIELE.forEach((b, i) => {
    const erstellt = tagPlus(heute, -(20 + i * 3))
    bestand.kandidaten.push({
      id: `vk-${i + 1}`, vorname: b.vorname, nachname: b.nachname, geburtsdatum: b.geburtsdatum, position: b.position,
      erfahrung: b.erfahrung, email: emailKandidat(b.vorname, b.nachname), telefon: b.telefon, adresse: b.adresse,
      besprechung_datum: b.besprechungInTagen == null ? null : tagPlus(heute, b.besprechungInTagen), besprechung_zeit: b.besprechungZeit ?? null,
      kommentar: b.kommentar, status: b.status,
      personalblatt: b.personalblatt ? beispielPersonalblatt(b) : null,
      personalblatt_pfad: null,
      personalblatt_am: b.personalblatt ? zurichZuIso(tagPlus(heute, -2), '10:40') : null,
      personalblatt_erzeugt_am: b.personalblatt || b.status === 'zusage' ? zurichZuIso(tagPlus(heute, -6), '15:10') : null,
      mitarbeiter_id: null, erstellt_von: VORLAGE_USER_ID,
      created_at: zurichZuIso(erstellt, '09:30'), updated_at: zurichZuIso(erstellt, '09:30'),
    })
  })

  return bestand
}

type KandidatBeispiel = {
  vorname: string; nachname: string; geburtsdatum: string; position: string; erfahrung: string; telefon: string; adresse: string
  besprechungInTagen: number | null; besprechungZeit?: string; kommentar: string | null
  status: 'kontaktiert' | 'gespraech' | 'nicht_geeignet' | 'zusage'; personalblatt?: boolean
}

/** Beispielkandidatinnen der Vorlage, alles erfunden. */
const KANDIDATEN_BEISPIELE: KandidatBeispiel[] = [
  { vorname: 'Lea', nachname: 'Brunner', geburtsdatum: '1996-05-02', position: 'DA', erfahrung: 'DA EFZ, 6 Jahre in einer Gruppenpraxis in Biel', telefon: '079 100 20 30', adresse: 'Seestrasse 12, 2560 Nidau', besprechungInTagen: 2, besprechungZeit: '14:00', kommentar: 'Sehr freundlich am Telefon, kann ab März beginnen.', status: 'gespraech' },
  { vorname: 'Mara', nachname: 'Keller', geburtsdatum: '2001-11-18', position: 'DA', erfahrung: 'DA EFZ seit 2022, Prophylaxe Assistenz', telefon: '078 200 30 40', adresse: 'Bahnhofstrasse 5, 2502 Biel', besprechungInTagen: null, kommentar: 'Bewerbung per E-Mail erhalten, Rückruf offen.', status: 'kontaktiert' },
  { vorname: 'Jonas', nachname: 'Wyss', geburtsdatum: '1990-02-27', position: 'DH', erfahrung: 'Dipl. Dentalhygieniker HF, 9 Jahre Erfahrung', telefon: '076 300 40 50', adresse: 'Mattenweg 8, 3250 Lyss', besprechungInTagen: 6, besprechungZeit: '09:30', kommentar: 'Sucht 60 bis 80 Prozent, Mittwoch frei.', status: 'gespraech' },
  { vorname: 'Selina', nachname: 'Roth', geburtsdatum: '2008-08-09', position: 'Lernende', erfahrung: 'Schnupperlehre bei uns im Oktober, sehr motiviert', telefon: '077 400 50 60', adresse: 'Alpenstrasse 21, 2560 Nidau', besprechungInTagen: -4, besprechungZeit: '16:00', kommentar: 'Lehrbeginn August, Eltern waren beim Gespräch dabei.', status: 'zusage', personalblatt: true },
  { vorname: 'Petra', nachname: 'Gerber', geburtsdatum: '1985-07-30', position: 'ZAZ', erfahrung: 'Zahnärztin seit 2012, zuletzt Kieferorthopädie', telefon: '079 500 60 70', adresse: 'Rosenweg 3, 3270 Aarberg', besprechungInTagen: -10, besprechungZeit: '11:00', kommentar: 'Lohnvorstellung weit über Budget, kein zweites Gespräch.', status: 'nicht_geeignet' },
  { vorname: 'Noemi', nachname: 'Frei', geburtsdatum: '1999-01-12', position: 'DA', erfahrung: 'DA EFZ, 2 Jahre, danach Auslandaufenthalt', telefon: '078 600 70 80', adresse: 'Industriestrasse 44, 2503 Biel', besprechungInTagen: -12, besprechungZeit: '15:30', kommentar: 'Gespräch gut, Zusage für 80 Prozent ab Februar.', status: 'zusage' },
]

function emailKandidat(vorname: string, nachname: string): string {
  const t = (s: string) => s.toLowerCase().replace(/ä/g, 'ae').replace(/ö/g, 'oe').replace(/ü/g, 'ue').replace(/[^a-z]/g, '')
  return `${t(vorname)}.${t(nachname)}@example.ch`
}

/** Ausgefülltes Personalblatt einer Beispielkandidatin (alle Felder erfunden). */
function beispielPersonalblatt(b: KandidatBeispiel, email = emailKandidat(b.vorname, b.nachname)): Record<string, string> {
  const [strasse, plzOrt] = b.adresse.split(', ')
  return {
    name: b.nachname, vorname: b.vorname, adresse: strasse, plz_ort: plzOrt ?? '', ahv_nummer: '756.1234.5678.97',
    geburtsdatum: `${b.geburtsdatum.slice(8, 10)}.${b.geburtsdatum.slice(5, 7)}.${b.geburtsdatum.slice(0, 4)}`,
    nationalitaet: 'Schweiz', heimatort: 'Nidau BE', aufenthaltsbewilligung: 'keine', iban_bank: 'CH93 0076 2011 6238 5295 7, Beispielbank',
    handynummer: b.telefon, email, zivilstand: 'Ledig', datum_hochzeit_scheidung: '',
    anzahl_kinder: '0', kinderzulagen: 'Nein',
  }
}

/** Beispielrechnungen der Vorlage: Lieferant, Betrag, Zahlung vor x Tagen
 *  (null = offen). Alles erfunden. */
const RECHNUNGEN_BEISPIELE: Array<{ name: string; betrag: number; vorTagen: number | null; notiz?: string }> = [
  { name: 'Dental Depot Muster AG', betrag: 1842.35, vorTagen: 3, notiz: 'Verbrauchsmaterial November' },
  { name: 'Zahntechnik Beispiel GmbH', betrag: 3260.0, vorTagen: 5 },
  { name: 'Stadtwerke Energie', betrag: 412.8, vorTagen: 9, notiz: 'Strom und Wasser' },
  { name: 'Reinigung Blitzblank', betrag: 690.0, vorTagen: 12 },
  { name: 'Miete Praxisräume', betrag: 5200.0, vorTagen: 23, notiz: 'Monatsmiete' },
  { name: 'Praxissoftware Lizenz', betrag: 289.0, vorTagen: 26 },
  { name: 'Dental Depot Muster AG', betrag: 2117.6, vorTagen: 31, notiz: 'Verbrauchsmaterial Oktober' },
  { name: 'Hygieneartikel Online', betrag: 158.45, vorTagen: 34 },
  { name: 'Zahntechnik Beispiel GmbH', betrag: 2875.5, vorTagen: 38 },
  { name: 'Telefon und Internet', betrag: 134.9, vorTagen: 41 },
  { name: 'Miete Praxisräume', betrag: 5200.0, vorTagen: 53, notiz: 'Monatsmiete' },
  { name: 'Wartung Behandlungseinheit', betrag: 980.0, vorTagen: 57, notiz: 'Jahresservice Raum 2' },
  { name: 'Dental Depot Muster AG', betrag: 1965.2, vorTagen: 62, notiz: 'Verbrauchsmaterial September' },
  { name: 'Berufshaftpflicht Versicherung', betrag: 1420.0, vorTagen: 66, notiz: 'Prämie 2. Halbjahr' },
  { name: 'Reinigung Blitzblank', betrag: 690.0, vorTagen: 71 },
  { name: 'Zahntechnik Beispiel GmbH', betrag: 3390.75, vorTagen: 75 },
  { name: 'Miete Praxisräume', betrag: 5200.0, vorTagen: 84, notiz: 'Monatsmiete' },
  { name: 'Stadtwerke Energie', betrag: 388.6, vorTagen: 92 },
  { name: 'Röntgen Wartung', betrag: 760.0, vorTagen: 99 },
  { name: 'Dental Depot Muster AG', betrag: 2048.9, vorTagen: 104, notiz: 'Verbrauchsmaterial August' },
  { name: 'Miete Praxisräume', betrag: 5200.0, vorTagen: 115, notiz: 'Monatsmiete' },
  { name: 'Zahntechnik Beispiel GmbH', betrag: 2610.0, vorTagen: 121 },
  { name: 'Reinigung Blitzblank', betrag: 690.0, vorTagen: 130 },
  { name: 'Praxissoftware Lizenz', betrag: 289.0, vorTagen: 134 },
  { name: 'Miete Praxisräume', betrag: 5200.0, vorTagen: 145, notiz: 'Monatsmiete' },
  { name: 'Dental Depot Muster AG', betrag: 1733.15, vorTagen: 150, notiz: 'Verbrauchsmaterial Juli' },
  { name: 'Zahntechnik Beispiel GmbH', betrag: 1480.0, vorTagen: null, notiz: 'fällig Ende Monat' },
  { name: 'Stadtwerke Energie', betrag: 401.25, vorTagen: null },
  { name: 'Hygieneartikel Online', betrag: 212.3, vorTagen: null },
]

// ── Prozessweiter, veränderbarer Bestand ─────────────────────────────────

const G = globalThis as typeof globalThis & {
  __vorlageBestand?: { tag: string; bestand: Datenbestand }
}

export function holeVorlageBestand(): Datenbestand {
  const heute = zurichHeute()
  if (!G.__vorlageBestand || G.__vorlageBestand.tag !== heute) {
    G.__vorlageBestand = { tag: heute, bestand: erzeugeBestand(heute) }
  }
  return G.__vorlageBestand.bestand
}
