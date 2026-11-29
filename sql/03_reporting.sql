-- ============================================================================
-- FILE: sql/03_reporting.sql
-- DESKRIPSI: Membuat schema 'reporting' (tidak diekspos ke Data API), 4 view
--            laporan khusus Google Data Studio, dan role baca-saja
--            'datastudio_reader'.
-- URUTAN JALAN: 3 dari 5 (jalankan setelah 02_security.sql)
-- ============================================================================

-- 1. Buat schema reporting khusus untuk laporan
create schema if not exists reporting;

-- 2. View po_non_cutting (menambahkan timestamp_wib dan satuan dari db_source)
create or replace view reporting.po_non_cutting as
select
  p.id,
  (p."timestamp" at time zone 'Asia/Jakarta') as timestamp_wib,
  p.tanggal,
  p.nama_operator,
  p.line,
  p.proses,
  p.capaian,
  coalesce(s.satuan, '') as satuan,
  p.jam_ke,
  p.waktu_break,
  p.keterangan_break,
  p.input_oleh
from public.po_non_cutting p
left join public.db_source s on s.proses = p.proses;

-- 3. View po_cutting (menambahkan timestamp_wib dan satuan dari db_source)
create or replace view reporting.po_cutting as
select
  p.id,
  (p."timestamp" at time zone 'Asia/Jakarta') as timestamp_wib,
  p.tanggal,
  p.nama_operator,
  p.line,
  p.proses,
  p.total_gelar,
  coalesce(s.satuan, '') as satuan,
  p.mp_per_meja,
  p.capaian,
  p.input_oleh
from public.po_cutting p
left join public.db_source s on s.proses = p.proses;

-- 4. View tc_input (menambahkan timestamp_wib, tanpa satuan)
create or replace view reporting.tc_input as
select
  t.id,
  (t."timestamp" at time zone 'Asia/Jakarta') as timestamp_wib,
  t.tanggal,
  t.nama_operator,
  t.line,
  t.proses,
  t.tindakan,
  t.jam_ke,
  t.input_oleh
from public.tc_input t;

-- 5. View po_harian (rekap harian per tanggal, kategori, line, proses, satuan)
--    Cocok dipakai di Google Data Studio agar tidak melewati batas 150 ribu baris.
create or replace view reporting.po_harian as
select
  tanggal,
  'Non Cutting'::text as kategori,
  line,
  proses,
  satuan,
  count(*)::bigint as jumlah_input,
  sum(capaian)::numeric(14,2) as total_capaian,
  null::numeric(14,2) as total_gelar,
  sum(waktu_break)::bigint as total_waktu_break
from reporting.po_non_cutting
group by tanggal, line, proses, satuan

union all

select
  tanggal,
  'Cutting'::text as kategori,
  line,
  proses,
  satuan,
  count(*)::bigint as jumlah_input,
  sum(capaian)::numeric(14,2) as total_capaian,
  sum(total_gelar)::numeric(14,2) as total_gelar,
  0::bigint as total_waktu_break
from reporting.po_cutting
group by tanggal, line, proses, satuan;

-- ============================================================================
-- 6. BUAT ROLE KHUSUS GOOGLE DATA STUDIO (datastudio_reader)
--    PENTING: Ganti password di bawah ini dengan password kuat milik Anda
--    sendiri saat tahap koneksi Google Data Studio!
-- ============================================================================
do $$
begin
  if not exists (select 1 from pg_roles where rolname = 'datastudio_reader') then
    create role datastudio_reader with login password 'GantiDenganPasswordKuat#2026!';
  end if;
end
$$;

-- Cabut semua akses ke schema public dan auth
revoke all on schema public from datastudio_reader;
revoke all on all tables in schema public from datastudio_reader;
revoke all on schema private from datastudio_reader;

-- Izinkan HANYA baca (SELECT) pada view di schema reporting
grant usage on schema reporting to datastudio_reader;
grant select on reporting.po_non_cutting to datastudio_reader;
grant select on reporting.po_cutting to datastudio_reader;
grant select on reporting.tc_input to datastudio_reader;
grant select on reporting.po_harian to datastudio_reader;
