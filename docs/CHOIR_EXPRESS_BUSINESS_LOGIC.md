# Dokumentasi Business Process & Logika Tarif — Modul Ekspedisi Choir Express

> **Tujuan Dokumen:** Spesifikasi teknis dan logika bisnis (*business process specification*) untuk mengimplementasikan modul ekspedisi **Choir Express** (Kode Agen: `CA46159`) pada aplikasi web dashboard infografis monitoring pengiriman internasional.
>
> **Sumber Data:** Disusun dari audit 23 file laporan bulanan (`Jan 2025 – Nov 2026`, total 55 transaksi) dan 132 screenshot kalkulator tarif resmi untuk 6 negara destinasi (`Malaysia`, `Singapura`, `Taiwan`, `Korea Selatan`, `Australia`, `Kuwait`).

---

## 1. Gambaran Umum Model Bisnis

Ekspedisi ini beroperasi sebagai **agen pengiriman luar negeri (mitra Choir Express)** dengan skema selisih tarif (*spread / commission-based*):

- **Publish Rate (`publish_rate`):** Total biaya pengiriman yang dibayarkan oleh pelanggan (*customer*) kepada agen.
- **Agent Rate (`agent_rate`):** Biaya dasar yang ditagihkan oleh penyedia jasa (Choir Express) kepada agen.
- **Komisi Agen (`agent_commission`):** Selisih antara *Publish Rate* dan *Agent Rate*:
  - `commission_rp = publish_rate - agent_rate`
  - `commission_pct = (commission_rp / publish_rate) * 100%`

> **Fakta Kritis untuk Arsitektur Dashboard:**
> Kolom `Ongkir` di dalam file Excel laporan bulanan Choir Express mencatat **`Agent Rate` (biaya pokok/COGS yang dibayar agen)**, **BUKAN `Publish Rate`**. Oleh karena itu, untuk menampilkan estimasi omzet pelanggan (*Gross Revenue*) dan estimasi profit/komisi agen di dashboard, sistem harus menjalankan *pricing / reverse-inference engine* terhadap kolom `Ongkir`, `Destination`, `Weight (Kg)`, `Goods Description`, `Receiver Address`, dan `Shipment Date`.

---

## 2. Spesifikasi File Input Bulanan (`.xlsx`) & Aturan Ingestion

### 2.1 Konvensi Nama File & Sheet
- **Format Nama File:** `Shipments_{AGENT_CODE}_{YYYY-MM-DD}_{YYYY-MM-DD}.xlsx`
  - Contoh: `Shipments_CA46159_2026-10-01_2026-10-31.xlsx`
- **Nama Sheet Wajib:** `Shipments` (1 sheet per file).
- **Periode Laporan:** Ekstrak `report_month` (`YYYY-MM`) dari rentang tanggal pada nama file, **bukan** hanya dari baris data.
- **Penanganan Bulan Kosong (0 Transaksi):** File bulanan yang hanya memiliki 1 baris header tanpa baris data (terjadi pada Jan–Apr 2025, Jun 2025, Okt 2025) adalah **valid**. Sistem wajib menyimpannya sebagai record upload bulan terkait dengan `shipment_count = 0` agar grafik *time-series* tidak memiliki *gap*.

### 2.2 Skema 18 Kolom Excel

