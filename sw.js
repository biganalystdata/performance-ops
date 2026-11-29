// ============================================================================
// FILE: sw.js
// DESKRIPSI: Service Worker untuk precache aset tampilan (muat cepat < 3 detik),
//            tampilan offline.html saat dibuka tanpa internet, dan deteksi
//            pembaruan versi aplikasi.
//            PENTING: Respons dari Supabase TIDAK PERNAH di-cache dan tidak ada
//            antrean offline / background sync.
// ============================================================================

// Naikkan versi ini setiap kali Anda mengunggah pembaruan tampilan ke GitHub
const CACHE_VERSION = 'perf-ops-v1.0.2';
const STATIC_CACHE = `static-${CACHE_VERSION}`;

const PRECACHE_ASSETS = [
  './',
  './index.html',
  './offline.html',
  './manifest.webmanifest',
  './css/styles.css',
  './js/config.js',
  './js/supabase.js',
  './js/auth.js',
  './js/forms.js',
  './js/app.js',
  './icons/icon-192.png',
  './icons/icon-512.png',
  './icons/icon-512-maskable.png',
  './icons/apple-touch-icon.png'
];

// Tahap install: simpan aset tampilan statis ke cache
self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(STATIC_CACHE).then((cache) => cache.addAll(PRECACHE_ASSETS))
  );
});

// Tahap activate: hapus cache versi lama agar penyimpanan tetap bersih
self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(
        keys
          .filter((key) => key !== STATIC_CACHE)
          .map((oldKey) => caches.delete(oldKey))
      )
    ).then(() => self.clients.claim())
  );
});

// Terima pesan SKIP_WAITING dari tombol "Muat Ulang" pada toast pembaruan
self.addEventListener('message', (event) => {
  if (event.data && event.data.type === 'SKIP_WAITING') {
    self.skipWaiting();
  }
});

// Strategi fetch:
// 1. Permintaan ke Supabase atau non-GET -> selalu langsung ke jaringan (tanpa cache).
// 2. Navigasi halaman (HTML) -> network-first, fallback ke offline.html bila offline.
// 3. Aset statis lokal -> cache-first agar muat sangat cepat.
self.addEventListener('fetch', (event) => {
  const { request } = event;
  const url = new URL(request.url);

  // Jangan pernah cache permintaan selain GET atau permintaan ke API Supabase
  if (request.method !== 'GET' || url.hostname.includes('supabase.co')) {
    return;
  }

  // Untuk navigasi halaman: cek jaringan dulu, jika gagal tampilkan offline.html
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request).catch(() => caches.match('./offline.html'))
    );
    return;
  }

  // Untuk aset statis milik aplikasi sendiri: ambil dari cache dulu
  if (url.origin === self.location.origin) {
    event.respondWith(
      caches.match(request).then((cached) => {
        if (cached) return cached;
        return fetch(request);
      })
    );
  }
});
