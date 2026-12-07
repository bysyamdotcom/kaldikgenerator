#!/usr/bin/env node
/**
 * Uji backend dengan Spreadsheet tiruan (data siswa FIKTIF, bukan data riil).
 * Jalankan: npm test
 */
'use strict';
process.env.TZ = 'Asia/Jakarta';
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const assert = require('assert');
const { createEnv } = require('./gas-mock');

const SRC = path.join(__dirname, '..', 'src');
const HDR = ['No', 'NIPD', 'NISN', 'Nama_Siswa', 'JK', 'Kelas', 'Nama_Ayah', 'Nama_Ibu', 'No_HP_Ortu', 'Tagihan_Wajib',
  'Total_Terbayar', 'Sisa_Tagihan', 'Status_Bayar', 'Undangan_Ortu_2pcs', 'Kupon_Konsumsi', 'Medali_Ijazah', 'Souvenir'];

function fixture() {
  const siswa = [HDR];
  let no = 1;
  [['6A', 'L'], ['6B', 'L'], ['6C', 'P'], ['6D', 'P']].forEach(([k, jk]) => {
    for (let i = 1; i <= 3; i++) {
      siswa.push([no, String(9000 + no), String(100000 + no), `Siswa Uji ${k}-${i}`, jk, k, `AYAH ${no}`, `IBU ${no}`,
        i === 1 ? '0812-3456-7890' : '', 650000, 0, 650000, 'BELUM BAYAR', 'BELUM', 'BELUM', 'BELUM', 'BELUM']);
      no++;
    }
  });
  const pengaturan = [['Parameter', 'Nilai', 'Keterangan'],
    ['Nama_Sekolah', 'SDIT Uji', ''], ['Nama_Kegiatan', 'Wisuda Uji', ''], ['Tahun_Pelajaran', '2026/2027', ''],
    ['Tarif_Per_Siswa', 650000, ''], ['Total_Siswa', 12, ''], ['Target_Pemasukan_Total', 7800000, ''],
    ['Batas_Akhir_Pelunasan', '1 Mei 2027', ''], ['Bank_Tujuan', 'Bank Uji', ''], ['Nomor_Rekening', '0000000000', ''],
    ['Nama_Penerima_Rekening', 'Penerima Uji', ''], ['Kontak_Konfirmasi_1', '080000000001 (Uji)', ''],
    ['Metode_Tunai', 'Tunai melalui Wali Kelas', ''], ['Sekretaris_Bendahara', 'Bendahara Uji', ''], ['Ketua_Panitia', 'Ketua Uji', '']];
  return { Data_Siswa: siswa, Pengaturan: pengaturan };
}

function boot() {
  const { env, sheets } = createEnv(fixture());
  env.console = { log() {}, error() {}, warn() {} }; // error yang diharapkan tidak perlu dicetak
  const ctx = vm.createContext(env);
  fs.readdirSync(SRC).filter((f) => f.endsWith('.gs')).sort().forEach((f) => {
    vm.runInContext(fs.readFileSync(path.join(SRC, f), 'utf8'), ctx, { filename: f });
  });
  return { ctx, sheets };
}

const tests = [];
function test(name, fn) { tests.push({ name, fn }); }

function adminToken(ctx) {
  ctx.setPin_('ADMIN', '123456');
  return ctx.login('ADMIN', '123456').token;
}
function call(ctx, tok, action, payload) {
  const r = ctx.api(action, payload, tok);
  if (!r.ok) throw new Error(`${action}: ${r.error}`);
  return r.data;
}

test('setupDatabase membuat sheet tambahan tanpa menimpa Data_Siswa', () => {
  const { ctx, sheets } = boot();
  const before = JSON.stringify(sheets.Data_Siswa._data);
  ctx.setupDatabase();
  ['Transaksi_Pembayaran', 'RAB_Pengeluaran', 'Agenda_Surat', 'Rundown_Acara', 'Log_Aktivitas'].forEach((n) => assert.ok(sheets[n], n));
  assert.strictEqual(JSON.stringify(sheets.Data_Siswa._data), before);
  assert.strictEqual(sheets.Rundown_Acara.getLastRow(), 19, '18 agenda + header');
  const keys = sheets.Pengaturan._data.map((r) => r[0]);
  assert.ok(keys.includes('Kode_Surat') && keys.includes('Prefix_Kuitansi'));
  // idempotent
  ctx.setupDatabase();
  assert.strictEqual(sheets.Rundown_Acara.getLastRow(), 19);
  assert.strictEqual(sheets.Pengaturan._data.filter((r) => r[0] === 'Kode_Surat').length, 1);
});

