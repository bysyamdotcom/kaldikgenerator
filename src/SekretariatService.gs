/**
 * SekretariatService.gs
 * - Nomor surat otomatis: 001/SDIT-AH/PAN-PERPISAHAN/BulanRomawi/Tahun (urut reset tiap tahun).
 * - Buku agenda surat keluar & masuk.
 * - Checklist fasilitas siswa (undangan, kupon konsumsi, medali & ijazah, souvenir).
 * - Rundown acara.
 * - Baca & ubah Pengaturan.
 */

var JENIS_SURAT = ['Keluar', 'Masuk'];
var NILAI_FASILITAS = { SUDAH: 'SUDAH', BELUM: 'BELUM' };

// ---------------------------------------------------------------------------
// Agenda surat
// ---------------------------------------------------------------------------

function suratPublic_(r) {
  return {
    ID: String(r.ID), Jenis: r.Jenis, No_Urut: toNumber_(r.No_Urut), Nomor_Surat: String(r.Nomor_Surat || ''),
    Tanggal: String(r.Tanggal || ''), Perihal: r.Perihal || '', Tujuan_Asal: r.Tujuan_Asal || '',
    Sifat: r.Sifat || '', Lampiran: r.Lampiran || '', Keterangan: r.Keterangan || '', Link_Berkas: r.Link_Berkas || ''
  };
}

function listSurat_() {
  var rows = readTable_(SHEET.SURAT).rows.map(suratPublic_);
  rows.sort(function (a, b) {
    if (a.Tanggal !== b.Tanggal) return a.Tanggal < b.Tanggal ? 1 : -1;
    return b.No_Urut - a.No_Urut;
  });
  return rows;
}

/** Nomor urut berikutnya untuk surat keluar pada tahun tanggal surat. */
function nextNomorSurat_(rows, tanggalIso, kode) {
  var tahun = tanggalIso.slice(0, 4);
  var max = 0;
  rows.forEach(function (r) {
    if (r.Jenis === 'Keluar' && String(r.Tanggal).slice(0, 4) === tahun) max = Math.max(max, toNumber_(r.No_Urut));
  });
  var urut = max + 1;
  var bulan = parseInt(tanggalIso.slice(5, 7), 10);
  return { urut: urut, nomor: String(urut).padStart(3, '0') + '/' + kode + '/' + romawi_(bulan) + '/' + tahun };
}

/** Pratinjau nomor surat keluar tanpa menyimpan. */
function previewNomorSurat_(payload) {
  var tanggal = String(payload.Tanggal || todayIso_());
  if (!isIsoDate_(tanggal)) throw new Error('Tanggal tidak valid.');
  var st = getSettings_();
  return nextNomorSurat_(readTable_(SHEET.SURAT).rows, tanggal, String(st.Kode_Surat || 'SDIT-AH/PAN-PERPISAHAN'));
}

