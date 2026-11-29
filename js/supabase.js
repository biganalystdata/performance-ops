// ============================================================================
// FILE: js/supabase.js
// DESKRIPSI: Inisialisasi klien Supabase JS v2 (dari CDN jsDelivr), fungsi
//            pengambilan data master bertahap dengan range() agar tidak
//            terpotong batas 1.000 baris, dan helper insert aman dengan timeout.
// ============================================================================

(function () {
  const cfg = window.APP_CONFIG || {};

  function isConfigured() {
    return (
      Boolean(cfg.SUPABASE_URL) &&
      Boolean(cfg.SUPABASE_PUBLISHABLE_KEY) &&
      !cfg.SUPABASE_URL.includes('GANTI_PROJECT_REF_ANDA') &&
      !cfg.SUPABASE_PUBLISHABLE_KEY.includes('GANTI_DENGAN_PUBLISHABLE_KEY_ANDA')
    );
  }

  let client = null;
  if (window.supabase && typeof window.supabase.createClient === 'function' && isConfigured()) {
    client = window.supabase.createClient(cfg.SUPABASE_URL, cfg.SUPABASE_PUBLISHABLE_KEY, {
      auth: {
        persistSession: true,
        autoRefreshToken: true,
        detectSessionInUrl: false
      }
    });
  }

  // Ambil seluruh baris tabel secara bertahap (1.000 baris per permintaan)
  async function fetchAllRows(table, columns, orderBy) {
    if (!client) {
      throw new Error('Konfigurasi Supabase di js/config.js belum diisi.');
    }
    const batchSize = 1000;
    let from = 0;
    const allRows = [];

    while (true) {
      let query = client
        .from(table)
        .select(columns)
        .range(from, from + batchSize - 1);

      if (orderBy) {
        query = query.order(orderBy, { ascending: true });
      }

      const { data, error } = await query;
      if (error) {
        throw error;
      }
      if (!data || data.length === 0) {
        break;
      }
      allRows.push(...data);
      if (data.length < batchSize) {
        break;
      }
      from += batchSize;
    }

    return allRows;
  }

  // Insert tanpa .select(), dengan batas waktu 30 detik.
  // Error 23505 pada client_id dianggap sukses (mencegah baris ganda saat retry).
  async function insertSafe(table, payload, timeoutMs = 30000) {
    if (!client) {
      throw new Error('Konfigurasi Supabase di js/config.js belum diisi.');
    }

    let timerId = null;
    const timeoutPromise = new Promise((_, reject) => {
      timerId = setTimeout(() => {
        reject(new Error('TIMEOUT'));
      }, timeoutMs);
    });

    try {
      const insertPromise = client.from(table).insert(payload);
      const { error } = await Promise.race([insertPromise, timeoutPromise]);

      if (error) {
        // Error PostgreSQL 23505 (unique_violation) pada client_id berarti data sudah tersimpan
        const isDuplicateClientId =
          error.code === '23505' &&
          String(error.message || '').toLowerCase().includes('client_id');

        if (isDuplicateClientId) {
          return { ok: true, deduplicated: true };
        }
        throw error;
      }

      return { ok: true, deduplicated: false };
    } finally {
      if (timerId) clearTimeout(timerId);
    }
  }

  window.SupabaseService = {
    getClient: () => client,
    isConfigured,
    fetchAllRows,
    insertSafe
  };
})();
