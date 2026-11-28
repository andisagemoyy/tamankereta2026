-- TAMAN KERETA JAKARTA KOTA · GAPEKA 2026
-- Schema lengkap untuk project Supabase baru (database kosong).
-- Jalankan SEKALI di Supabase → SQL Editor → New query → Run.
-- Data master KA ada di file terpisah: supabase/seed_gapeka2026.sql

-- Master: satu baris = satu nomor KA stabling DAO (KA datang dan KA berangkat terpisah).
CREATE TABLE IF NOT EXISTS public.trains (
  id BIGSERIAL PRIMARY KEY,
  ka_no TEXT NOT NULL UNIQUE,
  direction TEXT NOT NULL CHECK (direction IN ('DATANG', 'BERANGKAT')),
  pair_ka TEXT,
  name TEXT NOT NULL,
  route TEXT,
  station TEXT NOT NULL DEFAULT 'GMR',
  stabling TEXT NOT NULL DEFAULT 'DAO',
  service_type TEXT NOT NULL DEFAULT 'REGULER' CHECK (service_type IN ('REGULER', 'FAKULTATIF')),
  original_formation TEXT NOT NULL,
  source_note TEXT,
  sort_order INT NOT NULL DEFAULT 0,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.documents (
  id BIGSERIAL PRIMARY KEY,
  doc_type TEXT NOT NULL,
  doc_number TEXT,
  issued_at TIMESTAMPTZ,
  filename TEXT,
  blob_key TEXT,
  raw_text TEXT NOT NULL,
  references_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status TEXT NOT NULL DEFAULT 'REVIEW',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.rules (
  id BIGSERIAL PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  clause TEXT,
  scope TEXT NOT NULL,
  daop_owner TEXT,
  validity_mode TEXT NOT NULL DEFAULT 'SINGLE_DATE',
  effective_start DATE,
  effective_end DATE,
  explicit_dates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  ka_no TEXT,
  train_name TEXT,
  route TEXT,
  sf_before TEXT,
  sf_after TEXT,
  operations_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  status_action TEXT,
  inherit_from_ka TEXT,
  notes TEXT,
  confidence NUMERIC(4,2) NOT NULL DEFAULT 0.50,
  target_kind TEXT,
  ignored_reason TEXT,
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  materialized BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.daily_snapshots (
  id BIGSERIAL PRIMARY KEY,
  snapshot_date DATE NOT NULL,
  ka_no TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'JALAN',
  realized_formation TEXT,
  source TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (snapshot_date, ka_no)
);

-- Realisasi stamformasi persistent: berlaku terus sampai ada perubahan berikutnya.
CREATE TABLE IF NOT EXISTS public.formation_history (
  id BIGSERIAL PRIMARY KEY,
  train_id BIGINT NOT NULL REFERENCES public.trains(id) ON DELETE CASCADE,
  effective_start DATE NOT NULL,
  effective_end DATE,
  formation TEXT NOT NULL,
  source TEXT NOT NULL,
  document_id BIGINT REFERENCES public.documents(id) ON DELETE SET NULL,
  rule_id BIGINT UNIQUE REFERENCES public.rules(id) ON DELETE SET NULL,
  notes TEXT,
  observed_as_of DATE NOT NULL DEFAULT CURRENT_DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CHECK (effective_end IS NULL OR effective_end >= effective_start)
);

-- KA tambahan dari WAM/JOP.
CREATE TABLE IF NOT EXISTS public.additional_services (
  id BIGSERIAL PRIMARY KEY,
  document_id BIGINT NOT NULL REFERENCES public.documents(id) ON DELETE CASCADE,
  rule_id BIGINT NOT NULL UNIQUE REFERENCES public.rules(id) ON DELETE CASCADE,
  ka_no TEXT NOT NULL,
  train_name TEXT,
  route TEXT,
  station TEXT,
  stabling TEXT NOT NULL DEFAULT 'DAO',
  effective_start DATE,
  effective_end DATE,
  explicit_dates_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  validity_mode TEXT NOT NULL DEFAULT 'DATE_RANGE',
  formation TEXT,
  status TEXT NOT NULL DEFAULT 'JALAN',
  notes TEXT,
  approved BOOLEAN NOT NULL DEFAULT FALSE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS rules_date_idx ON public.rules(effective_start, effective_end);
CREATE INDEX IF NOT EXISTS rules_ka_idx ON public.rules(ka_no);
CREATE INDEX IF NOT EXISTS snapshots_date_idx ON public.daily_snapshots(snapshot_date);
CREATE INDEX IF NOT EXISTS formation_history_train_date_idx ON public.formation_history(train_id, effective_start, effective_end);
CREATE INDEX IF NOT EXISTS additional_services_date_idx ON public.additional_services(effective_start, effective_end);
CREATE INDEX IF NOT EXISTS additional_services_ka_idx ON public.additional_services(ka_no);

-- Bucket private untuk file PDF/TXT OMR/JOP/WAM asli.
INSERT INTO storage.buckets (id, name, public, file_size_limit)
VALUES ('omr-jop-documents', 'omr-jop-documents', FALSE, 5242880)
ON CONFLICT (id) DO UPDATE SET public = FALSE, file_size_limit = 5242880;

-- Keamanan: tabel hanya diakses server (Netlify Functions) lewat koneksi PostgreSQL langsung.
ALTER TABLE public.trains ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.formation_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.additional_services ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON TABLE public.trains FROM anon, authenticated;
REVOKE ALL ON TABLE public.documents FROM anon, authenticated;
REVOKE ALL ON TABLE public.rules FROM anon, authenticated;
REVOKE ALL ON TABLE public.daily_snapshots FROM anon, authenticated;
REVOKE ALL ON TABLE public.formation_history FROM anon, authenticated;
REVOKE ALL ON TABLE public.additional_services FROM anon, authenticated;