function simpanSurat_(payload, peran) {
  var jenis = JENIS_SURAT.indexOf(payload.Jenis) >= 0 ? payload.Jenis : 'Keluar';
  var tanggal = String(payload.Tanggal || todayIso_());
  if (!isIsoDate_(tanggal)) throw new Error('Tanggal tidak valid (YYYY-MM-DD).');
  var perihal = String(payload.Perihal || '').trim();
  if (!perihal) throw new Error('Perihal wajib diisi.');
  var link = String(payload.Link_Berkas || '').trim();
  if (link && !/^https:\/\//.test(link)) throw new Error('Link berkas harus diawali https://');
  var base = {
    Jenis: jenis, Tanggal: tanggal, Perihal: perihal, Tujuan_Asal: String(payload.Tujuan_Asal || '').trim(),
    Sifat: String(payload.Sifat || 'Biasa').trim(), Lampiran: String(payload.Lampiran || '-').trim(),
    Keterangan: String(payload.Keterangan || '').trim(), Link_Berkas: link
  };
  var hasil = withLock_(function () {
    var t = readTable_(SHEET.SURAT);
    if (payload.ID) {
      var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
      if (!r) throw new Error('Surat tidak ditemukan.');
      // Nomor surat keluar yang sudah terbit tidak diubah; surat masuk boleh diubah nomornya.
      if (r.Jenis === 'Masuk') base.Nomor_Surat = String(payload.Nomor_Surat || '').trim();
      base.Jenis = r.Jenis;
      writeRow_(t, r._row, base);
      for (var k in base) r[k] = base[k];
      return suratPublic_(r);
    }
    if (jenis === 'Keluar') {
      var st = getSettings_();
      var n = nextNomorSurat_(t.rows, tanggal, String(st.Kode_Surat || 'SDIT-AH/PAN-PERPISAHAN'));
      base.No_Urut = n.urut;
      base.Nomor_Surat = n.nomor;
    } else {
      base.No_Urut = t.rows.filter(function (x) { return x.Jenis === 'Masuk'; }).length + 1;
      base.Nomor_Surat = String(payload.Nomor_Surat || '').trim();
      if (!base.Nomor_Surat) throw new Error('Nomor surat masuk wajib diisi.');
    }
    base.ID = uid_('SRT');
    base.Dibuat_Pada = nowStamp_();
    appendRow_(t, base);
    return suratPublic_(base);
  });
  logAktivitas_(peran, payload.ID ? 'UBAH_SURAT' : 'TAMBAH_SURAT', hasil.Nomor_Surat + ' ' + perihal);
  return hasil;
}

function hapusSurat_(payload, peran) {
  withLock_(function () {
    var t = readTable_(SHEET.SURAT);
    var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
    if (!r) throw new Error('Surat tidak ditemukan.');
    t.sheet.deleteRow(r._row);
    logAktivitas_(peran, 'HAPUS_SURAT', r.Nomor_Surat + ' ' + r.Perihal);
  });
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Checklist fasilitas
// ---------------------------------------------------------------------------

function normFasilitas_(v) {
  return String(v || '').toUpperCase() === NILAI_FASILITAS.SUDAH ? NILAI_FASILITAS.SUDAH : NILAI_FASILITAS.BELUM;
}

/** Ubah status satu fasilitas untuk satu atau banyak siswa. payload: {NIPD: [..] | '..', Fasilitas, Nilai} */
function setFasilitas_(payload, peran) {
  var kolom = String(payload.Fasilitas || '');
  if (FASILITAS.indexOf(kolom) === -1) throw new Error('Fasilitas tidak dikenal.');
  var nilai = normFasilitas_(payload.Nilai);
  var daftar = [].concat(payload.NIPD || []).map(function (x) { return String(x).trim(); });
  if (!daftar.length) throw new Error('Pilih minimal satu siswa.');
  var n = withLock_(function () {
    var t = readTable_(SHEET.SISWA);
    var col = t.map[kolom];
    if (col === undefined) throw new Error('Kolom ' + kolom + ' tidak ada di Data_Siswa.');
    var count = 0;
    t.rows.forEach(function (s) {
      if (daftar.indexOf(String(s.NIPD).trim()) >= 0) {
        t.sheet.getRange(s._row, col + 1).setValue(nilai);
        count++;
      }
    });
    return count;
  });
  logAktivitas_(peran, 'CHECKLIST', kolom + '=' + nilai + ' untuk ' + n + ' siswa');
  return { diubah: n, Fasilitas: kolom, Nilai: nilai };
}

function rekapFasilitas_(siswa) {
  var hasil = {};
  FASILITAS.forEach(function (f) {
    hasil[f] = { total: 0, sudah: 0, perKelas: {} };
    KELAS.forEach(function (k) { hasil[f].perKelas[k] = { total: 0, sudah: 0 }; });
  });
  siswa.forEach(function (s) {
    FASILITAS.forEach(function (f) {
      var h = hasil[f];
      var pk = h.perKelas[s.Kelas] || (h.perKelas[s.Kelas] = { total: 0, sudah: 0 });
      h.total++; pk.total++;
      if (normFasilitas_(s[f]) === NILAI_FASILITAS.SUDAH) { h.sudah++; pk.sudah++; }
    });
  });
  return hasil;
}

// ---------------------------------------------------------------------------
// Rundown acara
// ---------------------------------------------------------------------------

function rundownPublic_(r) {
  return {
    ID: String(r.ID), Sesi: String(r.Sesi || ''), Urutan: toNumber_(r.Urutan), Kegiatan: r.Kegiatan || '',
    Pengisi: r.Pengisi || '', Mulai: jam_(r.Mulai), Selesai: jam_(r.Selesai),
    Durasi_Menit: toNumber_(r.Durasi_Menit), Catatan: r.Catatan || ''
  };
}

/** Normalisasi jam: menerima "7:00", "07.00", atau nilai Date dari Sheets. */
function jam_(v) {
  if (v instanceof Date) return Utilities.formatDate(v, tz_(), 'HH:mm');
  var s = String(v || '').trim().replace('.', ':');
  var m = s.match(/^(\d{1,2}):(\d{2})/);
  return m ? m[1].padStart(2, '0') + ':' + m[2] : s;
}

var URUT_SESI = { 'I': 1, 'II': 2, 'III': 3, 'IV': 4, 'V': 5 };

function listRundown_() {
  var rows = readTable_(SHEET.RUNDOWN).rows.map(rundownPublic_);
  rows.sort(function (a, b) {
    var sa = URUT_SESI[a.Sesi] || 99, sb = URUT_SESI[b.Sesi] || 99;
    if (sa !== sb) return sa - sb;
    if (a.Mulai !== b.Mulai) return a.Mulai < b.Mulai ? -1 : 1;
    return a.Urutan - b.Urutan;
  });
  return rows;
}

function simpanRundown_(payload, peran) {
  var kegiatan = String(payload.Kegiatan || '').trim();
  if (!kegiatan) throw new Error('Nama kegiatan wajib diisi.');
  var mulai = jam_(payload.Mulai), selesai = jam_(payload.Selesai);
  if (!/^\d{2}:\d{2}$/.test(mulai) || !/^\d{2}:\d{2}$/.test(selesai)) throw new Error('Format jam HH:MM.');
  var obj = {
    Sesi: String(payload.Sesi || 'I').trim(), Urutan: toNumber_(payload.Urutan), Kegiatan: kegiatan,
    Pengisi: String(payload.Pengisi || '').trim(), Mulai: mulai, Selesai: selesai,
    Durasi_Menit: durasiMenit_(mulai, selesai), Catatan: String(payload.Catatan || '').trim()
  };
  var hasil = withLock_(function () {
    var t = readTable_(SHEET.RUNDOWN);
    if (payload.ID) {
      var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
      if (!r) throw new Error('Agenda tidak ditemukan.');
      writeRow_(t, r._row, obj);
      obj.ID = r.ID;
    } else {
      obj.ID = uid_('RD');
      appendRow_(t, obj);
    }
    return rundownPublic_(obj);
  });
  logAktivitas_(peran, payload.ID ? 'UBAH_RUNDOWN' : 'TAMBAH_RUNDOWN', kegiatan);
  return hasil;
}

function hapusRundown_(payload, peran) {
  withLock_(function () {
    var t = readTable_(SHEET.RUNDOWN);
    var r = t.rows.filter(function (x) { return String(x.ID) === String(payload.ID); })[0];
    if (!r) throw new Error('Agenda tidak ditemukan.');
    t.sheet.deleteRow(r._row);
  });
  logAktivitas_(peran, 'HAPUS_RUNDOWN', payload.ID);
  return { ok: true };
}

// ---------------------------------------------------------------------------
// Pengaturan
// ---------------------------------------------------------------------------

/** Parameter yang tidak boleh diubah lewat aplikasi (dihitung otomatis). */
var PENGATURAN_TERKUNCI = ['Total_Siswa', 'Target_Pemasukan_Total'];

function listPengaturan_() {
  return readTable_(SHEET.PENGATURAN).rows
    .filter(function (r) { return String(r.Parameter || '').trim(); })
    .map(function (r) {
      return {
        Parameter: String(r.Parameter).trim(), Nilai: r.Nilai === null ? '' : r.Nilai,
        Keterangan: r.Keterangan || '', Terkunci: PENGATURAN_TERKUNCI.indexOf(String(r.Parameter).trim()) >= 0
      };
    });
}

/** payload: {items: [{Parameter, Nilai}]} */
function simpanPengaturan_(payload, peran) {
  var items = payload.items || [];
  var diubah = withLock_(function () {
    var t = readTable_(SHEET.PENGATURAN);
    var n = [];
    items.forEach(function (it) {
      var key = String(it.Parameter || '').trim();
      if (!key || PENGATURAN_TERKUNCI.indexOf(key) >= 0) return;
      if (!/^[A-Za-z0-9_]+$/.test(key)) throw new Error('Nama parameter hanya huruf, angka, dan garis bawah: ' + key);
      var val = it.Nilai;
      if (key === 'Tarif_Per_Siswa') val = toNumber_(val);
      if (/_ISO$/.test(key) && val && !isIsoDate_(val)) throw new Error(key + ' harus berformat YYYY-MM-DD.');
      var r = t.rows.filter(function (x) { return String(x.Parameter).trim() === key; })[0];
      if (r) {
        if (String(r.Nilai) !== String(val)) { writeRow_(t, r._row, { Nilai: val }); n.push(key); }
      } else {
        appendRow_(t, { Parameter: key, Nilai: val, Keterangan: String(it.Keterangan || 'Ditambahkan dari aplikasi') });
        n.push(key);
      }
    });
    sinkronTarget_(t);
    return n;
  });
  clearCache_();
  logAktivitas_(peran, 'UBAH_PENGATURAN', diubah.join(', '));
  return { diubah: diubah };
}

/** Total_Siswa & Target_Pemasukan_Total mengikuti Data_Siswa (jumlah Tagihan_Wajib). */
function sinkronTarget_(pengaturanTable) {
  var siswa = listSiswa_();
  var target = siswa.reduce(function (a, s) { return a + s.Tagihan_Wajib; }, 0);
  var t = pengaturanTable || readTable_(SHEET.PENGATURAN);
  t.rows.forEach(function (r) {
    var k = String(r.Parameter).trim();
    if (k === 'Total_Siswa') writeRow_(t, r._row, { Nilai: siswa.length });
    if (k === 'Target_Pemasukan_Total') writeRow_(t, r._row, { Nilai: target });
  });
}

/**
 * Terapkan Tarif_Per_Siswa ke seluruh siswa yang tagihannya masih sama dengan tarif lama
 * (siswa dengan keringanan khusus tidak diubah). Lalu hitung ulang status.
 */
function terapkanTarif_(payload, peran) {
  var lama = toNumber_(payload.TarifLama);
  var baru = toNumber_(payload.TarifBaru);
  if (baru <= 0) throw new Error('Tarif baru tidak valid.');
  if (cekPembayaranManual_().length) throw new Error('Masih ada pembayaran manual tanpa kuitansi. Jalankan dulu "Impor pembayaran manual".');
  var n = withLock_(function () {
    var t = readTable_(SHEET.SISWA);
    var c = 0;
    t.rows.forEach(function (s) {
      if (String(s.NIPD).trim() && toNumber_(s.Tagihan_Wajib) === lama) {
        writeRow_(t, s._row, { Tagihan_Wajib: baru });
        c++;
      }
    });
    return c;
  });
  hitungUlangSemua_();
  withLock_(function () { sinkronTarget_(); });
  clearCache_();
  logAktivitas_(peran, 'TERAPKAN_TARIF', lama + ' -> ' + baru + ' (' + n + ' siswa)');
  return { diubah: n };
}
