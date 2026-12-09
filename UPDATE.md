# Prosedur update harian

1. Buka Telegram Web, grup **SVRG I Sales Revenue**. Cari postingan terbaru dari **Finance** (biasanya 4 gambar: SVRG-Daily Omzet, SVRG-GMV Report, GMV SVRG Offline, QUARTAL Q4-GMV).
2. Kalau tanggal laporan terbaru sama dengan `report_date` di `data/meta.json`, berhenti: tidak ada yang perlu di-update.
3. Baca angka dari gambar (buka gambar, zoom). Perbarui:
   - `data/daily.csv`: tambah/ganti baris tanggal yang ada di tabel Daily Omzet (kolom OMZET → `gmv`, TOTAL → `orders`).
   - `data/channels.csv`: ganti baris bulan berjalan dengan angka kolom bulan (MTD) di SVRG-GMV Report. Channel baru ditambahkan dengan nama persis seperti di laporan. Saat bulan baru dimulai, baris bulan sebelumnya diambil dari laporan terakhir bulan itu (laporan tanggal 1 bulan berikutnya).
   - `data/targets.csv`: kolom `realisasi` per unit dari tabel QUARTAL. Saat kuartal baru, tambahkan target kuartal baru.
   - `data/marketing.csv`: baris bulan berjalan dari tabel MARKETING EXPENSES.
   - `data/meta.json`: `as_of` = tanggal kolom di GMV Report (mis. `8-Dec-26` → `2026-12-08`), `report_date` = tanggal posting.
4. Cek: jumlah channel Digital + Offline = TOTAL di GMV Report; jumlah harian bulan berjalan = total Daily Omzet. Kalau tidak cocok, jangan commit; laporkan selisihnya.
5. Salin isi `data/` ke `backups/<report_date>/`.
6. Commit `Update data <report_date>` dan push ke `main`. Vercel men-deploy otomatis.
