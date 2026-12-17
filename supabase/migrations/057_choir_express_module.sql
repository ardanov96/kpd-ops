-- ============================================================
-- 057_choir_express_module.sql
-- Integrasi Modul Ekspedisi Internasional Choir Express (CA46159)
--
-- Cakupan:
-- 1. Seed master kurir 'CHOIR' (Choir Express, #a855f7)
-- 2. Tabel choir_rate_cards (versioned rate cards + seed 6 negara)
-- 3. Tabel choir_monthly_uploads (support bulan 0 transaksi agar grafik tidak bolong)
-- 4. Tabel choir_shipments (18 kolom Excel + hasil reverse-inference & manual override)
-- 5. Integrasi transaksi_keuangan (sumber = 'CHOIR') + fn_aggregate_income_choir()
-- 6. Update v_summary_bulanan & v_summary_harian (Branch 3: Choir Express)
-- 7. Update fn_generate_pph_final_rekap (Choir Express = WPOP Pribadi seperti Lion Parcel)
-- ============================================================

-- ─── 1. Seed Master Kurir Choir Express ──────────────────────────────────────
INSERT INTO kurir (id, kode, nama, warna, portal_url, keterangan, aktif)
VALUES (
  '00000000-0000-0000-0000-000000000030',
  'CHOIR',
  'Choir Express',
  '#a855f7',
  'https://choirexpress.com',
  'Franchise Ekspedisi Internasional Choir Express (Kode Agen CA46159)',
  true
)
ON CONFLICT (kode) DO UPDATE SET
  nama = EXCLUDED.nama,
  warna = EXCLUDED.warna,
  portal_url = COALESCE(kurir.portal_url, EXCLUDED.portal_url),
  keterangan = COALESCE(kurir.keterangan, EXCLUDED.keterangan),
  aktif = true;

-- ─── 2. Tabel Master Rate Cards Choir Express ────────────────────────────────
CREATE TABLE IF NOT EXISTS choir_rate_cards (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  seed_key TEXT UNIQUE,
  outlet_id UUID REFERENCES outlets(id) ON DELETE CASCADE,
  zone TEXT NOT NULL,
  service TEXT NOT NULL CHECK (service IN ('REGULER', 'PROMO', 'EXPRESS', 'SPECIAL')),
  allowed_categories JSONB NOT NULL DEFAULT '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
  effective_from DATE NOT NULL DEFAULT '2025-01-01',
  effective_to DATE,
  pricing_mode TEXT NOT NULL CHECK (pricing_mode IN ('PER_KG_TIER', 'FIRST_KG_PLUS_NEXT_KG')),
  tiers JSONB,
  first_kg_publish NUMERIC(15,2),
  next_kg_publish NUMERIC(15,2),
  first_kg_agent NUMERIC(15,2),
  next_kg_agent NUMERIC(15,2),
  electronic_publish_surcharge NUMERIC(15,2) NOT NULL DEFAULT 150000,
  electronic_agent_surcharge NUMERIC(15,2) NOT NULL DEFAULT 125000,
  fallback_commission_per_kg NUMERIC(15,2),
  notes TEXT,
  aktif BOOLEAN NOT NULL DEFAULT true,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_choir_rc_zone_service ON choir_rate_cards(zone, service);
CREATE INDEX IF NOT EXISTS idx_choir_rc_effective ON choir_rate_cards(effective_from, effective_to);

-- Seed Rate Cards 6 Negara (Aktif + Historis 2025-2026) — Idempotent via seed_key
INSERT INTO choir_rate_cards (
  seed_key, zone, service, allowed_categories, effective_from, effective_to,
  pricing_mode, tiers, first_kg_publish, next_kg_publish, first_kg_agent, next_kg_agent,
  electronic_publish_surcharge, electronic_agent_surcharge, fallback_commission_per_kg, notes, aktif
) VALUES
  -- Malaysia Barat REGULER (Aktif Mei 2026+)
  (
    'MY_WEST_REG_2026_05', 'MALAYSIA_WEST', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2026-05-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":72500,"agent_per_kg":57500},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":40000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 15000,
    'Tarif aktif Mei 2026+. Publish tier >=6kg sementara pakai estimasi komisi Rp 15.000/kg.', true
  ),
  -- Malaysia Barat REGULER (Historis Jan 2025 - Apr 2026)
  (
    'MY_WEST_REG_2025_01', 'MALAYSIA_WEST', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2025-01-01', '2026-04-30', 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":70000,"agent_per_kg":55000},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":35000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 15000,
    'Tarif historis sebelum kenaikan Mei 2026.', true
  ),
  -- Malaysia Timur (Sabah/Sarawak) REGULER
  (
    'MY_EAST_REG_2025_01', 'MALAYSIA_EAST', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":105000,"agent_per_kg":90000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 15000,
    'Sabah & Sarawak (tarif identik). Express & Sensitive tidak tersedia.', true
  ),
  -- Singapura REGULER (Aktif Mei 2026+)
  (
    'SG_REG_2026_05', 'SINGAPORE', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2026-05-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":1,"publish_per_kg":85000,"agent_per_kg":72500},{"min_kg":2,"max_kg":5,"publish_per_kg":65000,"agent_per_kg":50000},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":40000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 15000,
    'Tarif aktif Mei 2026+. Publish tier >=6kg sementara pakai estimasi komisi Rp 15.000/kg.', true
  ),
  -- Singapura REGULER (Historis Jan 2025 - Apr 2026)
  (
    'SG_REG_2025_01', 'SINGAPORE', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2025-01-01', '2026-04-30', 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":1,"publish_per_kg":72500,"agent_per_kg":60000},{"min_kg":2,"max_kg":5,"publish_per_kg":65000,"agent_per_kg":50000},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":40000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 15000,
    'Tarif historis 1kg Rp 60.000 agent sebelum Mei 2026.', true
  ),
  -- Taiwan REGULER (Aktif Agu 2026+)
  (
    'TW_REG_2026_08', 'TAIWAN', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2026-08-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":90000,"agent_per_kg":67500},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":60000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 22500,
    'Tarif aktif Agu 2026+. Publish tier >=6kg sementara pakai estimasi komisi Rp 22.500/kg.', true
  ),
  -- Taiwan REGULER (Transisi Jul 2026)
  (
    'TW_REG_2026_07', 'TAIWAN', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2026-07-01', '2026-07-31', 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":85000,"agent_per_kg":62500},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":60000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 22500,
    'Tarif transisi Juli 2026.', true
  ),
  -- Taiwan REGULER (Historis Jan 2025 - Jun 2026)
  (
    'TW_REG_2025_01', 'TAIWAN', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2025-01-01', '2026-06-30', 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":92500,"agent_per_kg":70000},{"min_kg":6,"max_kg":null,"publish_per_kg":null,"agent_per_kg":60000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 22500,
    'Tarif historis 2025 - Jun 2026.', true
  ),
  -- Taiwan REGULER Sensitive
  (
    'TW_REG_SENS_2025_01', 'TAIWAN', 'REGULER',
    '["EXTRA_SENSITIVE"]'::jsonb,
    '2025-01-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":5,"publish_per_kg":125000,"agent_per_kg":100000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 25000,
    'Tarif khusus Taiwan Extra/Sensitive.', true
  ),
  -- Korea Selatan REGULER
  (
    'KR_REG_2025_01', 'KOREA', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":1,"publish_per_kg":165000,"agent_per_kg":150000},{"min_kg":2,"max_kg":4,"publish_per_kg":130000,"agent_per_kg":115000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 15000,
    'Korea Selatan Reguler 1-4kg.', true
  ),
  -- Australia REGULER
  (
    'AU_REG_2025_01', 'AUSTRALIA', 'REGULER',
    '["NON_GARMENT","GARMENT","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":1,"publish_per_kg":275000,"agent_per_kg":250000},{"min_kg":2,"max_kg":4,"publish_per_kg":225000,"agent_per_kg":200000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 25000,
    'Australia Reguler 1-4kg.', true
  ),
  -- Australia PROMO (menerima Extra Sensitive)
  (
    'AU_PROMO_2025_01', 'AUSTRALIA', 'PROMO',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'PER_KG_TIER',
    '[{"min_kg":1,"max_kg":1,"publish_per_kg":300000,"agent_per_kg":275000},{"min_kg":2,"max_kg":4,"publish_per_kg":225000,"agent_per_kg":200000}]'::jsonb,
    NULL, NULL, NULL, NULL, 150000, 125000, 25000,
    'Australia Promo (termasuk Extra Sensitive).', true
  ),
  -- EXPRESS Zona 1: Singapura
  (
    'SG_EXP_2025_01', 'SINGAPORE', 'EXPRESS',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'FIRST_KG_PLUS_NEXT_KG', NULL,
    515000, 160000, 490000, 135000, 150000, 125000, 25000,
    'Express Zona 1 (Singapura). Komisi Rp 25.000/kg.', true
  ),
  -- EXPRESS Zona 2: Malaysia Barat
  (
    'MY_WEST_EXP_2025_01', 'MALAYSIA_WEST', 'EXPRESS',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'FIRST_KG_PLUS_NEXT_KG', NULL,
    560000, 230000, 535000, 205000, 150000, 125000, 25000,
    'Express Zona 2 (Malaysia Barat). Komisi Rp 25.000/kg.', true
  ),
  -- EXPRESS Zona 3: Taiwan, Korea Selatan, Australia
  (
    'TW_EXP_2025_01', 'TAIWAN', 'EXPRESS',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'FIRST_KG_PLUS_NEXT_KG', NULL,
    705000, 250000, 680000, 225000, 150000, 125000, 25000,
    'Express Zona 3 (Taiwan). Komisi Rp 25.000/kg.', true
  ),
  (
    'KR_EXP_2025_01', 'KOREA', 'EXPRESS',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'FIRST_KG_PLUS_NEXT_KG', NULL,
    705000, 250000, 680000, 225000, 150000, 125000, 25000,
    'Express Zona 3 (Korea Selatan). Komisi Rp 25.000/kg.', true
  ),
  (
    'AU_EXP_2025_01', 'AUSTRALIA', 'EXPRESS',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'FIRST_KG_PLUS_NEXT_KG', NULL,
    705000, 250000, 680000, 225000, 150000, 125000, 25000,
    'Express Zona 3 (Australia). Komisi Rp 25.000/kg.', true
  ),
  -- EXPRESS Zona 4: Kuwait
  (
    'KW_EXP_2025_01', 'KUWAIT', 'EXPRESS',
    '["NON_GARMENT","GARMENT","EXTRA_SENSITIVE","ELECTRONIC"]'::jsonb,
    '2025-01-01', NULL, 'FIRST_KG_PLUS_NEXT_KG', NULL,
    885000, 320000, 860000, 295000, 150000, 125000, 25000,
    'Express Zona 4 (Kuwait). Komisi Rp 25.000/kg.', true
  )
ON CONFLICT (seed_key) DO NOTHING;

-- ─── 3. Tabel Upload Bulanan Choir Express (termasuk bulan 0 transaksi) ───────
CREATE TABLE IF NOT EXISTS choir_monthly_uploads (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id UUID REFERENCES outlets(id) ON DELETE CASCADE NOT NULL,
  kurir_id UUID REFERENCES kurir(id) ON DELETE CASCADE NOT NULL,
  agent_code TEXT NOT NULL DEFAULT 'CA46159',
  report_month TEXT NOT NULL,
  filename TEXT NOT NULL,
  shipment_count INT NOT NULL DEFAULT 0,
  uploaded_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_choir_monthly_upload UNIQUE (outlet_id, kurir_id, report_month)
);

CREATE INDEX IF NOT EXISTS idx_choir_uploads_month ON choir_monthly_uploads(report_month DESC);

-- ─── 4. Tabel Detail Pengiriman Choir Express ────────────────────────────────
CREATE TABLE IF NOT EXISTS choir_shipments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  outlet_id UUID REFERENCES outlets(id) ON DELETE CASCADE NOT NULL,
  kurir_id UUID REFERENCES kurir(id) ON DELETE CASCADE NOT NULL,
  upload_id UUID REFERENCES choir_monthly_uploads(id) ON DELETE SET NULL,
  airwaybill TEXT NOT NULL,
  connote_reff TEXT,
  report_month TEXT NOT NULL,
  shipment_date DATE NOT NULL,
  agent_code TEXT NOT NULL DEFAULT 'CA46159',
  shipper_raw TEXT,
  shipper_name TEXT,
  shipper_address TEXT,
  shipper_phone TEXT,
  receiver_name TEXT,
  receiver_phone TEXT,
  receiver_address TEXT,
  receiver_postcode TEXT,
  destination TEXT NOT NULL,
  zone TEXT NOT NULL,
  actual_weight_kg NUMERIC(10,3) NOT NULL DEFAULT 1,
  inferred_chargeable_kg NUMERIC(10,3),
  goods_description TEXT,
  customs_value NUMERIC(15,2) NOT NULL DEFAULT 0,
  status_normalized TEXT NOT NULL DEFAULT 'PENDING',
  last_status_date TIMESTAMPTZ,
  lead_time_days INT,
  is_lead_time_anomaly BOOLEAN NOT NULL DEFAULT false,
  agent_rate_idr NUMERIC(15,2) NOT NULL DEFAULT 0,
  inferred_service TEXT,
  inferred_category TEXT,
  estimated_publish_rate_idr NUMERIC(15,2),
  estimated_commission_idr NUMERIC(15,2),
  estimated_margin_pct NUMERIC(6,2),
  match_confidence TEXT NOT NULL DEFAULT 'UNMATCHED'
    CHECK (match_confidence IN ('EXACT', 'VOLUMETRIC_INFERRED', 'ESTIMATED_FALLBACK', 'UNMATCHED')),
  is_manual_override BOOLEAN NOT NULL DEFAULT false,
  override_notes TEXT,
  raw_data JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  CONSTRAINT uq_choir_shipments_outlet_kurir_awb UNIQUE (outlet_id, kurir_id, airwaybill)
);

CREATE INDEX IF NOT EXISTS idx_choir_ship_outlet ON choir_shipments(outlet_id);
CREATE INDEX IF NOT EXISTS idx_choir_ship_kurir ON choir_shipments(kurir_id);
CREATE INDEX IF NOT EXISTS idx_choir_ship_date ON choir_shipments(shipment_date DESC);
CREATE INDEX IF NOT EXISTS idx_choir_ship_month ON choir_shipments(report_month);
CREATE INDEX IF NOT EXISTS idx_choir_ship_dest ON choir_shipments(destination);
CREATE INDEX IF NOT EXISTS idx_choir_ship_conf ON choir_shipments(match_confidence);

-- ─── 5. Integrasi Akunting (transaksi_keuangan + fn_aggregate_income_choir) ──
ALTER TABLE transaksi_keuangan DROP CONSTRAINT IF EXISTS transaksi_keuangan_sumber_check;
ALTER TABLE transaksi_keuangan
  ADD CONSTRAINT transaksi_keuangan_sumber_check
  CHECK (sumber IN ('MANUAL','INVENTARIS','KURIR','RECURRING','CLOSING','PRIVE','JNE','CHOIR'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_unique_choir_income_masuk
  ON transaksi_keuangan (outlet_id, tanggal)
  WHERE sumber = 'CHOIR' AND tipe = 'MASUK';

CREATE OR REPLACE FUNCTION fn_aggregate_income_choir(p_outlet_id uuid, p_periode text)
RETURNS void AS $$
DECLARE
  v_kategori_income uuid;
  v_choir_kurir_id uuid;
  v_total numeric;
  v_locked boolean;
BEGIN
  -- Lock check: tolak aggregate ulang jika periode sudah di-closing
  SELECT is_locked INTO v_locked
  FROM periode_closing
  WHERE outlet_id = p_outlet_id AND periode = p_periode;
  IF v_locked IS TRUE THEN
    RAISE EXCEPTION 'Periode % sudah di-closing dan tdk bisa di-aggregate ulang. Buka periode terlebih dahulu.', p_periode;
  END IF;

  SELECT id INTO v_kategori_income FROM kategori_akun WHERE kode = '4100' LIMIT 1;
  IF v_kategori_income IS NULL THEN RETURN; END IF;

  SELECT id INTO v_choir_kurir_id FROM kurir WHERE kode = 'CHOIR' LIMIT 1;
  IF v_choir_kurir_id IS NULL THEN RETURN; END IF;

  -- Hitung total estimasi komisi agen (status UNMATCHED bernilai NULL -> 0, exclude CANCEL/VOID)
  SELECT COALESCE(SUM(COALESCE(estimated_commission_idr, 0)), 0)
  INTO v_total
  FROM choir_shipments
  WHERE outlet_id = p_outlet_id
    AND kurir_id = v_choir_kurir_id
    AND to_char(shipment_date, 'YYYY-MM') = p_periode
    AND status_normalized NOT IN ('CANCELLED', 'CANCEL', 'CNX', 'VOID');

  IF v_total IS NULL OR v_total <= 0 THEN
    DELETE FROM transaksi_keuangan
    WHERE outlet_id = p_outlet_id
      AND tipe = 'MASUK'
      AND sumber = 'CHOIR'
      AND to_char(tanggal, 'YYYY-MM') = p_periode;
    RETURN;
  END IF;

  INSERT INTO transaksi_keuangan (
    outlet_id, tanggal, tipe, kategori_id, sumber, ref_id, nominal, metode, keterangan
  ) VALUES (
    p_outlet_id,
    (p_periode || '-01')::date,
    'MASUK',
    v_kategori_income,
    'CHOIR',
    NULL,
    v_total,
    'BANK',
    'Auto-income komisi Choir Express, periode ' || p_periode
  )
  ON CONFLICT (outlet_id, tanggal) WHERE sumber = 'CHOIR' AND tipe = 'MASUK'
  DO UPDATE SET
    nominal = EXCLUDED.nominal,
    keterangan = EXCLUDED.keterangan;
END;
$$ LANGUAGE plpgsql;

-- ─── 6. Update Views Lintas Franchise (v_summary_bulanan & v_summary_harian) ─
CREATE OR REPLACE VIEW v_summary_bulanan AS
-- ── Branch 1: Lion Parcel (dan kurir lain di table transaksi)
SELECT
  o.nama as outlet,
  k.nama as kurir,
  k.warna as kurir_warna,
  to_char(t.tanggal, 'YYYY-MM') as periode,
  count(*) as total_paket,
  sum(t.koli) as total_koli,
  sum(t.total_biaya) as total_omzet,
  sum(t.diskon_booking) as total_diskon,
  CASE
    WHEN to_char(t.tanggal, 'YYYY-MM') >= '2024-04'
         AND k.kode = 'LION'
         AND sum(t.total_biaya) < 3000000 THEN 500000
    ELSE 0
  END as penalty,
  sum(t.total_biaya - t.diskon_booking) -
  (CASE
    WHEN to_char(t.tanggal, 'YYYY-MM') >= '2024-04'
         AND k.kode = 'LION'
         AND sum(t.total_biaya) < 3000000 THEN 500000
    ELSE 0
  END) as net_omzet,
  sum(case when t.status = 'POD' then 1 else 0 end) as pod_count,
  sum(case when t.status = 'CNX' then 1 else 0 end) as cnx_count,
  ROUND(
    sum(case when t.status = 'POD' then 1 else 0 end)::numeric
    / nullif(count(*), 0) * 100, 1
  ) as pod_rate
FROM transaksi t
JOIN outlets o ON o.id = t.outlet_id
JOIN kurir k ON k.id = t.kurir_id
GROUP BY o.nama, k.nama, k.kode, k.warna, to_char(t.tanggal, 'YYYY-MM')
UNION ALL
-- ── Branch 2: JNE (dari table jne_packing_list)
SELECT
  o.nama as outlet,
  k.nama as kurir,
  k.warna as kurir_warna,
  to_char(j.tanggal, 'YYYY-MM') as periode,
  sum(j.cnote_count) as total_paket,
  sum(j.coly) as total_koli,
  sum(j.amount) as total_omzet,
  sum(j.discount + coalesce(j.disc_others, 0)) as total_diskon,
  0::numeric as penalty,
  sum(j.total_net) as net_omzet,
  0::int as pod_count,
  0::int as cnx_count,
  0::numeric as pod_rate
FROM jne_packing_list j
JOIN outlets o ON o.id = j.outlet_id
JOIN kurir k ON k.id = j.kurir_id
GROUP BY o.nama, k.nama, k.kode, k.warna, to_char(j.tanggal, 'YYYY-MM')
UNION ALL
-- ── Branch 3: Choir Express (dari table choir_shipments)
SELECT
  o.nama as outlet,
  k.nama as kurir,
  k.warna as kurir_warna,
  to_char(c.shipment_date, 'YYYY-MM') as periode,
  count(*) as total_paket,
  count(*) as total_koli,
  sum(coalesce(c.estimated_publish_rate_idr, c.agent_rate_idr)) as total_omzet,
  sum(coalesce(c.estimated_commission_idr, 0)) as total_diskon,
  0::numeric as penalty,
  sum(c.agent_rate_idr) as net_omzet,
  sum(case when c.status_normalized = 'DELIVERED' then 1 else 0 end) as pod_count,
  sum(case when c.status_normalized IN ('CANCELLED', 'CANCEL', 'CNX', 'VOID') then 1 else 0 end) as cnx_count,
  ROUND(
    sum(case when c.status_normalized = 'DELIVERED' then 1 else 0 end)::numeric
    / nullif(count(*), 0) * 100, 1
  ) as pod_rate
FROM choir_shipments c
JOIN outlets o ON o.id = c.outlet_id
JOIN kurir k ON k.id = c.kurir_id
GROUP BY o.nama, k.nama, k.kode, k.warna, to_char(c.shipment_date, 'YYYY-MM');

CREATE OR REPLACE VIEW v_summary_harian AS
-- ── Branch 1: Lion Parcel (dan kurir lain di table transaksi)
SELECT
  o.nama as outlet,
  k.kode as kurir_kode,
  k.nama as kurir_nama,
  k.warna as kurir_warna,
  t.tanggal,
  count(*) as total_paket,
  sum(coalesce(t.koli, 0)) as total_koli,
  sum(coalesce(t.total_biaya, 0)) as total_omzet,
  sum(
    coalesce(t.diskon_booking, 0) +
    coalesce(t.diskon_asuransi, 0) +
    coalesce(t.diskon_forward_rate, 0) +
    coalesce(t.diskon_pickup, 0)
  ) as total_diskon,
  sum(
    coalesce(t.total_biaya, 0)
    - coalesce(t.diskon_booking, 0)
    - coalesce(t.diskon_asuransi, 0)
    - coalesce(t.diskon_forward_rate, 0)
    - coalesce(t.diskon_pickup, 0)
  ) as net_omzet,
  sum(case when t.status = 'POD' then 1 else 0 end) as pod_count,
  sum(case when t.status = 'CNX' then 1 else 0 end) as cnx_count,
  sum(case when t.jenis_kiriman = 'COD' then 1 else 0 end) as cod_count,
  sum(case when coalesce(t.jenis_kiriman, 'NON-COD') = 'NON-COD' then 1 else 0 end) as noncod_count
FROM transaksi t
JOIN outlets o ON o.id = t.outlet_id
JOIN kurir k ON k.id = t.kurir_id
GROUP BY o.nama, k.kode, k.nama, k.warna, t.tanggal
UNION ALL
-- ── Branch 2: JNE
SELECT
  o.nama as outlet,
  k.kode as kurir_kode,
  k.nama as kurir_nama,
  k.warna as kurir_warna,
  j.tanggal,
  sum(coalesce(j.cnote_count, 0)) as total_paket,
  sum(coalesce(j.coly, 0)) as total_koli,
  sum(coalesce(j.amount, 0)) as total_omzet,
  sum(coalesce(j.discount, 0) + coalesce(j.disc_others, 0)) as total_diskon,
  sum(coalesce(j.total_net, 0)) as net_omzet,
  0::int as pod_count,
  0::int as cnx_count,
  0::int as cod_count,
  0::int as noncod_count
FROM jne_packing_list j
JOIN outlets o ON o.id = j.outlet_id
JOIN kurir k ON k.id = j.kurir_id
GROUP BY o.nama, k.kode, k.nama, k.warna, j.tanggal
UNION ALL
-- ── Branch 3: Choir Express
SELECT
  o.nama as outlet,
  k.kode as kurir_kode,
  k.nama as kurir_nama,
  k.warna as kurir_warna,
  c.shipment_date as tanggal,
  count(*) as total_paket,
  count(*) as total_koli,
  sum(coalesce(c.estimated_publish_rate_idr, c.agent_rate_idr)) as total_omzet,
  sum(coalesce(c.estimated_commission_idr, 0)) as total_diskon,
  sum(c.agent_rate_idr) as net_omzet,
  sum(case when c.status_normalized = 'DELIVERED' then 1 else 0 end) as pod_count,
  sum(case when c.status_normalized IN ('CANCELLED', 'CANCEL', 'CNX', 'VOID') then 1 else 0 end) as cnx_count,
  0::int as cod_count,
  count(*) as noncod_count
FROM choir_shipments c
JOIN outlets o ON o.id = c.outlet_id
JOIN kurir k ON k.id = c.kurir_id
GROUP BY o.nama, k.kode, k.nama, k.warna, c.shipment_date;

-- ─── 7. Update Pajak Entity Split (Choir Express = WPOP Pribadi) ─────────────
CREATE OR REPLACE FUNCTION fn_generate_pph_final_rekap(p_outlet_id uuid, p_periode text)
RETURNS TABLE (
  id uuid,
  dasar_pengenaan numeric,
  nilai_pajak numeric,
  status text
) AS $$
DECLARE
  v_jne_income numeric;
  v_wpop_income numeric;
  v_dasar numeric;
  v_tarif_persen numeric := 0.5;
  v_tarif_desimal numeric := 0.005;
  v_nilai numeric;
  v_id uuid;
  v_status text;
  v_catatan text;
BEGIN
  -- Ambil income komisi JNE (PT Perorangan - Wajib Pajak Badan)
  SELECT COALESCE(SUM(nominal), 0) INTO v_jne_income
  FROM transaksi_keuangan
  WHERE outlet_id = p_outlet_id
    AND to_char(tanggal, 'YYYY-MM') = p_periode
    AND tipe = 'MASUK'
    AND sumber = 'JNE';

  -- Ambil income keagenan Pribadi / WPOP (Lion Parcel + Choir Express)
  SELECT COALESCE(SUM(nominal), 0) INTO v_wpop_income
  FROM transaksi_keuangan
  WHERE outlet_id = p_outlet_id
    AND to_char(tanggal, 'YYYY-MM') = p_periode
    AND tipe = 'MASUK'
    AND sumber IN ('KURIR', 'CHOIR');

  -- Jika ada JNE, dasar pengenaan PPh Final PT Perorangan adalah JNE
  IF v_jne_income > 0 THEN
    v_dasar := v_jne_income;
    v_nilai := ROUND(v_dasar * v_tarif_desimal, 2);
    v_status := 'BELUM';
    v_catatan := 'PPh Final 0,5% PT Perorangan (Keagenan JNE)';
  ELSIF v_wpop_income > 0 THEN
    -- Hanya ada Lion Parcel / Choir Express (Pribadi WPOP): Bebas fasilitas PP 55 (omzet < 500jt)
    v_dasar := v_wpop_income;
    v_nilai := 0;
    v_status := 'BEAS';
    v_catatan := 'Fasilitas WPOP PP 55/2022 (Omzet < 500 Juta Bebas PPh Final — Lion Parcel & Choir Express)';
  ELSE
    RETURN QUERY SELECT NULL::uuid, 0::numeric, 0::numeric, 'SKIP_NO_INCOME'::text;
    RETURN;
  END IF;

  INSERT INTO pajak_rekap (
    outlet_id, periode, jenis_pajak, dasar_pengenaan, tarif, nilai_pajak, status_bayar, catatan
  ) VALUES (
    p_outlet_id, p_periode, 'PPH_FINAL_05', v_dasar,
    CASE WHEN v_status = 'BEAS' THEN 0 ELSE v_tarif_persen END,
    v_nilai, v_status, v_catatan
  )
  ON CONFLICT (outlet_id, periode, jenis_pajak) DO UPDATE
    SET dasar_pengenaan = EXCLUDED.dasar_pengenaan,
        tarif = EXCLUDED.tarif,
        nilai_pajak = EXCLUDED.nilai_pajak,
        catatan = EXCLUDED.catatan,
        status_bayar = CASE
          WHEN pajak_rekap.status_bayar = 'LUNAS' THEN 'LUNAS'
          ELSE EXCLUDED.status_bayar
        END
  RETURNING pajak_rekap.id INTO v_id;

  RETURN QUERY
    SELECT v_id, v_dasar, v_nilai, 'OK'::text;
END;
$$ LANGUAGE plpgsql;
