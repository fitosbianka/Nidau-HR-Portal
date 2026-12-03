-- ============================================================
-- Onboarding (Recruiting): Kandidatinnen und Kandidaten im Mitarbeiter
-- Pool, Onboarding Prozess mit Personalblatt (seit 03.12.2026)
-- Für bestehende Installationen einmal im SQL Editor ausführen; neue
-- Installationen bekommen alles über schema-nidau.sql. Solange die
-- Tabelle fehlt, zeigen die Seiten unter /admin/onboarding einen Hinweis.
-- ============================================================
-- Status: kontaktiert, gespraech (Vorstellungsgespräch vereinbart),
-- nicht_geeignet (Ordner, nur Admins), zusage (im Onboarding Prozess).
-- Das digital ausgefüllte Personalblatt liegt als JSON in personalblatt,
-- die Datei im Bucket employee-documents unter _onboarding/<id>/; nach dem
-- Anlegen zeigt mitarbeiter_id auf das Profil.

create table if not exists public.kandidaten (
  id                       uuid primary key default gen_random_uuid(),
  vorname                  text not null,
  nachname                 text not null,
  geburtsdatum             date,
  position                 text not null,
  erfahrung                text,
  email                    text,
  telefon                  text,
  adresse                  text,
  besprechung_datum        date,
  besprechung_zeit         text,
  kommentar                text,
  status                   text not null default 'kontaktiert'
                           check (status in ('kontaktiert', 'gespraech', 'nicht_geeignet', 'zusage')),
  personalblatt            jsonb,
  personalblatt_pfad       text,
  personalblatt_am         timestamptz,
  personalblatt_erzeugt_am timestamptz,
  mitarbeiter_id           uuid references public.profiles(id) on delete set null,
  erstellt_von             uuid,
  created_at               timestamptz not null default now(),
  updated_at               timestamptz not null default now()
);

create index if not exists kandidaten_status_idx on public.kandidaten (status);
create index if not exists kandidaten_mitarbeiter_idx on public.kandidaten (mitarbeiter_id);

alter table public.kandidaten enable row level security;

-- Lesen nur Admins (Rolle admin: Admin und HR & Finanzen); geschrieben wird
-- ausschliesslich über die Server Actions mit dem Service Schlüssel.
drop policy if exists "kandidaten_select_admin" on public.kandidaten;
create policy "kandidaten_select_admin" on public.kandidaten for select using (public.is_admin());
