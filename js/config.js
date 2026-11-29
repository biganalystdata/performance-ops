// ============================================================================
// FILE: js/config.js
// DESKRIPSI: SATU-SATUNYA file di frontend yang perlu Anda isi secara manual
//            sebelum mengunggah ke GitHub Pages.
//
// PENTING KEAMANAN:
// - Gunakan HANYA "publishable key" (atau anon public key) dari Supabase.
// - JANGAN PERNAH menaruh secret key, service_role key, atau password database
//   di file ini atau di repository GitHub!
// ============================================================================

window.APP_CONFIG = {
  // 1. Project URL dari Supabase Dashboard -> Settings -> API Keys / Data API
  //    Contoh: 'https://abcdefghijklmno.supabase.co'
  SUPABASE_URL: 'https://hcvogtrnyolmqablddzv.supabase.co/rest/v1/',

  // 2. Publishable Key dari Supabase Dashboard -> Settings -> API Keys
  //    Contoh: 'sb_publishable_xxxxxxxxxxxx'
  SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_WxT6YOtQVRDslPs08Bd0BA_fCDalonh',

  // 3. Domain login untuk menyusun email dari username (tanpa tanda @)
  //    Saat user mengetik username "admin", aplikasi mengirim "admin@perusahaan.local"
  //    Harus SAMA PERSIS dengan domain email saat Anda membuat user di Supabase Auth.
  LOGIN_DOMAIN: 'big.wn'
};
