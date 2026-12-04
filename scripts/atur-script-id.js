#!/usr/bin/env node
/**
 * Membuat .clasp.json dari ID Skrip Apps Script.
 * Menerima ID saja, atau link editor https://script.google.com/home/projects/<ID>/edit
 */
'use strict';
const fs = require('fs');
const path = require('path');
const readline = require('readline');

const ROOT = path.join(__dirname, '..');
const FILE = path.join(ROOT, '.clasp.json');

function ambilId(teks) {
  const s = String(teks || '').trim();
  const m = s.match(/projects\/([A-Za-z0-9_-]{20,})/) || s.match(/^([A-Za-z0-9_-]{20,})$/);
  return m ? m[1] : null;
}

function simpan(id) {
  fs.writeFileSync(FILE, JSON.stringify({ scriptId: id, rootDir: 'src' }, null, 2) + '\n');
  console.log('\n✓ Tersimpan di .clasp.json (scriptId: ' + id + ')\n');
}

const dariArg = ambilId(process.argv[2]);
if (dariArg) {
  simpan(dariArg);
} else {
  if (fs.existsSync(FILE)) {
    try {
      const lama = JSON.parse(fs.readFileSync(FILE, 'utf8')).scriptId;
      if (lama) console.log('ID Skrip saat ini: ' + lama + '  (tekan Enter saja untuk tetap memakainya)');
    } catch (e) { /* abaikan */ }
  }
  console.log('\nBuka editor Apps Script > ikon roda gigi "Setelan Proyek" > salin "ID Skrip".');
  console.log('Boleh juga tempel link editor Apps Script dari address bar browser.\n');
  const rl = readline.createInterface({ input: process.stdin, output: process.stdout });
  rl.question('Tempel ID Skrip di sini lalu tekan Enter: ', (jawab) => {
    rl.close();
    if (!String(jawab).trim() && fs.existsSync(FILE)) { console.log('\n✓ Tetap memakai ID lama.\n'); return; }
    const id = ambilId(jawab);
    if (!id) {
      console.error('\n✗ Itu bukan ID Skrip yang valid. Coba lagi; ID berisi huruf & angka panjang (sekitar 57 karakter).\n');
      process.exit(1);
    }
    simpan(id);
  });
}
