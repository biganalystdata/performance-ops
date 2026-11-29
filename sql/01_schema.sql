-- ============================================================================
-- FILE: sql/01_schema.sql
-- DESKRIPSI: Membuat struktur tabel utama, constraint, index, dan trigger
--            validasi untuk aplikasi PWA Performance Ops di Supabase.
-- URUTAN JALAN: 1 dari 5 (jalankan pertama di Supabase SQL Editor)
-- ============================================================================

-- 1. Buat schema internal 'private' untuk menyimpan fungsi helper & trigger
--    (Schema ini tidak diekspos ke Data API publik Supabase)
create schema if not exists private;

-- ============================================================================
-- 2. TABEL DATA PENGGUNA (Pengganti DB_USER)
--    Catatan: Password TIDAK disimpan di sini, melainkan di-hash oleh Supabase Auth.
-- ============================================================================
create table if not exists public.db_user (
  id uuid primary key references auth.users(id) on delete cascade,
  username text not null unique,
  role text not null check (role in ('Admin', 'Helper', 'TC'))
);

comment on table public.db_user is 'Daftar user aplikasi beserta hak akses (Admin, Helper, TC).';

-- ============================================================================
-- 3. TABEL DATA MASTER OPERATOR & LINE (Pengganti DB_OPS)
-- ============================================================================
create table if not exists public.db_ops (
  id bigint generated always as identity primary key,
  nama_operator text not null,
  line text not null,
  status text not null,
  tanggal_akhir_kontrak date
);

create index if not exists idx_db_ops_status on public.db_ops (status);
create index if not exists idx_db_ops_line on public.db_ops (line);
create index if not exists idx_db_ops_nama on public.db_ops (nama_operator);

comment on table public.db_ops is 'Data master operator produksi, line, status aktif, dan tanggal akhir kontrak.';

-- ============================================================================
-- 4. TABEL DATA MASTER PROSES, SATUAN, JAM, BREAK, TINDAKAN (Pengganti DB_SOURCE)
--    Catatan: PROSES dan SATUAN berpasangan per baris. Kolom lain boleh kosong
--    di beberapa baris karena panjang daftarnya bisa berbeda saat impor CSV.
-- ============================================================================
create table if not exists public.db_source (
  id bigint generated always as identity primary key,
  proses text unique,
  satuan text,
  jam_ke text,
  keterangan_break text,
  tindakan text
);

comment on table public.db_source is 'Data master proses+satuan (berpasangan), jam kerja, keterangan break, dan tindakan TC.';

-- ============================================================================
-- 5. TABEL INPUT PERFORMANCE OPS - NON CUTTING (Pengganti PO_INPUT Non Cutting)
-- ============================================================================
create table if not exists public.po_non_cutting (
  id bigint generated always as identity primary key,
  "timestamp" timestamptz not null default now(),
  tanggal date not null default (now() at time zone 'Asia/Jakarta')::date,
  nama_operator text not null,
  line text not null,
  proses text not null,
  capaian numeric(12,2) not null check (capaian >= 0),
  jam_ke text not null,
  waktu_break integer not null check (waktu_break >= 0),
  keterangan_break text not null,
  input_oleh text not null,
  client_id uuid not null unique
);

create index if not exists idx_po_non_cutting_tanggal on public.po_non_cutting (tanggal);
create index if not exists idx_po_non_cutting_line on public.po_non_cutting (line);

-- ============================================================================
-- 6. TABEL INPUT PERFORMANCE OPS - CUTTING (Pengganti PO_INPUT Cutting)
--    Catatan: Kolom 'capaian' dihitung otomatis oleh database (generated column)
--    dari round(total_gelar / mp_per_meja, 2). Frontend tidak mengirim kolom ini.
-- ============================================================================
create table if not exists public.po_cutting (
  id bigint generated always as identity primary key,
  "timestamp" timestamptz not null default now(),
  tanggal date not null default (now() at time zone 'Asia/Jakarta')::date,
  nama_operator text not null,
  line text not null,
  proses text not null,
  total_gelar numeric(12,2) not null check (total_gelar >= 0),
  mp_per_meja integer not null check (mp_per_meja >= 1),
  capaian numeric(12,2) generated always as (round(total_gelar / mp_per_meja, 2)) stored,
  input_oleh text not null,
  client_id uuid not null unique
);

create index if not exists idx_po_cutting_tanggal on public.po_cutting (tanggal);
create index if not exists idx_po_cutting_line on public.po_cutting (line);

-- ============================================================================
-- 7. TABEL INPUT TC ACTIONS (Pengganti TC_INPUT)
-- ============================================================================
create table if not exists public.tc_input (
  id bigint generated always as identity primary key,
  "timestamp" timestamptz not null default now(),
  tanggal date not null default (now() at time zone 'Asia/Jakarta')::date,
  nama_operator text not null,
  line text not null,
  proses text not null,
  tindakan text not null,
  jam_ke text not null,
  input_oleh text not null,
  client_id uuid not null unique
);

create index if not exists idx_tc_input_tanggal on public.tc_input (tanggal);
create index if not exists idx_tc_input_line on public.tc_input (line);

-- ============================================================================
-- 8. FUNGSI TRIGGER VALIDASI & PENETAPAN SERVER-SIDE (BEFORE INSERT)
--    Menetapkan timestamp, tanggal (WIB Asia/Jakarta), dan input_oleh otomatis,
--    serta menolak nilai yang tidak terdaftar di data master.
-- ============================================================================

