-- ============================================================================
-- FILE: sql/05_users.sql
-- DESKRIPSI: Memberikan role ('Admin', 'Helper', atau 'TC') ke user yang sudah
--            dibuat di menu Authentication -> Users -> Add user di Supabase.
-- URUTAN JALAN: 5 dari 5 (jalankan SETELAH membuat user di Authentication)
--
-- CARA PAKAI:
-- 1. Buat user di Supabase Dashboard: Authentication -> Users -> Add user
--    (centang "Auto Confirm User").
--    Contoh email (sesuaikan dengan LOGIN_DOMAIN di js/config.js):
--      - admin@perusahaan.local
--      - helper1@perusahaan.local
--      - tc1@perusahaan.local
-- 2. Ubah email, username, dan role pada daftar di bawah ini sesuai user Anda.
-- 3. Klik tombol "Run" di SQL Editor.
-- ============================================================================

insert into public.db_user (id, username, role)
select u.id, v.username, v.role
from (
  values
    -- Format: ('email_lengkap_di_supabase_auth', 'username_untuk_login', 'Role')
    -- Pilihan Role hanya: 'Admin', 'Helper', atau 'TC'
    ('admin@big.wn',   'admin',   'Admin'),
    ('helper1@big.wn', 'helper1', 'Helper'),
    ('tc1@big.wn',     'tc1',     'TC')
) as v(email, username, role)
join auth.users u on lower(u.email) = lower(v.email)
on conflict (id) do update
set
  username = excluded.username,
  role = excluded.role;

-- Cek hasil daftar user yang berhasil terdaftar:
select id, username, role from public.db_user order by role, username;