| # | Nama Kolom Excel | Tipe Target | Aturan Parsing & Normalisasi | Catatan / Edge Case |
|---:|---|---|---|---|
| 1 | `Shipment Date` | `DATE` (`YYYY-MM-DD`) | Trim & parse ISO date | Selalu cocok dengan bulan pada nama file |
| 2 | `Airwaybill` | `STRING` (**Unique Key**) | Trim, simpan sebagai string (hindari konversi scientific notation) | Gunakan sebagai primary/idempotency key untuk *upsert* saat re-upload |
| 3 | `Connote Reff` | `STRING` | Trim | Terkadang sama dengan `Airwaybill`, terkadang berbeda (kode partner/3PL) |
| 4 | `Shipper` | `STRING` | Trim | Selalu berformat `CA46159 - CA46159` (ekstrak `agent_code = CA46159`) |
| 5 | `Receiver Name` | `STRING` | Trim | Case tidak seragam (UPPER/Title/lower) |
| 6 | `Receiver Phone` | `STRING` | Trim, simpan sebagai string | Format beragam (`+60...`, `65...`, `09...`) |
| 7 | `Receiver Address` | `TEXT` | Trim, pertahankan atau ganti `\n` → `, ` saat display | Mengandung newline (`\n`) dan terkadang karakter `?` (encoding non-ASCII seperti aksara Mandarin) |
| 8 | `Receiver PostCode` | `STRING` | Trim, simpan sebagai string | Dapat bernilai `"-"` (kosong), atau punya *leading zero* (mis. `"099866"`) |
| 9 | `Destination` | `STRING` (Enum/Code) | `trim().toUpperCase()` | Nilai teramati: `MALAYSIA`, `SINGAPORE`, `TAIWAN`, `AUSTRALIA`, `KUWAIT`, `KOREA` *(bukan `SOUTH KOREA`)* |
| 10 | `Weight (Kg)` | `DECIMAL/INT` | Parse float/int | Di data historis seluruhnya bilangan bulat (`1`–`13`). **Perhatian:** terkadang mencatat berat aktual, sementara `Ongkir` memakai berat volumetrik (*chargeable weight*) |
| 11 | `Goods Description` | `TEXT` | Trim | Sering berisi daftar barang dipisah koma; berguna untuk deteksi kategori `Electronic` / `Sensitive` |
| 12 | `Customs Value` | `DECIMAL` | Parse float | Nilai deklarasi pabean (umumnya USD, desimal seperti `24.72`, `6.99`) |
| 13 | `Status` | `STRING` (Enum) | **`trim().toUpperCase()`** | **Edge case:** terdapat inkonsistensi kapitalisasi (`DELIVERED` vs `Delivered`) |
| 14 | `Last Status Date` | `TIMESTAMP` | Parse `YYYY-MM-DD HH:mm:ss` | **Edge case:** bisa mengalami *backfill/re-sync* terlambat (mis. kiriman Kuwait 2025-07-11 tercatat `Last Status Date` 2026-10-01 = 447 hari) |
| 15 | `Ongkir` | `INTEGER` (IDR) | Parse integer/float → `INT` | **Merupakan `Agent Rate` dalam Rupiah** |
| 16 | `Shipper Name` | `STRING` | Trim (normalisasi uppercase untuk agregasi pelanggan) | Nama pengirim lokal |
| 17 | `Shipper Address` | `TEXT` | Trim | Alamat pengirim lokal (dominan Denpasar/Bali) |
| 18 | `Shipper Phone` | `STRING` | Trim | Simpan sebagai string agar leading `0` / `+62` tidak hilang |

### 2.3 Aturan Validasi & Idempotensi Upload
1. **Deduplikasi:** Re-upload file bulan yang sama melakukan `UPSERT` berdasarkan `Airwaybill` (tidak menggandakan transaksi).
2. **Validasi Header:** Tolak file jika kolom wajib (`Shipment Date`, `Airwaybill`, `Destination`, `Weight (Kg)`, `Ongkir`, `Status`) tidak ditemukan di sheet `Shipments`.
3. **Outlier Guard pada Lead Time:** Jika menghitung durasi pengiriman (`Last Status Date - Shipment Date`), kecualikan atau tandai sebagai *anomaly* jika selisih `< 0 hari` atau `> 30 hari` (gunakan **median** selain rata-rata).

---

## 3. Logika Bisnis Sistem Tarif (Pricing Engine)

### 3.1 Perhitungan Chargeable Weight
```text
volumetric_weight = (length_cm * width_cm * height_cm) / 5000
chargeable_weight = ceil(max(actual_weight_kg, volumetric_weight))
```
- Selalu dibulatkan ke atas ke kilogram penuh (`1.1 kg → 2 kg`). Minimum berat chargeable adalah `1 kg`.

### 3.2 Kategori Jenis Paket (4 Kategori)
1. **`NON_GARMENT`** — Barang umum non-pakaian.
2. **`GARMENT`** — Pakaian/tekstil. **Aturan universal:** tarif `GARMENT` **100% identik** dengan `NON_GARMENT` di seluruh negara, layanan, dan berat.
3. **`ELECTRONIC`** — Barang elektronik/berbaterai (HP, vape device, dll.). **Aturan universal:** dikenakan **biaya tambahan tetap (*flat surcharge*) per kiriman** (tidak dikalikan berat):
   - `publish_surcharge = +Rp 150.000`
   - `agent_surcharge = +Rp 125.000`
   - `commission_surcharge = +Rp 25.000` *(margin 16,67%)*
