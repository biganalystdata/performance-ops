-- ============================================================================
-- FILE: sql/04_seed.sql
-- DESKRIPSI: Mengisi data master contoh untuk pengujian awal (db_ops dan
--            db_source). Nanti bisa diganti data asli pabrik lewat impor CSV
--            di Table Editor Supabase.
-- URUTAN JALAN: 4 dari 5 (jalankan setelah 03_reporting.sql)
-- ============================================================================

-- 1. Contoh data master operator & line (db_ops)
--    Menyertakan operator AKTIF (kontrak kosong & masih berlaku),
--    serta 2 contoh operator tidak aktif / kontrak habis untuk menguji filter.
insert into public.db_ops (nama_operator, line, status, tanggal_akhir_kontrak)
values
  ('Ahmad Fauzi',     'Line 01', 'AKTIF',     null),
  ('Joko Prasetyo',   'Line 01', 'AKTIF',     '2027-12-31'),
  ('Hendra Wijaya',   'Line 02', 'AKTIF',     null),
  ('Siti Aminah',     'Line 02', 'AKTIF',     '2027-06-30'),
  ('Budi Santoso',    'Line 03', 'AKTIF',     null),
  ('Dewi Lestari',    'Line 03', 'AKTIF',     '2027-12-31'),
  ('Rina Kartika',    'Line 04', 'AKTIF',     null),
  ('Agus Setiawan',   'Line 04', 'AKTIF',     null),
  -- 2 baris di bawah ini TIDAK akan muncul di aplikasi (untuk uji filter aktif):
  ('Rudi Hartono',    'Line 01', 'NON AKTIF', null),
  ('Dian Permata',    'Line 02', 'AKTIF',     '2024-01-01');

-- 2. Contoh data master proses+satuan, jam_ke, keterangan_break, tindakan (db_source)
--    Catatan: PROSES dan SATUAN berpasangan per baris.
--    Kolom jam_ke, keterangan_break, dan tindakan dibaca sebagai daftar terpisah.
insert into public.db_source (proses, satuan, jam_ke, keterangan_break, tindakan)
values
  ('Sewing Assembly',            'pcs',   'Jam ke-1 (08.00 - 09.00)', 'Tidak Ada',            'Setting Ulang Tension Benang'),
  ('Straight Knife Cutting',     'Layer', 'Jam ke-2 (09.00 - 10.00)', 'Istirahat Sholat',     'Ganti Jarum Patah'),
  ('Quality Control Inspection', 'pcs',   'Jam ke-3 (10.00 - 11.00)', 'Istirahat Makan Siang','Kalibrasi Pisau Potong'),
  ('Overlock Stitching',         'pcs',   'Jam ke-4 (11.00 - 12.00)', 'Perbaikan Mesin',      'Rework Jahitan Lepas'),
  ('Pressing & Ironing',         'pcs',   'Jam ke-5 (13.00 - 14.00)', 'Tunggu Material',      'Pembersihan Area Kerja'),
  ('Packing & Labeling',         'box',   'Jam ke-6 (14.00 - 15.00)', 'Briefing Line',        'Eskalasi ke Mekanik'),
  (null,                         null,    'Jam ke-7 (15.00 - 16.00)', null,                   null),
  (null,                         null,    'Jam ke-8 (16.00 - 17.00)', null,                   null)
on conflict (proses) do nothing;
