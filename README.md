# TAMAN KERETA JAKARTA KOTA — GAPEKA 2026

Website operasi rangkaian **DAOP 1 Jakarta** yang hanya mengelola rangkaian **stabling DAO (Depo Kereta Jakarta Kota)**, berdasarkan **GAPEKA 2026**, plus KA tambahan DAO dari WAM/JOP.

Versi GAPEKA 2025 tetap berjalan terpisah di repo `taman-kereta-jakarta-kota`.

## Arsitektur

```text
VS Code → GitHub → Netlify (Frontend + Functions) → Supabase (PostgreSQL + Storage)
```

| Folder | Isi |
|---|---|
| `public/` | Frontend (Hari Operasi, 31 Hari, Master KA, OMR/JOP/WAM, Realisasi) |
| `netlify/functions/` | API `/api/*` |
| `netlify/lib/` | Parser dokumen, calendar engine, koneksi database |
| `supabase/schema.sql` | Struktur database (jalankan sekali di project baru) |
| `supabase/seed_gapeka2026.sql` | Master KA stabling DAO GAPEKA 2026 + realisasi awal |
| `data/` | File sumber master GAPEKA 2026 |

## Master GAPEKA 2026

- **52 nomor KA** stabling DAO (26 pasangan), dari `data/Jadwal_KA_Jakarta_Kota_GAPEKA_2026.pdf`.
- **KA datang dan KA berangkat dicatat terpisah** (satu baris = satu nomor KA, dengan `direction` DATANG/BERANGKAT dan `pair_ka`). JOP yang menyebut KA datang hanya mengubah KA datang itu, bukan pasangannya.
- Nomor KA memakai awalan **R** (R53, R138). Dokumen yang menulis `KA 138`, `KA R138`, atau `PLB 138` dianggap KA yang sama.
- **KA fakultatif** (nomor berakhiran **F**: R71F/R64F, R75F/R76F, R79F/R80F) default **TIDAK JALAN**; hanya jalan pada tanggal yang ditetapkan JOP/WAM/PO.
- KA reguler jalan setiap hari.
- Baseline realisasi berlaku mulai **1 Desember 2026** (`BASELINE/GAPEKA2026`) sampai ada dokumen baru.
- JOP biasanya menyebut banyak KA; hanya 52 KA master yang diterapkan, KA lain otomatis diabaikan.

## Cara kerja dokumen

- DAOP 1 + KA ada di master DAO → aktif setelah approval admin.
- DAOP 1 + KA bukan master DAO → diabaikan (`IGNORED_NON_DAO`).
- DAOP lain → hanya dependency (`EXTERNAL_DEPENDENCY`).
- Dokumen yang dikenali: **OMR, JOP, WAM, PO**. Butir "manager/manajer operasi daop N" dipisah per DAOP.
- WAM/JOP KA tambahan + stabling DAO → KA tambahan aktif setelah approval.
- WAM/JOP KA tambahan tanpa bukti DAO → perlu konfirmasi admin.
- Formasi `mulai ...` tanpa tanggal akhir → realisasi persistent sampai ada perubahan baru.
- Formasi bertanggal tertentu → perubahan sementara, tidak mengganti baseline.

## Setup Supabase (project baru)

1. Supabase → **SQL Editor** → **New query**.
2. Jalankan seluruh `supabase/schema.sql`.
3. Jalankan seluruh `supabase/seed_gapeka2026.sql`.

## Environment variables Netlify

- `SUPABASE_DATABASE_URL` — Connect → **Transaction pooler** (port 6543)
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY` — hanya untuk server, jangan masuk frontend
- `ADMIN_KEY`

## Develop & test

```bash
npm install
npm run build   # syntax check + unit test parser/engine
```

Health check setelah deploy: `/api/health`.

## Perubahan dari versi GAPEKA 2025 (v0.6)

- Master KA dan baseline realisasi diganti data GAPEKA 2026.
- Schema digabung jadi satu file bersih (tanpa migrasi bertahap v0.3–v0.5).
- Default tanggal API memakai WIB (Asia/Jakarta), bukan UTC.
- Kolom `DATE` dibaca sebagai string agar tidak bergeser sehari karena zona waktu.
- Sumber baseline dikenali dari awalan `BASELINE/` (tidak lagi terkunci ke 10 Sep 2026).
- Master 52 KA (datang & berangkat terpisah), KA fakultatif, dokumen PO.
- Parser: `plb`, "manajer", "lepas … dan tambahkan …" dalam satu baris, "tm f", butir sebaris "2. a.".
- Nomor KA berawalan R dicocokkan tanpa membedakan ada/tidaknya R.
- Teks jumlah KA dan stasiun keberangkatan di halaman dihitung dari data, bukan hardcode.
- Sisa folder `netlify/database` (Netlify DB lama) dihapus.