4. **`EXTRA_SENSITIVE`** — Barang sensitif/khusus.
   - Pada sebagian besar negara, layanan **`REGULER` tidak tersedia** (harus memakai `EXPRESS`).
   - **Pengecualian:**
     - **Taiwan:** Tersedia `REGULER` khusus Sensitive dengan tarif per kg tersendiri (`Rp 125.000/kg` Publish | `Rp 100.000/kg` Agent).
     - **Australia:** Tersedia layanan `PROMO` yang menerima Sensitive.
     - **Malaysia Timur (Sabah/Sarawak):** Tidak tersedia layanan sama sekali untuk Sensitive.

### 3.3 Pembagian Wilayah Khusus Malaysia
Malaysia dibagi menjadi 2 zona tarif yang berbeda:
- **Malaysia Barat (Semenanjung):** Tersedia `REGULER` dan `EXPRESS`.
- **Malaysia Timur (`Sabah` & `Sarawak`):** Tarif Sabah dan Sarawak **identik**. Hanya tersedia `REGULER` (`EXPRESS` tidak tersedia).
- **Aturan Deteksi Zona Malaysia dari Excel** *(karena kolom `Destination` hanya berisi `MALAYSIA`)*:
  - Cek `Receiver PostCode` (5 digit):
    - `87000–87999` (Labuan), `88000–91999` (Sabah), `93000–98999` (Sarawak) → **`MALAYSIA_EAST`**
    - Selain rentang di atas (`01000–86999`) → **`MALAYSIA_WEST`**
  - Fallback keyword di `Receiver Address`: `SABAH`, `SARAWAK`, `KOTA KINABALU`, `KUCHING`, `MIRI`, `SANDAKAN`, `TAWAU`, `SIBU`, `BINTULU`, `LABUAN` → **`MALAYSIA_EAST`**, default **`MALAYSIA_WEST`**.

### 3.4 Struktur Tarif & Komisi per Negara (Rate Card Aktif — Rentang 1–5 kg)

> **Prinsip Utama Komisi:** Komisi agen berbasis **nominal rupiah tetap per kg** (ditambah flat Rp 25.000 untuk Electronic), **bukan persentase tetap**.

#### A. Layanan `REGULER` (dan `PROMO` untuk Australia)

