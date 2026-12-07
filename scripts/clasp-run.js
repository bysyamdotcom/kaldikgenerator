'use strict';
/**
 * Menjalankan clasp lokal (node_modules) tanpa bergantung pada PATH/shell,
 * agar sama di Windows, macOS, dan Linux.
 */
const { spawnSync } = require('child_process');
const path = require('path');
const fs = require('fs');

function claspBin() {
  // Paket clasp membatasi "exports", jadi cari langsung di node_modules.
  const pkgPath = path.join(__dirname, '..', 'node_modules', '@google', 'clasp', 'package.json');
  if (!fs.existsSync(pkgPath)) {
    console.error('\n✗ clasp belum terpasang. Jalankan dulu "1-PASANG-SEKALI.bat" (atau: npm install).\n');
    process.exit(1);
  }
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : pkg.bin.clasp;
  return path.join(path.dirname(pkgPath), bin);
}

/** capture=true: kembalikan {status, out}; false: tampilkan langsung ke layar. */
function clasp(args, capture) {
  const r = spawnSync(process.execPath, [claspBin(), ...args], {
    cwd: path.join(__dirname, '..'),
    encoding: 'utf8',
    stdio: capture ? ['inherit', 'pipe', 'pipe'] : 'inherit'
  });
  if (r.error) throw r.error;
  return { status: r.status, out: (r.stdout || '') + (r.stderr || '') };
}

module.exports = { clasp };

if (require.main === module) {
  const r = clasp(process.argv.slice(2), false);
  process.exit(r.status || 0);
}
