#!/usr/bin/env node
/**
 * Menerbitkan versi baru ke deployment Web App yang SAMA (link /exec tidak berubah).
 * - Memakai ID di deployment-id.txt bila ada.
 * - Bila belum ada: memakai satu-satunya deployment yang ada, atau menanyakan pilihan,
 *   atau membuat deployment baru bila belum pernah diterbitkan.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline');
const { clasp } = require('./clasp-run');

const ROOT = path.join(__dirname, '..');
const ID_FILE = path.join(ROOT, 'deployment-id.txt');

function stamp() {
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}.${p(d.getMinutes())}`;
}

function daftarDeployment() {
  const r = clasp(['deployments'], true);
  if (r.status !== 0) {
    console.error(r.out);
    throw new Error('Gagal membaca daftar deployment. Sudah menjalankan 1-PASANG-SEKALI.bat?');
  }
  return r.out.split(/\r?\n/)
    .map((l) => l.match(/^- (\S+) (@\S+)\s*(?:- (.*))?$/))
    .filter(Boolean)
    .map((m) => ({ id: m[1], versi: m[2], ket: (m[3] || '').trim() }))
    .filter((d) => d.versi !== '@HEAD');
}

function tanya(soal) {
  return new Promise((res) => {
    const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
    rl.question(soal, (j) => { rl.close(); res(String(j).trim()); });
  });
}

function terbit(id) {
  const args = ['deploy', '--description', 'Update ' + stamp()];
  if (id) args.push('--deploymentId', id);
  const r = clasp(args, true);
  process.stdout.write(r.out);
  if (r.status !== 0) {
    if (/access|ANYONE|domain/i.test(r.out)) {
      console.error('\nPetunjuk: akun sekolah mungkin tidak mengizinkan akses "Siapa saja".');
      console.error('Buka src/appsscript.json, ganti "ANYONE_ANONYMOUS" menjadi "ANYONE", simpan, lalu ulangi 2-KIRIM-PERUBAHAN.bat dan 3-TERBITKAN.bat.\n');
    }
    process.exit(1);
  }
  const m = r.out.match(/- (\S+) @\d+/);
  return m ? m[1] : id;
}

(async () => {
  let id = fs.existsSync(ID_FILE) ? fs.readFileSync(ID_FILE, 'utf8').trim() : '';
  if (!id) {
    const list = daftarDeployment();
    if (list.length === 1) {
      id = list[0].id;
    } else if (list.length > 1) {
      console.log('\nAda beberapa deployment. Pilih yang link-nya sudah dibagikan ke panitia:\n');
      list.forEach((d, i) => console.log(`  ${i + 1}. ${d.versi} ${d.ket}  (${d.id.slice(0, 12)}…)`));
      const n = parseInt(await tanya('\nKetik nomornya lalu Enter: '), 10);
      if (!list[n - 1]) { console.error('Nomor tidak valid.'); process.exit(1); }
      id = list[n - 1].id;
    } else {
      console.log('\nBelum ada deployment. Membuat deployment Web App baru...');
    }
  }
  const hasil = terbit(id);
  if (hasil) fs.writeFileSync(ID_FILE, hasil + '\n');
  console.log('\n✓ Selesai. Aplikasi versi terbaru sudah aktif di link yang sama:');
  console.log('  https://script.google.com/macros/s/' + hasil + '/exec\n');
})().catch((e) => { console.error('\n✗ ' + e.message + '\n'); process.exit(1); });
