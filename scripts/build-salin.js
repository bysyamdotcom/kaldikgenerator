#!/usr/bin/env node
/**
 * Membuat versi "salin-tempel" untuk pengguna yang tidak memakai clasp/GitHub:
 *   dist/salin-ke-apps-script/1-Kode.gs.txt         -> tempel ke file skrip "Kode"
 *   dist/salin-ke-apps-script/2-Index.html.txt      -> tempel ke file HTML "Index"
 *   dist/salin-ke-apps-script/3-appsscript.json.txt -> tempel ke appsscript.json
 * Semua .gs digabung jadi satu; Styles & Scripts disisipkan langsung ke Index.
 */
'use strict';
const fs = require('fs');
const path = require('path');

const SRC = path.join(__dirname, '..', 'src');
const OUT = path.join(__dirname, '..', 'dist', 'salin-ke-apps-script');
fs.mkdirSync(OUT, { recursive: true });

const ORDER = ['Config.gs', 'DatabaseSetup.gs', 'KeuanganService.gs', 'SekretariatService.gs', 'Main.gs'];
const gsFiles = fs.readdirSync(SRC).filter((f) => f.endsWith('.gs'));
const missing = gsFiles.filter((f) => !ORDER.includes(f));
if (missing.length) throw new Error('Tambahkan ke ORDER: ' + missing.join(', '));

const pkg = require('../package.json');
const header = [
  '/**',
  ' * APLIKASI ADMINISTRASI & KEUANGAN WISUDA A21 - SDIT AL-HIDAYAH CIBINONG',
  ` * Versi ${pkg.version}. Berkas gabungan untuk disalin ke editor Apps Script (file "Kode").`,
  ' * Jangan diubah manual: dibuat otomatis dari folder src/ oleh scripts/build-salin.js.',
  ' */',
  ''
].join('\n');
const gs = header + ORDER.map((f) => {
  const bar = '// ' + '='.repeat(74);
  return `${bar}\n// ${f}\n${bar}\n\n` + fs.readFileSync(path.join(SRC, f), 'utf8').trim() + '\n';
}).join('\n');
fs.writeFileSync(path.join(OUT, '1-Kode.gs.txt'), gs);

let html = fs.readFileSync(path.join(SRC, 'Index.html'), 'utf8');
html = html.replace(/<\?!=\s*include\('(\w+)'\);?\s*\?>/g, (m, name) => fs.readFileSync(path.join(SRC, name + '.html'), 'utf8').trim());
if (/include\(/.test(html)) throw new Error('Masih ada include() di Index');
fs.writeFileSync(path.join(OUT, '2-Index.html.txt'), html);

fs.copyFileSync(path.join(SRC, 'appsscript.json'), path.join(OUT, '3-appsscript.json.txt'));
console.log('✓ Berkas salin-tempel dibuat di', path.relative(process.cwd(), OUT));