test('login: PIN salah ditolak, 5x salah dikunci, token tidak valid ditolak', () => {
  const { ctx } = boot();
  ctx.setupDatabase();
  ctx.setPin_('ADMIN', '123456');
  assert.throws(() => ctx.login('ADMIN', '000000'), /PIN salah/);
  for (let i = 0; i < 4; i++) { try { ctx.login('ADMIN', '000000'); } catch (e) { /* */ } }
  assert.throws(() => ctx.login('ADMIN', '123456'), /Terlalu banyak/);
  const r = ctx.api('dashboard', {}, 'tok_palsu');
  assert.strictEqual(r.ok, false); assert.strictEqual(r.auth, true);
});

test('pembayaran cicilan: hitung otomatis, kuitansi berurutan, lunas, batal', () => {
  const { ctx, sheets } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  const a = call(ctx, tok, 'tambahPembayaran', { NIPD: '9001', Nominal: 200000, Tanggal: '2026-12-03', Metode: 'Tunai' });
  assert.strictEqual(a.transaksi.No_Kuitansi, 'KW-A21-0001/XII/2026');
  assert.strictEqual(a.siswa.Total_Terbayar, 200000);
  assert.strictEqual(a.siswa.Sisa_Tagihan, 450000);
  assert.strictEqual(a.siswa.Status_Bayar, 'CICILAN');
  const b = call(ctx, tok, 'tambahPembayaran', { NIPD: '9001', Nominal: 450000, Tanggal: '2027-01-10', Metode: 'Transfer' });
  assert.strictEqual(b.transaksi.No_Kuitansi, 'KW-A21-0002/I/2027');
  assert.strictEqual(b.transaksi.Cicilan_Ke, 2);
  assert.strictEqual(b.siswa.Status_Bayar, 'LUNAS');
  assert.strictEqual(b.siswa.Sisa_Tagihan, 0);
  // kelebihan bayar ditolak
  const over = ctx.api('tambahPembayaran', { NIPD: '9001', Nominal: 1000 }, tok);
  assert.strictEqual(over.ok, false);
  // Data_Siswa ikut berubah di sheet
  const row = sheets.Data_Siswa._data[1];
  assert.deepStrictEqual([row[10], row[11], row[12]], [650000, 0, 'LUNAS']);
  // ubah nominal
  const u = call(ctx, tok, 'ubahPembayaran', { No_Kuitansi: b.transaksi.No_Kuitansi, Nominal: 400000, Tanggal: '2027-01-10', Metode: 'Transfer', Keterangan: 'koreksi' });
  assert.strictEqual(u.siswa.Status_Bayar, 'CICILAN');
  assert.strictEqual(u.siswa.Sisa_Tagihan, 50000);
  // batal
  assert.strictEqual(ctx.api('batalPembayaran', { No_Kuitansi: a.transaksi.No_Kuitansi }, tok).ok, false, 'alasan wajib');
  const c = call(ctx, tok, 'batalPembayaran', { No_Kuitansi: a.transaksi.No_Kuitansi, Alasan: 'salah input' });
  assert.strictEqual(c.siswa.Total_Terbayar, 400000);
  // hapus permanen: hanya kuitansi BATAL
  assert.strictEqual(ctx.api('hapusPembayaran', { No_Kuitansi: b.transaksi.No_Kuitansi }, tok).ok, false, 'aktif tidak boleh dihapus');
  const h = call(ctx, tok, 'hapusPembayaran', { No_Kuitansi: a.transaksi.No_Kuitansi });
  assert.strictEqual(h.siswa.Total_Terbayar, 400000);
  assert.strictEqual(call(ctx, tok, 'transaksi', {}).length, 1);
  // nomor berikut tetap melanjutkan urutan (kuitansi batal tidak dipakai ulang)
  const d = call(ctx, tok, 'tambahPembayaran', { NIPD: '9002', Nominal: 650000, Tanggal: '2027-02-01' });
  assert.strictEqual(d.transaksi.No_Kuitansi, 'KW-A21-0003/II/2027');
  const k = call(ctx, tok, 'kuitansi', { No_Kuitansi: d.transaksi.No_Kuitansi });
  assert.strictEqual(k.terbilang, 'enam ratus lima puluh ribu rupiah');
});

