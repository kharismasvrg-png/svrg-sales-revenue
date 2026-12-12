// Akun & aturan akses.
// GET  /api/account          -> profil saya (+ daftar pengguna & aturan untuk Admin)
// GET  /api/account?log=1    -> log aktivitas (Admin)
// POST /api/account {action} -> password | note | save-user | delete-user | unlock | kick
const { env, createSession, sessionCookie, passwordProblem } = require('../lib/auth');
const { getAuth, send, fail, readBody, sameOrigin } = require('../lib/session');
const U = require('../lib/users');
const store = require('../lib/store');

const now = () => new Date().toISOString();
const USERNAME_RE = /^[a-z0-9._-]{3,32}$/;

const userRow = (x) => ({
  u: x.u, name: x.name || x.u, role: U.ROLES[x.role] ? x.role : 'viewer', scope: U.scopeOf(x), perms: U.permsOf(x),
  customPerms: x.role === 'custom' ? (x.perms || []) : [], active: x.active !== false, mustChange: !!x.mustChange,
  locked: !!(x.lockUntil && Date.parse(x.lockUntil) > Date.now()), lastLogin: x.lastLogin || '', created: x.created || '', updated: x.updated || '', pwChanged: x.pwChanged || '',
});
const activeAdmins = (users) => users.filter((x) => x.role === 'admin' && x.active !== false);
const rules = () => ({ roles: U.ROLES, perms: U.PERMS, adminOnly: U.ADMIN_ONLY, scopes: U.SCOPES, maxFails: U.MAX_FAILS, lockMin: U.LOCK_MIN });

