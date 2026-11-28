-- TAMAN KERETA JAKARTA KOTA · SEED MASTER GAPEKA 2026
-- Sumber: data/Jadwal_KA_Jakarta_Kota_GAPEKA_2026.pdf (26 pasangan KA stabling DAO).
-- Jalankan SETELAH supabase/schema.sql. Aman dijalankan ulang.
-- original_formation = SF berangkat; arrival_formation = SF datang (bisa berbeda, misal ada 1B/BP).

INSERT INTO public.trains (ka_arrival, ka_departure, arrival_name, name, station, stabling, arrival_route, route, arrival_formation, original_formation, source_note)
VALUES
('R53', 'R54', 'Brawijaya', 'Brawijaya', 'GMR', 'DAO', 'ML-GMR', 'GMR-ML', '8K1NI-1M1-1P', '8K1NI-1M1-1P', 'GAPEKA 2026 · KET L'),
('R127', 'R130', 'Pangandaran', 'Papandayan', 'GMR', 'DAO', 'SDR-GMR', 'GMR-GRT', '1K1WIS-3K1SS-4K3SS-1M1-1P', '1K1WIS-3K1SS-4K3SS-1M1-1P', 'GAPEKA 2026 · KET D'),
('R25', 'R26', 'Muria', 'Muria', 'GMR', 'DAO', 'SMT-GMR', 'GMR-SMT', '9K1NI-1M1-1P', '9K1NI-1M1-1P', 'GAPEKA 2026 · KET L'),
('R49', 'R132', 'Gajayana', 'Parahyangan', 'GMR', 'DAO', 'ML-GMR', 'GMR-BD', '1K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', '1K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R71F', 'R64F', 'Purwojaya', 'Purwojaya', 'GMR', 'DAO', 'CP-GMR', 'GMR-CP', '8K1NI-1M1-1P', '8K1NI-1M1-1P', 'GAPEKA 2026 · KET D'),
('R33', 'R32', 'Taksaka', 'Taksaka', 'GMR', 'DAO', 'YK-GMR', 'GMR-YK', '2K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', '2K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R19', 'R20', 'Muria', 'Muria', 'GMR', 'DAO', 'SMT-GMR', 'GMR-SMT', '9K1SS(NG)-1M1SS(NG)-1PSS(NG)', '9K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R41', 'R138', 'Pandalungan', 'Parahyangan', 'GMR', 'DAO', 'JR-GMR', 'GMR-BD', '8K1SS-1M1-1P-1B/BP', '8K1SS-1M1-1P', 'GAPEKA 2026 · KET D'),
('R15', 'R16', 'Argo Dwipangga', 'Argo Dwipangga', 'GMR', 'DAO', 'SLO-GMR', 'GMR-SLO', '2K1LUX26-7K1SS(NG)-1M1SS(NG)-1PSS(NG)', '2K1LUX26-7K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R3', 'R2', 'Anggrek', 'Anggrek', 'GMR', 'DAO', 'SBI-GMR', 'GMR-SBI', '1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', '1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R57', 'R56', 'Sembrani', 'Sembrani', 'GMR', 'DAO', 'SBI-GMR', 'GMR-SBI', '2K1LUX26-8K1SS-1M1-1P', '2K1LUX26-8K1SS-1M1-1P', 'GAPEKA 2026 · KET D'),
('R45', 'R46', 'Pandalungan 2', 'Pandalungan 2', 'GMR', 'DAO', 'JR-GMR', 'GMR-JR', '8K1SS-1M1-1P', '8K1SS-1M1-1P', 'GAPEKA 2026 · KET D'),
('R125', 'R126', 'Batavia', 'Batavia', 'GMR', 'DAO', 'SLO-GMR', 'GMR-SLO', '4K1SS(NG)-4K3SS(NG)-1M1SS(NG)-1PSS(NG)', '4K1SS(NG)-4K3SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R61', 'R60', 'Manahan', 'Manahan', 'GMR', 'DAO', 'SLO-GMR', 'GMR-SLO', '1K1WIS-8K1SS-1M1-1P', '1K1WIS-8K1SS-1M1-1P', 'GAPEKA 2026 · KET D'),
('R17', 'R18', 'Muria', 'Muria', 'GMR', 'DAO', 'SMT-GMR', 'GMR-SMT', '9K1SS(NG)-1M1SS(NG)-1PSS(NG)', '9K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET L'),
('R51', 'R52', 'Brawijaya', 'Brawijaya', 'GMR', 'DAO', 'ML-GMR', 'GMR-ML', '8K1NI-1M1-1P', '8K1NI-1M1-1P', 'GAPEKA 2026 · KET L'),
('R75F', 'R76F', 'Borobudur', 'Borobudur', 'GMR', 'DAO', 'LPN-GMR', 'GMR-LPN', '8K1(NG)-1M1-1P', '8K1(NG)-1M1-1P', 'GAPEKA 2026 · KET D'),
('R55', 'R58', 'Sembrani', 'Sembrani', 'GMR', 'DAO', 'SBI-GMR', 'GMR-SBI', '2K1LUX26-8K1SS-1M1-1P', '2K1LUX26-8K1SS-1M1-1P', 'GAPEKA 2026 · KET L'),
('R133', 'R50', 'Parahyangan', 'Gajayana', 'GMR', 'DAO', 'BD-GMR', 'GMR-ML', '1K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', '1K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R1', 'R4', 'Anggrek', 'Anggrek', 'GMR', 'DAO', 'SBI-GMR', 'GMR-SBI', '1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', '1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET L'),
('R13', 'R14', 'Argo Lawu', 'Argo Lawu', 'GMR', 'DAO', 'SLO-GMR', 'GMR-SLO', '2K1LUX26-7K1SS(NG)-1M1SS(NG)-1PSS(NG)', '2K1LUX26-7K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R137', 'R42', 'Parahyangan', 'Pandalungan', 'GMR', 'DAO', 'BD-GMR', 'GMR-JR', '8K1SS-1M1-1P', '8K1SS-1M1-1P-1B/BP', 'GAPEKA 2026 · KET D'),
('R29', 'R34', 'Taksaka', 'Taksaka', 'GMR', 'DAO', 'YK-GMR', 'GMR-YK', '2K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', '2K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)', 'GAPEKA 2026 · KET D'),
('R59', 'R62', 'Manahan', 'Manahan', 'GMR', 'DAO', 'SLO-GMR', 'GMR-SLO', '1K1WIS-8K1SS-1M1-1P', '1K1WIS-8K1SS-1M1-1P', 'GAPEKA 2026 · KET L'),
('R35', 'R36', 'Argo Anjasmoro', 'Argo Anjasmoro', 'GMR', 'DAO', 'SBI-GMR', 'GMR-SBI', '8K1SS-1M1-1P', '8K1SS-1M1-1P', 'GAPEKA 2026 · KET L'),
('R79F', 'R80F', 'Gajayana Fakultatif', 'Gajayana Fakultatif', 'GMR', 'DAO', 'ML-GMR', 'GMR-ML', '8K1(NG)-1M1-1P', '8K1(NG)-1M1-1P', 'GAPEKA 2026 · KET D')
ON CONFLICT (ka_departure) DO UPDATE SET
  ka_arrival = EXCLUDED.ka_arrival,
  arrival_name = EXCLUDED.arrival_name,
  name = EXCLUDED.name,
  station = EXCLUDED.station,
  stabling = EXCLUDED.stabling,
  arrival_route = EXCLUDED.arrival_route,
  route = EXCLUDED.route,
  arrival_formation = EXCLUDED.arrival_formation,
  original_formation = EXCLUDED.original_formation,
  source_note = EXCLUDED.source_note,
  active = TRUE,
  updated_at = NOW();

