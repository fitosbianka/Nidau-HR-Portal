// Vorlage-Modus: Ersatz für beide Supabase-Clients. Alle Abfragen laufen
// gegen einen veränderbaren Datenbestand im Speicher (src/lib/demo/daten.ts),
// es gibt keinerlei Verbindung zur echten Datenbank. Der Baukasten deckt
// genau die im Portal verwendeten Query-Formen ab (eq, neq, gt, gte, lt,
// lte, like, ilike, is, in, or, not, match, order, limit, range, single,
// maybeSingle, count/head, insert, update, upsert mit onConflict, delete).
// Schreibzugriffe ändern den Bestand im Speicher, damit sich die Vorlage
// in der Präsentation «echt» anfühlt; ein Neustart setzt alles zurück.

import { VORLAGE_EMAIL, VORLAGE_USER_ID, VORLAGE_USER_NAME } from './konfig'

export type Zeile = Record<string, any>
export type Datenbestand = Record<string, Zeile[]>

const GESPERRT = 'Im Vorlage-Modus deaktiviert — keine Verbindung zur Datenbank.'

/** SQL-LIKE (und PostgREST-«*») in einen regulären Ausdruck übersetzen.
 *  Wie in PostgreSQL gilt: «%»/«*» beliebig viele Zeichen, «_» genau ein
 *  Zeichen, «\_»/«\%» wörtlich. */
function likeZuRegex(muster: string, ohneGrossKlein: boolean): RegExp {
  let aus = '^'
  for (let i = 0; i < muster.length; i++) {
    const c = muster[i]
    if (c === '\\' && i + 1 < muster.length) {
      aus += muster[i + 1].replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
      i++
    } else if (c === '%' || c === '*') aus += '[\\s\\S]*'
    else if (c === '_') aus += '[\\s\\S]'
    else aus += c.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  }
  return new RegExp(aus + '$', ohneGrossKlein ? 'i' : '')
}

function vergleiche(a: any, b: any): number {
  if (typeof a === 'number' && typeof b === 'number') return a - b
  const sa = String(a); const sb = String(b)
  return sa < sb ? -1 : sa > sb ? 1 : 0
}

type Praedikat = (z: Zeile) => boolean

function einfachesPraedikat(spalte: string, op: string, wert: any): Praedikat {
  switch (op) {
    case 'eq': return z => z[spalte] != null && String(z[spalte]) === String(wert)
    case 'neq': return z => z[spalte] != null && String(z[spalte]) !== String(wert)
    case 'gt': return z => z[spalte] != null && vergleiche(z[spalte], wert) > 0
    case 'gte': return z => z[spalte] != null && vergleiche(z[spalte], wert) >= 0
    case 'lt': return z => z[spalte] != null && vergleiche(z[spalte], wert) < 0
    case 'lte': return z => z[spalte] != null && vergleiche(z[spalte], wert) <= 0
    case 'like': { const r = likeZuRegex(String(wert), false); return z => z[spalte] != null && r.test(String(z[spalte])) }
    case 'ilike': { const r = likeZuRegex(String(wert), true); return z => z[spalte] != null && r.test(String(z[spalte])) }
    case 'is': return z => wert === null ? z[spalte] == null : z[spalte] === wert
    case 'in': {
      const menge = new Set((wert as any[]).map(v => String(v)))
      return z => z[spalte] != null && menge.has(String(z[spalte]))
    }
    default: return () => false
  }
}

/** PostgREST-«or»-Zeichenkette zerlegen, z. B.
 *  'entry.in.(KO,F,K),entry.like.F:*' oder 'role.eq.employee,job_title.eq.Admin' */
