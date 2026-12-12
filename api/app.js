// Mengirim halaman dashboard hanya untuk sesi yang valid. File dashboard & data tidak ada di folder publik.
// Info pengguna (peran, akses) disisipkan sebagai JSON (bukan script), aman untuk CSP.
const fs = require('fs');
const path = require('path');
const { getAuth } = require('../lib/session');
const { publicUser, storeReady } = require('../lib/users');

let cached = null;
const CSP = [
  "default-src 'self'",
  "script-src 'self'",
  "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
  "img-src 'self' data: https://svrg.id",
  "connect-src 'self'",
  "font-src 'self' https://fonts.gstatic.com",
  "frame-ancestors 'none'",
  "base-uri 'none'",
  "form-action 'self'",
].join('; ');

module.exports = async (req, res) => {
  const auth = await getAuth(req);
  if (!auth) {
    res.writeHead(302, { Location: '/login', 'Cache-Control': 'no-store' });
    return res.end();
  }
  if (!cached) cached = fs.readFileSync(path.join(process.cwd(), 'app', 'dashboard.html'), 'utf8');
  const me = { ...publicUser(auth.user), store: storeReady(), exp: auth.session.exp };
  const inject = `<script type="application/json" id="me">${JSON.stringify(me).replace(/</g, '\\u003c')}</script>`;
  res.writeHead(200, {
    'Content-Type': 'text/html; charset=utf-8',
    'Cache-Control': 'private, no-store',
    'Content-Security-Policy': CSP,
    'X-Robots-Tag': 'noindex, nofollow',
  });
  res.end(cached.replace('</head>', inject + '</head>'));
};
