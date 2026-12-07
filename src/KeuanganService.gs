/**
 * KeuanganService.gs
 * - Pembayaran iuran (tunai/cicilan) per siswa: tambah, ubah, batalkan.
 * - Hitung otomatis Total_Terbayar, Sisa_Tagihan, Status_Bayar di Data_Siswa.
 * - Nomor kuitansi otomatis: {Prefix_Kuitansi}-{0001}/{BulanRomawi}/{Tahun}.
 * - Generator pesan WhatsApp (pengingat tagihan & konfirmasi pembayaran).
 * - RAB & Buku Kas (pengeluaran dan pemasukan lain).
 */

var METODE_BAYAR = ['Tunai', 'Transfer'];
var JENIS_KAS = ['Pengeluaran', 'Pemasukan Lain'];
var KATEGORI_RAB = ['Konsumsi', 'Souvenir', 'Dekorasi, Perlengkapan & Venue',
  'Buku Tahunan, Dokumentasi & Administrasi', 'Transportasi', 'Lain-lain / Tak Terduga',
  'Dana Komite', 'Dana Sekolah', 'Donasi'];
var STATUS_RAB = ['Rencana', 'Proses', 'Terealisasi'];

// ---------------------------------------------------------------------------
// Siswa
// ---------------------------------------------------------------------------

function siswaPublic_(r) {
  var o = {};
  HEADERS[SHEET.SISWA].forEach(function (h) { o[h] = r[h] === undefined ? '' : r[h]; });
  o.NIPD = String(o.NIPD);
  o.NISN = String(o.NISN);
  o.No_HP_Ortu = String(o.No_HP_Ortu || '');
  o.Tagihan_Wajib = toNumber_(o.Tagihan_Wajib);
  o.Total_Terbayar = toNumber_(o.Total_Terbayar);
  o.Sisa_Tagihan = toNumber_(o.Sisa_Tagihan);
  return o;
}

function listSiswa_() {
  return readTable_(SHEET.SISWA).rows
    .filter(function (r) { return String(r.NIPD || '').trim() !== ''; })
    .map(siswaPublic_);
}

function findSiswa_(table, nipd) {
  nipd = String(nipd).trim();
  for (var i = 0; i < table.rows.length; i++) {
    if (String(table.rows[i].NIPD).trim() === nipd) return table.rows[i];
  }
  return null;
}

/**
 * Siswa yang Total_Terbayar di sheet lebih besar dari jumlah kuitansi AKTIF-nya
 * (pembayaran yang dulu diketik manual). Dipakai sebelum hitung ulang agar data tidak hilang.
 */
function cekPembayaranManual_() {
  var totals = {};
  readTable_(SHEET.TRANSAKSI).rows.forEach(function (r) {
    if (r.Status === 'BATAL') return;
    var k = String(r.NIPD).trim();
    totals[k] = (totals[k] || 0) + toNumber_(r.Nominal);
  });
  var out = [];
  readTable_(SHEET.SISWA).rows.forEach(function (s) {
    var nipd = String(s.NIPD || '').trim();
    if (!nipd) return;
    var manual = toNumber_(s.Total_Terbayar);
    var tercatat = totals[nipd] || 0;
    if (manual > tercatat) out.push({ NIPD: nipd, Nama_Siswa: s.Nama_Siswa, Kelas: s.Kelas, manual: manual, tercatat: tercatat, selisih: manual - tercatat });
  });
  return out;
}

/** Catat ulang pembayaran manual menjadi kuitansi "Saldo awal" (satu per siswa). */
function imporPembayaranManual_(peran) {
  var hasil = withLock_(function () {
    var cek = cekPembayaranManual_();
    var trxT = readTable_(SHEET.TRANSAKSI);
    var settings = getSettings_();
    var prefix = String(settings.Prefix_Kuitansi || 'KW-A21');
    var tanggal = todayIso_();
    var total = 0;
    cek.forEach(function (c) {
      var ke = trxT.rows.filter(function (r) { return String(r.NIPD).trim() === c.NIPD && r.Status !== 'BATAL'; }).length + 1;
      var row = {
        No_Kuitansi: nextNoKuitansi_(trxT.rows, tanggal, prefix), Tanggal: tanggal, NIPD: c.NIPD,
        Nama_Siswa: c.Nama_Siswa, Kelas: c.Kelas, Nominal: c.selisih, Metode: 'Tunai', Cicilan_Ke: ke,
        Penerima: String(settings.Sekretaris_Bendahara || ''),
        Keterangan: 'Saldo awal: impor pembayaran manual dari Data_Siswa', Status: 'AKTIF',
        Dibuat_Pada: nowStamp_(), Diubah_Pada: ''
      };
      appendRow_(trxT, row);
      trxT.rows.push(row);
      total += c.selisih;
    });
    cek.forEach(function (c) { recalcSiswa_(c.NIPD); });
    return { jumlah: cek.length, total: total };
  });
  logAktivitas_(peran, 'IMPOR_PEMBAYARAN_MANUAL', hasil.jumlah + ' siswa, Rp' + hasil.total);
  return hasil;
}

/** Tolak perubahan bila siswa masih punya pembayaran manual tanpa kuitansi (agar tidak tertimpa). */
function pastikanTanpaManual_(nipd) {
  var c = cekPembayaranManual_().filter(function (x) { return x.NIPD === String(nipd).trim(); })[0];
  if (c) {
    throw new Error(c.Nama_Siswa + ' punya pembayaran manual Rp' + formatRp_(c.selisih) +
      ' yang belum ada kuitansinya. Jalankan dulu menu Pengaturan > "Impor pembayaran manual".');
  }
}