function orPraedikat(ausdruck: string): Praedikat {
  const teile: string[] = []
  let tiefe = 0; let start = 0
  for (let i = 0; i < ausdruck.length; i++) {
    const c = ausdruck[i]
    if (c === '(') tiefe++
    else if (c === ')') tiefe--
    else if (c === ',' && tiefe === 0) { teile.push(ausdruck.slice(start, i)); start = i + 1 }
  }
  teile.push(ausdruck.slice(start))

  const praedikate = teile.map((teil): Praedikat => {
    const erste = teil.indexOf('.')
    const zweite = teil.indexOf('.', erste + 1)
    if (erste < 0 || zweite < 0) return () => false
    const spalte = teil.slice(0, erste)
    const op = teil.slice(erste + 1, zweite)
    const roh = teil.slice(zweite + 1)
    if (op === 'in') {
      const werte = roh.replace(/^\(/, '').replace(/\)$/, '').split(',').map(s => s.trim().replace(/^"|"$/g, ''))
      return einfachesPraedikat(spalte, 'in', werte)
    }
    if (op === 'like' || op === 'ilike') return einfachesPraedikat(spalte, op, roh.replace(/\*/g, '%'))
    if (op === 'is') return einfachesPraedikat(spalte, 'is', roh === 'null' ? null : roh === 'true')
    return einfachesPraedikat(spalte, op, roh)
  })
  return z => praedikate.some(p => p(z))
}

/** Standard-Schlüssel je Tabelle für upsert ohne onConflict-Angabe. */
const STANDARD_KONFLIKT: Record<string, string[]> = {
  profiles: ['id'],
  documents: ['id'],
  salary_history: ['id'],
  work_schedule: ['employee_id', 'schedule_date'],
  zeiterfassung_comments: ['user_full_name', 'schedule_date'],
  attendance_events: ['timemoto_event_id'],
  schedule_publications: ['year', 'month'],
  schedule_review_days: ['schedule_date'],
  rechnungen: ['id'],
  kandidaten: ['id'],
}

let laufendeId = 0
function neueId(): string {
  laufendeId++
  return `vorlage-${Date.now().toString(36)}-${laufendeId}`
}

type Schreibauftrag =
  | { art: 'insert'; nutzlast: Zeile[] }
  | { art: 'update'; nutzlast: Zeile }
  | { art: 'upsert'; nutzlast: Zeile[]; schluessel: string[] }
  | { art: 'delete' }

type Ergebnis = { data: any; error: { message: string; code?: string } | null; count: number | null }

class VorlageAbfrage implements PromiseLike<Ergebnis> {
  private praedikate: Praedikat[] = []
  private sortierungen: Array<{ spalte: string; aufsteigend: boolean; nullsFirst: boolean | undefined }> = []
  private bereich: { von: number; bis: number } | null = null
  private limitZahl: number | null = null
  private einzeln: 'single' | 'maybe' | null = null
  private zaehlen = false
  private nurKopf = false
  private mitRueckgabe = false
  private auftrag: Schreibauftrag | null = null

  constructor(private tabelle: string, private zeilen: Zeile[]) {}

  select(_spalten?: string, optionen?: { count?: string; head?: boolean }) {
    if (optionen?.count) this.zaehlen = true
    if (optionen?.head) this.nurKopf = true
    this.mitRueckgabe = true
    return this
  }
  insert(nutzlast: Zeile | Zeile[]) {
    this.auftrag = { art: 'insert', nutzlast: Array.isArray(nutzlast) ? nutzlast : [nutzlast] }
    this.mitRueckgabe = false
    return this
  }
  update(nutzlast: Zeile) {
    this.auftrag = { art: 'update', nutzlast }
    this.mitRueckgabe = false
    return this
  }
  upsert(nutzlast: Zeile | Zeile[], optionen?: { onConflict?: string }) {
    const schluessel = optionen?.onConflict
      ? optionen.onConflict.split(',').map(s => s.trim())
      : STANDARD_KONFLIKT[this.tabelle] ?? ['id']
    this.auftrag = { art: 'upsert', nutzlast: Array.isArray(nutzlast) ? nutzlast : [nutzlast], schluessel }
    this.mitRueckgabe = false
    return this
  }
  delete() {
    this.auftrag = { art: 'delete' }
    this.mitRueckgabe = false
    return this
  }

