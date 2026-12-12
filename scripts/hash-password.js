// Buat hash untuk password baru:  node scripts/hash-password.js "PasswordBaru123"
// Lalu tempel hasilnya ke Environment Variable AUTH_PASS_HASH di Vercel dan redeploy.
const { hashPassword } = require('../lib/auth');
const pw = process.argv[2];
if (!pw) { console.error('Pakai: node scripts/hash-password.js "password"'); process.exit(1); }
console.log(hashPassword(pw));