test('keringanan tagihan & hitung ulang semua', () => {
  const { ctx, sheets } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  call(ctx, tok, 'tambahPembayaran', { NIPD: '9004', Nominal: 325000, Tanggal: '2026-12-05' });
  const s = call(ctx, tok, 'updateSiswa', { NIPD: '9004', Tagihan_Wajib: 325000, No_HP_Ortu: '081200001111' });
  assert.strictEqual(s.Status_Bayar, 'LUNAS');
  // Tagihan Rp0 tanpa konfirmasi ditolak; dengan konfirmasi jadi BEBAS BIAYA (bukan LUNAS)
  const tolak0 = ctx.api('updateSiswa', { NIPD: '9005', Tagihan_Wajib: 0 }, tok);
  assert.strictEqual(tolak0.ok, false);
  const free = call(ctx, tok, 'updateSiswa', { NIPD: '9005', Tagihan_Wajib: 0, Konfirmasi_Bebas: true });
  assert.strictEqual(free.Status_Bayar, 'BEBAS BIAYA');
  const dash = call(ctx, tok, 'dashboard', {});
  assert.deepStrictEqual([dash.keuangan.total.bebas, dash.keuangan.total.lunas], [1, 1]);
  // kotak tagihan kosong = tidak diubah, bukan Rp0
  const kosong = call(ctx, tok, 'updateSiswa', { NIPD: '9006', Tagihan_Wajib: '', No_HP_Ortu: '081200002222' });
  assert.deepStrictEqual([kosong.Tagihan_Wajib, kosong.Status_Bayar], [650000, 'BELUM BAYAR']);
  // perubahan tagihan tercatat di Log_Aktivitas
  const log = sheets.Log_Aktivitas._data.map((r) => r.join('|'));
  assert.ok(log.some((l) => l.includes('UBAH_SISWA') && l.includes('9005') && l.includes('650000 -> 0')));
  sheets.Data_Siswa._data[1][10] = 999; // rusak manual
  assert.strictEqual(ctx.hitungUlangSemua_(), 12);
  assert.strictEqual(sheets.Data_Siswa._data[1][10], 0);
});

test('impor pembayaran manual: catat ulang jadi kuitansi, pembayaran baru ditolak sebelum impor', () => {
  const { ctx, sheets } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  // pembayaran yang diketik manual di Data_Siswa (tanpa kuitansi)
  sheets.Data_Siswa._data[1][10] = 300000;
  sheets.Data_Siswa._data[2][10] = 650000;
  const dash = call(ctx, tok, 'dashboard', {});
  assert.strictEqual(dash.manualBelumImpor, 2);
  const tolak = ctx.api('tambahPembayaran', { NIPD: '9001', Nominal: 100000 }, tok);
  assert.strictEqual(tolak.ok, false); assert.match(tolak.error, /pembayaran manual/);
  assert.strictEqual(ctx.api('terapkanTarif', { TarifLama: 650000, TarifBaru: 700000 }, tok).ok, false);
  const cek = call(ctx, tok, 'cekManual', {});
  assert.strictEqual(JSON.stringify(cek.map((c) => c.selisih)), '[300000,650000]');
  const r = call(ctx, tok, 'imporManual', {});
  assert.deepStrictEqual([r.jumlah, r.total], [2, 950000]);
  const trx = call(ctx, tok, 'transaksi', {});
  assert.strictEqual(trx.length, 2);
  assert.ok(trx.every((t) => /Saldo awal/.test(t.Keterangan)));
  assert.notStrictEqual(trx[0].No_Kuitansi, trx[1].No_Kuitansi);
  const siswa = call(ctx, tok, 'siswa', {});
  const a = siswa.find((x) => x.NIPD === '9001');
  assert.deepStrictEqual([a.Total_Terbayar, a.Sisa_Tagihan, a.Status_Bayar], [300000, 350000, 'CICILAN']);
  assert.strictEqual(siswa.find((x) => x.NIPD === '9002').Status_Bayar, 'LUNAS');
  // setelah impor, pembayaran lanjutan berjalan normal & impor kedua tidak menggandakan
  const b = call(ctx, tok, 'tambahPembayaran', { NIPD: '9001', Nominal: 350000 });
  assert.strictEqual(b.siswa.Status_Bayar, 'LUNAS');
  assert.strictEqual(call(ctx, tok, 'imporManual', {}).jumlah, 0);
});

