# SVRG Sales Revenue Dashboard

Dashboard GMV SVRG (Online/Digital dan Offline) dari laporan harian tim Finance di grup Telegram **SVRG I Sales Revenue**.

- `index.html` + `app.js` — halaman dashboard (statis, di-deploy otomatis oleh Vercel setiap ada push ke `main`).
- `data/` — data yang dipakai dashboard. Hanya folder ini yang berubah saat update harian.
- `backups/YYYY-MM-DD/` — salinan isi `data/` setiap kali di-update. Riwayat lengkap juga ada di commit history.
- `UPDATE.md` — langkah update harian (dipakai oleh tugas terjadwal Claude).

## Format data

| File | Kolom | Isi |
|---|---|---|
| `data/channels.csv` | `month,unit,channel,gmv` | GMV per channel per bulan (`month` = `YYYY-MM`, `unit` = `Digital` / `Offline`). Bulan berjalan = angka MTD dari SVRG-GMV Report terbaru. |
| `data/daily.csv` | `date,gmv,orders,note` | Omzet dan jumlah order per hari dari SVRG-Daily Omzet. `note` diisi hanya untuk baris gabungan. |
| `data/targets.csv` | `quarter,start,end,unit,target,realisasi` | Target dan realisasi kuartal dari tabel QUARTAL-GMV. |
| `data/marketing.csv` | `month,budget,realisasi` | Marketing expense per bulan. |
| `data/meta.json` | `as_of`, `report_date`, `source`, `notes` | `as_of` = tanggal data terakhir (biasanya H-1 dari laporan). |

Jumlah hari per bulan, label "(1–8)", proyeksi dan sisa hari target dihitung otomatis dari `as_of`.
