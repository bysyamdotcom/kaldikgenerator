/**
 * Main.gs
 * doGet(e) & satu pintu API untuk frontend (google.script.run.api(action, payload, token)).
 *
 * Akses:
 *  - ADMIN   : Sekretaris & Bendahara, semua fitur (tulis & baca).
 *  - PANITIA : lihat dashboard/data + centang checklist fasilitas.
 * PIN diatur dari menu Spreadsheet "🎓 Aplikasi Wisuda".
 */

function doGet(e) {
  var tpl = HtmlService.createTemplateFromFile('Index');
  tpl.appNama = APP.NAMA;
  tpl.appVersi = APP.VERSI;
  return tpl.evaluate()
    .setTitle('Administrasi & Keuangan Wisuda A21 | SDIT Al-Hidayah')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/** Dipakai di template: <?!= include('Styles') ?> */
function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}

// ---------------------------------------------------------------------------
// Sesi & PIN
// ---------------------------------------------------------------------------

function login(peran, pin) {
  peran = peran === 'PANITIA' ? 'PANITIA' : 'ADMIN';
  var cache = CacheService.getScriptCache();
  var failKey = 'fail_' + peran;
  var fails = parseInt(cache.get(failKey) || '0', 10);
  if (fails >= 5) throw new Error('Terlalu banyak percobaan salah. Coba lagi 10 menit lagi.');
  var props = PropertiesService.getScriptProperties();
  var hash = props.getProperty('PIN_' + peran);
  var salt = props.getProperty('PIN_SALT');
  if (!hash || !salt) throw new Error('PIN ' + peran + ' belum diatur. Buka Spreadsheet > menu 🎓 Aplikasi Wisuda > Atur PIN.');
  if (hashPin_(String(pin || '').trim(), salt) !== hash) {
    cache.put(failKey, String(fails + 1), 600);
    throw new Error('PIN salah. Sisa percobaan: ' + (4 - fails) + '.');
  }
  cache.remove(failKey);
  var token = 'tok_' + Utilities.getUuid().replace(/-/g, '');
  cache.put(token, peran, APP.SESI_JAM * 3600);
  logAktivitas_(peran, 'LOGIN', '');
  return { token: token, peran: peran };
}

function logout(token) {
  if (token) CacheService.getScriptCache().remove(String(token));
  return { ok: true };
}

function peranDariToken_(token) {
  if (!token || String(token).indexOf('tok_') !== 0) return null;
  var cache = CacheService.getScriptCache();
  var peran = cache.get(String(token));
  if (peran) cache.put(String(token), peran, APP.SESI_JAM * 3600); // perpanjang sesi
  return peran;
}

// ---------------------------------------------------------------------------
// Router API
// ---------------------------------------------------------------------------

/** Aksi yang boleh dijalankan peran PANITIA (selain ini hanya ADMIN). */
var AKSI_PANITIA = ['bootstrap', 'dashboard', 'siswa', 'transaksi', 'rab', 'kas', 'surat', 'rundown',
  'pengaturan', 'kuitansi', 'setFasilitas', 'previewNomorSurat'];

var ROUTES = {
  bootstrap: function () { return bootstrap_(); },
  dashboard: function () { return dashboard_(); },
  siswa: function () { return listSiswa_(); },
  updateSiswa: function (p, peran) { return updateSiswa_(p, peran); },

  transaksi: function (p) { return listTransaksi_(p); },
  tambahPembayaran: function (p, peran) { return tambahPembayaran_(p, peran); },
  ubahPembayaran: function (p, peran) { return ubahPembayaran_(p, peran); },
  batalPembayaran: function (p, peran) { return batalPembayaran_(p, peran); },
  hapusPembayaran: function (p, peran) { return hapusPembayaran_(p, peran); },
  kuitansi: function (p) { return dataKuitansi_(p.No_Kuitansi); },
  pesanWa: function (p) { return pesanWa_(p); },

  rab: function () { return listRab_(); },
  simpanRab: function (p, peran) { return simpanRab_(p, peran); },
  hapusRab: function (p, peran) { return hapusRab_(p, peran); },
  catatRealisasi: function (p, peran) { return catatRealisasi_(p, peran); },
  previewImporRab: function (p) { return previewImporRab_(p); },
  imporRab: function (p, peran) { return imporRab_(p, peran); },
  kas: function () { return bukuKas_(); },

  surat: function () { return listSurat_(); },
  previewNomorSurat: function (p) { return previewNomorSurat_(p); },
  simpanSurat: function (p, peran) { return simpanSurat_(p, peran); },
  hapusSurat: function (p, peran) { return hapusSurat_(p, peran); },

  setFasilitas: function (p, peran) { return setFasilitas_(p, peran); },

  rundown: function () { return listRundown_(); },
  simpanRundown: function (p, peran) { return simpanRundown_(p, peran); },
  hapusRundown: function (p, peran) { return hapusRundown_(p, peran); },

  pengaturan: function () { return listPengaturan_(); },
  simpanPengaturan: function (p, peran) { return simpanPengaturan_(p, peran); },
  terapkanTarif: function (p, peran) { return terapkanTarif_(p, peran); },
  cekManual: function () { return cekPembayaranManual_(); },
  imporManual: function (p, peran) { return imporPembayaranManual_(peran); }
};

/**
 * Satu-satunya pintu masuk dari frontend.
 * Mengembalikan {ok:true, data} atau {ok:false, error, auth?} (tidak melempar ke klien).
 */
function api(action, payload, token) {
  try {
    var peran = peranDariToken_(token);
    if (!peran) return { ok: false, auth: true, error: 'Sesi berakhir. Silakan masuk kembali.' };
    var fn = ROUTES[action];
    if (!fn) return { ok: false, error: 'Aksi tidak dikenal: ' + action };
    if (peran !== 'ADMIN' && AKSI_PANITIA.indexOf(action) === -1) {
      return { ok: false, error: 'Fitur ini khusus Admin (Sekretaris & Bendahara).' };
    }
    var data = fn(payload || {}, peran);
    // Pengaturan & rekening tidak sensitif bagi panitia, namun data JSON harus bisa diserialisasi.
    return { ok: true, data: JSON.parse(JSON.stringify(data === undefined ? null : data)) };
  } catch (e) {
    console.error(action, e && e.stack);
    return { ok: false, error: e && e.message ? e.message : String(e) };
  }
}

function bootstrap_() {
  return {
    app: { nama: APP.NAMA, versi: APP.VERSI },
    pengaturan: getSettings_(),
    konstanta: {
      kelas: KELAS, fasilitas: FASILITAS, metode: METODE_BAYAR, jenisKas: JENIS_KAS,
      kategoriRab: KATEGORI_RAB, statusRab: STATUS_RAB, jenisSurat: JENIS_SURAT
    },
    hariIni: todayIso_()
  };
}

function dashboard_() {
  var siswa = listSiswa_();
  return {
    keuangan: ringkasanKeuangan_(),
    fasilitas: rekapFasilitas_(siswa),
    jumlahSurat: readTable_(SHEET.SURAT).rows.length,
    manualBelumImpor: cekPembayaranManual_().length,
    pengaturan: getSettings_(),
    hariIni: todayIso_()
  };
}
