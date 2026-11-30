// ============================================================================
// FILE: js/forms.js
// DESKRIPSI: Pengelolaan data master di memori browser, komponen Search Bar
//            aksesibel (keyboard + highlight aman tanpa innerHTML), lookup
//            satuan otomatis dari PROSES, validasi angka desimal titik + tombol
//            ".", hitung CAPAIAN Cutting live, tanggal WIB, dan kirim aman
//            dengan clientId UUID.
//            PEMBARUAN: Cutting kini memiliki JAM KE- (wajib), WAKTU BREAK
//            (opsional), dan KETERANGAN BREAK (opsional) sama seperti Non Cutting.
// ============================================================================

(function () {
  const DECIMAL_REGEX = /^\d+(\.\d{1,2})?$/;
  const INT_REGEX = /^\d+$/;

  const master = {
    loaded: false,
    operators: [],
    lines: [],
    prosesList: [],
    prosesToSatuan: new Map(),
    jamList: [],
    breakList: [],
    tindakanList: []
  };

  const formClientIds = {
    non_cutting: null,
    cutting: null,
    tc: null
  };

  const comboboxes = {};

  function generateUuid() {
    if (window.crypto && typeof window.crypto.randomUUID === 'function') {
      return window.crypto.randomUUID();
    }
    return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (c) => {
      const r = (Math.random() * 16) | 0;
      const v = c === 'x' ? r : (r & 0x3) | 0x8;
      return v.toString(16);
    });
  }

  function getClientId(formKey) {
    if (!formClientIds[formKey]) {
      formClientIds[formKey] = generateUuid();
    }
    return formClientIds[formKey];
  }

  function resetClientId(formKey) {
    formClientIds[formKey] = generateUuid();
  }

  function getTodayJakartaFormatted() {
    const parts = new Intl.DateTimeFormat('en-GB', {
      timeZone: 'Asia/Jakarta',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric'
    }).formatToParts(new Date());

    const day = parts.find((p) => p.type === 'day')?.value || '01';
    const month = parts.find((p) => p.type === 'month')?.value || '01';
    const year = parts.find((p) => p.type === 'year')?.value || '2026';
    return `${day}/${month}/${year}`;
  }

  function updateAllDateInputs() {
    const today = getTodayJakartaFormatted();
    ['nc-tanggal', 'ct-tanggal', 'tc-tanggal'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = today;
    });
  }

  // ==========================================================================
  // MEMUAT DATA MASTER (sekali per pembukaan aplikasi)
  // ==========================================================================
  async function loadMasterData() {
    const [opsRows, sourceRows] = await Promise.all([
      window.SupabaseService.fetchAllRows('db_ops', 'nama_operator, line', 'nama_operator'),
      window.SupabaseService.fetchAllRows(
        'db_source',
        'proses, satuan, jam_ke, keterangan_break, tindakan',
        'id'
      )
    ]);

    const opSet = new Set();
    const lineSet = new Set();
    opsRows.forEach((row) => {
      if (row.nama_operator && row.nama_operator.trim()) opSet.add(row.nama_operator.trim());
      if (row.line && row.line.trim()) lineSet.add(row.line.trim());
    });

    const prosesMap = new Map();
    const jamSet = new Set();
    const breakSet = new Set();
    const tindakanSet = new Set();

    sourceRows.forEach((row) => {
      if (row.proses && row.proses.trim()) {
        const p = row.proses.trim();
        const s = row.satuan ? row.satuan.trim() : '';
        if (!prosesMap.has(p)) {
          prosesMap.set(p, s);
        }
      }
      if (row.jam_ke && row.jam_ke.trim()) jamSet.add(row.jam_ke.trim());
      if (row.keterangan_break && row.keterangan_break.trim()) {
        breakSet.add(row.keterangan_break.trim());
      }
      if (row.tindakan && row.tindakan.trim()) tindakanSet.add(row.tindakan.trim());
    });

    master.operators = Array.from(opSet).sort((a, b) => a.localeCompare(b, 'id'));
    master.lines = Array.from(lineSet).sort((a, b) => a.localeCompare(b, 'id'));
    master.prosesToSatuan = prosesMap;
    master.prosesList = Array.from(prosesMap.keys()).sort((a, b) => a.localeCompare(b, 'id'));
    master.jamList = Array.from(jamSet);
    master.breakList = Array.from(breakSet).sort((a, b) => a.localeCompare(b, 'id'));
    master.tindakanList = Array.from(tindakanSet).sort((a, b) => a.localeCompare(b, 'id'));
    master.loaded = true;

    populateJamDropdowns();
    bindAllComboboxSources();
  }

  function populateJamDropdowns() {
    ['nc-jam', 'ct-jam', 'tc-jam'].forEach((selectId) => {
      const sel = document.getElementById(selectId);
      if (!sel) return;
      const prev = sel.value;
      sel.textContent = '';

      const defOpt = document.createElement('option');
      defOpt.value = '';
      defOpt.textContent = 'Pilih jam kerja...';
      sel.appendChild(defOpt);

      master.jamList.forEach((jam) => {
        const opt = document.createElement('option');
        opt.value = jam;
        opt.textContent = jam;
        sel.appendChild(opt);
      });

      if (prev && master.jamList.includes(prev)) {
        sel.value = prev;
      }
    });
  }

  // ==========================================================================
  // KOMPONEN SEARCH BAR (COMBOBOX)
  // ==========================================================================
  function createHighlightedNodes(text, query) {
    const frag = document.createDocumentFragment();
    if (!query) {
      frag.appendChild(document.createTextNode(text));
      return frag;
    }

    const lowerText = text.toLowerCase();
    const lowerQuery = query.toLowerCase();
    let start = 0;
    let idx = lowerText.indexOf(lowerQuery, start);

    while (idx !== -1) {
      if (idx > start) {
        frag.appendChild(document.createTextNode(text.slice(start, idx)));
      }
      const mark = document.createElement('span');
      mark.className = 'match-highlight';
      mark.textContent = text.slice(idx, idx + query.length);
      frag.appendChild(mark);

      start = idx + query.length;
      idx = lowerText.indexOf(lowerQuery, start);
    }

    if (start < text.length) {
      frag.appendChild(document.createTextNode(text.slice(start)));
    }
    return frag;
  }

  function initCombobox(fieldId, onSelectCallback) {
    const container = document.querySelector(`.combobox[data-field="${fieldId}"]`);
    if (!container) return;

    const input = container.querySelector('.combobox-input');
    const list = container.querySelector('.combobox-list');

    const state = {
      items: [],
      filtered: [],
      activeIndex: -1,
      isOpen: false,
      onSelect: onSelectCallback || null
    };

    function closeList() {
      state.isOpen = false;
      state.activeIndex = -1;
      list.classList.add('hidden');
      input.setAttribute('aria-expanded', 'false');
    }

    function selectValue(val) {
      input.value = val;
      clearFieldError(fieldId);
      closeList();
      if (typeof state.onSelect === 'function') {
        state.onSelect(val);
      }
    }

    function renderList() {
      const q = input.value.trim();
      const qLower = q.toLowerCase();
      state.filtered = q
        ? state.items.filter((item) => item.toLowerCase().includes(qLower))
        : state.items.slice();

      list.textContent = '';

      if (state.filtered.length === 0) {
        const emptyLi = document.createElement('li');
        emptyLi.className = 'combobox-empty';
        emptyLi.textContent = 'Data tidak ditemukan';
        list.appendChild(emptyLi);
        state.activeIndex = -1;
      } else {
        state.filtered.forEach((item, idx) => {
          const li = document.createElement('li');
          li.className = 'combobox-item';
          if (idx === state.activeIndex) li.classList.add('is-highlighted');
          li.setAttribute('role', 'option');
          li.appendChild(createHighlightedNodes(item, q));

          li.addEventListener('mousedown', (e) => {
            e.preventDefault();
            selectValue(item);
          });
          list.appendChild(li);
        });
      }

      state.isOpen = true;
      list.classList.remove('hidden');
      input.setAttribute('aria-expanded', 'true');
    }

    function updateHighlight() {
      const children = list.querySelectorAll('.combobox-item');
      children.forEach((el, idx) => {
        el.classList.toggle('is-highlighted', idx === state.activeIndex);
        if (idx === state.activeIndex) {
          el.scrollIntoView({ block: 'nearest' });
        }
      });
    }

    input.addEventListener('focus', () => {
      renderList();
      setTimeout(() => {
        input.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }, 150);
    });

    input.addEventListener('input', () => {
      state.activeIndex = -1;
      renderList();
      clearFieldError(fieldId);
      if (typeof state.onSelect === 'function') {
        state.onSelect(input.value.trim());
      }
    });

    input.addEventListener('keydown', (e) => {
      if (!state.isOpen && (e.key === 'ArrowDown' || e.key === 'ArrowUp')) {
        renderList();
        return;
      }
      if (!state.isOpen) return;

      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (state.filtered.length > 0) {
          state.activeIndex = (state.activeIndex + 1) % state.filtered.length;
          updateHighlight();
        }
      } else if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (state.filtered.length > 0) {
          state.activeIndex =
            state.activeIndex <= 0 ? state.filtered.length - 1 : state.activeIndex - 1;
          updateHighlight();
        }
      } else if (e.key === 'Enter') {
        if (state.activeIndex >= 0 && state.filtered[state.activeIndex]) {
          e.preventDefault();
          selectValue(state.filtered[state.activeIndex]);
        }
      } else if (e.key === 'Escape') {
        e.preventDefault();
        closeList();
      }
    });

    document.addEventListener('click', (e) => {
      if (!container.contains(e.target)) {
        closeList();
      }
    });

    comboboxes[fieldId] = {
      setItems: (arr) => {
        state.items = arr;
      },
      isValidValue: (val) => state.items.includes(val)
    };
  }

  function bindAllComboboxSources() {
    ['nc-operator', 'ct-operator', 'tc-operator'].forEach((id) => {
      comboboxes[id]?.setItems(master.operators);
    });
    ['nc-line', 'ct-line', 'tc-line'].forEach((id) => {
      comboboxes[id]?.setItems(master.lines);
    });
    ['nc-proses', 'ct-proses', 'tc-proses'].forEach((id) => {
      comboboxes[id]?.setItems(master.prosesList);
    });
    ['nc-ket-break', 'ct-ket-break'].forEach((id) => {
      comboboxes[id]?.setItems(master.breakList);
    });
    comboboxes['tc-tindakan']?.setItems(master.tindakanList);
  }

  // ==========================================================================
  // SATUAN OTOMATIS MENGIKUTI PROSES
  // ==========================================================================
  function updateUnitSuffix(prosesValue, unitElementId) {
    const unitEl = document.getElementById(unitElementId);
    if (!unitEl) return;

    const satuan = master.prosesToSatuan.get(prosesValue) || '';
    if (satuan) {
      unitEl.textContent = satuan;
      unitEl.classList.remove('hidden');
    } else {
      unitEl.textContent = '';
      unitEl.classList.add('hidden');
    }
  }

  // ==========================================================================
  // VALIDASI & HITUNG CAPAIAN CUTTING LIVE
  // ==========================================================================
  function setFieldError(fieldId, msg) {
    const input = document.getElementById(fieldId);
    const errEl = document.getElementById(`err-${fieldId}`);
    if (input) input.classList.add('is-invalid');
    if (errEl) errEl.textContent = msg;
  }

  function clearFieldError(fieldId) {
    const input = document.getElementById(fieldId);
    const errEl = document.getElementById(`err-${fieldId}`);
    if (input) input.classList.remove('is-invalid');
    if (errEl) errEl.textContent = '';
  }

  function validateDecimalInput(rawValue) {
    const val = rawValue.trim();
    if (!val) return { ok: false, msg: 'Kolom wajib diisi.' };
    if (val.includes(',')) {
      return { ok: false, msg: 'Gunakan titik untuk desimal, contoh 12.5' };
    }
    if (val.startsWith('-')) {
      return { ok: false, msg: 'Angka negatif tidak diperbolehkan.' };
    }
    if (!DECIMAL_REGEX.test(val)) {
      return { ok: false, msg: 'Format angka tidak valid (maksimal 2 desimal, tanpa pemisah ribuan).' };
    }
    const num = Number(val);
    if (Number.isNaN(num) || num < 0) {
      return { ok: false, msg: 'Angka harus lebih besar atau sama dengan 0.' };
    }
    return { ok: true, value: num };
  }

  function validateIntegerInput(rawValue, minVal, allowEmpty = false) {
    const val = rawValue.trim();
    if (!val) {
      if (allowEmpty) return { ok: true, value: null };
      return { ok: false, msg: 'Kolom wajib diisi.' };
    }
    if (val.startsWith('-')) {
      return { ok: false, msg: 'Angka negatif tidak diperbolehkan.' };
    }
    if (!INT_REGEX.test(val)) {
      return { ok: false, msg: 'Masukkan bilangan bulat saja.' };
    }
    const num = parseInt(val, 10);
    if (Number.isNaN(num) || num < minVal) {
      return { ok: false, msg: `Nilai minimal adalah ${minVal}.` };
    }
    return { ok: true, value: num };
  }

  function formatCuttingCapaian(totalGelar, mpPerMeja) {
    const rounded = Math.round((totalGelar / mpPerMeja) * 100) / 100;
    return String(rounded);
  }

  function updateCuttingCapaianLive() {
    const gelarRaw = document.getElementById('ct-total-gelar').value;
    const mpRaw = document.getElementById('ct-mp').value;
    const capaianInput = document.getElementById('ct-capaian');

    const gelarCheck = validateDecimalInput(gelarRaw);
    const mpCheck = validateIntegerInput(mpRaw, 1, false);

    if (gelarCheck.ok && mpCheck.ok) {
      capaianInput.value = formatCuttingCapaian(gelarCheck.value, mpCheck.value);
    } else {
      capaianInput.value = '';
    }
  }

  function initDotButtons() {
    document.querySelectorAll('.btn-dot').forEach((btn) => {
      btn.addEventListener('click', () => {
        const targetId = btn.getAttribute('data-dot-target');
        const input = document.getElementById(targetId);
        if (!input) return;

        input.focus();
        if (!input.value.includes('.')) {
          const start = input.selectionStart ?? input.value.length;
          const end = input.selectionEnd ?? input.value.length;
          const prefix = input.value.slice(0, start);
          const suffix = input.value.slice(end);
          input.value = `${prefix || '0'}.${suffix}`;
          const newPos = (prefix || '0').length + 1;
          try {
            input.setSelectionRange(newPos, newPos);
          } catch {
            // Abaikan jika browser tidak mendukung setSelectionRange
          }
          input.dispatchEvent(new Event('input', { bubbles: true }));
        }
      });
    });
  }

  // ==========================================================================
  // RESET & CEK FORM BERISI DATA
  // ==========================================================================
  function resetNonCuttingForm() {
    ['nc-operator', 'nc-line', 'nc-proses', 'nc-capaian', 'nc-jam', 'nc-break', 'nc-ket-break'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
      clearFieldError(id);
    });
    updateUnitSuffix('', 'nc-capaian-unit');
    updateAllDateInputs();
    resetClientId('non_cutting');
  }

  function resetCuttingForm() {
    ['ct-operator', 'ct-line', 'ct-proses', 'ct-total-gelar', 'ct-mp', 'ct-capaian', 'ct-jam', 'ct-break', 'ct-ket-break'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
      clearFieldError(id);
    });
    updateUnitSuffix('', 'ct-gelar-unit');
    updateAllDateInputs();
    resetClientId('cutting');
  }

  function resetTcForm() {
    ['tc-operator', 'tc-line', 'tc-proses', 'tc-tindakan', 'tc-jam'].forEach((id) => {
      const el = document.getElementById(id);
      if (el) el.value = '';
      clearFieldError(id);
    });
    updateAllDateInputs();
    resetClientId('tc');
  }

  function isFormDirty(category) {
    const ids =
      category === 'non_cutting'
        ? ['nc-operator', 'nc-line', 'nc-proses', 'nc-capaian', 'nc-jam', 'nc-break', 'nc-ket-break']
        : ['ct-operator', 'ct-line', 'ct-proses', 'ct-total-gelar', 'ct-mp', 'ct-jam', 'ct-break', 'ct-ket-break'];

    return ids.some((id) => {
      const el = document.getElementById(id);
      return el && el.value.trim() !== '';
    });
  }

  // ==========================================================================
  // SUBMIT HANDLER (NON CUTTING, CUTTING, TC)
  // ==========================================================================
  function setButtonLoading(btn, isLoading) {
    btn.disabled = isLoading || !navigator.onLine;
    btn.querySelector('.btn-label')?.classList.toggle('hidden', isLoading);
    btn.querySelector('.btn-spinner')?.classList.toggle('hidden', !isLoading);
  }

  async function submitForm(formKey, table, payload, saveBtn, onReset) {
    if (!navigator.onLine) {
      window.AppUI.showToast('Tidak ada koneksi internet', 'error');
      return;
    }

    setButtonLoading(saveBtn, true);
    try {
      await window.SupabaseService.insertSafe(table, payload, 30000);
      window.AuthService.touchLastAccess();
      onReset();
      window.AppUI.showToast('Data tersimpan', 'success');
      window.AppUI.notifyFirstSaveSuccess();
    } catch (err) {
      const msg =
        err && err.message === 'TIMEOUT'
          ? 'Permintaan melebihi 30 detik. Isian Anda tetap aman.'
          : err && err.code === '42501'
            ? 'Akses ditolak oleh server.'
            : (err && err.message) || 'Gagal menyimpan data.';

      window.AppUI.showToast(msg, 'error', {
        actionText: 'Coba lagi',
        onAction: () => submitForm(formKey, table, payload, saveBtn, onReset)
      });
    } finally {
      setButtonLoading(saveBtn, false);
    }
  }

  function handleNonCuttingSubmit(e) {
    e.preventDefault();
    let valid = true;

    const op = document.getElementById('nc-operator').value.trim();
    const line = document.getElementById('nc-line').value.trim();
    const proses = document.getElementById('nc-proses').value.trim();
    const capaianRes = validateDecimalInput(document.getElementById('nc-capaian').value);
    const jam = document.getElementById('nc-jam').value.trim();
    const breakRes = validateIntegerInput(document.getElementById('nc-break').value, 0, true);
    const ketBreak = document.getElementById('nc-ket-break').value.trim();

    if (!comboboxes['nc-operator'].isValidValue(op)) {
      setFieldError('nc-operator', 'Pilih nama operator dari daftar.');
      valid = false;
    }
    if (!comboboxes['nc-line'].isValidValue(line)) {
      setFieldError('nc-line', 'Pilih line dari daftar.');
      valid = false;
    }
    if (!comboboxes['nc-proses'].isValidValue(proses)) {
      setFieldError('nc-proses', 'Pilih proses dari daftar.');
      valid = false;
    }
    if (!capaianRes.ok) {
      setFieldError('nc-capaian', capaianRes.msg);
      valid = false;
    }
    if (!jam || !master.jamList.includes(jam)) {
      setFieldError('nc-jam', 'Pilih jam kerja.');
      valid = false;
    }
    if (!breakRes.ok) {
      setFieldError('nc-break', breakRes.msg);
      valid = false;
    }
    if (ketBreak && !comboboxes['nc-ket-break'].isValidValue(ketBreak)) {
      setFieldError('nc-ket-break', 'Pilih keterangan break dari daftar atau kosongkan.');
      valid = false;
    }

    if (!valid) {
      window.AppUI.showToast('Periksa kembali kolom yang masih kosong atau salah.', 'info');
      return;
    }

    const payload = {
      nama_operator: op,
      line,
      proses,
      capaian: capaianRes.value,
      jam_ke: jam,
      waktu_break: breakRes.value,
      keterangan_break: ketBreak || null,
      client_id: getClientId('non_cutting')
    };

    const btn = document.getElementById('btn-nc-save');
    submitForm('non_cutting', 'po_non_cutting', payload, btn, resetNonCuttingForm);
  }

  function handleCuttingSubmit(e) {
    e.preventDefault();
    let valid = true;

    const op = document.getElementById('ct-operator').value.trim();
    const line = document.getElementById('ct-line').value.trim();
    const proses = document.getElementById('ct-proses').value.trim();
    const gelarRes = validateDecimalInput(document.getElementById('ct-total-gelar').value);
    const mpRes = validateIntegerInput(document.getElementById('ct-mp').value, 1, false);
    const jam = document.getElementById('ct-jam').value.trim();
    // WAKTU BREAK dan KETERANGAN BREAK opsional (sama seperti Non Cutting)
    const breakRes = validateIntegerInput(document.getElementById('ct-break').value, 0, true);
    const ketBreak = document.getElementById('ct-ket-break').value.trim();

    if (!comboboxes['ct-operator'].isValidValue(op)) {
      setFieldError('ct-operator', 'Pilih nama operator dari daftar.');
      valid = false;
    }
    if (!comboboxes['ct-line'].isValidValue(line)) {
      setFieldError('ct-line', 'Pilih line dari daftar.');
      valid = false;
    }
    if (!comboboxes['ct-proses'].isValidValue(proses)) {
      setFieldError('ct-proses', 'Pilih proses dari daftar.');
      valid = false;
    }
    if (!gelarRes.ok) {
      setFieldError('ct-total-gelar', gelarRes.msg);
      valid = false;
    }
    if (!mpRes.ok) {
      setFieldError('ct-mp', mpRes.msg);
      valid = false;
    }
    if (!jam || !master.jamList.includes(jam)) {
      setFieldError('ct-jam', 'Pilih jam kerja.');
      valid = false;
    }
    if (!breakRes.ok) {
      setFieldError('ct-break', breakRes.msg);
      valid = false;
    }
    if (ketBreak && !comboboxes['ct-ket-break'].isValidValue(ketBreak)) {
      setFieldError('ct-ket-break', 'Pilih keterangan break dari daftar atau kosongkan.');
      valid = false;
    }

    if (!valid) {
      window.AppUI.showToast('Periksa kembali kolom yang masih kosong atau salah.', 'info');
      return;
    }

    const payload = {
      nama_operator: op,
      line,
      proses,
      total_gelar: gelarRes.value,
      mp_per_meja: mpRes.value,
      jam_ke: jam,
      waktu_break: breakRes.value,
      keterangan_break: ketBreak || null,
      client_id: getClientId('cutting')
    };

    const btn = document.getElementById('btn-ct-save');
    submitForm('cutting', 'po_cutting', payload, btn, resetCuttingForm);
  }

  function handleTcSubmit(e) {
    e.preventDefault();
    let valid = true;

    const op = document.getElementById('tc-operator').value.trim();
    const line = document.getElementById('tc-line').value.trim();
    const proses = document.getElementById('tc-proses').value.trim();
    const tindakan = document.getElementById('tc-tindakan').value.trim();
    const jam = document.getElementById('tc-jam').value.trim();

    if (!comboboxes['tc-operator'].isValidValue(op)) {
      setFieldError('tc-operator', 'Pilih nama operator dari daftar.');
      valid = false;
    }
    if (!comboboxes['tc-line'].isValidValue(line)) {
      setFieldError('tc-line', 'Pilih line dari daftar.');
      valid = false;
    }
    if (!comboboxes['tc-proses'].isValidValue(proses)) {
      setFieldError('tc-proses', 'Pilih proses dari daftar.');
      valid = false;
    }
    if (!comboboxes['tc-tindakan'].isValidValue(tindakan)) {
      setFieldError('tc-tindakan', 'Pilih tindakan dari daftar.');
      valid = false;
    }
    if (!jam || !master.jamList.includes(jam)) {
      setFieldError('tc-jam', 'Pilih jam kerja.');
      valid = false;
    }

    if (!valid) {
      window.AppUI.showToast('Periksa kembali kolom yang masih kosong atau salah.', 'info');
      return;
    }

    const payload = {
      nama_operator: op,
      line,
      proses,
      tindakan,
      jam_ke: jam,
      client_id: getClientId('tc')
    };

    const btn = document.getElementById('btn-tc-save');
    submitForm('tc', 'tc_input', payload, btn, resetTcForm);
  }

  // ==========================================================================
  // INISIALISASI SEMUA FORM
  // ==========================================================================
  function initForms() {
    initCombobox('nc-operator');
    initCombobox('nc-line');
    initCombobox('nc-proses', (val) => updateUnitSuffix(val, 'nc-capaian-unit'));
    initCombobox('nc-ket-break');

    initCombobox('ct-operator');
    initCombobox('ct-line');
    initCombobox('ct-proses', (val) => updateUnitSuffix(val, 'ct-gelar-unit'));
    initCombobox('ct-ket-break');

    initCombobox('tc-operator');
    initCombobox('tc-line');
    initCombobox('tc-proses');
    initCombobox('tc-tindakan');

    initDotButtons();

    document.getElementById('nc-capaian').addEventListener('input', (e) => {
      if (e.target.value.includes(',')) {
        setFieldError('nc-capaian', 'Gunakan titik untuk desimal, contoh 12.5');
      } else {
        clearFieldError('nc-capaian');
      }
    });

    document.getElementById('ct-total-gelar').addEventListener('input', (e) => {
      if (e.target.value.includes(',')) {
        setFieldError('ct-total-gelar', 'Gunakan titik untuk desimal, contoh 12.5');
      } else {
        clearFieldError('ct-total-gelar');
      }
      updateCuttingCapaianLive();
    });

    document.getElementById('ct-mp').addEventListener('input', () => {
      clearFieldError('ct-mp');
      updateCuttingCapaianLive();
    });

    document.getElementById('nc-break').addEventListener('input', () => clearFieldError('nc-break'));
    document.getElementById('ct-break').addEventListener('input', () => clearFieldError('ct-break'));
    document.getElementById('nc-jam').addEventListener('change', () => clearFieldError('nc-jam'));
    document.getElementById('ct-jam').addEventListener('change', () => clearFieldError('ct-jam'));
    document.getElementById('tc-jam').addEventListener('change', () => clearFieldError('tc-jam'));

    document.getElementById('form-non-cutting').addEventListener('submit', handleNonCuttingSubmit);
    document.getElementById('form-cutting').addEventListener('submit', handleCuttingSubmit);
    document.getElementById('form-tc').addEventListener('submit', handleTcSubmit);

    document.getElementById('btn-nc-reset').addEventListener('click', resetNonCuttingForm);
    document.getElementById('btn-ct-reset').addEventListener('click', resetCuttingForm);
    document.getElementById('btn-tc-reset').addEventListener('click', resetTcForm);

    updateAllDateInputs();
    setInterval(updateAllDateInputs, 60000);
  }

  window.FormsManager = {
    initForms,
    loadMasterData,
    isMasterLoaded: () => master.loaded,
    resetMasterFlag: () => { master.loaded = false; },
    isFormDirty,
    resetNonCuttingForm,
    resetCuttingForm,
    resetTcForm
  };
})();
