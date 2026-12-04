/**
 * Config.gs
 * Konstanta nama sheet, struktur kolom, dan helper akses Spreadsheet.
 * Aplikasi Administrasi & Keuangan Wisuda Kelas 6 Angkatan ke-21
 * SDIT Al-Hidayah Cibinong.
 */

var APP = {
  NAMA: 'Aplikasi Administrasi & Keuangan Wisuda A21',
  VERSI: '1.0.0',
  CACHE_DETIK: 300,
  SESI_JAM: 8
};

var SHEET = {
  SISWA: 'Data_Siswa',
  PENGATURAN: 'Pengaturan',
  TRANSAKSI: 'Transaksi_Pembayaran',
  RAB: 'RAB_Pengeluaran',
  SURAT: 'Agenda_Surat',
  RUNDOWN: 'Rundown_Acara',
  LOG: 'Log_Aktivitas'
};

/** Header tiap sheet. Data_Siswa & Pengaturan milik pengguna: hanya ditambah kolom yang hilang. */
var HEADERS = {};
HEADERS[SHEET.SISWA] = ['No', 'NIPD', 'NISN', 'Nama_Siswa', 'JK', 'Kelas', 'Nama_Ayah', 'Nama_Ibu',
  'No_HP_Ortu', 'Tagihan_Wajib', 'Total_Terbayar', 'Sisa_Tagihan', 'Status_Bayar',
  'Undangan_Ortu_2pcs', 'Kupon_Konsumsi', 'Medali_Ijazah', 'Souvenir'];
HEADERS[SHEET.PENGATURAN] = ['Parameter', 'Nilai', 'Keterangan'];
HEADERS[SHEET.TRANSAKSI] = ['No_Kuitansi', 'Tanggal', 'NIPD', 'Nama_Siswa', 'Kelas', 'Nominal',
  'Metode', 'Cicilan_Ke', 'Penerima', 'Keterangan', 'Status', 'Dibuat_Pada', 'Diubah_Pada'];
HEADERS[SHEET.RAB] = ['ID', 'Tanggal', 'Jenis', 'Kategori', 'Uraian', 'Volume', 'Satuan',
  'Harga_Satuan', 'Anggaran', 'Realisasi', 'Penanggung_Jawab', 'Status', 'Keterangan',
  'Dibuat_Pada', 'Diubah_Pada'];
HEADERS[SHEET.SURAT] = ['ID', 'Jenis', 'No_Urut', 'Nomor_Surat', 'Tanggal', 'Perihal',
  'Tujuan_Asal', 'Sifat', 'Lampiran', 'Keterangan', 'Link_Berkas', 'Dibuat_Pada'];
HEADERS[SHEET.RUNDOWN] = ['ID', 'Sesi', 'Urutan', 'Kegiatan', 'Pengisi', 'Mulai', 'Selesai',
  'Durasi_Menit', 'Catatan'];
HEADERS[SHEET.LOG] = ['Waktu', 'Peran', 'Aksi', 'Detail'];

/** Kolom teks (format '@') agar NIPD/NISN/No HP/jam tidak berubah jadi angka/tanggal. */
var TEXT_COLS = {};
TEXT_COLS[SHEET.SISWA] = ['NIPD', 'NISN', 'No_HP_Ortu'];
TEXT_COLS[SHEET.TRANSAKSI] = ['No_Kuitansi', 'Tanggal', 'NIPD'];
TEXT_COLS[SHEET.RAB] = ['ID', 'Tanggal'];
TEXT_COLS[SHEET.SURAT] = ['ID', 'Nomor_Surat', 'Tanggal'];
TEXT_COLS[SHEET.RUNDOWN] = ['ID', 'Mulai', 'Selesai'];

var FASILITAS = ['Undangan_Ortu_2pcs', 'Kupon_Konsumsi', 'Medali_Ijazah', 'Souvenir'];
var KELAS = ['6A', '6B', '6C', '6D'];

