const { env, createSession, sessionCookie, clientIp } = require('../lib/auth');
const { authenticate } = require('../lib/users');
const { readBody, sameOrigin } = require('../lib/session');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Batas percobaan per IP (per instance server, pelengkap kunci akun).
const hits = new Map();
function tooMany(ip) {
  const now = Date.now(), w = 10 * 60000;
  const arr = (hits.get(ip) || []).filter((t) => now - t < w);
  arr.push(now); hits.set(ip, arr);
  if (hits.size > 5000) hits.clear();
  return arr.length > 20;
}

function redirect(res, to, cookie) {
  const headers = { Location: to, 'Cache-Control': 'no-store' };
  if (cookie) headers['Set-Cookie'] = cookie;
  res.writeHead(303, headers);
  res.end();
}

module.exports = async (req, res) => {
  if (req.method !== 'POST') return redirect(res, '/login');
  if (!sameOrigin(req)) return redirect(res, '/login?e=1');

  const SECRET = env('SESSION_SECRET');
  if (!SECRET || SECRET.length < 32) return redirect(res, '/login?e=config');
  if (tooMany(clientIp(req))) { await sleep(1500); return redirect(res, '/login?e=rate'); }

  const body = await readBody(req, 4000);
  const username = String(body.username || '').trim().slice(0, 64);
  const password = String(body.password || '').slice(0, 128);

  const r = username && password ? await authenticate(req, username, password) : null;
  if (r && r.locked) { await sleep(700); return redirect(res, '/login?e=lock&m=' + r.locked); }
  if (!r || !r.user) { await sleep(700); return redirect(res, '/login?e=1'); }

  const u = r.user;
  return redirect(res, '/', sessionCookie(createSession(u.u, SECRET, { pv: u.pv || 1 })));
};
