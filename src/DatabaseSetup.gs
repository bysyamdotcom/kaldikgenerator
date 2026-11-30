/**
 * DatabaseSetup.gs
 * Menyiapkan struktur database di Spreadsheet master.
 * - TIDAK menimpa isi Data_Siswa & Pengaturan (hanya menambah kolom/parameter yang belum ada).
 * - Membuat sheet tambahan: Transaksi_Pembayaran, RAB_Pengeluaran, Agenda_Surat, Rundown_Acara, Log_Aktivitas.
 * Aman dijalankan berulang kali (idempotent).
 */

/** Menu di Spreadsheet. */
function onOpen() {
  SpreadsheetApp.getUi()
    .createMenu('🎓 Aplikasi Wisuda')
    .addItem('1. Setup Database', 'setupDatabase')
    .addItem('2. Atur PIN Admin (Sekretaris & Bendahara)', 'menuAturPinAdmin')
    .addItem('3. Atur PIN Panitia (lihat saja)', 'menuAturPinPanitia')
    .addSeparator()
    .addItem('Impor pembayaran manual jadi kuitansi', 'menuImporPembayaranManual')
    .addItem('Hitung ulang semua tagihan siswa', 'menuHitungUlang')
    .addToUi();
}

function setupDatabase() {
  var hasil = withLock_(function () {
    var ss = getSS_();
    var log = [];

    // Data_Siswa: wajib sudah ada (data riil). Jika belum, dibuat header kosong.
    ensureSheet_(ss, SHEET.SISWA, log, true);
    ensureSheet_(ss, SHEET.PENGATURAN, log, true);
    ensureDefaultSettings_(ss, log);

    [SHEET.TRANSAKSI, SHEET.RAB, SHEET.SURAT, SHEET.RUNDOWN, SHEET.LOG].forEach(function (name) {
      ensureSheet_(ss, name, log, false);
    });

    seedRundown_(ss, log);
    applyTextFormats_(ss);
    return log;
  });
  clearCache_();
  logAktivitas_('SISTEM', 'SETUP_DATABASE', hasil.join(' | '));
  try {
    SpreadsheetApp.getUi().alert('Setup selesai:\n\n' + hasil.join('\n'));
  } catch (e) { /* dijalankan dari editor tanpa UI */ }
  return hasil;
}

/**
 * Pastikan sheet ada dan header lengkap.
 * keepData=true: sheet milik pengguna, hanya tambah kolom yang hilang di ujung kanan.
 */
function ensureSheet_(ss, name, log, keepData) {
  var headers = HEADERS[name];
  var sh = ss.getSheetByName(name);
  if (!sh) {
    sh = ss.insertSheet(name);
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    styleHeader_(sh, headers.length);
    sh.setFrozenRows(1);
    log.push('Sheet "' + name + '" dibuat.');
    return sh;
  }
  var lastCol = Math.max(sh.getLastColumn(), 1);
  var existing = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
  if (existing.join('') === '') {
    sh.getRange(1, 1, 1, headers.length).setValues([headers]);
    styleHeader_(sh, headers.length);
    log.push('Header "' + name + '" diisi.');
    return sh;
  }
  var missing = headers.filter(function (h) { return existing.indexOf(h) === -1; });
  if (missing.length) {
    var start = existing.length + 1;
    sh.getRange(1, start, 1, missing.length).setValues([missing]);
    styleHeader_(sh, start + missing.length - 1);
    log.push('Sheet "' + name + '": kolom ditambahkan ' + missing.join(', ') + '.');
  } else {
    log.push('Sheet "' + name + '" sudah lengkap' + (keepData ? ' (data tidak diubah).' : '.'));
  }
  return sh;
}

function styleHeader_(sh, n) {
  sh.getRange(1, 1, 1, n)
    .setFontWeight('bold')
    .setBackground('#0f5132')
    .setFontColor('#ffffff');
}