-- Realisasi awal: SF GAPEKA 2026 berlaku mulai 1 Desember 2026 sampai ada perubahan (OMR/JOP).
WITH seed(ka_departure, formation) AS (
  VALUES
  ('R54', '8K1NI-1M1-1P'),
  ('R130', '1K1WIS-3K1SS-4K3SS-1M1-1P'),
  ('R26', '9K1NI-1M1-1P'),
  ('R132', '1K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R64F', '8K1NI-1M1-1P'),
  ('R32', '2K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R20', '9K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R138', '8K1SS-1M1-1P'),
  ('R16', '2K1LUX26-7K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R2', '1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R56', '2K1LUX26-8K1SS-1M1-1P'),
  ('R46', '8K1SS-1M1-1P'),
  ('R126', '4K1SS(NG)-4K3SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R60', '1K1WIS-8K1SS-1M1-1P'),
  ('R18', '9K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R52', '8K1NI-1M1-1P'),
  ('R76F', '8K1(NG)-1M1-1P'),
  ('R58', '2K1LUX26-8K1SS-1M1-1P'),
  ('R50', '1K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R4', '1T-8K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R14', '2K1LUX26-7K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R42', '8K1SS-1M1-1P-1B/BP'),
  ('R34', '2K1LUX26-8K1SS(NG)-1M1SS(NG)-1PSS(NG)'),
  ('R62', '1K1WIS-8K1SS-1M1-1P'),
  ('R36', '8K1SS-1M1-1P'),
  ('R80F', '8K1(NG)-1M1-1P')
), resolved AS (
  SELECT t.id AS train_id, s.formation
  FROM seed s JOIN public.trains t ON UPPER(t.ka_departure) = UPPER(s.ka_departure)
)
INSERT INTO public.formation_history (train_id, effective_start, effective_end, formation, source, notes, observed_as_of)
SELECT r.train_id, '2026-12-01'::date, NULL, r.formation, 'BASELINE/GAPEKA2026', 'SF GAPEKA 2026', '2026-12-01'::date
FROM resolved r
WHERE NOT EXISTS (
  SELECT 1 FROM public.formation_history fh
  WHERE fh.train_id = r.train_id AND fh.source = 'BASELINE/GAPEKA2026'
);
