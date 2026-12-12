const { env, readSession, clearCookie } = require('../lib/auth');
const { audit } = require('../lib/users');

module.exports = async (req, res) => {
  const s = readSession(req, env('SESSION_SECRET'));
  if (s) await audit(req, s.u, 'logout');
  res.writeHead(303, { Location: '/login?out=1', 'Set-Cookie': clearCookie(), 'Cache-Control': 'no-store' });
  res.end();
};
