// Data dashboard, sudah disaring di server sesuai level akses pengguna.
// GET /api/data               -> JSON untuk dashboard
// GET /api/data?file=<nama>   -> download CSV (hanya yang punya akses "export")
const fs = require('fs');
const path = require('path');
const { getAuth, send, fail } = require('../lib/session');
const { permsOf, scopeOf, audit } = require('../lib/users');
const store = require('../lib/store');

const DIR = path.join(process.cwd(), 'data');

function parseCsv(text) {
  const rows = [];
  let row = [], cur = '', q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') { cur += '"'; i++; }
      else if (c === '"') q = false;
      else cur += c;
    } else if (c === '"') q = true;
    else if (c === ',') { row.push(cur); cur = ''; }
    else if (c === '\n' || c === '\r') {
      if (c === '\r' && text[i + 1] === '\n') i++;
      row.push(cur); cur = '';
      if (row.length > 1 || row[0] !== '') rows.push(row);
      row = [];
    } else cur += c;
  }
  if (cur !== '' || row.length) { row.push(cur); rows.push(row); }
  const [head, ...body] = rows;
  return body.map((r) => Object.fromEntries(head.map((h, i) => [h, r[i] == null ? '' : r[i]])));
}
const toCsv = (rows, cols) => [cols.join(','), ...rows.map((r) => cols.map((c) => {
  const v = String(r[c] == null ? '' : r[c]);
  return /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}).join(','))].join('\n') + '\n';

const read = (f) => parseCsv(fs.readFileSync(path.join(DIR, f), 'utf8'));

function dataFor(user) {
  const perms = permsOf(user), scope = scopeOf(user);
  const meta = JSON.parse(fs.readFileSync(path.join(DIR, 'meta.json'), 'utf8'));
  let channels = read('channels.csv');
  let targets = perms.includes('target') ? read('targets.csv') : [];
  if (scope !== 'all') {
    channels = channels.filter((r) => r.unit === scope);
    targets = targets.filter((r) => r.unit === scope);
  }
  return {
    meta,
    channels,
    targets,
    daily: perms.includes('harian') ? read('daily.csv') : [],
    marketing: perms.includes('marketing') ? read('marketing.csv') : [],
  };
}

const FILES = {
  channels: ['channels', ['month', 'unit', 'channel', 'gmv']],
  daily: ['daily', ['date', 'gmv', 'orders', 'note']],
  targets: ['targets', ['quarter', 'start', 'end', 'unit', 'target', 'realisasi']],
  marketing: ['marketing', ['month', 'budget', 'realisasi']],
};

module.exports = async (req, res) => {
  if (req.method !== 'GET') return fail(res, 405, 'Metode tidak didukung');
  const auth = await getAuth(req);
  if (!auth) return fail(res, 401, 'Sesi berakhir, silakan login ulang.');
  const user = auth.user;
  if (user.mustChange && store.ready()) return fail(res, 403, 'Ganti password dulu sebelum membuka data.');

  let d;
  try { d = dataFor(user); } catch (e) { console.error(e); return fail(res, 500, 'Data gagal dibaca.'); }

  const url = new URL(req.url, 'http://x');
  const file = url.searchParams.get('file');
  if (file) {
    if (!permsOf(user).includes('export')) return fail(res, 403, 'Akun Anda tidak punya akses download.');
    const spec = FILES[file];
    if (!spec || !d[spec[0]].length) return fail(res, 404, 'File tidak tersedia untuk akun Anda.');
    await audit(req, user.u, 'download', file + '.csv');
    res.writeHead(200, {
      'Content-Type': 'text/csv; charset=utf-8',
      'Content-Disposition': `attachment; filename="svrg-${file}-${d.meta.as_of}.csv"`,
      'Cache-Control': 'private, no-store',
    });
    return res.end(toCsv(d[spec[0]], spec[1]));
  }

  let note = null;
  try { note = store.ready() ? await store.readJson('dash/note.json') : null; } catch (e) { console.error(e.message); }
  return send(res, 200, { ok: true, ...d, note: note && note.text ? note : null }, { 'Cache-Control': 'private, no-store' });
};
