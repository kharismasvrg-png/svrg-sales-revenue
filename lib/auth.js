// Kriptografi & cookie sesi: hash password PBKDF2, cookie sesi bertanda tangan HMAC-SHA256.
const crypto = require('crypto');

// Prefix __Host- = cookie hanya untuk domain ini, wajib HTTPS, tidak bisa ditimpa subdomain.
const COOKIE = '__Host-svrg_rev';
const SESSION_HOURS = 8;

function env(name) {
  const v = process.env[name];
  return v && v.trim() ? v.trim() : null;
}

function safeEqual(a, b) {
  const ba = Buffer.from(String(a));
  const bb = Buffer.from(String(b));
  if (ba.length !== bb.length) { crypto.timingSafeEqual(ba, ba); return false; }
  return crypto.timingSafeEqual(ba, bb);
}

// Format: pbkdf2$<iterasi>$<saltHex>$<hashHex>
function verifyPassword(password, stored) {
  if (!stored) return false;
  const parts = String(stored).split('$');
  if (parts.length !== 4 || parts[0] !== 'pbkdf2') return false;
  const iterations = parseInt(parts[1], 10);
  const salt = Buffer.from(parts[2], 'hex');
  const expected = Buffer.from(parts[3], 'hex');
  const got = crypto.pbkdf2Sync(String(password), salt, iterations, expected.length, 'sha256');
  return crypto.timingSafeEqual(got, expected);
}

function hashPassword(password, iterations = 310000) {
  const salt = crypto.randomBytes(16);
  const hash = crypto.pbkdf2Sync(String(password), salt, iterations, 32, 'sha256');
  return `pbkdf2$${iterations}$${salt.toString('hex')}$${hash.toString('hex')}`;
}

const sign = (payload, secret) => crypto.createHmac('sha256', secret).update(payload).digest('base64url');

function createSession(user, secret, extra = {}) {
  const exp = Date.now() + SESSION_HOURS * 3600 * 1000;
  const sid = crypto.randomBytes(9).toString('base64url');
  const payload = Buffer.from(JSON.stringify({ u: user, sid, ...extra, exp })).toString('base64url');
  return `${payload}.${sign(payload, secret)}`;
}

function readSession(req, secret) {
  if (!secret) return null;
  const raw = req.headers.cookie || '';
  const match = raw.split(/;\s*/).find((c) => c.startsWith(COOKIE + '='));
  if (!match) return null;
  const token = decodeURIComponent(match.slice(COOKIE.length + 1));
  const [payload, sig] = token.split('.');
  if (!payload || !sig || !safeEqual(sig, sign(payload, secret))) return null;
  try {
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString());
    if (!data.exp || data.exp < Date.now()) return null;
    return data;
  } catch { return null; }
}

const sessionCookie = (token) => `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${SESSION_HOURS * 3600}`;
const clearCookie = () => `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0`;

// Aturan password: min. 10 karakter, ada huruf & angka, tidak sama dengan username.
function passwordProblem(pw, username) {
  pw = String(pw || '');
  if (pw.length < 10) return 'Password minimal 10 karakter.';
  if (pw.length > 128) return 'Password terlalu panjang.';
  if (!/[A-Za-z]/.test(pw) || !/[0-9]/.test(pw)) return 'Password harus berisi huruf dan angka.';
  if (username && pw.toLowerCase().includes(String(username).toLowerCase())) return 'Password tidak boleh berisi username.';
  if (/^(.)\1+$/.test(pw) || /^(1234567890|password|qwerty)/i.test(pw)) return 'Password terlalu mudah ditebak.';
  return null;
}

function clientIp(req) {
  return String(req.headers['x-real-ip'] || (req.headers['x-forwarded-for'] || '').split(',')[0] || '').trim().slice(0, 45);
}

module.exports = { env, safeEqual, verifyPassword, hashPassword, createSession, readSession, sessionCookie, clearCookie, passwordProblem, clientIp, SESSION_HOURS };
