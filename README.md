# Aplikasi Administrasi & Keuangan Wisuda Angkatan ke-21

Aplikasi web untuk **Sekretaris & Bendahara** panitia *Tasyakuran & Wisuda Perpisahan Kelas 6 Angkatan ke-21* **SDIT Al-Hidayah Cibinong** (T.P. 2026/2027).
Dibangun dengan **Google Apps Script (Web App)** dan memakai **Google Spreadsheet** sebagai database. Kode dikelola di Git dan dikirim ke Apps Script memakai [`clasp`](https://github.com/google/clasp).

> 🔒 **Data pribadi siswa tidak disimpan di repositori ini.** Nama siswa, nomor HP orang tua, dan data keuangan hanya ada di Google Spreadsheet master. Repositori ini **publik**, jadi jangan pernah meng-commit berkas `.xlsx`, `.csv`, `.clasp.json`, atau `.clasprc.json`.

---

## Fitur

| Menu | Isi |
|---|---|
| **Dashboard** | Rekap target, terkumpul, sisa tagihan & saldo kas; rekap per rombel 6A–6D (Putra/Putri, Lunas/Cicilan/Belum); **hitung mundur batas pelunasan 1 Mei 2027** & H-acara; progres checklist fasilitas; pembayaran terbaru. |
| **Pembayaran** | Cari/saring siswa, catat pembayaran tunai atau cicilan, tombol cepat "Lunasi", **nomor kuitansi otomatis**, **cetak kuitansi** (lembar orang tua + arsip, A4), **kirim WhatsApp** (pengingat tagihan & konfirmasi pembayaran, otomatis berisi rekening & kontak dari Pengaturan), ubah No HP ortu & keringanan tagihan. |
| **Riwayat** | Semua kuitansi, saring per kelas/metode, ubah atau **batalkan** kuitansi (jejak audit tetap tersimpan), cetak laporan penerimaan. |
| **RAB & Kas** | Rencana anggaran per kategori (vol × harga), **impor RAB dari Excel** (salin-tempel tabel), **catat realisasi cepat** (DP/pelunasan), tab **RAB vs Realisasi** (sisa anggaran per kategori, peringatan item melebihi anggaran, progres penerimaan per sumber), pemasukan lain (komite, sekolah, donasi), surplus/defisit, **buku kas** otomatis dengan saldo berjalan; cetak RAB, perbandingan & buku kas. |
| **Agenda Surat** | Buku agenda surat keluar & masuk; **nomor surat keluar otomatis** `001/SDIT-AH/PAN-PERPISAHAN/XI/2026` (urut ulang tiap tahun); link berkas Drive; cetak agenda. |
| **Checklist** | Serah terima undangan ortu (2 lbr), kupon konsumsi, medali & ijazah, souvenir per siswa/kelas; cetak daftar paraf. |
| **Rundown** | Susunan acara 3 sesi (07.00–12.22 WIB, 322 menit) dengan durasi otomatis; cetak rundown. |
| **Pengaturan** | Baca/ubah parameter di sheet `Pengaturan` (tarif, rekening, kontak, batas pelunasan, kode surat, dll.), terapkan tarif baru ke seluruh siswa. |

**Hak akses**

- **Admin** (Sekretaris & Bendahara): semua fitur.
- **Panitia**: hanya melihat, kecuali boleh mencentang checklist fasilitas.

Masuk memakai PIN 6–8 angka (disimpan sebagai hash SHA-256 + salt di Script Properties). 5 kali salah = terkunci 10 menit. Sesi berlaku 8 jam. Setiap perubahan dicatat di sheet `Log_Aktivitas`.

---

## Struktur repositori

```text
├── .gitignore                 # node_modules, .clasprc.json, .clasp.json, data .xlsx/.csv
├── .clasp.json.example        # Template scriptId (rootDir = src)
├── .eslintrc.json             # Aturan lint
├── .github/workflows/ci.yml   # CI: cek sintaks + lint + uji backend
├── package.json               # Skrip npm: push, deploy, lint, test
├── scripts/check-syntax.js    # Cek sintaks .gs & <script> di .html sebelum push
├── test/                      # Uji backend dengan Spreadsheet tiruan (data fiktif)
└── src/
    ├── appsscript.json        # Manifest: Asia/Jakarta, V8, Web App
    ├── Config.gs              # Nama sheet, header kolom, helper Spreadsheet, util
    ├── DatabaseSetup.gs       # Menu Spreadsheet, setup sheet tambahan, PIN
    ├── KeuanganService.gs     # Pembayaran/cicilan, hitung otomatis, kuitansi, WA, RAB & kas
    ├── SekretariatService.gs  # Nomor & agenda surat, checklist fasilitas, rundown, pengaturan
    ├── Main.gs                # doGet(e), login/logout, router api()
    ├── Index.html             # Layout SPA (Tailwind CDN + Lucide)
    ├── Styles.html            # CSS kustom + print stylesheet kuitansi/laporan
    └── Scripts.html           # Logika frontend
```

---

## Struktur database (Google Spreadsheet)

Sheet milik Anda (**tidak ditimpa**; setup hanya menambah kolom/parameter yang belum ada):

- **`Data_Siswa`**: `No | NIPD | NISN | Nama_Siswa | JK | Kelas | Nama_Ayah | Nama_Ibu | No_HP_Ortu | Tagihan_Wajib | Total_Terbayar | Sisa_Tagihan | Status_Bayar | Undangan_Ortu_2pcs | Kupon_Konsumsi | Medali_Ijazah | Souvenir`
  - `Total_Terbayar`, `Sisa_Tagihan`, `Status_Bayar` (`BELUM BAYAR` / `CICILAN` / `LUNAS`) **dihitung otomatis** dari `Transaksi_Pembayaran`. Jangan diketik manual.
  - Kolom fasilitas berisi `SUDAH` / `BELUM`.
- **`Pengaturan`**: `Parameter | Nilai | Keterangan` (Nama_Sekolah, Tarif_Per_Siswa, Batas_Akhir_Pelunasan, Bank_Tujuan, Nomor_Rekening, Nama_Penerima_Rekening, Kontak_Konfirmasi_1/2, Kontak_Humas_Kendala, Metode_Tunai, Kepala_Sekolah, Ketua_Panitia, Sekretaris_Bendahara, …).
  Setup menambahkan bila belum ada: `Kode_Surat`, `Prefix_Kuitansi`, `Kota_Surat`, `Batas_Akhir_Pelunasan_ISO` (2027-05-01), `Tanggal_Acara_ISO` (2027-06-22), `Waktu_Acara`, `Nama_Yayasan`, `Alamat_Sekolah`, `Telp_Sekolah`, `Ketua_Dept_Pendidikan`.

Sheet yang **dibuat otomatis**:

| Sheet | Kolom |
|---|---|
| `Transaksi_Pembayaran` | No_Kuitansi, Tanggal, NIPD, Nama_Siswa, Kelas, Nominal, Metode, Cicilan_Ke, Penerima, Keterangan, Status (AKTIF/BATAL), Dibuat_Pada, Diubah_Pada |
| `RAB_Pengeluaran` | ID, Tanggal, Jenis (Pengeluaran/Pemasukan Lain), Kategori, Uraian, Volume, Satuan, Harga_Satuan, Anggaran, Realisasi, Penanggung_Jawab, Status, Keterangan, Dibuat_Pada, Diubah_Pada |
| `Agenda_Surat` | ID, Jenis (Keluar/Masuk), No_Urut, Nomor_Surat, Tanggal, Perihal, Tujuan_Asal, Sifat, Lampiran, Keterangan, Link_Berkas, Dibuat_Pada |
| `Rundown_Acara` | ID, Sesi, Urutan, Kegiatan, Pengisi, Mulai, Selesai, Durasi_Menit, Catatan (diisi awal 18 agenda, 3 sesi) |
| `Log_Aktivitas` | Waktu, Peran, Aksi, Detail |

Format nomor:

- Kuitansi: `KW-A21-0001/XII/2026` (urut terus sepanjang kegiatan; awalan dari `Prefix_Kuitansi`).
- Surat keluar: `001/SDIT-AH/PAN-PERPISAHAN/XII/2026` (urut ulang tiap tahun; kode dari `Kode_Surat`).

---

## Instalasi pertama kali

### A. Siapkan Spreadsheet

1. Unggah `Master_Data_Siswa_Kelas_6_Angkatan_21_Lengkap.xlsx` ke Google Drive, lalu **buka dengan Google Spreadsheet** dan pilih *File > Simpan sebagai Google Spreadsheet* (jangan memakai berkas .xlsx langsung).
2. Pastikan ada sheet `Data_Siswa` dan `Pengaturan` dengan nama persis seperti di atas.
3. Cek `Pengaturan > Sekretaris_Bendahara` (**Enep Syamsudin, S.Pd.**): nama ini dicetak di kuitansi & pesan WA.

### B. Buat proyek Apps Script yang terikat ke Spreadsheet

1. Di Spreadsheet: **Ekstensi > Apps Script**. Beri nama proyek, mis. *Aplikasi Wisuda A21*.
2. Buka **Setelan proyek (ikon roda gigi)** lalu salin **ID Skrip** (scriptId).

### C0. Cara paling mudah di Windows (klik dua kali)

Butuh [Node.js LTS](https://nodejs.org) dan Apps Script API yang sudah **Aktif** di https://script.google.com/home/usersettings.

| Berkas | Kapan dipakai |
|---|---|
| `1-PASANG-SEKALI.bat` | Sekali saja: memasang clasp, login akun Google, menempel ID Skrip (membuat `.clasp.json`). |
| `2-KIRIM-PERUBAHAN.bat` | Mengirim isi `src/` ke editor Apps Script (untuk dicoba lewat URL `/dev`). |
| `3-KIRIM-DAN-TERBITKAN.bat` | Mengirim lalu menerbitkan versi baru ke **link /exec yang sama** (ID deployment disimpan di `deployment-id.txt`). |

> Push pertama akan mengganti berkas salin-tempel (`Kode.gs` gabungan) dengan 8 berkas dari `src/`. Itu normal.

### C. Kirim kode dengan clasp (dari komputer)

Butuh [Node.js 18+](https://nodejs.org).

```bash
git clone https://github.com/<akun>/<repo>.git
cd <repo>
npm install
npm run login                           # sekali saja, membuka browser untuk izin akun Google
npm run atur-script-id                  # tempel ID Skrip, membuat .clasp.json
npm run push                            # cek sintaks lalu clasp push ke Apps Script
```

> Aktifkan dulu Google Apps Script API di https://script.google.com/home/usersettings bila `clasp push` menolak.

### D. Setup database & PIN

1. Muat ulang Spreadsheet. Muncul menu **🎓 Aplikasi Wisuda**.
2. Klik **1. Setup Database** (izinkan akses saat diminta). Sheet tambahan dibuat; data siswa tidak berubah.
   Bila sebelumnya sudah ada pembayaran yang diketik manual di `Total_Terbayar`, lanjutkan dengan menu **Impor pembayaran manual jadi kuitansi**.
3. Klik **2. Atur PIN Admin** (6–8 angka). Opsional: **3. Atur PIN Panitia**.

### E. Deploy Web App

Melalui editor Apps Script: **Terapkan > Deployment baru > Jenis: Aplikasi web**

- *Jalankan sebagai*: **Saya** (akun pemilik Spreadsheet)
- *Yang memiliki akses*: **Siapa saja** (aplikasi tetap dilindungi PIN)

Salin URL yang berakhiran `/exec` lalu bagikan ke panitia (boleh dipendekkan dengan s.id/bit.ly). Di HP: menu Chrome ⋮ > **Tambahkan ke layar utama**.

Atau lewat terminal: `npm run deploy` (membuat deployment baru dengan URL baru).

---

## Alur kerja Git & clasp sehari-hari

```bash
git checkout main && git pull
git checkout -b fitur/nama-perubahan
# ... ubah kode di src/ ...
npm run verify          # cek sintaks + lint + uji backend
npm run push            # kirim ke Apps Script (versi /dev untuk dicoba)
git add -A && git commit -m "Tambah ..."
git push -u origin fitur/nama-perubahan   # buka Pull Request di GitHub
```

Setelah PR digabung ke `main`, rilis ke URL yang **sama** (agar link panitia tidak berubah):

```bash
npm run deploy          # push + terbitkan ke deployment di deployment-id.txt (ditanya sekali bila belum ada)
```

Atau di editor: **Terapkan > Kelola deployment > ikon pensil > Versi: Versi baru > Terapkan**.

| Skrip npm | Fungsi |
|---|---|
| `npm run push` | Cek sintaks lalu `clasp push` |
| `npm run watch` | Push otomatis setiap berkas berubah |
| `npm run pull` | Ambil kode dari Apps Script (bila ada edit langsung di editor) |
| `npm run atur-script-id` | Membuat `.clasp.json` dari ID Skrip / link editor |
| `npm run deploy` | Push + terbitkan versi baru ke link /exec yang sama |
| `npm run open` | Buka proyek di editor Apps Script |
| `npm run logs` | Lihat log eksekusi |
| `npm run lint` | ESLint untuk `.gs` |
| `npm test` | Uji backend dengan Spreadsheet tiruan (data fiktif) |
| `npm run verify` | Sintaks + lint + uji (juga dijalankan CI di setiap PR) |

---

## Tips & pemecahan masalah

- **Menu 🎓 tidak muncul** → script belum terikat ke Spreadsheet (buat dari *Ekstensi > Apps Script*), atau Spreadsheet masih berupa .xlsx.
- **"PIN belum diatur"** → jalankan menu *Atur PIN Admin*.
- **Tampilan baru tidak muncul** → lupa memilih *Versi baru* saat memperbarui deployment, atau membuka URL `/dev`.
- **Pembayaran yang dulu diketik manual di `Total_Terbayar`** → jalankan menu **🎓 Aplikasi Wisuda > Impor pembayaran manual jadi kuitansi** (atau di aplikasi: Pengaturan > *Impor pembayaran manual*, juga muncul peringatan kuning di Dashboard). Setiap selisih dicatat sebagai 1 kuitansi "Saldo awal" metode Tunai bertanggal hari ini; tanggal/metode bisa diubah di menu Riwayat. Selama belum diimpor, aplikasi menolak pembayaran baru untuk siswa tersebut agar angka lama tidak tertimpa.
- **Angka di Data_Siswa tidak cocok** → menu *Hitung ulang semua tagihan siswa* (menghitung ulang dari `Transaksi_Pembayaran`; ditolak bila masih ada pembayaran manual yang belum diimpor).
- **Keringanan (anak guru 50%, beasiswa)** → buka siswa > *Ubah HP / tagihan* > ubah `Tagihan_Wajib`. Status langsung dihitung ulang.
- **Salah input pembayaran** → Riwayat > ikon ✎ untuk mengubah, atau ⊘ untuk membatalkan dengan alasan (tidak dihapus agar audit tetap rapi).
- **Kuitansi/laporan PDF** → tombol Cetak lalu pilih *Simpan sebagai PDF*, kertas A4.
- **Tombol WhatsApp** membuka `wa.me` dengan pesan terisi; bila No HP ortu kosong, pilih kontak manual.
