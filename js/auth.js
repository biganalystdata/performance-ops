// ============================================================================
// FILE: js/auth.js
// DESKRIPSI: Pengelolaan login Supabase Auth (username@LOGIN_DOMAIN), pengecekan
//            role di db_user, batas sesi tidak aktif 7 hari, logout lokal, serta
//            fitur Remember Me (maks 3 hari) terenkripsi Web Crypto AES-GCM
//            dengan kunci non-extractable di IndexedDB.
// ============================================================================

(function () {
  const LAST_ACCESS_KEY = 'perf_ops_last_access';
  const REMEMBER_DATA_KEY = 'perf_ops_remember_enc';
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;
  const THREE_DAYS_MS = 3 * 24 * 60 * 60 * 1000;

  const IDB_NAME = 'perf_ops_crypto_db';
  const IDB_STORE = 'keys';
  const IDB_KEY_ID = 'remember_aes_key';

  const VALID_ROLES = ['Admin', 'Helper', 'TC'];

  // ==========================================================================
  // INDEXEDDB & WEB CRYPTO AES-GCM (Kunci non-extractable)
  // ==========================================================================
  function openKeyDb() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) {
        reject(new Error('IndexedDB tidak didukung'));
        return;
      }
      const req = indexedDB.open(IDB_NAME, 1);
      req.onupgradeneeded = () => {
        const db = req.result;
        if (!db.objectStoreNames.contains(IDB_STORE)) {
          db.createObjectStore(IDB_STORE);
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function getOrCreateCryptoKey() {
    const db = await openKeyDb();
    const existing = await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readonly');
      const req = tx.objectStore(IDB_STORE).get(IDB_KEY_ID);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error);
    });

    if (existing) {
      db.close();
      return existing;
    }

    // Buat kunci AES-GCM 256-bit yang NON-EXTRACTABLE (tidak bisa dibaca keluar)
    const key = await crypto.subtle.generateKey(
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );

    await new Promise((resolve, reject) => {
      const tx = db.transaction(IDB_STORE, 'readwrite');
      const req = tx.objectStore(IDB_STORE).put(key, IDB_KEY_ID);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error);
    });

    db.close();
    return key;
  }

  function bytesToBase64(bytes) {
    let binary = '';
    for (let i = 0; i < bytes.length; i += 1) {
      binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
  }

  function base64ToBytes(base64) {
    const binary = atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i += 1) {
      bytes[i] = binary.charCodeAt(i);
    }
    return bytes;
  }

  async function saveRememberMe(username, password) {
    if (!window.crypto || !window.crypto.subtle) return;
    try {
      const key = await getOrCreateCryptoKey();
      const iv = crypto.getRandomValues(new Uint8Array(12));
      const payload = JSON.stringify({
        username,
        password,
        expiresAt: Date.now() + THREE_DAYS_MS
      });
      const encoded = new TextEncoder().encode(payload);
      const cipherBuf = await crypto.subtle.encrypt(
        { name: 'AES-GCM', iv },
        key,
        encoded
      );
      localStorage.setItem(
        REMEMBER_DATA_KEY,
        JSON.stringify({
          iv: bytesToBase64(iv),
          data: bytesToBase64(new Uint8Array(cipherBuf))
        })
      );
    } catch {
      // Abaikan jika Web Crypto tidak tersedia (misalnya konteks non-HTTPS lokal)
    }
  }

  function clearRememberMe() {
    localStorage.removeItem(REMEMBER_DATA_KEY);
  }

  async function loadRememberMe() {
    const raw = localStorage.getItem(REMEMBER_DATA_KEY);
    if (!raw || !window.crypto || !window.crypto.subtle) return null;

    try {
      const parsed = JSON.parse(raw);
      const key = await getOrCreateCryptoKey();
      const iv = base64ToBytes(parsed.iv);
      const data = base64ToBytes(parsed.data);
      const plainBuf = await crypto.subtle.decrypt(
        { name: 'AES-GCM', iv },
        key,
        data
      );
      const obj = JSON.parse(new TextDecoder().decode(plainBuf));

      // Maksimal 3 hari sejak login tersebut (membuka aplikasi tidak memperpanjang)
      if (!obj.expiresAt || Date.now() > obj.expiresAt) {
        clearRememberMe();
        return null;
      }
      return { username: obj.username || '', password: obj.password || '' };
    } catch {
      clearRememberMe();
      return null;
    }
  }

  // ==========================================================================
  // BATAS SESI TIDAK AKTIF 7 HARI (lastAccess di localStorage)
  // ==========================================================================
  function touchLastAccess() {
    localStorage.setItem(LAST_ACCESS_KEY, String(Date.now()));
  }

  function isSessionInactiveExpired() {
    const raw = localStorage.getItem(LAST_ACCESS_KEY);
    if (!raw) return false;
    const lastTs = Number(raw);
    if (Number.isNaN(lastTs)) return false;
    return Date.now() - lastTs > SEVEN_DAYS_MS;
  }

  // ==========================================================================
  // AUTENTIKASI & ROLE
  // ==========================================================================
  function buildEmail(username) {
    const domain = (window.APP_CONFIG && window.APP_CONFIG.LOGIN_DOMAIN) || 'perusahaan.local';
    return `${username.trim().toLowerCase()}@${domain}`;
  }

  async function fetchUserProfile() {
    const client = window.SupabaseService.getClient();
    if (!client) throw new Error('Konfigurasi Supabase belum diisi.');

    const { data: sessionData, error: sessErr } = await client.auth.getSession();
    if (sessErr || !sessionData || !sessionData.session) {
      return null;
    }

    const userId = sessionData.session.user.id;
    const { data, error } = await client
      .from('db_user')
      .select('id, username, role')
      .eq('id', userId)
      .maybeSingle();

    if (error || !data || !VALID_ROLES.includes(data.role)) {
      // User dihapus dari db_user atau role tidak dikenal -> keluarkan
      await client.auth.signOut({ scope: 'local' });
      return null;
    }

    return data;
  }

  async function checkExistingSession() {
    const client = window.SupabaseService.getClient();
    if (!client) return null;

    if (isSessionInactiveExpired()) {
      await client.auth.signOut({ scope: 'local' });
      localStorage.removeItem(LAST_ACCESS_KEY);
      return null;
    }

    const profile = await fetchUserProfile();
    if (profile) {
      touchLastAccess();
    }
    return profile;
  }

  async function login(username, password, rememberMe) {
    if (!navigator.onLine) {
      throw new Error('Tidak ada koneksi internet');
    }

    const client = window.SupabaseService.getClient();
    if (!client) {
      throw new Error('Konfigurasi Supabase di js/config.js belum diisi.');
    }

    const email = buildEmail(username);
    const { data, error } = await client.auth.signInWithPassword({
      email,
      password
    });

    if (error || !data || !data.session) {
      throw new Error('User atau password salah');
    }

    const profile = await fetchUserProfile();
    if (!profile) {
      throw new Error('Akses ditolak');
    }

    touchLastAccess();

    if (rememberMe) {
      await saveRememberMe(username.trim(), password);
    } else {
      clearRememberMe();
    }

    return profile;
  }

  // Logout lokal: perangkat lain tidak ikut keluar, data Remember Me tidak dihapus
  async function logout() {
    const client = window.SupabaseService.getClient();
    if (client) {
      await client.auth.signOut({ scope: 'local' });
    }
    localStorage.removeItem(LAST_ACCESS_KEY);
  }

  window.AuthService = {
    checkExistingSession,
    login,
    logout,
    touchLastAccess,
    loadRememberMe,
    clearRememberMe
  };
})();