-- Helper: mengambil username dari user yang sedang login
create or replace function private.get_current_username()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select username from public.db_user where id = auth.uid();
$$;

-- Trigger untuk po_non_cutting
create or replace function private.trg_validate_po_non_cutting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_today date;
begin
  v_today := (now() at time zone 'Asia/Jakarta')::date;
  v_username := private.get_current_username();

  if v_username is null then
    raise exception 'Akun Anda tidak terdaftar di db_user.';
  end if;

  -- Tetapkan waktu, tanggal WIB, dan penginput oleh server (bukan dari browser)
  new."timestamp" := now();
  new.tanggal := v_today;
  new.input_oleh := v_username;

  -- Validasi Nama Operator aktif
  if not exists (
    select 1 from public.db_ops
    where nama_operator = new.nama_operator
      and upper(trim(status)) = 'AKTIF'
      and (tanggal_akhir_kontrak is null or tanggal_akhir_kontrak >= v_today)
  ) then
    raise exception 'Nama operator "%" tidak ditemukan atau sudah tidak aktif.', new.nama_operator;
  end if;

  -- Validasi Line
  if not exists (select 1 from public.db_ops where line = new.line) then
    raise exception 'Line "%" tidak ditemukan di data master.', new.line;
  end if;

  -- Validasi Proses
  if not exists (select 1 from public.db_source where proses = new.proses) then
    raise exception 'Proses "%" tidak ditemukan di data master.', new.proses;
  end if;

  -- Validasi Jam Ke-
  if not exists (select 1 from public.db_source where jam_ke = new.jam_ke) then
    raise exception 'Jam ke- "%" tidak ditemukan di data master.', new.jam_ke;
  end if;

  -- Validasi Keterangan Break
  if not exists (select 1 from public.db_source where keterangan_break = new.keterangan_break) then
    raise exception 'Keterangan break "%" tidak ditemukan di data master.', new.keterangan_break;
  end if;

  return new;
end;
$$;

drop trigger if exists before_insert_po_non_cutting on public.po_non_cutting;
create trigger before_insert_po_non_cutting
  before insert on public.po_non_cutting
  for each row
  execute function private.trg_validate_po_non_cutting();

-- Trigger untuk po_cutting
create or replace function private.trg_validate_po_cutting()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_today date;
begin
  v_today := (now() at time zone 'Asia/Jakarta')::date;
  v_username := private.get_current_username();

  if v_username is null then
    raise exception 'Akun Anda tidak terdaftar di db_user.';
  end if;

  new."timestamp" := now();
  new.tanggal := v_today;
  new.input_oleh := v_username;

  if not exists (
    select 1 from public.db_ops
    where nama_operator = new.nama_operator
      and upper(trim(status)) = 'AKTIF'
      and (tanggal_akhir_kontrak is null or tanggal_akhir_kontrak >= v_today)
  ) then
    raise exception 'Nama operator "%" tidak ditemukan atau sudah tidak aktif.', new.nama_operator;
  end if;

  if not exists (select 1 from public.db_ops where line = new.line) then
    raise exception 'Line "%" tidak ditemukan di data master.', new.line;
  end if;

  if not exists (select 1 from public.db_source where proses = new.proses) then
    raise exception 'Proses "%" tidak ditemukan di data master.', new.proses;
  end if;

  return new;
end;
$$;

drop trigger if exists before_insert_po_cutting on public.po_cutting;
create trigger before_insert_po_cutting
  before insert on public.po_cutting
  for each row
  execute function private.trg_validate_po_cutting();

-- Trigger untuk tc_input
create or replace function private.trg_validate_tc_input()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
  v_today date;
begin
  v_today := (now() at time zone 'Asia/Jakarta')::date;
  v_username := private.get_current_username();

  if v_username is null then
    raise exception 'Akun Anda tidak terdaftar di db_user.';
  end if;

  new."timestamp" := now();
  new.tanggal := v_today;
  new.input_oleh := v_username;

  if not exists (
    select 1 from public.db_ops
    where nama_operator = new.nama_operator
      and upper(trim(status)) = 'AKTIF'
      and (tanggal_akhir_kontrak is null or tanggal_akhir_kontrak >= v_today)
  ) then
    raise exception 'Nama operator "%" tidak ditemukan atau sudah tidak aktif.', new.nama_operator;
  end if;

  if not exists (select 1 from public.db_ops where line = new.line) then
    raise exception 'Line "%" tidak ditemukan di data master.', new.line;
  end if;

  if not exists (select 1 from public.db_source where proses = new.proses) then
    raise exception 'Proses "%" tidak ditemukan di data master.', new.proses;
  end if;

  if not exists (select 1 from public.db_source where tindakan = new.tindakan) then
    raise exception 'Tindakan "%" tidak ditemukan di data master.', new.tindakan;
  end if;

  if not exists (select 1 from public.db_source where jam_ke = new.jam_ke) then
    raise exception 'Jam ke- "%" tidak ditemukan di data master.', new.jam_ke;
  end if;

  return new;
end;
$$;

drop trigger if exists before_insert_tc_input on public.tc_input;
create trigger before_insert_tc_input
  before insert on public.tc_input
  for each row
  execute function private.trg_validate_tc_input();
