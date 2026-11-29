-- ============================================================================
-- FILE: sql/02_security.sql
-- DESKRIPSI: Mengatur Row Level Security (RLS), fungsi cek role di schema
--            private, pencabutan akses anon, dan GRANT eksplisit authenticated.
-- URUTAN JALAN: 2 dari 5 (jalankan setelah 01_schema.sql)
-- ============================================================================

-- 1. Fungsi cek role di schema 'private' (tidak diekspos ke Data API)
create or replace function private.get_role()
returns text
language sql
stable
security definer
set search_path = ''
as $$
  select role from public.db_user where id = auth.uid();
$$;

-- Cabut akses publik ke fungsi private, lalu izinkan hanya untuk user login
revoke all on function private.get_role() from public, anon;
revoke all on function private.get_current_username() from public, anon;
grant usage on schema private to authenticated;
grant execute on function private.get_role() to authenticated;

-- ============================================================================
-- 2. AKTIFKAN ROW LEVEL SECURITY (RLS) DI SEMUA TABEL
-- ============================================================================
alter table public.db_user enable row level security;
alter table public.db_ops enable row level security;
alter table public.db_source enable row level security;
alter table public.po_non_cutting enable row level security;
alter table public.po_cutting enable row level security;
alter table public.tc_input enable row level security;

-- ============================================================================
-- 3. CABUT SEMUA AKSES ROLE 'anon' & 'public', BERIKAN GRANT EKSPLISIT
--    Sesuai changelog Supabase: tabel perlu GRANT eksplisit agar bisa diakses
--    lewat Data API. Pengguna aplikasi tidak boleh UPDATE atau DELETE data.
-- ============================================================================
revoke all on public.db_user from anon, authenticated, public;
revoke all on public.db_ops from anon, authenticated, public;
revoke all on public.db_source from anon, authenticated, public;
revoke all on public.po_non_cutting from anon, authenticated, public;
revoke all on public.po_cutting from anon, authenticated, public;
revoke all on public.tc_input from anon, authenticated, public;

-- Hak baca (SELECT) untuk data user sendiri dan data master
grant select on public.db_user to authenticated;
grant select on public.db_ops to authenticated;
grant select on public.db_source to authenticated;

-- Hak tambah (INSERT) untuk tabel transaksi input (tanpa SELECT/UPDATE/DELETE)
grant insert on public.po_non_cutting to authenticated;
grant insert on public.po_cutting to authenticated;
grant insert on public.tc_input to authenticated;

-- Hak penggunaan sequence untuk kolom ID otomatis
grant usage on all sequences in schema public to authenticated;

-- ============================================================================
-- 4. BUAT POLICY RLS SESUAI MATRIKS HAK AKSES
--    - db_user        : Admin, Helper, TC -> Baca baris sendiri
--    - db_ops         : Admin, Helper, TC -> Baca operator AKTIF & kontrak valid
--    - db_source      : Admin, Helper, TC -> Baca
--    - po_non_cutting : Admin, Helper     -> Tambah (TC ditolak)
--    - po_cutting     : Admin, Helper     -> Tambah (TC ditolak)
--    - tc_input       : Admin, TC         -> Tambah (Helper ditolak)
-- ============================================================================

-- Policy db_user
drop policy if exists "db_user_select_own" on public.db_user;
create policy "db_user_select_own"
  on public.db_user
  for select
  to authenticated
  using (id = auth.uid());

-- Policy db_ops (hanya menampilkan operator AKTIF dan kontrak belum habis)
drop policy if exists "db_ops_select_active" on public.db_ops;
create policy "db_ops_select_active"
  on public.db_ops
  for select
  to authenticated
  using (
    private.get_role() in ('Admin', 'Helper', 'TC')
    and upper(trim(status)) = 'AKTIF'
    and (
      tanggal_akhir_kontrak is null
      or tanggal_akhir_kontrak >= (now() at time zone 'Asia/Jakarta')::date
    )
  );

-- Policy db_source
drop policy if exists "db_source_select_authenticated" on public.db_source;
create policy "db_source_select_authenticated"
  on public.db_source
  for select
  to authenticated
  using (private.get_role() in ('Admin', 'Helper', 'TC'));

-- Policy po_non_cutting (hanya Admin dan Helper yang boleh INSERT)
drop policy if exists "po_non_cutting_insert" on public.po_non_cutting;
create policy "po_non_cutting_insert"
  on public.po_non_cutting
  for insert
  to authenticated
  with check (private.get_role() in ('Admin', 'Helper'));

-- Policy po_cutting (hanya Admin dan Helper yang boleh INSERT)
drop policy if exists "po_cutting_insert" on public.po_cutting;
create policy "po_cutting_insert"
  on public.po_cutting
  for insert
  to authenticated
  with check (private.get_role() in ('Admin', 'Helper'));

-- Policy tc_input (hanya Admin dan TC yang boleh INSERT)
drop policy if exists "tc_input_insert" on public.tc_input;
create policy "tc_input_insert"
  on public.tc_input
  for insert
  to authenticated
  with check (private.get_role() in ('Admin', 'TC'));