| Negara / Zona | Jenis Paket | Tier Berat | Publish / kg (IDR) | Agent / kg (IDR) | Rumus Total Publish (IDR) | Rumus Total Agent (IDR) | Komisi Agen (IDR) | Margin (%) |
|---|---|---|---:|---:|---|---|---|---:|
| **Malaysia Barat** | Non Garment / Garment | 1–5 kg | 72.500 | 57.500 | `72.500 × w` | `57.500 × w` | `15.000 × w` | **20,69%** |
| **Malaysia Barat** | Electronic | 1–5 kg | *base + flat* | *base + flat* | `72.500 × w + 150.000` | `57.500 × w + 125.000` | `15.000 × w + 25.000` | 17,98% – 19,51% |
| **Malaysia Timur** *(Sabah/Sarawak)* | Non Garment / Garment | 1–5 kg | 105.000 | 90.000 | `105.000 × w` | `90.000 × w` | `15.000 × w` | **14,29%** |
| **Malaysia Timur** | Electronic | 1–5 kg | *base + flat* | *base + flat* | `105.000 × w + 150.000` | `90.000 × w + 125.000` | `15.000 × w + 25.000` | 15,69% – 14,81% |
| **Singapura** | Non Garment / Garment | 1 kg | 85.000 | 72.500 | `85.000` | `72.500` | `12.500` | **14,71%** |
| **Singapura** | Non Garment / Garment | 2–5 kg | 65.000 | 50.000 | `65.000 × w` | `50.000 × w` | `15.000 × w` | **23,08%** |
| **Singapura** | Electronic | 1 kg / 2–5 kg | *base + flat* | *base + flat* | `base_pub + 150.000` | `base_agt + 125.000` | `base_kom + 25.000` | 15,96% – 21,05% |
| **Taiwan** | Non Garment / Garment | 1–5 kg | 90.000 | 67.500 | `90.000 × w` | `67.500 × w` | `22.500 × w` | **25,00%** |
| **Taiwan** | Extra / Sensitive | 1–5 kg | 125.000 | 100.000 | `125.000 × w` | `100.000 × w` | `25.000 × w` | **20,00%** |
| **Taiwan** | Electronic | 1–5 kg | *base + flat* | *base + flat* | `90.000 × w + 150.000` | `67.500 × w + 125.000` | `22.500 × w + 25.000` | 19,79% – 22,92% |
| **Korea Selatan** | Non Garment / Garment | 1 kg | 165.000 | 150.000 | `165.000` | `150.000` | `15.000` | **9,09%** |
| **Korea Selatan** | Non Garment / Garment | 2–4 kg | 130.000 | 115.000 | `130.000 × w` | `115.000 × w` | `15.000 × w` | **11,54%** |
| **Korea Selatan** | Electronic | 1 kg / 2–4 kg | *base + flat* | *base + flat* | `base_pub + 150.000` | `base_agt + 125.000` | `15.000 × w + 25.000` | 12,69% – 13,41% |
| **Australia** *(REGULER)* | Non Garment / Garment | 1 kg | 275.000 | 250.000 | `275.000` | `250.000` | `25.000` | **9,09%** |
| **Australia** *(REGULER)* | Non Garment / Garment | 2–4 kg | 225.000 | 200.000 | `225.000 × w` | `200.000 × w` | `25.000 × w` | **11,11%** |
| **Australia** *(PROMO)* | Semua Jenis *(termasuk Sensitive)* | 1 kg | 300.000 | 275.000 | `300.000` *(+150k Elec)* | `275.000` *(+125k Elec)* | `25.000` *(+25k Elec)* | **8,33%** *(11,11% Elec)* |
| **Australia** *(PROMO)* | Semua Jenis *(termasuk Sensitive)* | 2–4 kg | 225.000 | 200.000 | `225.000 × w` *(+150k Elec)* | `200.000 × w` *(+125k Elec)* | `25.000 × w` *(+25k Elec)* | **11,11%** *(11,9–12,5% Elec)* |
| **Kuwait** | Semua Jenis | — | *Tidak tersedia* | *Tidak tersedia* | — | — | — | — |

#### B. Layanan `EXPRESS` (4 Zona — Berlaku untuk Semua Jenis Paket)
Semua layanan `EXPRESS` memakai pola **Base Fee Kg Pertama + Tarif Marginal per Kg Berikutnya**, dengan **komisi universal Rp 25.000/kg** (+Rp 25.000 flat untuk Electronic):

| Zona Express | Negara Cakupan | Publish 1 kg | Publish +1 kg | Agent 1 kg | Agent +1 kg | Komisi (Non-Elec) | Margin Non-Elec (1–4/5 kg) | Margin Electronic (1–4/5 kg) |
|---|---|---:|---:|---:|---:|---|---:|---:|
| **Zona 1** | Singapura | 515.000 | +160.000 | 490.000 | +135.000 | `25.000 × w` | 4,85% – 10,82% | 7,52% – 11,49% |
| **Zona 2** | Malaysia Barat | 560.000 | +230.000 | 535.000 | +205.000 | `25.000 × w` | 4,46% – 8,45% | 7,04% – 9,20% |
| **Zona 3** | Taiwan, Korea Selatan, Australia | 705.000 | +250.000 | 680.000 | +225.000 | `25.000 × w` | 3,55% – 7,33% | 5,85% – 8,09% |
| **Zona 4** | Kuwait | 885.000 | +320.000 | 860.000 | +295.000 | `25.000 × w` | 2,82% – 5,42% | 4,83% – 6,27% |

*(Untuk `Malaysia Timur`, layanan `EXPRESS` tidak tersedia. Layanan `SPECIAL` tidak tersedia di seluruh 6 negara.)*