test('pesan WhatsApp: nomor dinormalisasi & berisi rekening dari Pengaturan', () => {
  const { ctx } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  const w = call(ctx, tok, 'pesanWa', { NIPD: '9001', jenis: 'tagihan' });
  assert.strictEqual(w.nomor, '6281234567890');
  assert.ok(w.pesan.includes('0000000000') && w.pesan.includes('1 Mei 2027'));
  assert.ok(w.url.startsWith('https://wa.me/6281234567890?text='));
  const t = call(ctx, tok, 'tambahPembayaran', { NIPD: '9001', Nominal: 100000, Tanggal: '2026-12-01' });
  const w2 = call(ctx, tok, 'pesanWa', { NIPD: '9001', jenis: 'kuitansi', No_Kuitansi: t.transaksi.No_Kuitansi });
  assert.ok(w2.pesan.includes(t.transaksi.No_Kuitansi) && w2.pesan.includes('Rp550.000'));
});

test('RAB & buku kas: saldo = iuran + pemasukan lain - pengeluaran', () => {
  const { ctx } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  call(ctx, tok, 'tambahPembayaran', { NIPD: '9001', Nominal: 650000, Tanggal: '2026-12-01' });
  const r1 = call(ctx, tok, 'simpanRab', { Jenis: 'Pengeluaran', Kategori: 'Konsumsi', Uraian: 'Snack box', Volume: 10, Harga_Satuan: 15000, Realisasi: 100000, Tanggal: '2026-12-02' });
  assert.strictEqual(r1.Anggaran, 150000);
  assert.strictEqual(r1.Status, 'Terealisasi');
  call(ctx, tok, 'simpanRab', { Jenis: 'Pemasukan Lain', Kategori: 'Dana Komite', Uraian: 'Subsidi komite', Anggaran: 500000, Realisasi: 200000, Tanggal: '2026-12-03' });
  const kas = call(ctx, tok, 'kas', {});
  assert.strictEqual(kas.length, 3);
  assert.strictEqual(kas[kas.length - 1].Saldo, 650000 - 100000 + 200000);
  const dash = call(ctx, tok, 'dashboard', {});
  assert.strictEqual(dash.keuangan.kas.saldo, 750000);
  assert.strictEqual(dash.keuangan.perKelas.length, 4);
  assert.strictEqual(dash.keuangan.total.target, 12 * 650000);
  const ubah = call(ctx, tok, 'simpanRab', Object.assign({}, r1, { Realisasi: 150000 }));
  assert.strictEqual(ubah.Realisasi, 150000);
  call(ctx, tok, 'hapusRab', { ID: r1.ID });
  assert.strictEqual(call(ctx, tok, 'rab', {}).length, 1);
});

