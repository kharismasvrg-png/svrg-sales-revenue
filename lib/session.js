// Sesi aktif + helper HTTP. Sesi otomatis gugur kalau password diganti, peran/akses diubah,
// akun dinonaktifkan/dihapus, atau Admin menekan "Paksa logout".
const { env, readSession } = require('./auth');
const { loadUsers, findUser } = require('./users');

async function getAuth(req) {
  const s = readSession(req, env('SESSION_SECRET'));
  if (!s) return null;
  let users;
  try { users = await loadUsers(); } catch (e) { console.error('getAuth', e.message); return null; }
  const user = findUser(users, s.u);
  if (!user || user.active === false) return null;
  if ((user.pv || 1) !== (s.pv || 1)) return null;
  return { user, session: s };
}

function send(res, code, data, headers = {}) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
  res.end(JSON.stringify(data));
}
const fail = (res, code, msg) => send(res, code, { ok: false, error: msg });

function readBody(req, limit = 20000) {
  if (req.body && typeof req.body === 'object') return Promise.resolve(req.body);
  return new Promise((resolve) => {
    let data = '';
    req.on('data', (c) => { data += c; if (data.length > limit) req.destroy(); });
    req.on('end', () => {
      try {
        if ((req.headers['content-type'] || '').includes('application/json')) return resolve(JSON.parse(data || '{}'));
        resolve(Object.fromEntries(new URLSearchParams(data)));
      } catch { resolve({}); }
    });
  });
}

// Tolak permintaan dari situs lain (CSRF) untuk aksi yang mengubah data.
function sameOrigin(req) {
  const o = req.headers.origin || req.headers.referer;
  if (!o) return false;
  try { return new URL(o).host === req.headers.host; } catch { return false; }
}

module.exports = { getAuth, send, fail, readBody, sameOrigin };