/** Ubah data kontak / tagihan siswa (Tagihan_Wajib untuk keringanan, No_HP_Ortu, nama ortu). */
function updateSiswa_(payload, peran) {
  var allowed = ['No_HP_Ortu', 'Nama_Ayah', 'Nama_Ibu', 'Tagihan_Wajib'];
  var catatan = [];
  var hasil = withLock_(function () {
    var t = readTable_(SHEET.SISWA);
    var s = findSiswa_(t, payload.NIPD);
    if (!s) throw new Error('Siswa dengan NIPD ' + payload.NIPD + ' tidak ditemukan.');
    pastikanTanpaManual_(s.NIPD);
    var upd = {};
    allowed.forEach(function (k) {
      if (payload[k] === undefined || payload[k] === null) return;
      if (k === 'Tagihan_Wajib') {
        // Kotak tagihan kosong = tidak diubah (jangan jadi Rp0 tanpa sengaja).
        if (String(payload[k]).trim() === '') return;
        upd[k] = Math.max(0, toNumber_(payload[k]));
        if (upd[k] === 0 && payload.Konfirmasi_Bebas !== true) {
          throw new Error('Tagihan Rp0 berarti siswa dibebaskan dari iuran. Centang konfirmasi bila memang dibebaskan.');
        }
      } else {
        upd[k] = String(payload[k]).trim();
      }
      var lama = k === 'Tagihan_Wajib' ? toNumber_(s[k]) : String(s[k] === undefined ? '' : s[k]).trim();
      if (String(lama) !== String(upd[k])) catatan.push(k + ': ' + lama + ' -> ' + upd[k]);
    });
    if (upd.No_HP_Ortu !== undefined && upd.No_HP_Ortu && !/^[0-9+\-\s]{8,20}$/.test(upd.No_HP_Ortu)) {
      throw new Error('Format No HP tidak valid.');
    }
    writeRow_(t, s._row, upd);
    return recalcSiswa_(s.NIPD);
  });
  if (catatan.length) logAktivitas_(peran || 'ADMIN', 'UBAH_SISWA', hasil.NIPD + ' ' + catatan.join('; '));
  return hasil;
}

/** Status pembayaran dari tagihan & total terbayar. */
function statusBayar_(tagihan, terbayar) {
  // Tagihan Rp0 = dibebaskan (bukan "lunas"), agar tidak tertukar dengan siswa yang benar-benar sudah bayar.
  if (tagihan <= 0) return STATUS_BAYAR.BEBAS;
  if (terbayar >= tagihan) return STATUS_BAYAR.LUNAS;
  if (terbayar > 0) return STATUS_BAYAR.CICIL;
  return STATUS_BAYAR.BELUM;
}

/** Hitung ulang satu siswa dari transaksi AKTIF. Dipanggil di dalam lock. */
function recalcSiswa_(nipd) {
  var trx = readTable_(SHEET.TRANSAKSI).rows;
  var total = 0;
  trx.forEach(function (r) {
    if (String(r.NIPD).trim() === String(nipd).trim() && r.Status !== 'BATAL') total += toNumber_(r.Nominal);
  });
  var t = readTable_(SHEET.SISWA);
  var s = findSiswa_(t, nipd);
  if (!s) throw new Error('Siswa ' + nipd + ' tidak ditemukan.');
  var tagihan = toNumber_(s.Tagihan_Wajib);
  var upd = {
    Total_Terbayar: total,
    Sisa_Tagihan: Math.max(0, tagihan - total),
    Status_Bayar: statusBayar_(tagihan, total)
  };
  writeRow_(t, s._row, upd);
  for (var k in upd) s[k] = upd[k];
  return siswaPublic_(s);
}

/** Hitung ulang seluruh siswa (dipakai menu Spreadsheet). */
function hitungUlangSemua_() {
  return withLock_(function () {
    var trx = readTable_(SHEET.TRANSAKSI).rows;
    var totals = {};
    trx.forEach(function (r) {
      if (r.Status === 'BATAL') return;
      var k = String(r.NIPD).trim();
      totals[k] = (totals[k] || 0) + toNumber_(r.Nominal);
    });
    var t = readTable_(SHEET.SISWA);
    var m = t.map;
    var cols = ['Total_Terbayar', 'Sisa_Tagihan', 'Status_Bayar'];
    cols.forEach(function (c) { if (m[c] === undefined) throw new Error('Kolom ' + c + ' tidak ada di Data_Siswa.'); });
    var n = 0;
    t.rows.forEach(function (s) {
      if (String(s.NIPD).trim() === '') return;
      var total = totals[String(s.NIPD).trim()] || 0;
      var tagihan = toNumber_(s.Tagihan_Wajib);
      writeRow_(t, s._row, {
        Total_Terbayar: total,
        Sisa_Tagihan: Math.max(0, tagihan - total),
        Status_Bayar: statusBayar_(tagihan, total)
      });
      n++;
    });
    return n;
  });
}

// ---------------------------------------------------------------------------
// Transaksi pembayaran
// ---------------------------------------------------------------------------