### 3.5 Tier Berat Grosir (≥ 6 kg) & Versi Tarif Historis (Dari Audit Excel)
Audit laporan 2025–2026 membuktikan bahwa **tarif mengalami penyesuaian dari waktu ke waktu** dan **terdapat tier diskon grosir untuk berat ≥ 6 kg**:

| Negara | Periode Efektif | Tier Berat | Agent Rate Teramati di Excel (IDR/kg) | Catatan |
|---|---|---|---|---|
| **Malaysia Barat** | Sep 2025 – Apr 2026 | 1–5 kg | `55.000/kg` (+125.000 Electronic) | Tarif lama sebelum kenaikan Mei 2026 |
| **Malaysia Barat** | Sep 2025 – Apr 2026 | ≥ 6 kg (6–7 kg) | `35.000/kg` | Tier grosir lama |
| **Malaysia Barat** | Mei 2026 – Sekarang | 1–5 kg | `57.500/kg` (+125.000 Electronic) | Cocok 100% dengan kalkulator saat ini |
| **Malaysia Barat** | Mei 2026 – Sekarang | ≥ 6 kg (7–11 kg) | `40.000/kg` | Tier grosir baru (turun dari 57,5k → 40k/kg) |
| **Singapura** | Jan 2026 – Apr 2026 | 1 kg | `60.000/kg` | Tarif 1 kg lama sebelum kenaikan Mei/Jun 2026 |
| **Singapura** | Mei 2026 – Sekarang | 1 kg | `72.500/kg` (+125.000 Electronic) | Cocok 100% dengan kalkulator saat ini |
| **Singapura** | Sep 2025 – Sekarang | 2–5 kg | `50.000/kg` | Stabil di 2026 |
| **Singapura** | Sep 2025 – Mar 2026 | ≥ 6 kg (6–13 kg) | `40.000/kg` | Tier grosir |
| **Taiwan** | Mei 2025 – Nov 2025 | 1–2 kg | `70.000/kg` (+125.000 Electronic) | Tarif 2025 |
| **Taiwan** | Sep 2025 – Okt 2026 | ≥ 3 / 8–10 kg | `60.000/kg` *(6 kg Okt 2026 = 70.000/kg)* | Tier berat / campuran barang |
| **Taiwan** | Jul 2026 | 1–3 kg | `62.500/kg` | Tarif transisi sebelum naik ke `67.500/kg` |
| **Taiwan** | Terbaru (Kalkulator) | 1–5 kg | `67.500/kg` (Sensitive `100.000/kg`) | Rate card terkini |
| **Kuwait** | Jul 2025 | 3 kg | Total `1.175.000` (`391.667/kg`) | Lebih murah Rp 275k dari Express 3 kg saat ini (`1.450.000`) |

> **Implikasi Desain:** Tabel `rate_cards` di database **wajib memiliki kolom `effective_from` dan `effective_to`** (versioning tarif) serta mendukung `min_weight_kg` dan `max_weight_kg` agar perubahan tarif di masa depan tidak merusak perhitungan laporan bulan-bulan sebelumnya.

---

## 4. Algoritma Reverse-Inference (`Ongkir` → Publish Rate & Komisi)

Saat file Excel diupload, kolom `Ongkir` (= `agent_rate`), `Destination`, `Weight (Kg)`, `Goods Description`, `Receiver Address`, `Receiver PostCode`, dan `Shipment Date` tersedia, tetapi `service_type`, `package_category`, dan `chargeable_weight` **tidak eksplisit**. Modul harus menjalankan algoritma deterministik berikut untuk setiap baris transaksi:

