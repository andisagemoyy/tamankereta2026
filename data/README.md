# Data master GAPEKA 2026

`Jadwal_KA_Jakarta_Kota_GAPEKA_2026.pdf` adalah sumber master KA stabling DAO GAPEKA 2026 (26 pasangan = 52 nomor KA). Kolom jam diabaikan; yang dipakai nomor KA, nama, relasi, dan stamformasi.

Format kolom yang dipakai:

| No | KA Datang (Ganjil) | KA Berangkat (Genap) | Nama KA | Relasi | Realisasi Stamformasi | Keterangan |
|---|---|---|---|---|---|---|

Isi file ini menjadi `supabase/seed_gapeka2026.sql`: tabel `trains` (52 baris, datang & berangkat terpisah) dan `formation_history` (realisasi awal mulai 1 Des 2026).
