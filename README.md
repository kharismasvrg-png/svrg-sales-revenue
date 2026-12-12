# SVRG Sales Revenue Dashboard

Dashboard GMV SVRG (Online/Digital dan Offline) dari laporan harian tim Finance di grup Telegram **SVRG I Sales Revenue**, sekarang dengan **login & level akses** (Vercel Functions).

## Struktur
| Path | Isi |
|---|---|
| `public/login.html` | Halaman login — satu-satunya halaman publik. |
| `public/assets/` | `app.js` (tampilan dashboard) + `d3.min.js`. Tidak berisi angka. |
| `app/dashboard.html` | Kerangka dashboard, dikirim oleh `api/app.js` hanya untuk sesi yang valid. |
| `data/` | Data dashboard (diupdate harian). **Tidak** bisa dibuka lewat URL; dibaca oleh `api/data.js` dan disaring sesuai akses. |
| `backups/YYYY-MM-DD/` | Salinan `data/` setiap update. Tidak ikut di-deploy ke web. |
| `api/login.js`, `api/logout.js` | Masuk / keluar. |
| `api/data.js` | Data JSON untuk dashboard + download CSV, sudah disaring per pengguna. |
| `api/account.js` | Ganti password, catatan tim, kelola pengguna & level akses, log aktivitas. |
| `lib/` | Hash password, sesi, penyimpanan akun (Vercel Blob privat), aturan akses. |
| `UPDATE.md` | Langkah update harian (tugas terjadwal Claude). |

## Level akses
| Level | Yang bisa dibuka |
|---|---|
| **Admin** (4) | Semua data, download, catatan tim, **Pengguna & Akses**, **Log Aktivitas** |
| **Operator** (3) | Semua halaman data termasuk Marketing Expense, download CSV & cetak, tulis catatan tim |
| **Viewer** (2) | Hanya melihat: Ringkasan, Tren Harian, Target, Online/Offline & channel. Tanpa Marketing Expense, tanpa download |
| **Kustom** (1) | Hanya bagian yang dicentang Admin (Tren Harian / Target / Marketing / Download / Catatan) |

Setiap pengguna non-Admin juga punya **cakupan unit**: Semua, Hanya Online, atau Hanya Offline.
Akun satu unit tidak melihat Ringkasan gabungan dan Tren Harian (angkanya memuat total semua unit).
Semua pembatasan dijalankan di **server**: data yang tidak boleh dilihat tidak pernah dikirim ke browser.

## Pengaman
- Password di-hash PBKDF2-SHA256 (310.000 iterasi). Aturan: min. 10 karakter, huruf + angka, tidak berisi username.
- Akun terkunci 15 menit setelah 5x salah password (Admin bisa buka kunci). Batas percobaan per IP.
- Cookie sesi `__Host-`, HttpOnly, Secure, SameSite=Strict, berlaku 8 jam; keluar otomatis setelah 30 menit tidak aktif.
- Ganti password / ubah level / nonaktifkan / "Paksa logout" → semua sesi orang itu langsung berakhir.
- Pengguna baru & password yang direset wajib diganti saat login pertama.
- Log aktivitas (login, gagal login, download, perubahan akses) — 500 kejadian terakhir.
- Header keamanan: CSP ketat, anti-iframe, HSTS, noindex. Aksi ubah data menolak permintaan dari situs lain.
- Nama pengguna tampil samar di pojok layar (memudahkan menelusuri screenshot yang bocor).

## Pengaturan di Vercel (project `svrg-sales-revenue`)
| Env | Isi |
|---|---|
| `SESSION_SECRET` | String acak ≥ 32 karakter (ganti untuk memaksa semua orang logout) |
| `AUTH_USER` | Username Admin awal |
| `AUTH_PASS_HASH` | Hash password Admin awal (`node scripts/hash-password.js "Password"`) |
| `BLOB_READ_WRITE_TOKEN` | Otomatis dari Blob store **Private** yang terhubung ke project |

Akun dari `AUTH_USER` jadi Admin pertama. Setelah login pertama, data akun tersimpan di Blob (`auth/users.json`).

### Reset darurat (Admin lupa password)
1. `node scripts/hash-password.js "PasswordBaru123"` → tempel ke `AUTH_PASS_HASH`.
2. Hapus `auth/users.json` di Blob store (Vercel → Storage), lalu Redeploy. Akun env kembali jadi Admin (wajib ganti password).

> **Repo ini sebaiknya Private.** Selama repo publik, isi `data/` dan `backups/` tetap bisa dibaca siapa saja di GitHub walaupun web-nya sudah pakai login.

## Format data
| File | Kolom | Isi |
|---|---|---|
| `data/channels.csv` | `month,unit,channel,gmv` | GMV per channel per bulan (`unit` = `Digital` / `Offline`). Bulan berjalan = MTD. |
| `data/daily.csv` | `date,gmv,orders,note` | Omzet & order per hari dari SVRG-Daily Omzet. |
| `data/targets.csv` | `quarter,start,end,unit,target,realisasi` | Target & realisasi kuartal. |
| `data/marketing.csv` | `month,budget,realisasi` | Marketing expense per bulan. |
| `data/meta.json` | `as_of`, `report_date`, `source`, `notes` | `as_of` = tanggal data terakhir. |