function listTransaksi_(filter) {
  filter = filter || {};
  var rows = readTable_(SHEET.TRANSAKSI).rows.map(trxPublic_);
  if (filter.NIPD) rows = rows.filter(function (r) { return r.NIPD === String(filter.NIPD); });
  rows.sort(function (a, b) { return a.Dibuat_Pada < b.Dibuat_Pada ? 1 : -1; });
  return rows;
}

function trxPublic_(r) {
  return {
    No_Kuitansi: String(r.No_Kuitansi), Tanggal: String(r.Tanggal), NIPD: String(r.NIPD),
    Nama_Siswa: r.Nama_Siswa, Kelas: r.Kelas, Nominal: toNumber_(r.Nominal), Metode: r.Metode,
    Cicilan_Ke: toNumber_(r.Cicilan_Ke), Penerima: r.Penerima, Keterangan: r.Keterangan,
    Status: r.Status || 'AKTIF', Dibuat_Pada: String(r.Dibuat_Pada || ''), Diubah_Pada: String(r.Diubah_Pada || '')
  };
}

/** Nomor kuitansi berikutnya. Urutan berlanjut sepanjang kegiatan (tidak reset per bulan). */
function nextNoKuitansi_(trxRows, tanggalIso, prefix) {
  var max = 0;
  var re = new RegExp('^' + prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&') + '-(\\d+)');
  trxRows.forEach(function (r) {
    var m = String(r.No_Kuitansi).match(re);
    if (m) max = Math.max(max, parseInt(m[1], 10));
  });
  var p = tanggalIso.split('-');
  return prefix + '-' + String(max + 1).padStart(4, '0') + '/' + romawi_(parseInt(p[1], 10)) + '/' + p[0];
}

function validasiTrx_(payload) {
  var nominal = Math.round(toNumber_(payload.Nominal));
  if (nominal <= 0) throw new Error('Nominal pembayaran harus lebih dari 0.');
  var tanggal = String(payload.Tanggal || todayIso_());
  if (!isIsoDate_(tanggal)) throw new Error('Tanggal tidak valid (YYYY-MM-DD).');
  var metode = METODE_BAYAR.indexOf(payload.Metode) >= 0 ? payload.Metode : 'Tunai';
  return { nominal: nominal, tanggal: tanggal, metode: metode };
}

/** Catat pembayaran / cicilan baru. */
function tambahPembayaran_(payload, peran) {
  var v = validasiTrx_(payload);
  var hasil = withLock_(function () {
    var siswaT = readTable_(SHEET.SISWA);
    var s = findSiswa_(siswaT, payload.NIPD);
    if (!s) throw new Error('Siswa tidak ditemukan.');
    pastikanTanpaManual_(s.NIPD);
    var trxT = readTable_(SHEET.TRANSAKSI);
    var aktif = trxT.rows.filter(function (r) { return String(r.NIPD) === String(s.NIPD) && r.Status !== 'BATAL'; });
    var sudah = aktif.reduce(function (a, r) { return a + toNumber_(r.Nominal); }, 0);
    var tagihan = toNumber_(s.Tagihan_Wajib);
    if (!payload.IzinkanLebih && sudah + v.nominal > tagihan) {
      throw new Error('Nominal melebihi sisa tagihan (sisa Rp' + formatRp_(Math.max(0, tagihan - sudah)) + ').');
    }
    var settings = getSettings_();
    var no = nextNoKuitansi_(trxT.rows, v.tanggal, String(settings.Prefix_Kuitansi || 'KW-A21'));
    var row = {
      No_Kuitansi: no, Tanggal: v.tanggal, NIPD: String(s.NIPD), Nama_Siswa: s.Nama_Siswa, Kelas: s.Kelas,
      Nominal: v.nominal, Metode: v.metode, Cicilan_Ke: aktif.length + 1,
      Penerima: String(payload.Penerima || settings.Sekretaris_Bendahara || '').trim(),
      Keterangan: String(payload.Keterangan || '').trim(), Status: 'AKTIF',
      Dibuat_Pada: nowStamp_(), Diubah_Pada: ''
    };
    appendRow_(trxT, row);
    var siswa = recalcSiswa_(s.NIPD);
    return { transaksi: trxPublic_(row), siswa: siswa };
  });
  logAktivitas_(peran, 'TAMBAH_PEMBAYARAN', hasil.transaksi.No_Kuitansi + ' ' + hasil.transaksi.NIPD + ' Rp' + hasil.transaksi.Nominal);
  return hasil;
}

/** Ubah transaksi (nominal, tanggal, metode, keterangan). Nomor kuitansi tetap. */
function ubahPembayaran_(payload, peran) {
  var v = validasiTrx_(payload);
  var hasil = withLock_(function () {
    var trxT = readTable_(SHEET.TRANSAKSI);
    var r = trxT.rows.filter(function (x) { return String(x.No_Kuitansi) === String(payload.No_Kuitansi); })[0];
    if (!r) throw new Error('Kuitansi tidak ditemukan.');
    if (r.Status === 'BATAL') throw new Error('Kuitansi sudah dibatalkan.');
    var upd = {
      Tanggal: v.tanggal, Nominal: v.nominal, Metode: v.metode,
      Keterangan: String(payload.Keterangan || '').trim(), Diubah_Pada: nowStamp_()
    };
    if (payload.Penerima !== undefined) upd.Penerima = String(payload.Penerima).trim();
    writeRow_(trxT, r._row, upd);
    for (var k in upd) r[k] = upd[k];
    return { transaksi: trxPublic_(r), siswa: recalcSiswa_(r.NIPD) };
  });
  logAktivitas_(peran, 'UBAH_PEMBAYARAN', payload.No_Kuitansi + ' Rp' + v.nominal);
  return hasil;
}

/** Batalkan transaksi (soft delete) agar jejak audit tetap ada. */
function batalPembayaran_(payload, peran) {
  var alasan = String(payload.Alasan || '').trim();
  if (!alasan) throw new Error('Alasan pembatalan wajib diisi.');
  var hasil = withLock_(function () {
    var trxT = readTable_(SHEET.TRANSAKSI);
    var r = trxT.rows.filter(function (x) { return String(x.No_Kuitansi) === String(payload.No_Kuitansi); })[0];
    if (!r) throw new Error('Kuitansi tidak ditemukan.');
    var upd = { Status: 'BATAL', Keterangan: (r.Keterangan ? r.Keterangan + ' | ' : '') + 'DIBATALKAN: ' + alasan, Diubah_Pada: nowStamp_() };
    writeRow_(trxT, r._row, upd);
    return { siswa: recalcSiswa_(r.NIPD) };
  });
  logAktivitas_(peran, 'BATAL_PEMBAYARAN', payload.No_Kuitansi + ' - ' + alasan);
  return hasil;
}

/**
 * Hapus permanen kuitansi yang SUDAH dibatalkan (mis. data uji coba).
 * Kuitansi aktif harus dibatalkan dulu agar tidak terhapus tanpa sengaja.
 */
function hapusPembayaran_(payload, peran) {
  var info = '';
  var hasil = withLock_(function () {
    var trxT = readTable_(SHEET.TRANSAKSI);
    var r = trxT.rows.filter(function (x) { return String(x.No_Kuitansi) === String(payload.No_Kuitansi); })[0];
    if (!r) throw new Error('Kuitansi tidak ditemukan.');
    if (r.Status !== 'BATAL') throw new Error('Batalkan kuitansi ini dulu (tombol Batal), baru bisa dihapus.');
    info = r.No_Kuitansi + ' ' + r.NIPD + ' Rp' + toNumber_(r.Nominal);
    trxT.sheet.deleteRow(r._row);
    return { siswa: recalcSiswa_(r.NIPD) };
  });
  logAktivitas_(peran, 'HAPUS_PEMBAYARAN', info);
  return hasil;
}

/** Data lengkap untuk mencetak kuitansi. */
function dataKuitansi_(noKuitansi) {
  var r = readTable_(SHEET.TRANSAKSI).rows.filter(function (x) { return String(x.No_Kuitansi) === String(noKuitansi); })[0];
  if (!r) throw new Error('Kuitansi tidak ditemukan.');
  var t = readTable_(SHEET.SISWA);
  var s = findSiswa_(t, r.NIPD);
  var trx = trxPublic_(r);
  return {
    transaksi: trx,
    siswa: s ? siswaPublic_(s) : null,
    terbilang: terbilang_(trx.Nominal) + ' rupiah',
    pengaturan: getSettings_()
  };
}

// ---------------------------------------------------------------------------
// WhatsApp
// ---------------------------------------------------------------------------

/** 0812... / +62812... / 62812... -> 62812... */
function normalisasiHp_(hp) {
  var d = String(hp || '').replace(/[^0-9]/g, '');
  if (!d) return '';
  if (d.indexOf('62') === 0) return d;
  if (d.indexOf('0') === 0) return '62' + d.slice(1);
  if (d.indexOf('8') === 0) return '62' + d;
  return d;
}

/**
 * jenis: 'tagihan' (pengingat) | 'kuitansi' (konfirmasi pembayaran).
 * Mengembalikan {pesan, nomor, url}.
 */
function pesanWa_(payload) {
  var st = getSettings_();
  var t = readTable_(SHEET.SISWA);
  var s = findSiswa_(t, payload.NIPD);
  if (!s) throw new Error('Siswa tidak ditemukan.');
  s = siswaPublic_(s);
  var ortu = s.Nama_Ayah || s.Nama_Ibu ? 'Bapak/Ibu ' + titleCase_(s.Nama_Ayah || s.Nama_Ibu) : 'Bapak/Ibu Orang Tua/Wali';
  var lines = [];
  lines.push('Assalamu\'alaikum warahmatullahi wabarakatuh.');
  lines.push('');
  lines.push('Yth. ' + ortu + ',');
  lines.push('Orang tua/wali ananda *' + s.Nama_Siswa + '* (Kelas ' + s.Kelas + ').');
  lines.push('');
  if (payload.jenis === 'kuitansi') {
    var k = dataKuitansi_(payload.No_Kuitansi).transaksi;
    lines.push('Kami telah menerima pembayaran iuran ' + (st.Nama_Kegiatan || 'kegiatan wisuda') + ':');
    lines.push('• No. Kuitansi: ' + k.No_Kuitansi);
    lines.push('• Tanggal: ' + tanggalIndo_(k.Tanggal));
    lines.push('• Nominal: *Rp' + formatRp_(k.Nominal) + '* (' + k.Metode + ', pembayaran ke-' + k.Cicilan_Ke + ')');
    lines.push('• Total terbayar: Rp' + formatRp_(s.Total_Terbayar));
    lines.push('• Sisa tagihan: *Rp' + formatRp_(s.Sisa_Tagihan) + '*');
    lines.push('• Status: *' + s.Status_Bayar + '*');
    lines.push('');
    lines.push('Jazakumullahu khairan atas partisipasinya.');
  } else {
    lines.push('Kami informasikan rincian iuran ' + (st.Nama_Kegiatan || 'kegiatan wisuda') + ' T.P. ' + (st.Tahun_Pelajaran || '') + ':');
    lines.push('• Tagihan: Rp' + formatRp_(s.Tagihan_Wajib));
    lines.push('• Sudah dibayar: Rp' + formatRp_(s.Total_Terbayar));
    lines.push('• Sisa tagihan: *Rp' + formatRp_(s.Sisa_Tagihan) + '*');
    lines.push('• Batas akhir pelunasan: *' + (st.Batas_Akhir_Pelunasan || '') + '*');
    lines.push('');
    lines.push('Pembayaran dapat dilakukan secara tunai atau cicilan:');
    if (st.Metode_Tunai) lines.push('1. ' + st.Metode_Tunai);
    if (st.Nomor_Rekening) {
      lines.push('2. Transfer ke ' + (st.Bank_Tujuan || '') + ' No. Rek *' + st.Nomor_Rekening + '* a.n. ' + (st.Nama_Penerima_Rekening || ''));
    }
    var konf = [st.Kontak_Konfirmasi_1, st.Kontak_Konfirmasi_2].filter(String).join(' atau ');
    if (konf) lines.push('Konfirmasi bukti transfer: ' + konf + '.');
    if (st.Kontak_Humas_Kendala) lines.push('Kendala pembayaran: ' + st.Kontak_Humas_Kendala + '.');
    lines.push('');
    lines.push('Mohon abaikan pesan ini apabila sudah melakukan pelunasan. Jazakumullahu khairan.');
  }
  lines.push('');
  lines.push('Wassalamu\'alaikum warahmatullahi wabarakatuh.');
  lines.push('');
  lines.push('_' + (st.Sekretaris_Bendahara || 'Sekretaris & Bendahara') + '_');
  lines.push('_Sekretaris & Bendahara Panitia Perpisahan ' + (st.Nama_Sekolah || '') + '_');
  var pesan = lines.join('\n');
  var nomor = normalisasiHp_(s.No_HP_Ortu);
  return {
    pesan: pesan,
    nomor: nomor,
    url: (nomor ? 'https://wa.me/' + nomor : 'https://wa.me/') + '?text=' + encodeURIComponent(pesan)
  };
}

// ---------------------------------------------------------------------------
// RAB & Buku Kas
// ---------------------------------------------------------------------------

function rabPublic_(r) {
  return {
    ID: String(r.ID), Tanggal: String(r.Tanggal || ''), Jenis: r.Jenis || 'Pengeluaran', Kategori: r.Kategori || '',
    Uraian: r.Uraian || '', Volume: toNumber_(r.Volume), Satuan: r.Satuan || '', Harga_Satuan: toNumber_(r.Harga_Satuan),
    Anggaran: toNumber_(r.Anggaran), Realisasi: toNumber_(r.Realisasi), Penanggung_Jawab: r.Penanggung_Jawab || '',
    Status: r.Status || 'Rencana', Keterangan: r.Keterangan || ''
  };
}

function listRab_() {
  return readTable_(SHEET.RAB).rows.map(rabPublic_);
}

function simpanRab_(payload, peran) {
  var uraian = String(payload.Uraian || '').trim();
  if (!uraian) throw new Error('Uraian wajib diisi.');
  var jenis = JENIS_KAS.indexOf(payload.Jenis) >= 0 ? payload.Jenis : 'Pengeluaran';
  var vol = toNumber_(payload.Volume);
  var harga = toNumber_(payload.Harga_Satuan);
  var anggaran = payload.Anggaran !== undefined && payload.Anggaran !== '' ? toNumber_(payload.Anggaran) : vol * harga;
  if (vol && harga) anggaran = vol * harga;
  var realisasi = toNumber_(payload.Realisasi);
  if (anggaran < 0 || realisasi < 0) throw new Error('Nominal tidak boleh negatif.');
  var tanggal = String(payload.Tanggal || '');
  if (tanggal && !isIsoDate_(tanggal)) throw new Error('Tanggal tidak valid (YYYY-MM-DD).');
  var status = STATUS_RAB.indexOf(payload.Status) >= 0 ? payload.Status : (realisasi > 0 ? 'Terealisasi' : 'Rencana');
  var obj = {
    Tanggal: tanggal, Jenis: jenis, Kategori: String(payload.Kategori || '').trim(), Uraian: uraian,
    Volume: vol, Satuan: String(payload.Satuan || '').trim(), Harga_Satuan: harga, Anggaran: anggaran,
    Realisasi: realisasi, Penanggung_Jawab: String(payload.Penanggung_Jawab || '').trim(), Status: status,
    Keterangan: String(payload.Keterangan || '').trim(), Diubah_Pada: nowStamp_()
  };
  var hasil = withLock_(function () {
    var t = readTable_(SHEET.RAB);
    if (payload.ID) {
      var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
      if (!r) throw new Error('Data RAB tidak ditemukan.');
      writeRow_(t, r._row, obj);
      obj.ID = r.ID;
    } else {
      obj.ID = uid_('RAB');
      obj.Dibuat_Pada = nowStamp_();
      appendRow_(t, obj);
    }
    return rabPublic_(obj);
  });
  logAktivitas_(peran, payload.ID ? 'UBAH_RAB' : 'TAMBAH_RAB', hasil.ID + ' ' + uraian);
  return hasil;
}

function hapusRab_(payload, peran) {
  withLock_(function () {
    var t = readTable_(SHEET.RAB);
    var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
    if (!r) throw new Error('Data RAB tidak ditemukan.');
    t.sheet.deleteRow(r._row);
    logAktivitas_(peran, 'HAPUS_RAB', r.ID + ' ' + r.Uraian + ' anggaran ' + r.Anggaran + ' realisasi ' + r.Realisasi);
  });
  return { ok: true };
}

/**
 * Catat realisasi cepat untuk satu item RAB.
 * Mode 'tambah' menjumlahkan ke realisasi sebelumnya (mis. DP lalu pelunasan), 'ganti' menimpa totalnya.
 */
function catatRealisasi_(payload, peran) {
  var nominal = toNumber_(payload.Nominal);
  if (nominal < 0) throw new Error('Nominal tidak boleh negatif.');
  var tanggal = String(payload.Tanggal || todayIso_());
  if (!isIsoDate_(tanggal)) throw new Error('Tanggal tidak valid (YYYY-MM-DD).');
  var mode = payload.Mode === 'ganti' ? 'ganti' : 'tambah';
  var catatan = String(payload.Catatan || '').trim();
  var hasil = withLock_(function () {
    var t = readTable_(SHEET.RAB);
    var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
    if (!r) throw new Error('Data RAB tidak ditemukan.');
    var lama = toNumber_(r.Realisasi);
    var baru = mode === 'tambah' ? lama + nominal : nominal;
    if (mode === 'tambah' && !nominal) throw new Error('Isi nominal realisasi.');
    var anggaran = toNumber_(r.Anggaran);
    var ket = String(r.Keterangan || '');
    if (catatan) ket = (ket ? ket + '; ' : '') + tanggal + ': ' + catatan;
    var obj = {
      Realisasi: baru, Tanggal: tanggal, Keterangan: ket, Diubah_Pada: nowStamp_(),
      Status: baru <= 0 ? 'Rencana' : (anggaran && baru < anggaran ? 'Proses' : 'Terealisasi')
    };
    writeRow_(t, r._row, obj);
    Object.keys(obj).forEach(function (k) { r[k] = obj[k]; });
    return { item: rabPublic_(r), sebelumnya: lama };
  });
  logAktivitas_(peran, 'REALISASI_RAB', hasil.item.ID + ' ' + hasil.item.Uraian + ' ' + hasil.sebelumnya + ' -> ' + hasil.item.Realisasi);
  return hasil.item;
}

/** Kategori baku dari judul kelompok RAB Excel ("Biaya Konsumsi" -> "Konsumsi"). */
function kategoriDariJudul_(judul, jenis) {
  var s = String(judul || '').toLowerCase();
  if (jenis === 'Pemasukan Lain') {
    if (s.indexOf('komite') >= 0) return 'Dana Komite';
    if (s.indexOf('sekolah') >= 0) return 'Dana Sekolah';
    if (s.indexOf('donasi') >= 0) return 'Donasi';
    return 'Pemasukan Lain';
  }
  if (s.indexOf('konsumsi') >= 0) return 'Konsumsi';
  if (s.indexOf('souvenir') >= 0) return 'Souvenir';
  if (s.indexOf('dekorasi') >= 0 || s.indexOf('venue') >= 0) return 'Dekorasi, Perlengkapan & Venue';
  if (s.indexOf('buku') >= 0 || s.indexOf('dokumentasi') >= 0 || s.indexOf('administrasi') >= 0) return 'Buku Tahunan, Dokumentasi & Administrasi';
  if (s.indexOf('transport') >= 0) return 'Transportasi';
  if (s.indexOf('tak terduga') >= 0 || s.indexOf('lain') >= 0) return 'Lain-lain / Tak Terduga';
  return String(judul || '').replace(/^biaya\s+/i, '').trim() || 'Lain-lain';
}

/**
 * Membaca tabel RAB yang disalin dari Excel (kolom dipisah TAB):
 * No | Uraian | Volume | Satuan | Harga Satuan | Total | Catatan.
 * - "I. ... PENERIMAAN" -> Pemasukan Lain, "II. ... PENGELUARAN" -> Pengeluaran, "III." -> berhenti.
 * - Baris "A<TAB>Biaya Konsumsi" = kategori; "<TAB>1. Gladi Resik" = subkelompok (masuk ke Keterangan).
 * - Iuran siswa dilewati (target iuran dihitung dari Data_Siswa), juga baris subtotal/total dan baris bernilai 0.
 */
function parseRabTeks_(teks) {
  var jenis = 'Pengeluaran', kategori = '', sub = '';
  var items = [], dilewati = [];
  var lines = String(teks || '').replace(/\r/g, '').split('\n');
  for (var i = 0; i < lines.length; i++) {
    var c = lines[i].split('\t').map(function (x) { return x.trim(); });
    var a = c[0] || '', b = c[1] || '';
    var semua = c.join(' ').trim();
    if (!semua) continue;
    if (/^I\.\s/i.test(a) && /PENERIMAAN/i.test(a)) { jenis = 'Pemasukan Lain'; kategori = ''; sub = ''; continue; }
    if (/^II\.\s/i.test(a) && /PENGELUARAN/i.test(a)) { jenis = 'Pengeluaran'; kategori = ''; sub = ''; continue; }
    if (/^III\.\s/i.test(a)) break;
    if (/^no$/i.test(a) || /total|rekapitulasi/i.test(b) || /total/i.test(a)) continue;
    var adaAngka = [2, 4, 5].some(function (k) { return /\d/.test(c[k] || ''); });
    if (/^[A-Z]$/.test(a) && b && !adaAngka) { kategori = kategoriDariJudul_(b, jenis); sub = ''; continue; }
    if (!a && /^\d+\.\s*\S/.test(b) && !adaAngka) { sub = b.replace(/^\d+\.\s*/, ''); continue; }
    if (!b || !adaAngka) continue;
    var vol = toNumber_(c[2]), harga = toNumber_(c[4]), jumlah = toNumber_(c[5]);
    var anggaran = vol && harga ? vol * harga : jumlah;
    var ket = c[6] || '';
    if (sub && ket.toLowerCase().indexOf(sub.toLowerCase()) === -1) ket = sub + (ket ? ' · ' + ket : '');
    if (jenis === 'Pemasukan Lain' && /iuran/i.test(b)) { dilewati.push({ Uraian: b, Alasan: 'Iuran siswa dihitung otomatis dari Data_Siswa' }); continue; }
    if (!anggaran) { dilewati.push({ Uraian: b, Alasan: 'Nilai Rp0' }); continue; }
    items.push({
      Jenis: jenis, Kategori: kategori || kategoriDariJudul_(b, jenis), Uraian: b, Volume: vol, Satuan: c[3] || '',
      Harga_Satuan: harga, Anggaran: anggaran, Keterangan: ket
    });
  }
  var total = { pengeluaran: 0, pemasukanLain: 0 };
  items.forEach(function (x) { if (x.Jenis === 'Pemasukan Lain') total.pemasukanLain += x.Anggaran; else total.pengeluaran += x.Anggaran; });
  return { items: items, dilewati: dilewati, total: total };
}

function previewImporRab_(payload) {
  var p = parseRabTeks_(payload.Teks);
  var ada = readTable_(SHEET.RAB).rows;
  p.sudahAda = ada.length;
  p.adaRealisasi = ada.filter(function (r) { return toNumber_(r.Realisasi) > 0; }).length;
  return p;
}

/** Impor RAB dari teks Excel. Mode 'ganti' menghapus item lama (ditolak bila sudah ada realisasi). */
function imporRab_(payload, peran) {
  var p = parseRabTeks_(payload.Teks);
  if (!p.items.length) throw new Error('Tidak ada baris RAB yang terbaca. Salin tabel dari Excel lengkap dengan kolom No sampai Catatan.');
  var ganti = payload.Mode === 'ganti';
  var hasil = withLock_(function () {
    var t = readTable_(SHEET.RAB);
    if (ganti && t.rows.length) {
      var real = t.rows.filter(function (r) { return toNumber_(r.Realisasi) > 0; });
      if (real.length) throw new Error(real.length + ' item sudah punya realisasi. Pilih "Tambahkan" atau hapus item itu dulu.');
      var last = t.sheet.getLastRow();
      if (last > 1) t.sheet.deleteRows(2, last - 1);
    }
    var stamp = nowStamp_();
    var rows = p.items.map(function (x, i) {
      var o = {
        ID: uid_('RAB') + '-' + String(i + 1).padStart(2, '0'), Tanggal: '', Jenis: x.Jenis, Kategori: x.Kategori, Uraian: x.Uraian,
        Volume: x.Volume, Satuan: x.Satuan, Harga_Satuan: x.Harga_Satuan, Anggaran: x.Anggaran, Realisasi: 0,
        Penanggung_Jawab: '', Status: 'Rencana', Keterangan: x.Keterangan, Dibuat_Pada: stamp, Diubah_Pada: stamp
      };
      return t.headers.map(function (h) { return Object.prototype.hasOwnProperty.call(o, h) ? o[h] : ''; });
    });
    var start = t.sheet.getLastRow() + 1;
    t.sheet.getRange(start, 1, rows.length, t.headers.length).setValues(rows);
    return { jumlah: rows.length, total: p.total, dilewati: p.dilewati, diganti: ganti };
  });
  logAktivitas_(peran, 'IMPOR_RAB', hasil.jumlah + ' item, pengeluaran ' + hasil.total.pengeluaran + ', pemasukan lain ' + hasil.total.pemasukanLain + (ganti ? ' (ganti)' : ''));
  return hasil;
}

/** Buku kas gabungan: iuran (masuk), pemasukan lain (masuk), pengeluaran (keluar), urut tanggal dengan saldo berjalan. */
function bukuKas_() {
  var items = [];
  listTransaksi_().forEach(function (t) {
    if (t.Status === 'BATAL') return;
    items.push({ Tanggal: t.Tanggal, Ref: t.No_Kuitansi, Uraian: 'Iuran ' + t.Nama_Siswa + ' (' + t.Kelas + ') - ' + t.Metode, Masuk: t.Nominal, Keluar: 0, Sumber: 'Iuran' });
  });
  listRab_().forEach(function (r) {
    if (!r.Realisasi) return;
    var masuk = r.Jenis === 'Pemasukan Lain';
    items.push({ Tanggal: r.Tanggal || '', Ref: r.ID, Uraian: (r.Kategori ? r.Kategori + ': ' : '') + r.Uraian, Masuk: masuk ? r.Realisasi : 0, Keluar: masuk ? 0 : r.Realisasi, Sumber: r.Jenis });
  });
  items.sort(function (a, b) { return a.Tanggal === b.Tanggal ? 0 : (a.Tanggal < b.Tanggal ? -1 : 1); });
  var saldo = 0;
  items.forEach(function (i) { saldo += i.Masuk - i.Keluar; i.Saldo = saldo; });
  return items;
}

// ---------------------------------------------------------------------------
// Ringkasan dashboard
// ---------------------------------------------------------------------------

function ringkasanKeuangan_() {
  var siswa = listSiswa_();
  var perKelas = {};
  KELAS.forEach(function (k) {
    perKelas[k] = { kelas: k, siswa: 0, putra: 0, putri: 0, target: 0, terbayar: 0, sisa: 0, lunas: 0, cicil: 0, belum: 0 };
  });
  var total = { siswa: 0, target: 0, terbayar: 0, sisa: 0, lunas: 0, cicil: 0, belum: 0, bebas: 0 };
  siswa.forEach(function (s) {
    var k = perKelas[s.Kelas] || (perKelas[s.Kelas] = { kelas: s.Kelas, siswa: 0, putra: 0, putri: 0, target: 0, terbayar: 0, sisa: 0, lunas: 0, cicil: 0, belum: 0, bebas: 0 });
    k.siswa++; total.siswa++;
    if (String(s.JK).toUpperCase() === 'L') k.putra++; else k.putri++;
    k.target += s.Tagihan_Wajib; total.target += s.Tagihan_Wajib;
    k.terbayar += s.Total_Terbayar; total.terbayar += s.Total_Terbayar;
    k.sisa += s.Sisa_Tagihan; total.sisa += s.Sisa_Tagihan;
    var key = s.Status_Bayar === STATUS_BAYAR.LUNAS ? 'lunas' : (s.Status_Bayar === STATUS_BAYAR.CICIL ? 'cicil' :
      (s.Status_Bayar === STATUS_BAYAR.BEBAS ? 'bebas' : 'belum'));
    k[key]++; total[key]++;
  });
  var rab = listRab_();
  var kas = { anggaranKeluar: 0, realisasiKeluar: 0, anggaranMasukLain: 0, realisasiMasukLain: 0 };
  var perKategori = {};
  rab.forEach(function (r) {
    if (r.Jenis === 'Pemasukan Lain') {
      kas.anggaranMasukLain += r.Anggaran; kas.realisasiMasukLain += r.Realisasi;
    } else {
      kas.anggaranKeluar += r.Anggaran; kas.realisasiKeluar += r.Realisasi;
      var c = r.Kategori || 'Lain-lain';
      perKategori[c] = perKategori[c] || { kategori: c, anggaran: 0, realisasi: 0 };
      perKategori[c].anggaran += r.Anggaran; perKategori[c].realisasi += r.Realisasi;
    }
  });
  kas.saldo = total.terbayar + kas.realisasiMasukLain - kas.realisasiKeluar;
  var trx = listTransaksi_().filter(function (t) { return t.Status !== 'BATAL'; });
  var tunai = 0, transfer = 0;
  trx.forEach(function (t) { if (t.Metode === 'Transfer') transfer += t.Nominal; else tunai += t.Nominal; });
  return {
    total: total,
    perKelas: KELAS.map(function (k) { return perKelas[k]; }).concat(Object.keys(perKelas).filter(function (k) { return KELAS.indexOf(k) === -1; }).map(function (k) { return perKelas[k]; })),
    kas: kas,
    perKategori: Object.keys(perKategori).map(function (k) { return perKategori[k]; }),
    metode: { tunai: tunai, transfer: transfer },
    transaksiTerakhir: trx.slice(0, 8)
  };
}

// ---------------------------------------------------------------------------
// Format angka & terbilang
// ---------------------------------------------------------------------------

function formatRp_(n) {
  n = Math.round(toNumber_(n));
  var s = String(Math.abs(n)).replace(/\B(?=(\d{3})+(?!\d))/g, '.');
  return (n < 0 ? '-' : '') + s;
}

function terbilang_(n) {
  n = Math.floor(Math.abs(toNumber_(n)));
  var satuan = ['', 'satu', 'dua', 'tiga', 'empat', 'lima', 'enam', 'tujuh', 'delapan', 'sembilan', 'sepuluh', 'sebelas'];
  function t(x) {
    if (x < 12) return satuan[x];
    if (x < 20) return t(x - 10) + ' belas';
    if (x < 100) return t(Math.floor(x / 10)) + ' puluh' + (x % 10 ? ' ' + t(x % 10) : '');
    if (x < 200) return 'seratus' + (x - 100 ? ' ' + t(x - 100) : '');
    if (x < 1000) return t(Math.floor(x / 100)) + ' ratus' + (x % 100 ? ' ' + t(x % 100) : '');
    if (x < 2000) return 'seribu' + (x - 1000 ? ' ' + t(x - 1000) : '');
    if (x < 1e6) return t(Math.floor(x / 1000)) + ' ribu' + (x % 1000 ? ' ' + t(x % 1000) : '');
    if (x < 1e9) return t(Math.floor(x / 1e6)) + ' juta' + (x % 1e6 ? ' ' + t(x % 1e6) : '');
    return t(Math.floor(x / 1e9)) + ' miliar' + (x % 1e9 ? ' ' + t(x % 1e9) : '');
  }
  return n === 0 ? 'nol' : t(n);
}

function titleCase_(s) {
  return String(s || '').toLowerCase().replace(/\b\w/g, function (c) { return c.toUpperCase(); });
}
