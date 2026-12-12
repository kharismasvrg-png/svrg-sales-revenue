// Pengguna, peran (level akses), kunci akun, dan log aktivitas.
// Data akun: Blob privat auth/users.json. Log: auth/log.json.
// Tanpa Blob, hanya akun dari env AUTH_USER / AUTH_PASS_HASH yang bisa masuk (sebagai Admin).
const { env, verifyPassword, hashPassword, clientIp } = require('./auth');
const store = require('./store');

const USERS = 'auth/users.json';
const LOG = 'auth/log.json';

// Bagian dashboard yang bisa dibuka/ditutup per pengguna.
const PERMS = {
  harian: 'Tren Harian (GMV & order harian gabungan)',
  target: 'Target kuartal & kebutuhan per hari',
  marketing: 'Marketing Expense (biaya)',
  export: 'Download data CSV & cetak',
  notes: 'Tulis catatan tim di dashboard',
};
const ADMIN_ONLY = { users: 'Kelola pengguna & akses', log: 'Log aktivitas & keamanan' };

const ROLES = {
  admin: { label: 'Admin', level: 4, desc: 'Semua akses: semua data, download, catatan, kelola pengguna & level akses, log keamanan.', perms: [...Object.keys(PERMS), 'users', 'log'] },
  operator: { label: 'Operator', level: 3, desc: 'Semua halaman data termasuk Marketing Expense, boleh download CSV/cetak dan menulis catatan tim. Tidak bisa kelola pengguna.', perms: ['harian', 'target', 'marketing', 'export', 'notes'] },
  viewer: { label: 'Viewer', level: 2, desc: 'Hanya melihat: Ringkasan, Tren Harian, Target, Online/Offline & channel. Tanpa Marketing Expense, tanpa download.', perms: ['harian', 'target'] },
  custom: { label: 'Kustom', level: 1, desc: 'Hanya bagian yang dicentang Admin. Tanpa centang = hanya GMV per channel.', perms: null },
};
const SCOPES = {
  all: 'Semua unit (Online + Offline)',
  Digital: 'Hanya Online (Digital)',
  Offline: 'Hanya Offline',
};

const MAX_FAILS = 5;          // salah password berturut-turut sebelum akun dikunci
const LOCK_MIN = 15;          // lama kunci (menit)
const LOG_MAX = 500;

function permsOf(user) {
  if (!user) return [];
  const role = ROLES[user.role] ? user.role : 'viewer';
  let p = ROLES[role].perms || (Array.isArray(user.perms) ? user.perms : []).filter((x) => x in PERMS);
  p = [...p];
  // Data harian & ringkasan gabungan memuat angka total semua unit -> ditutup untuk akun satu unit.
  if (scopeOf(user) !== 'all') p = p.filter((x) => x !== 'harian');
  return p;
}
const scopeOf = (user) => (user && user.role !== 'admin' && SCOPES[user.scope] ? user.scope : 'all');

function envAdmin() {
  const u = env('AUTH_USER'), h = env('AUTH_PASS_HASH');
  if (!u || !h) return null;
  return { u: u.toLowerCase(), name: u, role: 'admin', scope: 'all', perms: [], hash: h, pv: 1, active: true, mustChange: true, created: '', updated: '' };
}

let cache = null;
const CACHE_MS = 3000;

async function loadUsers({ fresh = false } = {}) {
  if (!store.ready()) { const a = envAdmin(); return a ? [a] : []; }
  if (!fresh && cache && Date.now() - cache.at < CACHE_MS) return cache.users;
  const data = await store.readJson(USERS);
  let users = data && Array.isArray(data.users) && data.users.length ? data.users : null;
  if (!users) { const a = envAdmin(); users = a ? [a] : []; }
  else {
    // Akun Admin dari env Vercel selalu tersedia (jalur pemulihan). Kalau belum ada di daftar, ditambahkan.
    const a = envAdmin();
    if (a && !users.some((x) => x.u === a.u)) users = [...users, a];
  }
  cache = { at: Date.now(), users };
  return users;
}