function ensureDefaultSettings_(ss, log) {
  var sh = ss.getSheetByName(SHEET.PENGATURAN);
  var last = sh.getLastRow();
  var keys = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(function (r) { return String(r[0]).trim(); }) : [];
  var add = DEFAULT_SETTINGS.filter(function (d) { return keys.indexOf(d[0]) === -1; });
  if (add.length) {
    sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setValues(add);
    log.push('Pengaturan ditambah: ' + add.map(function (a) { return a[0]; }).join(', ') + '.');
  }
}

function applyTextFormats_(ss) {
  Object.keys(TEXT_COLS).forEach(function (name) {
    var sh = ss.getSheetByName(name);
    if (!sh) return;
    var lastCol = Math.max(sh.getLastColumn(), 1);
    var headers = sh.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
    TEXT_COLS[name].forEach(function (col) {
      var idx = headers.indexOf(col);
      if (idx === -1) return;
      // Hanya kolom kosong / baris baru yang terpengaruh secara visual; nilai lama tetap.
      sh.getRange(2, idx + 1, Math.max(sh.getMaxRows() - 1, 1), 1).setNumberFormat('@');
    });
  });
}

/** Isi awal rundown (dari draf rundown panitia), hanya jika sheet masih kosong. */
function seedRundown_(ss, log) {
  var sh = ss.getSheetByName(SHEET.RUNDOWN);
  if (sh.getLastRow() > 1) return;
  var data = [
    ['I', 1, 'Registrasi & Foto Booth Mandiri (tayangan video kenangan)', 'Panitia / Petugas Registrasi', '07:00', '07:30', 'Mulai video kenangan & backsound'],
    ['I', 2, 'Pembukaan Acara oleh MC', 'MC', '07:30', '07:35', 'Pengondisian siswa & tamu'],
    ['I', 3, 'Kirab Perpisahan Siswa & Foto Bersama Kepsek + Wali Kelas', 'Siswa Kelas 6, Kepsek, Walas', '07:35', '08:05', 'Backsound instrumen kirab'],
    ['I', 4, "Pembacaan Ayat Suci Al-Qur'an", 'Siswa Petugas / Qori', '08:05', '08:15', 'Mikrofon & mimbar siap'],
    ['I', 5, 'Menyanyikan Lagu Indonesia Raya', 'Dirigen & Hadirin', '08:15', '08:25', 'Hadirin berdiri'],
    ['I', 6, 'Sambutan Ketua Panitia', 'Ketua Panitia', '08:25', '08:30', ''],
    ['I', 7, 'Sambutan Kepala Sekolah', 'Kepala Sekolah', '08:30', '08:40', ''],
    ['I', 8, 'Sambutan Ketua Dept. Pendidikan Yayasan', 'Perwakilan Yayasan', '08:40', '08:55', ''],
    ['I', 9, 'Sambutan Pengawas Pembina Diknas', 'Pengawas Diknas', '08:55', '09:05', ''],
    ['I', 10, 'Sambutan Ketua Komite', 'Ketua Komite', '09:05', '09:12', ''],
    ['II', 1, 'Prosesi Penyerahan Ijazah & Medali Kelulusan', 'Kepala Sekolah & Wali Kelas', '09:12', '10:32', 'Pemanggilan per kelas'],
    ['II', 2, 'Pentas Seni Siswa Kelas 6', 'Perwakilan Siswa', '10:32', '10:52', ''],
    ['II', 3, 'Apresiasi Murid Berprestasi', 'Kepala Sekolah & Tim Kurikulum', '10:52', '11:12', 'Piala & sertifikat'],
    ['II', 4, 'Kesan & Pesan Perwakilan Orang Tua', 'Perwakilan Orang Tua', '11:12', '11:22', ''],
    ['II', 5, "Salam Ta'dzim & Foto Bersama Gukar + VIP", 'Gukar & Undangan VIP', '11:22', '11:42', ''],
    ['III', 1, 'Doa Penutup', 'Petugas Doa', '11:42', '11:49', ''],
    ['III', 2, 'Penutupan oleh MC', 'MC', '11:49', '11:52', 'Pengumuman pengambilan konsumsi'],
    ['III', 3, 'Foto Booth Mandiri & Ramah Tamah', 'Seluruh Peserta', '11:52', '12:22', '']
  ];
  var rows = data.map(function (d, i) {
    return ['RD-' + String(i + 1).padStart(3, '0'), d[0], d[1], d[2], d[3], d[4], d[5], durasiMenit_(d[4], d[5]), d[6]];
  });
  sh.getRange(2, 6, rows.length, 2).setNumberFormat('@');
  sh.getRange(2, 1, rows.length, rows[0].length).setValues(rows);
  log.push('Rundown awal diisi (' + rows.length + ' agenda, 3 sesi).');
}