// Contoh tabel RAB hasil salin dari Excel (angka FIKTIF, struktur sama dengan RAB panitia).
const RAB_TEKS = [
  'RENCANA ANGGARAN BIAYA (RAB) UJI\t\t\t\t\t\t',
  'I. ESTIMASI PENERIMAAN DANA\t\t\t\t\t\t',
  'No\tSumber Penerimaan\tVolume\tSatuan\tHarga Satuan (Rp)\tTotal Jumlah (Rp)\tCatatan',
  '1\tPenerimaan iuran wisuda & perpisahan\t10\torg\t\t0\tSiswa bayar penuh',
  '2\tPenerimaan dana dari Komite (subsidi tetap)\t10\torg\t100.000\t1.000.000\tSubsidi',
  '3\tPenerimaan dana dari Sekolah\t0\tpaket\t0\t3.000.000\tPengajuan',
  '4\tDonasi Orang Tua Murid\t0\tpaket\t0\t0\tPotensi',
  '\tTOTAL ESTIMASI PENERIMAAN DANA\t\t\t\t4.000.000\t',
  'II. ESTIMASI PENGELUARAN DANA\t\t\t\t\t\t',
  'No\tUraian Pengeluaran / Kebutuhan\tVolume\tSatuan\tHarga Satuan (Rp)\tTotal Jumlah (Rp)\tCatatan',
  'A\tBiaya Konsumsi\t\t\t\t\t',
  '\t1. Gladi Resik\t\t\t\t\t',
  '1.1\tLunch Box Siswa (Gladi)\t10\torg\t15.000\t150.000\tGladi resik',
  '\t2. Rapat Persiapan\t\t\t\t\t',
  '\tPersiapan\t1\tpaket\t100.000\t100.000\t',
  '\tSubtotal Biaya Konsumsi\t\t\t\t250.000\t',
  'B\tBiaya Souvenir\t\t\t\t\t',
  '1\tSouvenir Siswa\t10\tanak\t80.000\t800.000\tSouvenir wisuda',
  'C\tBiaya Dekorasi, Perlengkapan, & Venue\t\t\t\t\t',
  '1\tSewa Gedung\t1\tpaket\t3.000.000\t3.000.000\tSewa gedung',
  'D\tBiaya Buku Tahunan, Dokumentasi, & Administrasi\t\t\t\t\t',
  '1\tCetak Buku Tahunan\t10\torg\t100.000\t1.000.000\t',
  '2\tJaket Almamater\t0\tpaket\t0\t0\tBudget Sekolah',
  '\tTOTAL ESTIMASI PENGELUARAN DANA\t\t\t\t5.050.000\t',
  'III. RINGKASAN REKAPITULASI ANGGARAN\t\t\t\t\t\t',
  'Total Estimasi Penerimaan Dana\t\t\t\t\t4.000.000\tx'
].join('\n');

