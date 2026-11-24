-- ============================================================
-- Rechnungen (Admin Seite «Rechnungen»): gescannte Rechnungen hochladen,
-- als bezahlt abhaken (mit Zahlungsdatum), Ordner pro Zahlungsmonat,
-- Auswertung der Zahlungen pro Woche und Monat.
-- Für bestehende Installationen einmal im SQL Editor ausführen; neue
-- Installationen bekommen alles über schema-nidau.sql.
-- ============================================================

create table if not exists public.rechnungen (
  id              uuid primary key default gen_random_uuid(),
  bezeichnung     text not null,
  betrag          numeric(12,2) not null check (betrag >= 0),
  rechnungsdatum  date,
  bezahlt_am      date,
  datei_pfad      text not null,
  datei_name      text not null,
  datei_typ       text,
  datei_groesse   bigint,
  notiz           text,
  hochgeladen_von uuid references auth.users(id) on delete set null,
  created_at      timestamptz not null default now(),
  updated_at      timestamptz not null default now()
);

create index if not exists rechnungen_bezahlt_am_idx on public.rechnungen (bezahlt_am);

alter table public.rechnungen enable row level security;

-- Lesen nur Admins (Rolle admin: Admin und HR & Finanzen); Schreiben läuft
-- ausschliesslich über die Server Actions mit dem Service Schlüssel.
drop policy if exists "rechnungen_select_admin" on public.rechnungen;
create policy "rechnungen_select_admin" on public.rechnungen for select using (public.is_admin());

-- Privater Dateispeicher für die gescannten Rechnungen (alle Dateitypen)
insert into storage.buckets (id, name, public)
values ('rechnungen', 'rechnungen', false)
on conflict (id) do nothing;

drop policy if exists "Admins can read rechnungen" on storage.objects;
create policy "Admins can read rechnungen"
  on storage.objects for select
  using (bucket_id = 'rechnungen' and public.is_admin());

drop policy if exists "Admins can upload rechnungen" on storage.objects;
create policy "Admins can upload rechnungen"
  on storage.objects for insert
  with check (bucket_id = 'rechnungen' and public.is_admin());

drop policy if exists "Admins can delete rechnungen" on storage.objects;
create policy "Admins can delete rechnungen"
  on storage.objects for delete
  using (bucket_id = 'rechnungen' and public.is_admin());
