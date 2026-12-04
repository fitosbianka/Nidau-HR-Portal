// Vorlage-Modus (Demo) für das Portal Nidau: ein allgemeines Login ohne
// Verbindung zu echten Mitarbeitenden zeigt das ganze Portal mit
// Beispieldaten. Kein Zugriff auf die echte Datenbank: alle Abfragen
// laufen gegen die Beispieldaten in src/lib/demo/daten.ts
// (src/lib/demo/mock.ts).
//
// ZURÜCKSCHALTEN: VORLAGE_AKTIV auf false setzen — damit sind Login,
// Middleware-Weiche und Datenweiche inert, das Portal läuft wieder
// ausschliesslich gegen Supabase. Die Demo-Dateien können danach bei
// Gelegenheit ganz entfernt werden.

export const VORLAGE_AKTIV = true

/** Allgemeines Vorlage-Login (bewusst im Code: es schützt nur erfundene
 *  Beispieldaten und öffnet nie echte Daten — die Datenweiche ersetzt
 *  beide Supabase-Clients vollständig). */
export const VORLAGE_EMAIL = 'nidau@dentalpraxis.ch'
/** Neu gesetzt am 04.12.2026 (Bianka kam mit dem alten nicht mehr hinein);
 *  «Passwort vergessen» gibt es für dieses Login nicht, es hat kein Konto
 *  in Supabase. Ändern heisst: hier den Wert anpassen und neu deployen. */
export const VORLAGE_PASSWORT = 'Nidau2026'

export const VORLAGE_COOKIE = 'portal_vorlage'
export const VORLAGE_COOKIE_WERT = 'nidau-2026'

/** Kunst-Benutzer des Vorlage-Logins (kein Mitarbeiterprofil). */
export const VORLAGE_USER_ID = '00000000-0000-4000-8000-00000000demo'
export const VORLAGE_USER_NAME = 'Praxis Nidau'

/** Server: ist die Anfrage im Vorlage-Modus? (Cookie gesetzt und Modus an) */
export function vorlageCookieGueltig(wert: string | undefined | null): boolean {
  return VORLAGE_AKTIV && wert === VORLAGE_COOKIE_WERT
}