  eq(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'eq', wert)); return this }
  neq(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'neq', wert)); return this }
  gt(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'gt', wert)); return this }
  gte(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'gte', wert)); return this }
  lt(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'lt', wert)); return this }
  lte(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'lte', wert)); return this }
  like(spalte: string, muster: string) { this.praedikate.push(einfachesPraedikat(spalte, 'like', muster)); return this }
  ilike(spalte: string, muster: string) { this.praedikate.push(einfachesPraedikat(spalte, 'ilike', muster)); return this }
  is(spalte: string, wert: any) { this.praedikate.push(einfachesPraedikat(spalte, 'is', wert)); return this }
  in(spalte: string, werte: any[]) { this.praedikate.push(einfachesPraedikat(spalte, 'in', werte)); return this }
  or(ausdruck: string) { this.praedikate.push(orPraedikat(ausdruck)); return this }
  not(spalte: string, op: string, wert: any) {
    const p = einfachesPraedikat(spalte, op, op === 'is' && wert === 'null' ? null : wert)
    this.praedikate.push(z => !p(z))
    return this
  }
  match(bedingungen: Record<string, any>) {
    for (const [spalte, wert] of Object.entries(bedingungen)) this.eq(spalte, wert)
    return this
  }
  order(spalte: string, optionen?: { ascending?: boolean; nullsFirst?: boolean }) {
    this.sortierungen.push({ spalte, aufsteigend: optionen?.ascending !== false, nullsFirst: optionen?.nullsFirst })
    return this
  }
  limit(n: number) { this.limitZahl = n; return this }
  range(von: number, bis: number) { this.bereich = { von, bis }; return this }
  single() { this.einzeln = 'single'; return this }
  maybeSingle() { this.einzeln = 'maybe'; return this }

  private passt(z: Zeile): boolean { return this.praedikate.every(p => p(z)) }

  private lesen(): Zeile[] {
    let treffer = this.zeilen.filter(z => this.passt(z))
    if (this.sortierungen.length > 0) {
      treffer = [...treffer].sort((a, b) => {
        for (const s of this.sortierungen) {
          const wa = a[s.spalte]; const wb = b[s.spalte]
          if (wa == null || wb == null) {
            if (wa == null && wb == null) continue
            // PostgreSQL: aufsteigend NULLS LAST, absteigend NULLS FIRST
            const nullZuerst = s.nullsFirst ?? !s.aufsteigend
            return (wa == null ? -1 : 1) * (nullZuerst ? 1 : -1)
          }
          const v = vergleiche(wa, wb)
          if (v !== 0) return s.aufsteigend ? v : -v
        }
        return 0
      })
    }
    if (this.bereich) treffer = treffer.slice(this.bereich.von, this.bereich.bis + 1)
    if (this.limitZahl != null) treffer = treffer.slice(0, this.limitZahl)
    return treffer.map(z => ({ ...z }))
  }

  private schreiben(): Zeile[] {
    const a = this.auftrag!
    if (a.art === 'insert') {
      const neu = a.nutzlast.map(z => ({ id: neueId(), created_at: new Date().toISOString(), ...z }))
      this.zeilen.push(...neu)
      return neu.map(z => ({ ...z }))
    }
    if (a.art === 'upsert') {
      const ergebnis: Zeile[] = []
      for (const z of a.nutzlast) {
        const i = this.zeilen.findIndex(alt => a.schluessel.every(k => String(alt[k]) === String(z[k])))
        if (i >= 0) {
          this.zeilen[i] = { ...this.zeilen[i], ...z }
          ergebnis.push({ ...this.zeilen[i] })
        } else {
          const neu = { id: neueId(), created_at: new Date().toISOString(), ...z }
          this.zeilen.push(neu)
          ergebnis.push({ ...neu })
        }
      }
      return ergebnis
    }
    if (a.art === 'update') {
      const ergebnis: Zeile[] = []
      for (let i = 0; i < this.zeilen.length; i++) {
        if (this.passt(this.zeilen[i])) {
          this.zeilen[i] = { ...this.zeilen[i], ...a.nutzlast }
          ergebnis.push({ ...this.zeilen[i] })
        }
      }
      return ergebnis
    }
    // delete
    const entfernt: Zeile[] = []
    for (let i = this.zeilen.length - 1; i >= 0; i--) {
      if (this.passt(this.zeilen[i])) entfernt.push(...this.zeilen.splice(i, 1))
    }
    return entfernt
  }

  private ausfuehren(): Ergebnis {
    let daten: Zeile[]
    if (this.auftrag) {
      const betroffen = this.schreiben()
      if (!this.mitRueckgabe) return { data: null, error: null, count: null }
      daten = betroffen
    } else {
      daten = this.lesen()
    }
    const anzahl = this.zaehlen ? daten.length : null
    if (this.nurKopf) return { data: null, error: null, count: anzahl }
    if (this.einzeln === 'single') {
      if (daten.length !== 1) {
        return { data: null, error: { message: `${daten.length} Zeilen statt genau einer (Vorlage)`, code: 'PGRST116' }, count: anzahl }
      }
      return { data: daten[0], error: null, count: anzahl }
    }
    if (this.einzeln === 'maybe') {
      if (daten.length > 1) {
        return { data: null, error: { message: 'Mehr als eine Zeile (Vorlage)', code: 'PGRST116' }, count: anzahl }
      }
      return { data: daten[0] ?? null, error: null, count: anzahl }
    }
    return { data: daten, error: null, count: anzahl }
  }

  then<T1 = Ergebnis, T2 = never>(
    erfuellt?: ((wert: Ergebnis) => T1 | PromiseLike<T1>) | null,
    abgelehnt?: ((grund: unknown) => T2 | PromiseLike<T2>) | null,
  ): PromiseLike<T1 | T2> {
    let ergebnis: Ergebnis
    try {
      ergebnis = this.ausfuehren()
    } catch (e) {
      ergebnis = { data: null, error: { message: e instanceof Error ? e.message : String(e) }, count: null }
    }
    return Promise.resolve(ergebnis).then(erfuellt, abgelehnt)
  }
}

