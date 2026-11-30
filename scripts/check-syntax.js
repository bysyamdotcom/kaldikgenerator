#!/usr/bin/env node
/**
 * Cek sintaks seluruh berkas .gs dan blok <script> di berkas .html sebelum clasp push.
 * Tidak butuh dependensi tambahan.
 */
'use strict';
const fs = require('fs');
const path = require('path');
const vm = require('vm');

const SRC = path.join(__dirname, '..', 'src');
let errors = 0;
let checked = 0;

function compile(code, label) {
  try {
    new vm.Script(code, { filename: label });
    checked++;
  } catch (e) {
    errors++;
    console.error(`✗ ${label}: ${e.message}`);
  }
}

for (const file of fs.readdirSync(SRC).sort()) {
  const full = path.join(SRC, file);
  const text = fs.readFileSync(full, 'utf8');
  if (file.endsWith('.gs')) {
    compile(text, file);
  } else if (file.endsWith('.html')) {
    // Hapus scriptlet template Apps Script (<?!= ... ?>, <?= ... ?>) agar JS di dalam <script> bisa dicek.
    const re = /<script(?![^>]*\bsrc=)[^>]*>([\s\S]*?)<\/script>/gi;
    let m;
    let i = 0;
    while ((m = re.exec(text))) {
      const js = m[1].replace(/<\?!?=?[\s\S]*?\?>/g, 'null');
      compile(js, `${file}#script${++i}`);
    }
    const opens = (text.match(/<\?/g) || []).length;
    const closes = (text.match(/\?>/g) || []).length;
    if (opens !== closes) {
      errors++;
      console.error(`✗ ${file}: jumlah "<?" (${opens}) dan "?>" (${closes}) tidak sama`);
    }
  } else if (file.endsWith('.json')) {
    try { JSON.parse(text); checked++; } catch (e) { errors++; console.error(`✗ ${file}: ${e.message}`); }
  }
}

if (errors) {
  console.error(`\n${errors} kesalahan sintaks ditemukan.`);
  process.exit(1);
}
console.log(`✓ Sintaks OK (${checked} berkas/blok dicek).`);