test('impor RAB dari Excel & catat realisasi (tambah/ganti)', () => {
  const { ctx } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  const pv = call(ctx, tok, 'previewImporRab', { Teks: RAB_TEKS });
  assert.strictEqual(pv.items.length, 7);
  assert.strictEqual(pv.total.pengeluaran, 5050000);
  assert.strictEqual(pv.total.pemasukanLain, 4000000);
  assert.ok(pv.dilewati.some((d) => /iuran/i.test(d.Uraian)));
  assert.ok(pv.dilewati.some((d) => /Jaket/.test(d.Uraian)));
  const sekolah = pv.items.find((x) => /Sekolah/.test(x.Uraian));
  assert.strictEqual(sekolah.Anggaran, 3000000);
  assert.strictEqual(sekolah.Kategori, 'Dana Sekolah');
  const gladi = pv.items.find((x) => /Gladi/.test(x.Uraian));
  assert.strictEqual(gladi.Kategori, 'Konsumsi');
  assert.strictEqual(pv.items.find((x) => x.Uraian === 'Persiapan').Keterangan, 'Rapat Persiapan');
  assert.strictEqual(pv.items.find((x) => /Buku/.test(x.Uraian)).Kategori, 'Buku Tahunan, Dokumentasi & Administrasi');

  const im = call(ctx, tok, 'imporRab', { Teks: RAB_TEKS });
  assert.strictEqual(im.jumlah, 7);
  let rab = call(ctx, tok, 'rab', {});
  assert.strictEqual(rab.length, 7);
  assert.strictEqual(new Set(rab.map((r) => r.ID)).size, 7);
  // Ganti semua: aman karena belum ada realisasi.
  call(ctx, tok, 'imporRab', { Teks: RAB_TEKS, Mode: 'ganti' });
  rab = call(ctx, tok, 'rab', {});
  assert.strictEqual(rab.length, 7);

  const gedung = rab.find((r) => r.Uraian === 'Sewa Gedung');
  let g = call(ctx, tok, 'catatRealisasi', { ID: gedung.ID, Nominal: 1000000, Tanggal: '2026-12-10', Catatan: 'DP nota 01' });
  assert.strictEqual(g.Realisasi, 1000000);
  assert.strictEqual(g.Status, 'Proses');
  g = call(ctx, tok, 'catatRealisasi', { ID: gedung.ID, Nominal: 2500000, Tanggal: '2027-06-01', Catatan: 'pelunasan' });
  assert.strictEqual(g.Realisasi, 3500000);
  assert.strictEqual(g.Status, 'Terealisasi');
  assert.ok(/DP nota 01/.test(g.Keterangan) && /pelunasan/.test(g.Keterangan));
  g = call(ctx, tok, 'catatRealisasi', { ID: gedung.ID, Nominal: 3000000, Mode: 'ganti', Tanggal: '2027-06-01' });
  assert.strictEqual(g.Realisasi, 3000000);
  assert.throws(() => call(ctx, tok, 'imporRab', { Teks: RAB_TEKS, Mode: 'ganti' }), /realisasi/);
  assert.throws(() => call(ctx, tok, 'imporRab', { Teks: 'halo' }), /Tidak ada baris/);

  const kas = call(ctx, tok, 'kas', {});
  assert.strictEqual(kas[kas.length - 1].Keluar, 3000000);
  ctx.setPin_('PANITIA', '654321');
  const pTok = ctx.login('PANITIA', '654321').token;
  assert.strictEqual(ctx.api('catatRealisasi', { ID: gedung.ID, Nominal: 1 }, pTok).ok, false);
  assert.strictEqual(ctx.api('imporRab', { Teks: RAB_TEKS }, pTok).ok, false);
});

test('nomor surat otomatis: format, romawi, reset per tahun, surat masuk', () => {
  const { ctx } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  const s1 = call(ctx, tok, 'simpanSurat', { Jenis: 'Keluar', Tanggal: '2026-11-30', Perihal: 'Pemberitahuan' });
  assert.strictEqual(s1.Nomor_Surat, '001/SDIT-AH/PAN-PERPISAHAN/XI/2026');
  const s2 = call(ctx, tok, 'simpanSurat', { Jenis: 'Keluar', Tanggal: '2026-12-02', Perihal: 'Undangan rapat' });
  assert.strictEqual(s2.Nomor_Surat, '002/SDIT-AH/PAN-PERPISAHAN/XII/2026');
  const p = call(ctx, tok, 'previewNomorSurat', { Tanggal: '2027-01-05' });
  assert.strictEqual(p.nomor, '001/SDIT-AH/PAN-PERPISAHAN/I/2027');
  const m = call(ctx, tok, 'simpanSurat', { Jenis: 'Masuk', Tanggal: '2026-12-01', Perihal: 'Penawaran gedung', Nomor_Surat: '12/BR/XII/2026' });
  assert.strictEqual(m.Nomor_Surat, '12/BR/XII/2026');
  const s3 = call(ctx, tok, 'simpanSurat', { Jenis: 'Keluar', Tanggal: '2026-12-10', Perihal: 'Edaran' });
  assert.strictEqual(s3.No_Urut, 3, 'surat masuk tidak memengaruhi urutan surat keluar');
  const e = call(ctx, tok, 'simpanSurat', { ID: s1.ID, Tanggal: '2026-11-30', Perihal: 'Pemberitahuan (revisi)', Nomor_Surat: 'xxx' });
  assert.strictEqual(e.Nomor_Surat, s1.Nomor_Surat, 'nomor surat keluar tidak berubah');
  assert.strictEqual(ctx.api('simpanSurat', { Jenis: 'Keluar', Perihal: 'x', Link_Berkas: 'javascript:alert(1)' }, tok).ok, false);
});

