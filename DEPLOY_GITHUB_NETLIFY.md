# DEPLOY ONLINE — VS CODE → GITHUB → NETLIFY + SUPABASE

Arsitektur:

```text
VS Code → GitHub → Netlify (Frontend + Functions) → Supabase (PostgreSQL + Storage)
```

## 1. Install & test

```bash
npm install
npm run build
```

## 2. Push ke GitHub

```bash
git add -A
git commit -m "Update Taman Kereta Jakarta Kota"
git push
```

## 3. Supabase

Jalankan `supabase/schema.sql`, lalu `supabase/seed_gapeka2026.sql`, masing-masing satu kali di Supabase SQL Editor.

## 4. Netlify variables

Tambahkan:

- `SUPABASE_DATABASE_URL` — gunakan Transaction pooler dari menu Connect, port 6543
- `SUPABASE_URL`
- `SUPABASE_SERVICE_ROLE_KEY`
- `ADMIN_KEY`

## 5. Deploy

Netlify mengambil source dari GitHub. `netlify.toml` sudah mengatur:

- build command `npm run build`
- publish `public`
- functions `netlify/functions`

## 6. Health check

Buka `/api/health`. Jika sukses harus menunjukkan provider `Supabase PostgreSQL` dan jumlah KA master GAPEKA 2026.