```text
FUNCTION inferShipmentFinancials(row, rateCards):
  1. zone = resolveZone(row.destination, row.receiver_postcode, row.receiver_address)
     // Misal MALAYSIA -> MALAYSIA_WEST atau MALAYSIA_EAST

  2. activeCards = filterRateCards(rateCards, zone, row.shipment_date)

  3. hasElectronicKeyword = regexMatch(
       row.goods_description,
       /\b(hp|handphone|iphone|samsung|vivo|xiaomi|oppo|phone|laptop|vape|pod|x\s*lim|electronic|vibrator|fan)\b/i
     )

  4. // Langkah A: Exact Match pada actual_weight (w = row.weight_kg)
     candidates = findExactAgentRateMatches(activeCards, w = row.weight_kg, target = row.ongkir)
     // Prioritaskan: (a) cocok dengan hasElectronicKeyword, (b) REGULER > PROMO > EXPRESS
     IF candidates found:
       RETURN { ...bestCandidate, chargeable_weight: row.weight_kg, match_confidence: "EXACT" }

  5. // Langkah B: Deteksi Berat Volumetrik (chargeable_weight > actual_weight)
     // Contoh nyata di data:
     // - Malaysia 4 kg (chocolate cookies) Ongkir 287.500 -> exact match 5 kg (5 * 57.500)
     // - Malaysia 1 kg (klakson/snack) Ongkir 115.000 -> exact match 2 kg (2 * 57.500)
     // - Singapore 3 kg (snack) Ongkir 250.000 -> exact match 5 kg (5 * 50.000)
     FOR w_vol IN (row.weight_kg + 1) .. (row.weight_kg + 10):
       volCandidates = findExactAgentRateMatches(activeCards, w = w_vol, target = row.ongkir)
       IF volCandidates found:
         RETURN { ...bestCandidate, chargeable_weight: w_vol, match_confidence: "VOLUMETRIC_INFERRED" }

  6. // Langkah C: Fallback Historical / Wholesale Tier (>= 6 kg)
     // Gunakan komisi per kg standar negara tersebut (jika diketahui) atau estimasi rata-rata margin zona
     fallbackCard = findNearestFallbackRule(rateCards, zone, row.weight_kg)
     IF fallbackCard exists:
       // Jika Electronic terdeteksi via keyword dan (ongkir - 125000) habis dibagi tarif/kg
       commission = computeEstimatedCommission(fallbackCard, row.weight_kg, hasElectronicKeyword)
       RETURN {
         agent_rate: row.ongkir,
         publish_rate: row.ongkir + commission,
         commission_rp: commission,
         match_confidence: "ESTIMATED_FALLBACK"
       }

  7. // Langkah D: Negara / Tarif Belum Terkonfigurasi
     RETURN {
       agent_rate: row.ongkir,
       publish_rate: NULL,
       commission_rp: NULL,
       match_confidence: "UNMATCHED"
     }
```

### Aturan UI untuk Transaksi `ESTIMATED_FALLBACK` atau `UNMATCHED`
- Tampilkan badge status estimasi (`Exact`, `Volumetric`, `Estimated`, `Unmatched`) pada tabel transaksi detail.
- Sediakan fitur **Manual Override** (mengubah `service_type`, `package_category`, `chargeable_weight`, atau `publish_rate` langsung per AWB) serta halaman **Rate Card Manager** agar admin bisa menambahkan tarif tier ≥ 6 kg atau negara baru tanpa perubahan kode.

---

## 5. Skema Data & Konfigurasi JSON (Referensi Implementasi)