test('checklist fasilitas, rundown, pengaturan & hak akses panitia', () => {
  const { ctx, sheets } = boot();
  ctx.setupDatabase();
  const tok = adminToken(ctx);
  const r = call(ctx, tok, 'setFasilitas', { NIPD: ['9001', '9002'], Fasilitas: 'Souvenir', Nilai: 'SUDAH' });
  assert.strictEqual(r.diubah, 2);
  assert.strictEqual(sheets.Data_Siswa._data[1][16], 'SUDAH');
  assert.strictEqual(ctx.api('setFasilitas', { NIPD: ['9001'], Fasilitas: 'Nama_Siswa', Nilai: 'x' }, tok).ok, false);
  const dash = call(ctx, tok, 'dashboard', {});
  assert.strictEqual(dash.fasilitas.Souvenir.sudah, 2);

  const rd = call(ctx, tok, 'rundown', {});
  assert.strictEqual(rd.length, 18);
  assert.strictEqual(rd.reduce((a, x) => a + x.Durasi_Menit, 0), 322, 'total 322 menit');
  const baru = call(ctx, tok, 'simpanRundown', { Sesi: 'III', Kegiatan: 'Uji', Mulai: '12.22', Selesai: '12:30' });
  assert.strictEqual(baru.Durasi_Menit, 8);

  call(ctx, tok, 'simpanPengaturan', { items: [{ Parameter: 'Kode_Surat', Nilai: 'SDIT-AH/PANITIA' }, { Parameter: 'Total_Siswa', Nilai: 1 }] });
  const set = call(ctx, tok, 'pengaturan', {});
  assert.strictEqual(set.find((x) => x.Parameter === 'Kode_Surat').Nilai, 'SDIT-AH/PANITIA');
  assert.strictEqual(set.find((x) => x.Parameter === 'Total_Siswa').Nilai, 12, 'Total_Siswa terkunci & disinkron');
  const s = call(ctx, tok, 'simpanSurat', { Jenis: 'Keluar', Tanggal: '2026-11-30', Perihal: 'x' });
  assert.ok(s.Nomor_Surat.includes('SDIT-AH/PANITIA'), 'cache pengaturan dibersihkan');

  call(ctx, tok, 'updateSiswa', { NIPD: '9003', Tagihan_Wajib: 325000 });
  call(ctx, tok, 'terapkanTarif', { TarifLama: 650000, TarifBaru: 700000 });
  const siswa = call(ctx, tok, 'siswa', {});
  assert.strictEqual(siswa.find((x) => x.NIPD === '9003').Tagihan_Wajib, 325000, 'keringanan tidak tersentuh');
  assert.strictEqual(siswa.find((x) => x.NIPD === '9001').Tagihan_Wajib, 700000);

  ctx.setPin_('PANITIA', '654321');
  const pt = ctx.login('PANITIA', '654321').token;
  assert.strictEqual(ctx.api('dashboard', {}, pt).ok, true);
  assert.strictEqual(ctx.api('setFasilitas', { NIPD: ['9003'], Fasilitas: 'Souvenir', Nilai: 'SUDAH' }, pt).ok, true);
  const tolak = ctx.api('tambahPembayaran', { NIPD: '9003', Nominal: 1000 }, pt);
  assert.strictEqual(tolak.ok, false); assert.match(tolak.error, /khusus Admin/);
});

test('terbilang & format rupiah', () => {
  const { ctx } = boot();
  assert.strictEqual(ctx.terbilang_(69550000), 'enam puluh sembilan juta lima ratus lima puluh ribu');
  assert.strictEqual(ctx.terbilang_(1115000), 'satu juta seratus lima belas ribu');
  assert.strictEqual(ctx.terbilang_(11000), 'sebelas ribu');
  assert.strictEqual(ctx.formatRp_(69550000), '69.550.000');
  assert.strictEqual(ctx.normalisasiHp_('+62 812-1111-2222'), '6281211112222');
});

let failed = 0;
for (const t of tests) {
  try { t.fn(); console.log(`✓ ${t.name}`); } catch (e) { failed++; console.error(`✗ ${t.name}\n  ${e.stack}`); }
}
console.log(`\n${tests.length - failed}/${tests.length} uji lulus.`);
process.exit(failed ? 1 : 0);