function vorlageNutzer() {
  return {
    id: VORLAGE_USER_ID,
    email: VORLAGE_EMAIL,
    user_metadata: { full_name: VORLAGE_USER_NAME },
    app_metadata: {},
    aud: 'authenticated',
    created_at: '2026-01-01T00:00:00Z',
  }
}

function gesperrtAntwort() {
  return { data: null as any, error: { message: GESPERRT } }
}

/** Dateispeicher der Vorlage: Dateien, die in der Präsentation hochgeladen
 *  werden, liegen bis zum nächsten Neustart im Speicher (pro Bucket und
 *  Pfad). Signierte Adressen gibt es nicht, der Upload läuft über die
 *  Server Action. */
const G = globalThis as typeof globalThis & { __vorlageDateien?: Map<string, { bytes: Uint8Array; typ: string }> }
function vorlageDateien() {
  if (!G.__vorlageDateien) G.__vorlageDateien = new Map()
  return G.__vorlageDateien
}
async function alsBytes(inhalt: any): Promise<Uint8Array> {
  if (inhalt instanceof Uint8Array) return inhalt
  if (inhalt instanceof ArrayBuffer) return new Uint8Array(inhalt)
  if (inhalt && typeof inhalt.arrayBuffer === 'function') return new Uint8Array(await inhalt.arrayBuffer())
  if (typeof inhalt === 'string') return new TextEncoder().encode(inhalt)
  return new Uint8Array()
}