### 5.1 Contoh Struktur `rate_cards` (JSON / Database)
```json
{
  "carrier": "CHOIR_EXPRESS",
  "agent_code": "CA46159",
  "electronic_surcharge": {
    "publish_flat": 150000,
    "agent_flat": 125000,
    "commission_flat": 25000
  },
  "rate_cards": [
    {
      "zone": "MALAYSIA_WEST",
      "service": "REGULER",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 5, "publish_per_kg": 72500, "agent_per_kg": 57500 },
        { "min_kg": 6, "max_kg": null, "publish_per_kg": null, "agent_per_kg": 40000, "note": "Publish rate tier >=6kg perlu konfirmasi admin" }
      ]
    },
    {
      "zone": "MALAYSIA_EAST",
      "service": "REGULER",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 5, "publish_per_kg": 105000, "agent_per_kg": 90000 }
      ]
    },
    {
      "zone": "SINGAPORE",
      "service": "REGULER",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 1, "publish_per_kg": 85000, "agent_per_kg": 72500 },
        { "min_kg": 2, "max_kg": 5, "publish_per_kg": 65000, "agent_per_kg": 50000 },
        { "min_kg": 6, "max_kg": null, "publish_per_kg": null, "agent_per_kg": 40000 }
      ]
    },
    {
      "zone": "TAIWAN",
      "service": "REGULER",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "ELECTRONIC"],
      "effective_from": "2026-08-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 5, "publish_per_kg": 90000, "agent_per_kg": 67500 }
      ]
    },
    {
      "zone": "TAIWAN",
      "service": "REGULER",
      "allowed_categories": ["EXTRA_SENSITIVE"],
      "effective_from": "2026-08-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 5, "publish_per_kg": 125000, "agent_per_kg": 100000 }
      ]
    },
    {
      "zone": "KOREA",
      "service": "REGULER",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 1, "publish_per_kg": 165000, "agent_per_kg": 150000 },
        { "min_kg": 2, "max_kg": 4, "publish_per_kg": 130000, "agent_per_kg": 115000 }
      ]
    },
    {
      "zone": "AUSTRALIA",
      "service": "REGULER",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 1, "publish_per_kg": 275000, "agent_per_kg": 250000 },
        { "min_kg": 2, "max_kg": 4, "publish_per_kg": 225000, "agent_per_kg": 200000 }
      ]
    },
    {
      "zone": "AUSTRALIA",
      "service": "PROMO",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "PER_KG_TIER",
      "tiers": [
        { "min_kg": 1, "max_kg": 1, "publish_per_kg": 300000, "agent_per_kg": 275000 },
        { "min_kg": 2, "max_kg": 4, "publish_per_kg": 225000, "agent_per_kg": 200000 }
      ]
    },
    {
      "zone": "SINGAPORE",
      "service": "EXPRESS",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "FIRST_KG_PLUS_NEXT_KG",
      "first_kg_publish": 515000,
      "next_kg_publish": 160000,
      "first_kg_agent": 490000,
      "next_kg_agent": 135000
    },
    {
      "zone": "MALAYSIA_WEST",
      "service": "EXPRESS",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "FIRST_KG_PLUS_NEXT_KG",
      "first_kg_publish": 560000,
      "next_kg_publish": 230000,
      "first_kg_agent": 535000,
      "next_kg_agent": 205000
    },
    {
      "zone": "TAIWAN",
      "service": "EXPRESS",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "FIRST_KG_PLUS_NEXT_KG",
      "first_kg_publish": 705000,
      "next_kg_publish": 250000,
      "first_kg_agent": 680000,
      "next_kg_agent": 225000
    },
    {
      "zone": "KOREA",
      "service": "EXPRESS",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "FIRST_KG_PLUS_NEXT_KG",
      "first_kg_publish": 705000,
      "next_kg_publish": 250000,
      "first_kg_agent": 680000,
      "next_kg_agent": 225000
    },
    {
      "zone": "AUSTRALIA",
      "service": "EXPRESS",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "FIRST_KG_PLUS_NEXT_KG",
      "first_kg_publish": 705000,
      "next_kg_publish": 250000,
      "first_kg_agent": 680000,
      "next_kg_agent": 225000
    },
    {
      "zone": "KUWAIT",
      "service": "EXPRESS",
      "allowed_categories": ["NON_GARMENT", "GARMENT", "EXTRA_SENSITIVE", "ELECTRONIC"],
      "effective_from": "2026-05-01",
      "effective_to": null,
      "pricing_mode": "FIRST_KG_PLUS_NEXT_KG",
      "first_kg_publish": 885000,
      "next_kg_publish": 320000,
      "first_kg_agent": 860000,
      "next_kg_agent": 295000
    }
  ]
}
```

### 5.2 Entitas Database Inti
1. **`monthly_uploads`**: `id`, `carrier`, `agent_code`, `report_month` (`YYYY-MM`, unique per carrier+agent), `filename`, `row_count`, `uploaded_at`.
2. **`shipments`**: `airwaybill` (PK), `upload_id` (FK), `shipment_date`, `connote_reff`, `destination`, `zone`, `actual_weight_kg`, `inferred_chargeable_kg`, `agent_rate_idr` (dari `Ongkir`), `inferred_service`, `inferred_category`, `estimated_publish_rate_idr`, `estimated_commission_idr`, `estimated_margin_pct`, `match_confidence`, `is_manual_override`, `goods_description`, `customs_value`, `status_normalized`, `last_status_date`, `shipper_name`, `receiver_name`, `receiver_postcode`, `receiver_address`.
3. **`rate_cards`**: Sesuai struktur JSON di atas, dikelola lewat halaman konfigurasi admin.

