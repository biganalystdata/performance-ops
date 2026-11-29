// ============================================================================
// FILE: js/app.js
// DESKRIPSI: Pengendali utama Single Page Application (SPA): navigasi antar
//            menu berdasarkan role, status koneksi online/offline, ajakan
//            instalasi PWA (Android & iOS), registrasi Service Worker + toast
//            pembaruan versi, serta notifikasi toast.
// ============================================================================

(function () {
  const CATEGORY_STORAGE_KEY = 'perf_ops_last_category';
  const INSTALL_DISMISS_KEY = 'perf_ops_install_dismissed_until';
  const FIRST_SAVE_KEY = 'perf_ops_first_save_done';
  const SEVEN_DAYS_MS = 7 * 24 * 60 * 60 * 1000;

  let currentUser = null;
  let currentPage = null;
  let currentCategory = localStorage.getItem(CATEGORY_STORAGE_KEY) || 'non_cutting';
  let deferredInstallPrompt = null;
  let pendingCategoryChange = null;

  // ==========================================================================
  // TOAST NOTIFIKASI (sukses, gagal, info, aksi tombol)
  // ==========================================================================
  function showToast(message, type = 'info', options = {}) {
    const container = document.getElementById('toast-container');
    if (!container) return;

    const toast = document.createElement('div');
    toast.className = `toast toast--${type}`;

    const textSpan = document.createElement('span');
    textSpan.textContent = message;
    toast.appendChild(textSpan);

    if (options.actionText && typeof options.onAction === 'function') {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'toast-action';
      btn.textContent = options.actionText;
      btn.addEventListener('click', () => {
        toast.remove();
        options.onAction();
      });
      toast.appendChild(btn);
    }

    container.appendChild(toast);

    const duration = options.persistent ? null : (options.duration || 4000);
    if (duration) {
      setTimeout(() => {
        toast.remove();
      }, duration);
    }
  }

  // ==========================================================================
  // STATUS KONEKSI ONLINE / OFFLINE
  // ==========================================================================
  function updateNetworkUI() {
    const online = navigator.onLine;
    const offlineBanner = document.getElementById('offline-banner');
    offlineBanner.classList.toggle('hidden', online);

    // Status di halaman login
    const loginDot = document.getElementById('login-status-dot');
    const loginText = document.getElementById('login-status-text');
    loginDot.className = `status-dot ${online ? 'status-dot--online' : 'status-dot--offline'}`;
    loginText.textContent = online ? 'Online' : 'Offline';

    // Status di header aplikasi
    const headerDot = document.getElementById('header-status-dot');
    const headerText = document.getElementById('header-status-text');
    headerDot.className = `status-dot ${online ? 'status-dot--online' : 'status-dot--offline'}`;
    headerText.textContent = online ? 'Online' : 'Offline';

    // Nonaktifkan semua tombol Save saat offline tanpa menghapus isian
    document.querySelectorAll('[data-save-btn]').forEach((btn) => {
      btn.disabled = !online;
    });
  }

  // ==========================================================================
  // HAK AKSES MENU & NAVIGASI SPA
  // ==========================================================================
  function canAccess(page) {
    if (!currentUser) return false;
    if (currentUser.role === 'Admin') return true;
    if (currentUser.role === 'Helper') return page === 'performance-ops';
    if (currentUser.role === 'TC') return page === 'tc-actions';
    return false;
  }

  function getLandingPage(role) {
    return role === 'TC' ? 'tc-actions' : 'performance-ops';
  }

  function applyRoleMenus() {
    const allowPo = canAccess('performance-ops');
    const allowTc = canAccess('tc-actions');

    document.getElementById('side-nav-po').classList.toggle('hidden', !allowPo);
    document.getElementById('bot-nav-po').classList.toggle('hidden', !allowPo);
    document.getElementById('side-nav-tc').classList.toggle('hidden', !allowTc);
    document.getElementById('bot-nav-tc').classList.toggle('hidden', !allowTc);
  }

  function navigateTo(page) {
    if (!canAccess(page)) {
      showToast('Akses ditolak', 'error');
      const fallback = getLandingPage(currentUser.role);
      if (fallback !== page) navigateTo(fallback);
      return;
    }

    currentPage = page;
    document.getElementById('page-performance-ops').classList.toggle('hidden', page !== 'performance-ops');
    document.getElementById('page-tc-actions').classList.toggle('hidden', page !== 'tc-actions');

    document.querySelectorAll('[data-nav]').forEach((el) => {
      el.classList.toggle('is-active', el.getAttribute('data-nav') === page);
    });
  }

  // ==========================================================================
  // PILIHAN KATEGORI PERFORMANCE OPS (Non Cutting / Cutting)
  // ==========================================================================
  function applyCategory(category) {
    currentCategory = category === 'cutting' ? 'cutting' : 'non_cutting';
    localStorage.setItem(CATEGORY_STORAGE_KEY, currentCategory);

    document.getElementById('po-category-select').value = currentCategory;
    document.getElementById('card-non-cutting').classList.toggle('hidden', currentCategory !== 'non_cutting');
    document.getElementById('card-cutting').classList.toggle('hidden', currentCategory !== 'cutting');
  }

  function setupCategorySwitcher() {
    const select = document.getElementById('po-category-select');
    const modal = document.getElementById('confirm-modal');
    const btnCancel = document.getElementById('btn-confirm-cancel');
    const btnOk = document.getElementById('btn-confirm-ok');

    select.addEventListener('change', () => {
      const nextCat = select.value;
      if (nextCat === currentCategory) return;

      if (window.FormsManager.isFormDirty(currentCategory)) {
        pendingCategoryChange = nextCat;
        select.value = currentCategory;
        modal.classList.remove('hidden');
      } else {
        applyCategory(nextCat);
      }
    });

    btnCancel.addEventListener('click', () => {
      pendingCategoryChange = null;
      modal.classList.add('hidden');
    });

    btnOk.addEventListener('click', () => {
      if (currentCategory === 'non_cutting') {
        window.FormsManager.resetNonCuttingForm();
      } else {
        window.FormsManager.resetCuttingForm();
      }
      if (pendingCategoryChange) {
        applyCategory(pendingCategoryChange);
      }
      pendingCategoryChange = null;
      modal.classList.add('hidden');
    });
  }

  // ==========================================================================
  // AJAKAN INSTALASI PWA (muncul setelah penyimpanan pertama, sembunyi 7 hari)
  // ==========================================================================
  function isStandaloneMode() {
    return (
      window.matchMedia('(display-mode: standalone)').matches ||
      window.navigator.standalone === true
    );
  }

  function isIosDevice() {
    return /iphone|ipad|ipod/i.test(window.navigator.userAgent);
  }

  function maybeShowInstallBanner() {
    if (isStandaloneMode()) return;
    if (localStorage.getItem(FIRST_SAVE_KEY) !== '1') return;

    const dismissedUntil = Number(localStorage.getItem(INSTALL_DISMISS_KEY) || '0');
    if (Date.now() < dismissedUntil) return;

    const banner = document.getElementById('install-banner');
    const desc = document.getElementById('install-banner-desc');
    const installBtn = document.getElementById('btn-install-app');

    if (deferredInstallPrompt) {
      desc.textContent = 'Pasang ke layar utama untuk akses cepat dan layar penuh.';
      installBtn.classList.remove('hidden');
      banner.classList.remove('hidden');
    } else if (isIosDevice()) {
      desc.textContent = 'Di Safari iPhone/iPad: tekan Bagikan → Tambah ke Layar Utama.';
      installBtn.classList.add('hidden');
      banner.classList.remove('hidden');
    }
  }

  function notifyFirstSaveSuccess() {
    if (localStorage.getItem(FIRST_SAVE_KEY) !== '1') {
      localStorage.setItem(FIRST_SAVE_KEY, '1');
    }
    maybeShowInstallBanner();
  }

  function setupInstallPrompt() {
    window.addEventListener('beforeinstallprompt', (e) => {
      e.preventDefault();
      deferredInstallPrompt = e;
      maybeShowInstallBanner();
    });

    document.getElementById('btn-install-app').addEventListener('click', async () => {
      if (!deferredInstallPrompt) return;
      deferredInstallPrompt.prompt();
      const { outcome } = await deferredInstallPrompt.userChoice;
      deferredInstallPrompt = null;
      document.getElementById('install-banner').classList.add('hidden');
      if (outcome === 'accepted') {
        showToast('Aplikasi sedang dipasang...', 'success');
      }
    });

    document.getElementById('btn-dismiss-install').addEventListener('click', () => {
      localStorage.setItem(INSTALL_DISMISS_KEY, String(Date.now() + SEVEN_DAYS_MS));
      document.getElementById('install-banner').classList.add('hidden');
    });
  }

  // ==========================================================================
  // SERVICE WORKER & DETEKSI PEMBARUAN VERSI
  // ==========================================================================
  function setupServiceWorker() {
    if (!('serviceWorker' in navigator)) return;

    let refreshing = false;
    navigator.serviceWorker.addEventListener('controllerchange', () => {
      if (!refreshing) {
        refreshing = true;
        window.location.reload();
      }
    });

    window.addEventListener('load', async () => {
      try {
        const reg = await navigator.serviceWorker.register('./sw.js');

        const promptUpdate = (worker) => {
          showToast('Versi baru tersedia, muat ulang', 'info', {
            persistent: true,
            actionText: 'Muat Ulang',
            onAction: () => {
              worker.postMessage({ type: 'SKIP_WAITING' });
            }
          });
        };

        if (reg.waiting) {
          promptUpdate(reg.waiting);
        }

        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (!newWorker) return;
          newWorker.addEventListener('statechange', () => {
            if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
              promptUpdate(newWorker);
            }
          });
        });
      } catch {
        // Service worker mungkin tidak aktif di protokol file:// lokal
      }
    });
  }

  // ==========================================================================
  // TAMPILKAN LOGIN ATAU APLIKASI UTAMA
  // ==========================================================================
  async function showLoginView() {
    currentUser = null;
    document.getElementById('view-app').classList.add('hidden');
    document.getElementById('view-login').classList.remove('hidden');

    // Isi otomatis jika ada data Remember Me yang masih berlaku (< 3 hari)
    const remembered = await window.AuthService.loadRememberMe();
    const userInput = document.getElementById('login-username');
    const passInput = document.getElementById('login-password');
    const rememberChk = document.getElementById('chk-remember-me');

    if (remembered) {
      userInput.value = remembered.username;
      passInput.value = remembered.password;
      rememberChk.checked = true;
    } else {
      userInput.value = '';
      passInput.value = '';
      rememberChk.checked = false;
    }
  }

  async function enterApp(profile) {
    currentUser = profile;
    document.getElementById('view-login').classList.add('hidden');
    document.getElementById('view-app').classList.remove('hidden');

    // Header user info (pakai textContent agar aman XSS)
    const initials = profile.username.slice(0, 2).toUpperCase();
    document.getElementById('header-avatar').textContent = initials;
    document.getElementById('header-username').textContent = profile.username;

    applyRoleMenus();
    applyCategory(currentCategory);

    // Tampilkan skeleton screen saat memuat data master sekali per pembukaan
    const skeleton = document.getElementById('master-skeleton');
    document.getElementById('page-performance-ops').classList.add('hidden');
    document.getElementById('page-tc-actions').classList.add('hidden');
    skeleton.classList.remove('hidden');

    try {
      if (!window.FormsManager.isMasterLoaded()) {
        await window.FormsManager.loadMasterData();
      }
      skeleton.classList.add('hidden');
      navigateTo(getLandingPage(profile.role));
      maybeShowInstallBanner();
    } catch (err) {
      skeleton.classList.add('hidden');
      showToast((err && err.message) || 'Gagal memuat data master.', 'error');
      navigateTo(getLandingPage(profile.role));
    }
  }

  // ==========================================================================
  // FORM LOGIN & LOGOUT
  // ==========================================================================
  function setupAuthHandlers() {
    const formLogin = document.getElementById('form-login');
    const btnLogin = document.getElementById('btn-login');
    const errBox = document.getElementById('login-error-msg');
    const chkShowPass = document.getElementById('chk-show-password');
    const passInput = document.getElementById('login-password');

    chkShowPass.addEventListener('change', () => {
      passInput.type = chkShowPass.checked ? 'text' : 'password';
    });

    formLogin.addEventListener('submit', async (e) => {
      e.preventDefault();
      errBox.classList.add('hidden');
      errBox.textContent = '';

      const username = document.getElementById('login-username').value.trim();
      const password = passInput.value;
      const rememberMe = document.getElementById('chk-remember-me').checked;

      if (!username || !password) {
        errBox.textContent = 'User dan password wajib diisi.';
        errBox.classList.remove('hidden');
        return;
      }

      btnLogin.disabled = true;
      btnLogin.querySelector('.btn-label').classList.add('hidden');
      btnLogin.querySelector('.btn-spinner').classList.remove('hidden');

      try {
        const profile = await window.AuthService.login(username, password, rememberMe);
        await enterApp(profile);
      } catch (err) {
        errBox.textContent = (err && err.message) || 'User atau password salah';
        errBox.classList.remove('hidden');
      } finally {
        btnLogin.disabled = false;
        btnLogin.querySelector('.btn-label').classList.remove('hidden');
        btnLogin.querySelector('.btn-spinner').classList.add('hidden');
      }
    });

    document.getElementById('btn-logout').addEventListener('click', async () => {
      await window.AuthService.logout();
      window.FormsManager.resetMasterFlag();
      await showLoginView();
      showToast('Anda telah keluar.', 'info');
    });
  }

  // ==========================================================================
  // BOOTSTRAP APLIKASI
  // ==========================================================================
  async function boot() {
    window.FormsManager.initForms();
    setupAuthHandlers();
    setupCategorySwitcher();
    setupInstallPrompt();
    setupServiceWorker();

    document.querySelectorAll('[data-nav]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const target = btn.getAttribute('data-nav');
        navigateTo(target);
      });
    });

    window.addEventListener('online', updateNetworkUI);
    window.addEventListener('offline', updateNetworkUI);
    updateNetworkUI();

    try {
      const profile = await window.AuthService.checkExistingSession();
      if (profile) {
        await enterApp(profile);
      } else {
        await showLoginView();
      }
    } catch {
      await showLoginView();
    } finally {
      document.getElementById('app-splash').classList.add('hidden');
    }
  }

  window.AppUI = {
    showToast,
    notifyFirstSaveSuccess
  };

  document.addEventListener('DOMContentLoaded', boot);
})();