function durasiMenit_(mulai, selesai) {
  function m(s) {
    var p = String(s || '').replace('.', ':').split(':');
    return parseInt(p[0], 10) * 60 + parseInt(p[1] || '0', 10);
  }
  var d = m(selesai) - m(mulai);
  return isFinite(d) && d > 0 ? d : 0;
}

// ---------------------------------------------------------------------------
// PIN akses (disimpan sebagai hash SHA-256 + salt di Script Properties)
// ---------------------------------------------------------------------------

function menuAturPinAdmin() { menuAturPin_('ADMIN'); }
function menuAturPinPanitia() { menuAturPin_('PANITIA'); }

function menuAturPin_(peran) {
  var ui = SpreadsheetApp.getUi();
  var res = ui.prompt('Atur PIN ' + peran, 'Masukkan PIN baru (6-8 angka):', ui.ButtonSet.OK_CANCEL);
  if (res.getSelectedButton() !== ui.Button.OK) return;
  try {
    setPin_(peran, res.getResponseText());
    ui.alert('PIN ' + peran + ' berhasil disimpan.');
  } catch (e) {
    ui.alert(e.message);
  }
}

function setPin_(peran, pin) {
  pin = String(pin || '').trim();
  if (!/^\d{6,8}$/.test(pin)) throw new Error('PIN harus 6-8 angka.');
  var props = PropertiesService.getScriptProperties();
  var salt = props.getProperty('PIN_SALT');
  if (!salt) {
    salt = Utilities.getUuid();
    props.setProperty('PIN_SALT', salt);
  }
  props.setProperty('PIN_' + peran, hashPin_(pin, salt));
  logAktivitas_('SISTEM', 'ATUR_PIN', peran);
}

function hashPin_(pin, salt) {
  var bytes = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, salt + '|' + pin, Utilities.Charset.UTF_8);
  return bytes.map(function (b) { return ('0' + (b & 0xff).toString(16)).slice(-2); }).join('');
}

function menuImporPembayaranManual() {
  var ui = SpreadsheetApp.getUi();
  var cek = cekPembayaranManual_();
  if (!cek.length) {
    ui.alert('Tidak ada pembayaran manual yang perlu dicatat ulang. Semua Total_Terbayar sudah sesuai dengan kuitansi.');
    return;
  }
  var total = cek.reduce(function (a, c) { return a + c.selisih; }, 0);
  var res = ui.alert('Impor pembayaran manual',
    cek.length + ' siswa punya Total_Terbayar yang belum ada kuitansinya (total Rp' + formatRp_(total) + ').\n\n' +
    'Setiap selisih akan dicatat sebagai 1 kuitansi "Saldo awal" (metode Tunai, tanggal hari ini). Lanjutkan?',
    ui.ButtonSet.YES_NO);
  if (res !== ui.Button.YES) return;
  var hasil = imporPembayaranManual_('ADMIN');
  ui.alert('Selesai. ' + hasil.jumlah + ' kuitansi dibuat (total Rp' + formatRp_(hasil.total) + ').\nCek sheet Transaksi_Pembayaran; ubah tanggal/metode lewat menu Riwayat di aplikasi bila perlu.');
}

function menuHitungUlang() {
  var cek = cekPembayaranManual_();
  if (cek.length) {
    SpreadsheetApp.getUi().alert(cek.length + ' siswa punya pembayaran manual yang belum ada kuitansinya. Jalankan dulu "Impor pembayaran manual jadi kuitansi" agar data tidak hilang.');
    return;
  }
  var n = hitungUlangSemua_();
  SpreadsheetApp.getUi().alert('Selesai. ' + n + ' baris siswa dihitung ulang dari Transaksi_Pembayaran.');
}