---

## 6. Spesifikasi KPI & Infografis Dashboard

### 6.1 KPI Summary Cards (Filterable per Bulan / Tahun / Negara)
- **Total Pengiriman:** Jumlah AWB (dengan perbandingan MoM / YoY).
- **Total Berat Aktual & Chargeable (Kg):** Beserta rata-rata berat/paket (baseline historis: **3,13 kg**, median **2 kg**).
- **Total Biaya Agen (`Agent Rate` / COGS):** Akumulasi eksak kolom `Ongkir`.
- **Estimasi Total Omzet (`Publish Rate`):** Akumulasi `estimated_publish_rate_idr` (tampilkan catatan jika ada baris `UNMATCHED`).
- **Estimasi Total Komisi Agen & Rata-rata Margin (%):** Akumulasi `estimated_commission_idr` dan `total_commission / total_publish * 100%`.
- **Delivery Success Rate:** `%` transaksi berstatus `DELIVERED`.

### 6.2 Visualisasi yang Direkomendasikan
1. **Tren Bulanan (Combo Bar + Line Chart):** Jumlah pengiriman, total berat (kg), dan total ongkir/komisi dari bulan ke bulan — **wajib menampilkan bulan dengan 0 transaksi** agar tren pertumbuhan terlihat jujur.
2. **Breakdown Destinasi (Horizontal Bar / World Map):** Ranking negara berdasarkan volume paket, total berat, biaya agen, dan estimasi komisi.
3. **Analisis Profitabilitas per Negara & Layanan (Bubble / Grouped Bar Chart):** Membandingkan volume paket vs persentase margin *(memperlihatkan bahwa Taiwan 25%, Singapura ≥2 kg 23,08%, dan Malaysia Barat 20,69% adalah rute paling menguntungkan secara margin, sementara rute Express 2,8%–10,8% jauh lebih tipis)*.
4. **Distribusi Berat Paket (Histogram):** Mengelompokkan `1 kg`, `2 kg`, `3–5 kg`, dan `≥ 6 kg` *(untuk memantau pergeseran ke tier diskon ≥ 2 kg atau grosir ≥ 6 kg; saat ini ~49% paket adalah 1 kg)*.
5. **Indikator Volumetrik & Electronic:** Persentase paket yang terkena *volumetric uplift* (`inferred_chargeable_kg > actual_weight_kg`) dan paket `Electronic` (+Rp 25k komisi flat).
6. **Top Repeat Shippers:** Agregasi `Shipper Name` (dinormalisasi uppercase & fuzzy-grouped) untuk memantau pelanggan korporat/rutin.
7. **Kalkulator Simulasi Tarif & Margin (Bonus Widget):** Menggunakan engine `rate_cards` yang sama agar admin bisa menyimulasikan publish rate, agent rate, dan komisi sebelum input order.

---

## 7. Batasan Data & Asumsi Terbuka (*Known Gaps*)

1. **Tier Berat ≥ 6 kg (`Publish Rate`):** Screenshot kalkulator yang dianalisis baru mencakup berat **1–5 kg** (1–4 kg untuk Korea Selatan, Australia, Kuwait). Dari Excel diketahui adanya diskon `Agent Rate` pada berat ≥ 6 kg (mis. Malaysia Barat Rp 40.000/kg, Singapura Rp 40.000/kg, Taiwan Rp 60.000/kg), namun `Publish Rate` dan nominal komisi untuk tier ≥ 6 kg belum tercapture — perlu disediakan form input di *Rate Card Manager*.
2. **Ekspansi Negara Baru:** Jika laporan bulan mendatang memuat negara di luar 6 negara saat ini, ingestion **tidak boleh gagal**; simpan transaksi dengan `match_confidence = "UNMATCHED"` dan tampilkan notifikasi *"Tarif negara [X] belum dikonfigurasi"* di dashboard.
3. **Surcharge Non-Standar / Promo Lokal:** Jika di masa depan terdapat biaya tambahan di luar Electronic (mis. *remote area*, asuransi, packing kayu), kolom `Ongkir` tidak akan cocok persis dengan tabel standar dan akan otomatis masuk ke status `ESTIMATED_FALLBACK` / `UNMATCHED` untuk ditinjau via *Manual Override*.
