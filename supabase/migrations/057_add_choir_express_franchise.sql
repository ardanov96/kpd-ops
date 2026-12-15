-- ============================================================
-- 057_add_choir_express_franchise.sql
-- Tambah Default Franchise Ekspedisi: Choir Express (CHOIR)
-- ============================================================

INSERT INTO kurir (id, kode, nama, warna, portal_url, keterangan, aktif)
VALUES (
  '00000000-0000-0000-0000-000000000030',
  'CHOIR',
  'Choir Express',
  '#a855f7',
  NULL,
  'Franchise Ekspedisi Choir Express',
  true
)
ON CONFLICT (kode) DO UPDATE SET
  nama = EXCLUDED.nama,
  warna = EXCLUDED.warna,
  keterangan = COALESCE(kurir.keterangan, EXCLUDED.keterangan),
  aktif = true;
