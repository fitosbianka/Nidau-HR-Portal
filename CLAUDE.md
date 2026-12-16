# HR Portal Dentalpraxis Nidau, Regeln für die Arbeit am Code

Prototyp für die Dentalpraxis Nidau AG, eine eigenständige Kopie des
HR Portals einer anderen Praxis (Stand 30.10.2026), seither eigenständig
weiterentwickelt. Auftraggeberin: Bianka Fitos. Eigene Datenbank,
eigenes Hosting, keine gemeinsamen Daten mit einer anderen Praxis.

## Arbeitsweise

- Jede Änderung geht nach der Prüfung direkt auf `main`. Vercel baut von
  `main`.
- Anfragen für dieses Portal beginnen mit «Nidau:»; ohne Angabe gilt das
  Kehrsatz Portal (`fitosbianka/hr-portal-dentalpraxis`). Änderungen dort
  werden nicht automatisch hierher übernommen.
- Prüfschleife vor jedem Commit: `tsc --noEmit`, `next lint`, `vitest run`,
  `next build` (mit Platzhalter-Umgebungsvariablen für Supabase).
- Keine Modellkennungen in Commits, Code oder Kommentaren.
- Zeitzone: Zürcher Wandzeit nie mit einem geschätzten Offset umrechnen,
  immer über `src/lib/zeitzone.ts`; der Test `zeitzone-waechter.test.ts`
  sperrt solche Stellen.
- Praxisspezifisches nur in `src/config/praxis.ts` (Name, Adresse, wer
  stempelt, Rollen) und `src/config/module.ts` (ein- und ausgeschaltete
  Module), nie verstreut im Code. Keine Namen, Löhne, Regeln oder Daten
  aus einer anderen Praxis im Code, auch nicht in Tests und Kommentaren.
- Kein Datenbankzugriff aus der Arbeitsumgebung; das vollständige Schema
  liegt in `supabase/schema-nidau.sql`.

## Sprache und Formate

