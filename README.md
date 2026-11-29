# Performance Ops PWA (GitHub Pages + Supabase + Google Data Studio)

Aplikasi Progressive Web App (PWA) untuk pencatatan data harian lini produksi (**Performance Ops** Non Cutting & Cutting serta **TC Actions**).

## Struktur Folder
- `index.html`, `offline.html`, `manifest.webmanifest`, `sw.js`, `generate-icons.html`
- `css/styles.css` — Tampilan mobile-first (bottom bar ponsel, sidebar tablet/desktop)
- `js/config.js` — **Satu-satunya file yang perlu diisi manual** (`SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, `LOGIN_DOMAIN`)
- `js/supabase.js`, `js/auth.js`, `js/forms.js`, `js/app.js` — Logika koneksi, login, validasi, dan SPA
- `icons/` — Keempat ikon PNG PWA sudah siap pakai (192px, 512px, maskable 512px, apple-touch-icon 180px)
- `sql/01_schema.sql` s.d. `sql/05_users.sql` — Skrip database Supabase lengkap (tabel, RLS, view Data Studio, data contoh, role user)

## Urutan Singkat Pemasangan
1. Buat proyek di Supabase (region Singapore), lalu jalankan `sql/01_schema.sql` sampai `sql/04_seed.sql` di SQL Editor.
2. Matikan pendaftaran mandiri di **Authentication**, tambahkan user di **Users -> Add user** (centang Auto Confirm User), lalu jalankan `sql/05_users.sql`.
3. Isi `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`, dan `LOGIN_DOMAIN` di `js/config.js`.
4. Unggah seluruh isi folder ini ke repository GitHub (Public) dan aktifkan **Settings -> Pages -> Deploy from a branch -> main / (root)**.
5. Hubungkan Google Data Studio ke PostgreSQL memakai role `datastudio_reader` dan schema `reporting`.
