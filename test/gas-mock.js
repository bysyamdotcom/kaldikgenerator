'use strict';
/**
 * Tiruan minimal layanan Google Apps Script untuk uji backend di Node.
 * Spreadsheet disimpan di memori sebagai array 2D per sheet.
 */
const crypto = require('crypto');

function pad(n, l = 2) { return String(n).padStart(l, '0'); }

function makeSheet(name, rows) {
  const data = rows ? rows.map((r) => r.slice()) : [];
  const sheet = {
    _name: name,
    _data: data,
    getName: () => name,
    getLastRow: () => {
      for (let r = data.length - 1; r >= 0; r--) {
        if (data[r].some((v) => v !== '' && v !== null && v !== undefined)) return r + 1;
      }
      return 0;
    },
    getLastColumn: () => data.reduce((m, r) => {
      let last = 0;
      r.forEach((v, i) => { if (v !== '' && v !== null && v !== undefined) last = i + 1; });
      return Math.max(m, last);
    }, 0),
    getMaxRows: () => Math.max(data.length, 1000),
    setFrozenRows: () => sheet,
    appendRow: (row) => { data.splice(sheet.getLastRow(), 0, row.slice()); return sheet; },
    deleteRow: (r) => { data.splice(r - 1, 1); return sheet; },
    deleteRows: (r, n) => { data.splice(r - 1, n); return sheet; },
    getRange: (row, col, nr = 1, nc = 1) => {
      const ensure = () => {
        while (data.length < row - 1 + nr) data.push([]);
        for (let r = row - 1; r < row - 1 + nr; r++) {
          while (data[r].length < col - 1 + nc) data[r].push('');
        }
      };
      const range = {
        getValues: () => {
          const out = [];
          for (let r = 0; r < nr; r++) {
            const line = [];
            for (let c = 0; c < nc; c++) {
              const v = data[row - 1 + r] ? data[row - 1 + r][col - 1 + c] : '';
              line.push(v === undefined || v === null ? '' : v);
            }
            out.push(line);
          }
          return out;
        },
        setValues: (vals) => {
          ensure();
          vals.forEach((line, r) => line.forEach((v, c) => { data[row - 1 + r][col - 1 + c] = v; }));
          return range;
        },
        setValue: (v) => { ensure(); data[row - 1][col - 1] = v; return range; },
        setNumberFormat: () => range,
        setFontWeight: () => range,
        setBackground: () => range,
        setFontColor: () => range
      };
      return range;
    }
  };
  return sheet;
}

function createEnv(initialSheets) {
  const sheets = {};
  Object.keys(initialSheets).forEach((n) => { sheets[n] = makeSheet(n, initialSheets[n]); });
  const ss = {
    getSheetByName: (n) => sheets[n] || null,
    insertSheet: (n) => { sheets[n] = makeSheet(n, []); return sheets[n]; }
  };
  const cacheStore = new Map();
  const props = new Map();

  function formatDate(d, tz, fmt) {
    // Asumsikan proses Node berjalan dengan TZ=Asia/Jakarta (diset oleh run-tests.js).
    const map = {
      yyyy: d.getFullYear(), yy: pad(d.getFullYear() % 100), MM: pad(d.getMonth() + 1), dd: pad(d.getDate()),
      HH: pad(d.getHours()), mm: pad(d.getMinutes()), ss: pad(d.getSeconds())
    };
    return fmt.replace(/yyyy|yy|MM|dd|HH|mm|ss/g, (k) => map[k]);
  }

  const env = {
    console,
    SpreadsheetApp: {
      getActiveSpreadsheet: () => ss,
      openById: () => ss,
      flush: () => {},
      getUi: () => { throw new Error('Tidak ada UI'); }
    },
    CacheService: {
      getScriptCache: () => ({
        get: (k) => (cacheStore.has(k) ? cacheStore.get(k) : null),
        put: (k, v) => { cacheStore.set(k, String(v)); },
        remove: (k) => { cacheStore.delete(k); },
        removeAll: (ks) => ks.forEach((k) => cacheStore.delete(k))
      })
    },
    PropertiesService: {
      getScriptProperties: () => ({
        getProperty: (k) => (props.has(k) ? props.get(k) : null),
        setProperty: (k, v) => { props.set(k, String(v)); }
      })
    },
    LockService: { getScriptLock: () => ({ waitLock: () => {}, releaseLock: () => {} }) },
    Session: { getScriptTimeZone: () => 'Asia/Jakarta' },
    Utilities: {
      formatDate,
      getUuid: () => crypto.randomUUID(),
      DigestAlgorithm: { SHA_256: 'sha256' },
      Charset: { UTF_8: 'utf8' },
      computeDigest: (alg, text) => Array.from(crypto.createHash('sha256').update(text, 'utf8').digest()).map((b) => (b > 127 ? b - 256 : b))
    },
    HtmlService: {}
  };
  return { env, sheets, cacheStore, props };
}

module.exports = { createEnv };