function vorlageStorage() {
  const from = (bucket: string) => ({
    upload: async (pfad: string, inhalt: any, optionen?: { contentType?: string; upsert?: boolean }) => {
      const schluessel = `${bucket}/${pfad}`
      if (vorlageDateien().has(schluessel) && !optionen?.upsert) return { data: null as any, error: { message: 'Datei besteht schon (Vorlage)' } }
      vorlageDateien().set(schluessel, { bytes: await alsBytes(inhalt), typ: optionen?.contentType ?? (inhalt?.type || 'application/octet-stream') })
      return { data: { path: pfad }, error: null }
    },
    uploadToSignedUrl: async () => gesperrtAntwort(),
    download: async (pfad: string) => {
      const d = vorlageDateien().get(`${bucket}/${pfad}`)
      if (!d) return { data: null as any, error: { message: 'Keine Datei in der Vorlage' } }
      return { data: new Blob([d.bytes as BlobPart], { type: d.typ }), error: null }
    },
    remove: async (pfade: string[]) => { for (const p of pfade) vorlageDateien().delete(`${bucket}/${p}`); return { data: [] as any[], error: null } },
    list: async () => ({ data: [] as any[], error: null }),
    createSignedUploadUrl: async () => gesperrtAntwort(),
    createSignedUrl: async () => gesperrtAntwort(),
    createSignedUrls: async () => ({ data: [] as any[], error: null }),
    getPublicUrl: () => ({ data: { publicUrl: '' } }),
  })
  return { from }
}

function vorlageAuth(abmelden?: () => void) {
  const bekannt: Record<string, any> = {
    getUser: async () => ({ data: { user: vorlageNutzer() }, error: null }),
    getSession: async () => ({ data: { session: { user: vorlageNutzer(), access_token: 'vorlage' } }, error: null }),
    signInWithPassword: async () => ({ data: { user: null, session: null }, error: { message: GESPERRT } }),
    signOut: async () => { abmelden?.(); return { error: null } },
    updateUser: async () => ({ data: { user: null }, error: { message: GESPERRT } }),
    resetPasswordForEmail: async () => ({ data: null, error: { message: GESPERRT } }),
    exchangeCodeForSession: async () => ({ data: { user: null, session: null }, error: { message: GESPERRT } }),
    admin: {
      listUsers: async () => ({ data: { users: [] as any[] }, error: null }),
      createUser: async () => ({ data: { user: null }, error: { message: GESPERRT } }),
      deleteUser: async () => ({ data: { user: null }, error: { message: GESPERRT } }),
      inviteUserByEmail: async () => ({ data: { user: null }, error: { message: GESPERRT } }),
      updateUserById: async () => ({ data: { user: null }, error: { message: GESPERRT } }),
    },
  }
  return new Proxy(bekannt, {
    get(ziel, eigenschaft: string) {
      if (eigenschaft in ziel) return ziel[eigenschaft]
      return async () => ({ data: {}, error: { message: GESPERRT } })
    },
  })
}

/** Realtime-Attrappe: Abonnieren tut nichts, Abbestellen gelingt immer. */
function vorlageKanal() {
  const kanal = {
    on: () => kanal,
    subscribe: () => kanal,
    unsubscribe: async () => 'ok',
  }
  return kanal
}

/** Vollständiger Client-Ersatz über einem Datenbestand. `abmelden` wird bei
 *  auth.signOut() aufgerufen (im Browser: Vorlage-Cookie löschen). */
export function vorlageClient(bestand: Datenbestand, abmelden?: () => void) {
  return {
    from(tabelle: string) {
      if (!bestand[tabelle]) bestand[tabelle] = []
      return new VorlageAbfrage(tabelle, bestand[tabelle])
    },
    auth: vorlageAuth(abmelden),
    storage: vorlageStorage(),
    rpc: async () => ({ data: null, error: { message: GESPERRT } }),
    channel: (_name: string) => vorlageKanal(),
    removeChannel: async () => 'ok',
  }
}