var STATUS_BAYAR = { BELUM: 'BELUM BAYAR', CICIL: 'CICILAN', LUNAS: 'LUNAS', BEBAS: 'BEBAS BIAYA' };

/** Pengaturan bawaan yang ditambahkan bila belum ada (tidak menimpa nilai yang sudah diisi). */
var DEFAULT_SETTINGS = [
  ['Kode_Surat', 'SDIT-AH/PAN-PERPISAHAN', 'Kode tengah nomor surat keluar panitia'],
  ['Prefix_Kuitansi', 'KW-A21', 'Awalan nomor kuitansi pembayaran'],
  ['Kota_Surat', 'Cibinong', 'Kota pada tanggal surat/kuitansi'],
  ['Batas_Akhir_Pelunasan_ISO', '2027-05-01', 'Tanggal batas pelunasan (YYYY-MM-DD) untuk hitung mundur'],
  ['Tanggal_Acara_ISO', '2027-06-22', 'Tanggal acara (YYYY-MM-DD)'],
  ['Waktu_Acara', '07.00 - 12.22 WIB', 'Jam pelaksanaan acara'],
  ['Nama_Yayasan', 'Yayasan Pendidikan Islam Al-Huda Bogor', 'Nama yayasan'],
  ['Alamat_Sekolah', 'Jl. KSR Dadi Kusmayadi RT 02/05 Kp. Cipayung, Kel. Tengah, Kec. Cibinong, Kab. Bogor', 'Alamat kop surat'],
  ['Telp_Sekolah', '021-87907754', 'Telepon sekolah'],
  ['Ketua_Dept_Pendidikan', 'Ust. Syahdan Muhammad Fauzi, S.Pd.I.', 'Ketua Dept. Pendidikan Yayasan'],
  ['Sekretaris_Bendahara', 'Enep Syamsudin, S.Pd.', 'Sekretaris & Bendahara (admin aplikasi), dicetak di kuitansi & pesan WA']
];

// ---------------------------------------------------------------------------
// Akses Spreadsheet
// ---------------------------------------------------------------------------

/**
 * Script sebaiknya terikat (bound) ke Spreadsheet master. Jika dipasang sebagai
 * script terpisah, isi Script Property SPREADSHEET_ID.
 */
function getSS_() {
  var id = PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return SpreadsheetApp.openById(id);
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('Spreadsheet tidak ditemukan. Ikat script ke Spreadsheet master atau isi Script Property SPREADSHEET_ID.');
  return ss;
}

function getSheet_(name) {
  var sh = getSS_().getSheetByName(name);
  if (!sh) throw new Error('Sheet "' + name + '" belum ada. Jalankan menu "Setup Database" terlebih dahulu.');
  return sh;
}

/** Peta nama kolom -> indeks (0-based) dari baris header. */
function headerMap_(headers) {
  var m = {};
  for (var i = 0; i < headers.length; i++) {
    var h = String(headers[i]).trim();
    if (h) m[h] = i;
  }
  return m;
}

/**
 * Membaca sheet menjadi array objek. Setiap objek punya _row (nomor baris sheet, 1-based).
 */
function readTable_(name) {
  var sh = getSheet_(name);
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow < 1 || lastCol < 1) return { sheet: sh, headers: [], map: {}, rows: [] };
  var values = sh.getRange(1, 1, lastRow, lastCol).getValues();
  var headers = values[0].map(function (h) { return String(h).trim(); });
  var map = headerMap_(headers);
  var rows = [];
  for (var r = 1; r < values.length; r++) {
    var line = values[r];
    var empty = true;
    var obj = { _row: r + 1 };
    for (var c = 0; c < headers.length; c++) {
      if (!headers[c]) continue;
      var v = line[c];
      if (v instanceof Date) {
        // Sel jam murni (mis. 07:30) disimpan Sheets sebagai tanggal 1899-12-30.
        v = v.getFullYear() <= 1900 ? Utilities.formatDate(v, tz_(), 'HH:mm') : formatDateIso_(v);
      }
      obj[headers[c]] = v;
      if (v !== '' && v !== null) empty = false;
    }
    if (!empty) rows.push(obj);
  }
  return { sheet: sh, headers: headers, map: map, rows: rows };
}

