# Taman Kereta Jakarta Kota — GAPEKA 2026

Web stamformasi dan operasi rangkaian **KA stabling Depo DAO (Jakarta Kota), DAOP 1 Jakarta**, untuk dilihat semua orang. Admin memasukkan JOP, OMR, WAM, atau PO; sistem menyaring instruksi untuk 26 KA berangkat stabling DAO dan langsung menampilkan perubahannya.

Situs: https://tamankeretadao2026.netlify.app
Versi GAPEKA 2025 tetap berjalan terpisah di repo `taman-kereta-jakarta-kota`.

## Arsitektur

```text
GitHub → Netlify (halaman + Functions) → Netlify Blobs (penyimpanan bawaan)
```

Tidak ada database terpisah, password database, atau connection string. Data tidak "tidur" walau lama tidak dipakai.

| Lokasi | Isi |
|---|---|
| `public/` | Tampilan (Hari ini, 31 hari, Master KA, Dokumen, Realisasi) |
| `netlify/functions/` | API `/api/*` |
| `netlify/lib/master.mjs` | Master KA GAPEKA 2026: 26 KA berangkat (ditampilkan) + KA datang (hanya untuk dikenali) |
| `netlify/lib/parser.mjs` | Pembaca JOP/OMR/WAM/PO + filter DAO |
| `netlify/lib/calendar-engine.mjs` | Perhitungan stamformasi per tanggal |
| `netlify/lib/service.mjs` | Simpan dokumen, terapkan, realisasi |
| `netlify/lib/store.mjs` | Penyimpanan Netlify Blobs |
| `data/` | PDF sumber master GAPEKA 2026 |

## Pengaturan Netlify (Environment variables)

| Nama | Fungsi |
|---|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD` | Login admin (upload/terapkan dokumen, realisasi). Jika `ADMIN_PASSWORD` kosong, `ADMIN_KEY` dipakai sebagai password. |
| `VAPID_PUBLIC_KEY`, `VAPID_PRIVATE_KEY`, `VAPID_SUBJECT` | Notifikasi HP (Web Push). |
| `SESSION_SECRET` | Opsional, rahasia tanda tangan sesi login. |

Setelah mengubah environment variable, lakukan deploy ulang.

## Pemberitahuan & notifikasi

- Setiap kali admin menerapkan dokumen yang mengubah KA stabling DAO, sistem membuat **pemberitahuan** (lonceng + banner "Perubahan baru" untuk semua pengunjung, `/api/updates`).
- Pengunjung yang menekan **Nyalakan notifikasi** menerima **notifikasi di HP** (Web Push), walau web tidak dibuka. Di iPhone, web harus dipasang dulu lewat Safari → Bagikan → Tambahkan ke Layar Utama.
- Setiap pemberitahuan punya tombol **Bagikan ke WhatsApp** berisi ringkasan + link ke tanggalnya.
- Hanya admin (login username + password) yang bisa memasukkan dan menerapkan dokumen serta mencatat realisasi; form tersebut tidak tampil untuk pengunjung.

## Master GAPEKA 2026

- **26 KA berangkat (genap)** yang stabling DAO. Hanya KA ini yang tampil dan terkena JOP/OMR/WAM/PO; instruksi untuk KA datang (ganjil) diabaikan.
- Nomor memakai awalan **R** (R138). `KA 138`, `KA R138`, `PLB 138` dianggap sama.
- **KA fakultatif** (berakhiran **F**) default **tidak jalan**; jalan hanya pada tanggal yang ditetapkan dokumen. KA reguler jalan setiap hari.
- SF GAPEKA berlaku mulai **1 Desember 2026** sampai ada dokumen baru.

## Cara kerja dokumen

- Dikenali: **OMR, JOP, WAM, PO**; butir "manager/manajer operasi daop N" dipisah per DAOP.
- DAOP 1 + salah satu dari 26 KA berangkat → diterapkan setelah admin menekan Terapkan.
- KA lain → diabaikan. DAOP lain → diabaikan (dicatat sebagai instruksi DAOP lain).
- `tanggal …` / `… s.d. …` → perubahan sementara pada tanggal itu saja.
- `mulai tanggal …` tanpa akhir → menjadi SF berlaku seterusnya.
- KA tambahan WAM/JOP dengan stabling DAO → tampil pada tanggalnya; tanpa bukti DAO → perlu konfirmasi admin.

## Develop & test

```bash
npm install
npm run build   # cek sintaks + test parser, engine, penyimpanan
npm run dev     # netlify dev (Blobs lokal otomatis)
```

Cek setelah deploy: `/api/health` → `"storage": "Netlify Blobs"`, `"trains": 26`.