module.exports = async (req, res) => {
  const auth = await getAuth(req);
  if (!auth) return fail(res, 401, 'Sesi berakhir, silakan login ulang.');
  const me = auth.user;
  const isAdmin = me.role === 'admin';
  const SECRET = env('SESSION_SECRET');

  if (req.method === 'GET') {
    const url = new URL(req.url, 'http://x');
    if (url.searchParams.get('log')) {
      if (!isAdmin) return fail(res, 403, 'Hanya Admin.');
      return send(res, 200, { ok: true, log: await U.readLog() });
    }
    const out = { ok: true, me: U.publicUser(me), store: store.ready(), ...rules() };
    if (isAdmin) out.users = (await U.loadUsers({ fresh: true })).map(userRow);
    return send(res, 200, out);
  }
  if (req.method !== 'POST') return fail(res, 405, 'Metode tidak didukung');
  if (!(req.headers['content-type'] || '').includes('application/json')) return fail(res, 415, 'Format salah');
  if (!sameOrigin(req)) return fail(res, 403, 'Permintaan ditolak (origin).');
  if (!store.ready()) return fail(res, 503, 'Penyimpanan akun belum aktif (Vercel Blob). Lihat README.');

  const body = await readBody(req);
  let users;
  try { users = (await U.loadUsers({ fresh: true })).map((x) => ({ ...x })); }
  catch (e) { console.error(e); return fail(res, 502, 'Gagal membaca data akun. Coba lagi.'); }
  const persist = () => U.saveUsers(users);
  const log = (a, d) => U.audit(req, me.u, a, d);

  try {
    // ---------- ganti password sendiri ----------
    if (body.action === 'password') {
      const cur = String(body.current || ''), nw = String(body.next || '');
      const u = U.findUser(users, me.u);
      if (!u || !U.verifyPassword(cur, u.hash)) { await log('ganti-password-gagal', 'password lama salah'); return fail(res, 400, 'Password lama salah.'); }
      const p = passwordProblem(nw, u.u); if (p) return fail(res, 400, p);
      if (nw === cur) return fail(res, 400, 'Password baru harus berbeda dari yang lama.');
      u.hash = U.hashPassword(nw); u.pv = (u.pv || 1) + 1; u.mustChange = false; u.pwChanged = now(); u.updated = now();
      await persist(); await log('ganti-password');
      return send(res, 200, { ok: true }, { 'Set-Cookie': sessionCookie(createSession(u.u, SECRET, { pv: u.pv })) });
    }

    if (me.mustChange) return fail(res, 403, 'Ganti password dulu.');

    // ---------- catatan tim ----------
    if (body.action === 'note') {
      if (!U.permsOf(me).includes('notes')) return fail(res, 403, 'Akun Anda tidak bisa menulis catatan.');
      const text = String(body.text || '').trim().slice(0, 600);
      await store.writeJson('dash/note.json', { text, by: me.name || me.u, at: now() });
      await log(text ? 'catatan-diubah' : 'catatan-dihapus', text.slice(0, 80));
      return send(res, 200, { ok: true });
    }

    if (!isAdmin) return fail(res, 403, 'Hanya Admin yang bisa mengelola pengguna.');

    const uname = String(body.u || '').trim().toLowerCase();
    let u = U.findUser(users, uname);

    // ---------- tambah / ubah pengguna ----------
    if (body.action === 'save-user') {
      const isNew = !!body.isNew;
      const role = String(body.role || '');
      if (!U.ROLES[role]) return fail(res, 400, 'Level akses tidak dikenal.');
      const scope = role === 'admin' ? 'all' : (U.SCOPES[body.scope] ? body.scope : 'all');
      const perms = role === 'custom' ? [...new Set((Array.isArray(body.perms) ? body.perms : []).filter((p) => p in U.PERMS))] : [];
      const name = String(body.name || '').trim().replace(/[<>]/g, '').slice(0, 60) || uname;
      const active = body.active !== false;
      const pw = String(body.password || '');
      const forceChange = body.mustChange !== false;

      if (isNew) {
        if (!USERNAME_RE.test(uname)) return fail(res, 400, 'Username 3–32 karakter: huruf kecil, angka, titik, minus, underscore.');
        if (u) return fail(res, 400, 'Username sudah dipakai.');
        const p = passwordProblem(pw, uname); if (p) return fail(res, 400, p);
        u = { u: uname, name, role, scope, perms, active, hash: U.hashPassword(pw), pv: 1, mustChange: forceChange, created: now(), updated: now(), by: me.u, pwChanged: now() };
        users.push(u);
      } else {
        if (!u) return fail(res, 404, 'Pengguna tidak ditemukan.');
        if (u.u === me.u && (role !== 'admin' || !active)) return fail(res, 400, 'Anda tidak bisa menurunkan level atau menonaktifkan akun sendiri.');
        const before = JSON.stringify([u.role, U.scopeOf(u), u.perms || [], u.active !== false]);
        Object.assign(u, { name, role, scope, perms, active, updated: now() });
        const changedAccess = before !== JSON.stringify([u.role, U.scopeOf(u), u.perms || [], u.active !== false]);
        if (pw) {
          const p = passwordProblem(pw, u.u); if (p) return fail(res, 400, p);
          u.hash = U.hashPassword(pw); u.pwChanged = now(); u.mustChange = u.u === me.u ? false : forceChange; u.fails = 0; u.lockUntil = null;
        }
        if (pw || !active || changedAccess) u.pv = (u.pv || 1) + 1; // paksa login ulang
      }
      if (!activeAdmins(users).length) return fail(res, 400, 'Minimal harus ada 1 Admin aktif.');
      await persist();
      await log(isNew ? 'tambah-pengguna' : 'ubah-pengguna', `${u.u} → ${U.ROLES[role].label}, ${U.SCOPES[scope]}${active ? '' : ', nonaktif'}${pw ? ', password direset' : ''}`);
      const headers = u.u === me.u ? { 'Set-Cookie': sessionCookie(createSession(u.u, SECRET, { pv: u.pv || 1 })) } : {};
      return send(res, 200, { ok: true, users: users.map(userRow) }, headers);
    }

    if (!u) return fail(res, 404, 'Pengguna tidak ditemukan.');

    if (body.action === 'delete-user') {
      if (u.u === me.u) return fail(res, 400, 'Anda tidak bisa menghapus akun sendiri.');
      if (u.u === String(env('AUTH_USER') || '').toLowerCase()) return fail(res, 400, 'Akun ini berasal dari pengaturan Vercel (AUTH_USER). Nonaktifkan saja, atau ganti di Vercel.');
      users = users.filter((x) => x.u !== u.u);
      if (!activeAdmins(users).length) return fail(res, 400, 'Minimal harus ada 1 Admin aktif.');
      await persist(); await log('hapus-pengguna', u.u);
      return send(res, 200, { ok: true, users: users.map(userRow) });
    }
    if (body.action === 'unlock') {
      u.fails = 0; u.lockUntil = null; u.updated = now();
      await persist(); await log('buka-kunci', u.u);
      return send(res, 200, { ok: true, users: users.map(userRow) });
    }
    if (body.action === 'kick') {
      if (u.u === me.u) return fail(res, 400, 'Gunakan tombol Keluar untuk akun sendiri.');
      u.pv = (u.pv || 1) + 1; u.updated = now();
      await persist(); await log('paksa-logout', u.u);
      return send(res, 200, { ok: true, users: users.map(userRow) });
    }
    return fail(res, 400, 'Aksi tidak dikenal.');
  } catch (e) {
    console.error('account', e);
    return fail(res, 500, 'Gagal menyimpan. Coba lagi.');
  }
};