/** Menulis satu objek ke baris tertentu sesuai header (kolom yang tidak ada di objek dibiarkan). */
function writeRow_(table, rowNumber, obj) {
  var current = table.sheet.getRange(rowNumber, 1, 1, table.headers.length).getValues()[0];
  for (var c = 0; c < table.headers.length; c++) {
    var h = table.headers[c];
    if (h && Object.prototype.hasOwnProperty.call(obj, h)) current[c] = obj[h];
  }
  table.sheet.getRange(rowNumber, 1, 1, table.headers.length).setValues([current]);
}

/** Menambah baris baru berdasarkan header. */
function appendRow_(table, obj) {
  var line = table.headers.map(function (h) {
    return Object.prototype.hasOwnProperty.call(obj, h) ? obj[h] : '';
  });
  table.sheet.appendRow(line);
  return table.sheet.getLastRow();
}

// ---------------------------------------------------------------------------
// Pengaturan & cache
// ---------------------------------------------------------------------------

function getSettings_(fresh) {
  var cache = CacheService.getScriptCache();
  if (!fresh) {
    var hit = cache.get('settings');
    if (hit) return JSON.parse(hit);
  }
  var t = readTable_(SHEET.PENGATURAN);
  var s = {};
  t.rows.forEach(function (r) {
    var k = String(r.Parameter || '').trim();
    if (k) s[k] = r.Nilai;
  });
  cache.put('settings', JSON.stringify(s), APP.CACHE_DETIK);
  return s;
}

function clearCache_() {
  CacheService.getScriptCache().removeAll(['settings']);
}

// ---------------------------------------------------------------------------
// Utilitas umum
// ---------------------------------------------------------------------------

function tz_() {
  return Session.getScriptTimeZone() || 'Asia/Jakarta';
}

function formatDateIso_(d) {
  return Utilities.formatDate(d, tz_(), 'yyyy-MM-dd');
}

function nowStamp_() {
  return Utilities.formatDate(new Date(), tz_(), 'yyyy-MM-dd HH:mm:ss');
}

function todayIso_() {
  return formatDateIso_(new Date());
}

function toNumber_(v) {
  if (typeof v === 'number') return isFinite(v) ? v : 0;
  if (v === null || v === undefined) return 0;
  var s = String(v).replace(/[^0-9,-]/g, '').replace(',', '.');
  var n = parseFloat(s);
  return isFinite(n) ? n : 0;
}

function romawi_(bulan) {
  return ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'][bulan - 1];
}

var NAMA_BULAN = ['Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni', 'Juli', 'Agustus',
  'September', 'Oktober', 'November', 'Desember'];

/** "2027-05-01" -> "1 Mei 2027" */
function tanggalIndo_(iso) {
  var p = String(iso || '').split('-');
  if (p.length !== 3) return String(iso || '');
  return parseInt(p[2], 10) + ' ' + NAMA_BULAN[parseInt(p[1], 10) - 1] + ' ' + p[0];
}

function isIsoDate_(s) {
  return /^\d{4}-\d{2}-\d{2}$/.test(String(s || ''));
}

function uid_(prefix) {
  return prefix + '-' + Utilities.formatDate(new Date(), tz_(), 'yyMMddHHmmss') + '-' +
    Math.floor(Math.random() * 1000).toString().padStart(3, '0');
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    return fn();
  } finally {
    SpreadsheetApp.flush();
    lock.releaseLock();
  }
}

function logAktivitas_(peran, aksi, detail) {
  try {
    var sh = getSS_().getSheetByName(SHEET.LOG);
    if (sh) sh.appendRow([nowStamp_(), peran || '-', aksi, typeof detail === 'string' ? detail : JSON.stringify(detail)]);
  } catch (e) { /* log tidak boleh menggagalkan transaksi */ }
}