async function saveUsers(users) {
  await store.writeJson(USERS, { v: 1, updated: new Date().toISOString(), users });
  cache = { at: Date.now(), users };
}

const findUser = (users, u) => users.find((x) => x.u === String(u || '').trim().toLowerCase());

// ---- log aktivitas ----
async function audit(req, actor, action, detail) {
  if (!store.ready()) { console.log('[audit]', actor, action, detail || ''); return; }
  try {
    const data = (await store.readJson(LOG)) || { entries: [] };
    const entries = Array.isArray(data.entries) ? data.entries : [];
    entries.unshift({ t: new Date().toISOString(), u: actor || '-', a: action, d: detail ? String(detail).slice(0, 200) : '', ip: req ? clientIp(req) : '', ua: req ? String(req.headers['user-agent'] || '').slice(0, 120) : '' });
    await store.writeJson(LOG, { entries: entries.slice(0, LOG_MAX) });
  } catch (e) { console.error('audit', e.message); }
}
async function readLog() { const d = store.ready() ? await store.readJson(LOG) : null; return (d && d.entries) || []; }

// ---- login dengan kunci akun ----
// Hasil: { user } | { locked: menitTersisa } | null
async function authenticate(req, username, password) {
  let users;
  try { users = (await loadUsers({ fresh: true })).map((x) => ({ ...x })); }
  catch (e) { console.error('loadUsers', e.message); const a = envAdmin(); users = a ? [a] : []; }
  const user = findUser(users, username);
  if (!user) { hashPassword(password, 50000); await audit(req, username, 'login-gagal', 'username tidak dikenal'); return null; }

  if (user.lockUntil && Date.parse(user.lockUntil) > Date.now()) {
    await audit(req, user.u, 'login-ditolak', 'akun sedang terkunci');
    return { locked: Math.ceil((Date.parse(user.lockUntil) - Date.now()) / 60000) };
  }
  const ok = verifyPassword(password, user.hash);
  const canSave = store.ready();
  if (!ok || user.active === false) {
    if (!ok) {
      user.fails = (user.fails || 0) + 1;
      if (user.fails >= MAX_FAILS) { user.lockUntil = new Date(Date.now() + LOCK_MIN * 60000).toISOString(); user.fails = 0; }
      if (canSave) { try { await saveUsers(users); } catch (e) { console.error(e.message); } }
    }
    await audit(req, user.u, 'login-gagal', user.active === false ? 'akun nonaktif' : (user.lockUntil && Date.parse(user.lockUntil) > Date.now() ? `salah ${MAX_FAILS}x, akun dikunci ${LOCK_MIN} menit` : 'password salah'));
    if (user.lockUntil && Date.parse(user.lockUntil) > Date.now()) return { locked: LOCK_MIN };
    return null;
  }
  user.fails = 0; user.lockUntil = null; user.lastLogin = new Date().toISOString(); user.lastIp = clientIp(req);
  if (canSave) { try { await saveUsers(users); } catch (e) { console.error(e.message); } }
  await audit(req, user.u, 'login', ROLES[user.role] ? ROLES[user.role].label : user.role);
  return { user };
}

function publicUser(user) {
  const role = ROLES[user.role] ? user.role : 'viewer';
  return { u: user.u, name: user.name || user.u, role, roleLabel: ROLES[role].label, scope: scopeOf(user), scopeLabel: SCOPES[scopeOf(user)], perms: permsOf(user), mustChange: !!user.mustChange && store.ready() };
}

module.exports = { PERMS, ADMIN_ONLY, ROLES, SCOPES, MAX_FAILS, LOCK_MIN, permsOf, scopeOf, loadUsers, saveUsers, findUser, authenticate, publicUser, audit, readLog, hashPassword, verifyPassword, storeReady: store.ready };