- Oberfläche und Antworten auf Deutsch, Schweizer Schreibweise: nie «ß»,
  immer «ss». Beträge mit Apostroph (CHF 12'351.50), Datum dd.mm.yyyy,
  Zeiten wie «8.00 Uhr».

## Fachliche Vereinbarungen

- **Funktionen (Rollen):** Admin, HR & Finanzen, Leitende DA, DA, ZAZ,
  DH, PA, Lernende (`src/lib/funktionen.ts`). Admin und HR & Finanzen
  haben die Rolle admin; die Rolle folgt der Funktion beim Anlegen und
  beim Ändern in der Personalakte (`updatePersonalDetails`), der letzte
  Admin und das eigene Konto verlieren die Rechte nie.
- **Konten ohne E-Mail:** Mitarbeitende werden auch ohne E-Mail angelegt
  (Platzhalter Adresse auf `kein-login.invalid`, unbekanntes Passwort,
  `src/lib/konto-status.ts`). Alle Daten hängen an der Profil ID. Das
  Konto entsteht später in der Personalakte unter «Zugriff» mit der
  E-Mail und einem Startpasswort (`kontoErstellen`), das die Person
  behalten darf; der Admin kann jederzeit ein neues setzen
  (`passwortNeuSetzen`). Keine Einladungsmails; «Passwort vergessen»
  beim Login bleibt (Supabase Mail, Redirect URL in der Anleitung).
- **Zeiterfassung:** solange kein Webhook läuft, kommen die Zeiten über
  «TimeMoto Import» (`src/lib/timemoto-import.ts`, Aktionen in
  `src/actions/timemoto-import.ts`). Eine Datei mit allen Mitarbeitenden:
  der Timesheet Bericht als PDF (`src/lib/timemoto-timesheet.ts`, pdfjs
  in `src/lib/pdf-text.ts`, Abschnitte «Name:», IN und OUT nach der x
  Position der Kopfzeile) oder als CSV und XLSX (Abschnittszeilen,
  Fortsetzungszeilen ohne Datum). Spalten über die Kopfzeile, nie nach
  Position; Zeiten sind Zürcher Wandzeit; Ereignis IDs
  `import_<hash(person|typ|zeit)>`, bestehende Zeilen werden nie
  überschrieben (Zeit-Sperre wie beim Webhook). Wer stempelt, steht in
  `PRAXIS.zeiterfassungFunktionen` (DA, Leitende DA, Lernende).
- **Ferienplanung, rote Wochen:** für ZAZ und DH / PA immer gesperrt. Für
  die Assistenz öffnet sich ein Tag nur, wenn an diesem Tag eine ZAZ fest
  fehlt (F im Arbeitsplan oder akzeptierte Anmeldung, ohne Vertretung und
  ohne ganztägigen Einsatz); offene ZAZ Wünsche öffnen nichts. Pro fehlende
  ZAZ darf an genau diesem Tag eine Person der Assistenz frei nehmen,
  zusätzlich gilt die Wochenregel (Frei muss für die eigenen Tage reichen).
  Umsetzung: `oeffnung` in `kapazitaetFuer`, `src/lib/ferien-kapazitaet.ts`.
- **Ferienanteil pro Wochentag (Teilzeit mit halben Tagen):** pro Person
  kann ein Anteil je Wochentag hinterlegt sein (Personalakte, Abschnitt
  «Ferienanteil pro Wochentag»). Ein glattes «F» zählt dann den Anteil des
  Tags (Ferientage und Gutschrift 8.30 h mal Anteil), F:x behält sein
  Gewicht. Gilt gleich im Konto, in der Zeiterfassung, in der Ferienplanung
  und in der Kapazität. Kein Namensstandard hinterlegt. Das Monatssoll
  bleibt Werktage mal 8.30 h mal Pensum.
- **Pensumwoche (Teilzeit mit ganzen Tagen):** eine Kalenderwoche, die an
  allen Arbeitstagen (Mo bis Fr ohne Feiertage) F trägt, zählt Pensum mal
  Arbeitstage (50 % = 2,5 Tage und 21.15 h), einzelne F-Tage je einen Tag.
  Umsetzung `pensumWocheGewichte` in `src/lib/ferien-pensumwoche.ts`,
  angewendet im Konto und in den Berichten; die Ferienplanung zählt gleich
  (`ferientageZaehlen`). Die Konto-Seite zeigt dazu die «Prüfung
  Ferientage Teilzeit» (Admins).
- **Ferienanspruch:** Anspruch = Wochen × 5 Tage × Pensum plus Korrektur
  in Tagen. Praxisregel 5 Wochen für alle (`src/lib/ferien-anspruch.ts`,
  keine Namensliste), Admins passen Wochen und Korrektur pro Person im
  Planungsstand an (`anspruchAnpassen`, Zeile `__ferien_anspruch__<id>`).
- **Rechnungen (Admin Seite, seit 24.11.2026):** gescannte Rechnungen als
  Datei hochladen (alle Dateitypen, bis 50 MB) mit Bezeichnung, Betrag,
  Rechnungsdatum und Notiz; offene Rechnungen werden mit dem Zahlungsdatum
  abgehakt (höchstens heute) und liegen dann im Ordner ihres Zahlungsmonats,
  dort nach Zahlungstag sortiert. Auswertung der Zahlungen pro
  Kalenderwoche (ISO) und pro Monat als Säulen mit Zeitraumwahl, Hinweis
  beim Zeigen, Klick auf eine Säule zeigt die Rechnungen, dazu eine
  Tabellenansicht. Tabelle `public.rechnungen` und privater Bucket
  `rechnungen` (`supabase/rechnungen.sql`, auch in `schema-nidau.sql`),
  Lesen nur Rolle admin (Admin, HR & Finanzen), Schreiben über die Server
  Actions (`src/actions/rechnungen.ts`); Logik in `src/lib/rechnungen.ts`,
  Datei anzeigen über `/api/admin/rechnungen/<id>`. Upload direkt vom
  Browser in den Speicher (signierte Adresse), im Vorlage Modus über die
  Server Action in den Speicher der Vorlage; die Beispielrechnungen der
  Vorlage (`RECHNUNGEN_BEISPIELE` in `src/lib/demo/daten.ts`) haben keine
  Datei, die Route liefert dafür eine Beispiel PDF.
- **Onboarding (Recruiting, seit 03.12.2026):** Abschnitt «Onboarding» in der
  Sidebar (nur Admins, Modul `onboarding` in `src/config/module.ts`), Seiten
  `/admin/onboarding` (Stand, nächste Besprechungen, wer im Onboarding ist),
  `/admin/onboarding/pool` («Kandidaten Pool») und
  `/admin/onboarding/prozess` («Onboarding Prozess»). Tabelle
  `public.kandidaten` (`supabase/onboarding.sql`, auch in `schema-nidau.sql`;
  bis zum Ausführen zeigen die Seiten `TABELLE_FEHLT_TEXT`), Lesen nur Rolle
  admin, Schreiben über `src/actions/onboarding.ts`. Logik in
  `src/lib/onboarding.ts`: Status `kontaktiert`, `gespraech`
  (Vorstellungsgespräch vereinbart), `zusage` (im Onboarding),
  `nicht_geeignet` (Ordner «Nicht geeignet», eingeklappt, nur Admins,
  `darfNichtGeeigneteSehen`); Positionen = Funktionen ohne Verwaltung
  (`KANDIDAT_POSITIONEN`, sonst «Weitere»); Alter live aus dem Geburtsdatum;
  Besprechung als Datum und Zeit. Personalblatt (`PERSONALBLATT_FELDER`:
  Name, Vorname, Adresse, PLZ Ort, AHV Nummer, Geburtsdatum, Nationalität,
  Heimatort, Aufenthaltsbewilligung, IBAN und Bank, Handynummer, E-Mail,
  Zivilstand, Datum Hochzeit / Scheidung, Anzahl Kinder, Kinderzulagen
  Ja / Nein) als ausfüllbares PDF mit Formularfeldern und dem Logo der Praxis
  (`src/lib/onboarding-pdf.ts`, Praxisangaben aus `PRAXIS` in
  `onboarding-praxis.ts`, Route `/api/admin/onboarding/personalblatt?kandidat=`,
  Kandidaten ID als Feld `referenz`; mit `ausgefuellt=1` das importierte
  Personalblatt, also die hochgeladene Datei oder, wenn sie fehlt, das
  Formular mit den gespeicherten Angaben). Rücklauf über
  `/api/admin/onboarding/import` (POST PDF): `lesePersonalblatt` liest die
  Felder (nur digital ausgefüllte PDFs, keine Scans), Ablage als JSON beim
  Kandidaten und Datei unter `employee-documents/_onboarding/<id>/`;
  `mitarbeiterAnlegen` legt daraus das Profil an (Name, E-Mail, Geburtsdatum,
  Adresse, Telefon, AHV Nummer, Zivilstand, Anzahl Kinder über
  `profilAusPersonalblatt`, dazu Funktion, Pensum, Eintritt; Konto nach
  Nidau Regel: Startpasswort ohne Einladungsmail oder Profil ohne Login),
  legt das PDF als Dokument «Personalblatt (Onboarding)» in die Akte (die
  hochgeladene Datei, sonst das gefüllte Formular) und verknüpft
  `mitarbeiter_id`. Die Personalakte zeigt den Abschnitt «Personalblatt
  (Onboarding)» mit «PDF ansehen» (`PersonalblattSection`). Benennung
  (Bianka, 04.12.2026): «Kandidaten Pool», nicht «Mitarbeiter Pool». Vorlage
  Modus: Beispielkandidatinnen `KANDIDATEN_BEISPIELE` in
  `src/lib/demo/daten.ts` (eine Zusage mit importiertem Personalblatt, eine
  mit verschicktem Blatt) und ein abgeschlossenes Onboarding der Lernenden
  `demo-e9` (Kandidat `vk-0`, Personalblatt in der Personalakte als
  Abschnitt und Dokument); Anlegen erzeugt dort ein Profil ohne Login Konto.
- **Mitarbeiter Import (Bianka, 16.12.2026, Seite
  `/admin/mitarbeiter/import`, Knopf «Importieren» auf der Mitarbeiter
  Seite):** beim Aufbau des echten Portals kommen die Mitarbeitenden aus
  einer Import Datei, nie aus dem Code und nie aus dem Chat (Personaldaten
  gehören weder ins Repo noch in eine Unterhaltung). Die Datei ist ein ZIP
  mit `mitarbeitende.json` (`IMPORT_FORMAT`, Felder name, funktion, pensum,
  eintritt, geburtstag, adresse, telefon, ahv, zivilstand, kinder,
  bruttolohn100, monatslohn, ordner, dokumente; Daten dd.mm.yyyy oder
  yyyy-mm-dd) und einem Ordner pro Person mit ihren Dokumenten; eine JSON
  Datei allein geht ohne Dokumente. Reine Logik in
  `src/lib/mitarbeiter-import.ts` (`parseImportDatei` meldet Fehler statt
  zu werfen, `dokumenteZuordnen`: jede bekannte Datei im Ordner wird ein
  Dokument, Bezeichnung und Ordner der Personalakte aus den Angaben oder dem
  Dateinamen über `kategorieAusDateiname`, `.DS_Store` und `__MACOSX`
  ignoriert). Vorschau mit Vorprüfung der Namen (`importVorpruefen`),
  vorhandene Namen werden übersprungen; `mitarbeiterImportieren` in
  `src/actions/mitarbeiter-import.ts` legt pro Person ein Profil ohne Login
  an (Platzhalter Adresse wie «Mitarbeiter hinzufügen» ohne E-Mail), mit
  allen Angaben und dem ersten Eintrag im Lohn- und Pensumverlauf (ab
  Eintritt, sonst ab heute); Admin und HR & Finanzen werden nicht importiert.
  Die Dokumente gehen aus dem Browser direkt in den Speicher
  (`createDocumentUploadUrl`, `finalizeDocumentUpload`), weil Server
  Actions und Vercel grosse Dateien nicht durchlassen. Das Portal Konto
  erstellt der Admin danach pro Person in der Personalakte unter «Zugriff»
  mit E-Mail und Startpasswort (`kontoErstellen`, bestehender Weg). Im
  Vorlage Login zeigt die Seite nur Vorschau und Hinweis. Tests in
  `mitarbeiter-import.test.ts`.
- **Samstage:** pro Rolle nur so viele Selbstanmeldungen, wie der Bedarf
  des Samstags vorgibt (Standard je 1). Ist die Rolle besetzt, sieht die
  Person «Besetzt» statt «Ich kann», bereits Angemeldete bleiben, Admins
  und Ferien Editorinnen tragen weiterhin direkt ein. Umsetzung
  `samstagVoll` in `src/lib/samstage.ts`.

## Stand des Prototyps

- Abgeschaltet (Code bleibt, Schalter in `src/config/module.ts`):
  Kontrolle Vormonat samt Kontroll-Regeln, «Jetzt anwesend»,
  Lohnabrechnungen, HR Dokumente (Admin Vorlagen).
- Entfernt: Parkplätze, Geschäftsanalyse, Teamevents, Anekdoten, Meine
  Stempeluhr mit Aufgaben Zeiterfassung, Externe Einsätze, Gastkonten,
  Einladungsmail.
- Erster Admin: Bianka Fitos (`supabase/admin-befoerdern.sql`).
  Bestellverantwortliche: Caroline Soldati. Keine Ferien Editorin, keine
  Externen, keine Personen mit Verfügbarkeitsliste.
- TimeMoto ist noch nicht verbunden; der Webhook unter
  `/api/timemoto/webhook` ist bereit, bis dahin der Import.
- Vorlage Login (Beispieldaten, kein Supabase Konto, kein «Passwort
  vergessen»): `VORLAGE_EMAIL` und `VORLAGE_PASSWORT` in
  `src/lib/demo/konfig.ts` (Passwort steht in der Anleitung, Bianka will
  es unverändert); Leerzeichen am Rand der Eingabe stören nicht.
- Einrichtung Schritt für Schritt: `ANLEITUNG-NIDAU.md`.
