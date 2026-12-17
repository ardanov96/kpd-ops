// ============================================================
// Choir Express Pricing & Reverse-Inference Engine
// Berdasarkan spesifikasi CHOIR_EXPRESS_BUSINESS_LOGIC.md
// ============================================================

export type ChoirServiceType = 'REGULER' | 'PROMO' | 'EXPRESS' | 'SPECIAL'
export type ChoirPackageCategory = 'NON_GARMENT' | 'GARMENT' | 'ELECTRONIC' | 'EXTRA_SENSITIVE'
export type ChoirMatchConfidence = 'EXACT' | 'VOLUMETRIC_INFERRED' | 'ESTIMATED_FALLBACK' | 'UNMATCHED'
export type ChoirPricingMode = 'PER_KG_TIER' | 'FIRST_KG_PLUS_NEXT_KG'

export interface ChoirRateTier {
  min_kg: number
  max_kg: number | null
  publish_per_kg: number | null
  agent_per_kg: number
}

export interface ChoirRateCard {
  id?: string
  seed_key?: string | null
  zone: string
  service: ChoirServiceType
  allowed_categories: ChoirPackageCategory[]
  effective_from: string // 'YYYY-MM-DD'
  effective_to: string | null // 'YYYY-MM-DD' | null
  pricing_mode: ChoirPricingMode
  tiers: ChoirRateTier[] | null
  first_kg_publish: number | null
  next_kg_publish: number | null
  first_kg_agent: number | null
  next_kg_agent: number | null
  electronic_publish_surcharge: number
  electronic_agent_surcharge: number
  fallback_commission_per_kg: number | null
  notes?: string | null
  aktif?: boolean
}

export interface ChoirZoneOption {
  zone: string
  label: string
  country: string
}

export const CHOIR_ZONES: ChoirZoneOption[] = [
  { zone: 'MALAYSIA_WEST', label: 'Malaysia Barat (Semenanjung)', country: 'MALAYSIA' },
  { zone: 'MALAYSIA_EAST', label: 'Malaysia Timur (Sabah / Sarawak)', country: 'MALAYSIA' },
  { zone: 'SINGAPORE', label: 'Singapura', country: 'SINGAPORE' },
  { zone: 'TAIWAN', label: 'Taiwan', country: 'TAIWAN' },
  { zone: 'KOREA', label: 'Korea Selatan', country: 'KOREA' },
  { zone: 'AUSTRALIA', label: 'Australia', country: 'AUSTRALIA' },
  { zone: 'KUWAIT', label: 'Kuwait', country: 'KUWAIT' },
]

export const CHOIR_SERVICES: ChoirServiceType[] = ['REGULER', 'EXPRESS', 'SPECIAL', 'PROMO']

export const CHOIR_CATEGORIES: Array<{ value: ChoirPackageCategory; label: string }> = [
  { value: 'NON_GARMENT', label: 'Non Garment (Umum)' },
  { value: 'GARMENT', label: 'Garment (Pakaian)' },
  { value: 'ELECTRONIC', label: 'Electronic (+Rp 150rb / +Rp 125rb)' },
  { value: 'EXTRA_SENSITIVE', label: 'Extra / Sensitive' },
]

// Default rate cards (mirror seed di migration 057) sebagai fallback bila tabel DB belum ada/kosong
export const DEFAULT_CHOIR_RATE_CARDS: ChoirRateCard[] = [
  {
    seed_key: 'MY_WEST_REG_2026_05', zone: 'MALAYSIA_WEST', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2026-05-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 5, publish_per_kg: 72500, agent_per_kg: 57500 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 40000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 15000, aktif: true,
  },
  {
    seed_key: 'MY_WEST_REG_2025_01', zone: 'MALAYSIA_WEST', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: '2026-04-30', pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 5, publish_per_kg: 70000, agent_per_kg: 55000 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 35000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 15000, aktif: true,
  },
  {
    seed_key: 'MY_EAST_REG_2025_01', zone: 'MALAYSIA_EAST', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [{ min_kg: 1, max_kg: 5, publish_per_kg: 105000, agent_per_kg: 90000 }],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 15000, aktif: true,
  },
  {
    seed_key: 'SG_REG_2026_05', zone: 'SINGAPORE', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2026-05-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 1, publish_per_kg: 85000, agent_per_kg: 72500 },
      { min_kg: 2, max_kg: 5, publish_per_kg: 65000, agent_per_kg: 50000 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 40000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 15000, aktif: true,
  },
  {
    seed_key: 'SG_REG_2025_01', zone: 'SINGAPORE', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: '2026-04-30', pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 1, publish_per_kg: 72500, agent_per_kg: 60000 },
      { min_kg: 2, max_kg: 5, publish_per_kg: 65000, agent_per_kg: 50000 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 40000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 15000, aktif: true,
  },
  {
    seed_key: 'TW_REG_2026_08', zone: 'TAIWAN', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2026-08-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 5, publish_per_kg: 90000, agent_per_kg: 67500 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 60000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 22500, aktif: true,
  },
  {
    seed_key: 'TW_REG_2026_07', zone: 'TAIWAN', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2026-07-01', effective_to: '2026-07-31', pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 5, publish_per_kg: 85000, agent_per_kg: 62500 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 60000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 22500, aktif: true,
  },
  {
    seed_key: 'TW_REG_2025_01', zone: 'TAIWAN', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: '2026-06-30', pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 5, publish_per_kg: 92500, agent_per_kg: 70000 },
      { min_kg: 6, max_kg: null, publish_per_kg: null, agent_per_kg: 60000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 22500, aktif: true,
  },
  {
    seed_key: 'TW_REG_SENS_2025_01', zone: 'TAIWAN', service: 'REGULER',
    allowed_categories: ['EXTRA_SENSITIVE'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [{ min_kg: 1, max_kg: 5, publish_per_kg: 125000, agent_per_kg: 100000 }],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'KR_REG_2025_01', zone: 'KOREA', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 1, publish_per_kg: 165000, agent_per_kg: 150000 },
      { min_kg: 2, max_kg: 4, publish_per_kg: 130000, agent_per_kg: 115000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 15000, aktif: true,
  },
  {
    seed_key: 'AU_REG_2025_01', zone: 'AUSTRALIA', service: 'REGULER',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 1, publish_per_kg: 275000, agent_per_kg: 250000 },
      { min_kg: 2, max_kg: 4, publish_per_kg: 225000, agent_per_kg: 200000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'AU_PROMO_2025_01', zone: 'AUSTRALIA', service: 'PROMO',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'PER_KG_TIER',
    tiers: [
      { min_kg: 1, max_kg: 1, publish_per_kg: 300000, agent_per_kg: 275000 },
      { min_kg: 2, max_kg: 4, publish_per_kg: 225000, agent_per_kg: 200000 },
    ],
    first_kg_publish: null, next_kg_publish: null, first_kg_agent: null, next_kg_agent: null,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'SG_EXP_2025_01', zone: 'SINGAPORE', service: 'EXPRESS',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'FIRST_KG_PLUS_NEXT_KG',
    tiers: null, first_kg_publish: 515000, next_kg_publish: 160000, first_kg_agent: 490000, next_kg_agent: 135000,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'MY_WEST_EXP_2025_01', zone: 'MALAYSIA_WEST', service: 'EXPRESS',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'FIRST_KG_PLUS_NEXT_KG',
    tiers: null, first_kg_publish: 560000, next_kg_publish: 230000, first_kg_agent: 535000, next_kg_agent: 205000,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'TW_EXP_2025_01', zone: 'TAIWAN', service: 'EXPRESS',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'FIRST_KG_PLUS_NEXT_KG',
    tiers: null, first_kg_publish: 705000, next_kg_publish: 250000, first_kg_agent: 680000, next_kg_agent: 225000,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'KR_EXP_2025_01', zone: 'KOREA', service: 'EXPRESS',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'FIRST_KG_PLUS_NEXT_KG',
    tiers: null, first_kg_publish: 705000, next_kg_publish: 250000, first_kg_agent: 680000, next_kg_agent: 225000,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'AU_EXP_2025_01', zone: 'AUSTRALIA', service: 'EXPRESS',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'FIRST_KG_PLUS_NEXT_KG',
    tiers: null, first_kg_publish: 705000, next_kg_publish: 250000, first_kg_agent: 680000, next_kg_agent: 225000,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
  {
    seed_key: 'KW_EXP_2025_01', zone: 'KUWAIT', service: 'EXPRESS',
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'EXTRA_SENSITIVE', 'ELECTRONIC'],
    effective_from: '2025-01-01', effective_to: null, pricing_mode: 'FIRST_KG_PLUS_NEXT_KG',
    tiers: null, first_kg_publish: 885000, next_kg_publish: 320000, first_kg_agent: 860000, next_kg_agent: 295000,
    electronic_publish_surcharge: 150000, electronic_agent_surcharge: 125000, fallback_commission_per_kg: 25000, aktif: true,
  },
]

// ─── Normalisasi Rate Card dari DB Row ───────────────────────────────────────
export function normalizeRateCardRow(row: any): ChoirRateCard {
  let categories: ChoirPackageCategory[] = ['NON_GARMENT', 'GARMENT', 'ELECTRONIC']
  if (Array.isArray(row.allowed_categories)) {
    categories = row.allowed_categories
  } else if (typeof row.allowed_categories === 'string') {
    try { categories = JSON.parse(row.allowed_categories) } catch { /* default */ }
  }

  let tiers: ChoirRateTier[] | null = null
  if (Array.isArray(row.tiers)) {
    tiers = row.tiers.map((t: any) => ({
      min_kg: Number(t.min_kg),
      max_kg: t.max_kg === null || t.max_kg === undefined || t.max_kg === '' ? null : Number(t.max_kg),
      publish_per_kg: t.publish_per_kg === null || t.publish_per_kg === undefined || t.publish_per_kg === '' ? null : Number(t.publish_per_kg),
      agent_per_kg: Number(t.agent_per_kg),
    }))
  } else if (typeof row.tiers === 'string' && row.tiers.trim()) {
    try {
      const parsed = JSON.parse(row.tiers)
      if (Array.isArray(parsed)) {
        tiers = parsed.map((t: any) => ({
          min_kg: Number(t.min_kg),
          max_kg: t.max_kg === null || t.max_kg === undefined ? null : Number(t.max_kg),
          publish_per_kg: t.publish_per_kg === null || t.publish_per_kg === undefined ? null : Number(t.publish_per_kg),
          agent_per_kg: Number(t.agent_per_kg),
        }))
      }
    } catch { /* ignore */ }
  }

  const toDateOnly = (v: any): string | null => {
    if (!v) return null
    if (v instanceof Date) return v.toISOString().slice(0, 10)
    return String(v).slice(0, 10)
  }

  return {
    id: row.id,
    seed_key: row.seed_key ?? null,
    zone: String(row.zone || '').trim().toUpperCase(),
    service: String(row.service || 'REGULER').trim().toUpperCase() as ChoirServiceType,
    allowed_categories: categories,
    effective_from: toDateOnly(row.effective_from) || '2025-01-01',
    effective_to: toDateOnly(row.effective_to),
    pricing_mode: (row.pricing_mode || 'PER_KG_TIER') as ChoirPricingMode,
    tiers,
    first_kg_publish: row.first_kg_publish != null ? Number(row.first_kg_publish) : null,
    next_kg_publish: row.next_kg_publish != null ? Number(row.next_kg_publish) : null,
    first_kg_agent: row.first_kg_agent != null ? Number(row.first_kg_agent) : null,
    next_kg_agent: row.next_kg_agent != null ? Number(row.next_kg_agent) : null,
    electronic_publish_surcharge: Number(row.electronic_publish_surcharge ?? 150000),
    electronic_agent_surcharge: Number(row.electronic_agent_surcharge ?? 125000),
    fallback_commission_per_kg: row.fallback_commission_per_kg != null ? Number(row.fallback_commission_per_kg) : null,
    notes: row.notes ?? null,
    aktif: row.aktif !== false,
  }
}

// ─── 1. Chargeable Weight ────────────────────────────────────────────────────
export function computeChargeableWeight(
  actualKg: number,
  lengthCm = 0,
  widthCm = 0,
  heightCm = 0
): { volumetricKg: number; chargeableKg: number } {
  const actual = Math.max(0, Number(actualKg) || 0)
  const l = Math.max(0, Number(lengthCm) || 0)
  const w = Math.max(0, Number(widthCm) || 0)
  const h = Math.max(0, Number(heightCm) || 0)
  const volumetricKg = l > 0 && w > 0 && h > 0 ? (l * w * h) / 5000 : 0
  const chargeableKg = Math.max(1, Math.ceil(Math.max(actual, volumetricKg)))
  return { volumetricKg, chargeableKg }
}

// ─── 2. Deteksi Zona Destinasi (termasuk Malaysia Barat vs Timur) ────────────
const MALAYSIA_EAST_KEYWORDS = [
  'SABAH', 'SARAWAK', 'KOTA KINABALU', 'KUCHING', 'MIRI',
  'SANDAKAN', 'TAWAU', 'SIBU', 'BINTULU', 'LABUAN',
]

export function normalizeDestination(destination: string): string {
  const raw = String(destination || '').trim().toUpperCase()
  if (raw === 'SOUTH KOREA' || raw === 'KOREA SELATAN' || raw === 'REPUBLIC OF KOREA') return 'KOREA'
  if (raw === 'SINGAPURA') return 'SINGAPORE'
  return raw
}

export function resolveChoirZone(
  destination: string,
  receiverPostcode?: string | null,
  receiverAddress?: string | null
): string {
  const dest = normalizeDestination(destination)
  if (dest === 'MALAYSIA_WEST' || dest === 'MALAYSIA_EAST') return dest
  if (dest !== 'MALAYSIA') return dest

  const pcMatch = String(receiverPostcode || '').trim().match(/\b(\d{5})\b/)
  if (pcMatch) {
    const code = parseInt(pcMatch[1], 10)
    if (
      (code >= 87000 && code <= 87999) || // Labuan
      (code >= 88000 && code <= 91999) || // Sabah
      (code >= 93000 && code <= 98999)    // Sarawak
    ) {
      return 'MALAYSIA_EAST'
    }
    if (code >= 1000 && code <= 86999) {
      return 'MALAYSIA_WEST'
    }
  }

  const addrUpper = String(receiverAddress || '').toUpperCase()
  if (MALAYSIA_EAST_KEYWORDS.some(kw => addrUpper.includes(kw))) {
    return 'MALAYSIA_EAST'
  }
  return 'MALAYSIA_WEST'
}

// ─── 3. Deteksi Keyword Electronic (dengan proteksi false-positive) ──────────
export function detectElectronicKeyword(goodsDescription?: string | null): boolean {
  let desc = String(goodsDescription || '').toLowerCase()
  if (!desc) return false

  // Hapus frasa aksesori yang bukan perangkat elektronik berbaterai
  desc = desc
    .replace(/\b(case|casing|cover|tempered\s*glass|charger\s*cable|kabel)\s*(hp|handphone|phone|iphone|samsung)\b/gi, ' ')
    .replace(/\b(hp|phone)\s*(case|casing|cover)\b/gi, ' ')

  // Jika hanya menyebut "liquid vape" tanpa device/pod/mod/x lim, bukan electronic
  const hasDeviceWord = /\b(pod|mod|device|x\s*lim|kit|pro\s*\d|starter)\b/i.test(desc)
  if (!hasDeviceWord) {
    desc = desc.replace(/\bliquid\s*vape\b|\bvape\s*liquid\b/gi, ' ')
  }

  return /\b(hp|handphone|iphone|samsung|vivo|xiaomi|oppo|phone|laptop|vape|pod|x\s*lim|electronic|vibrator|fan)\b/i.test(desc)
}

export function detectGarmentKeyword(goodsDescription?: string | null): boolean {
  const desc = String(goodsDescription || '')
  return /\b(t-?shirt|shirt|baju|dress|celana|pants|jacket|jaket|hoodie|sweater|kebaya|batik|kain|garment|clothing|apparel|pakaian)\b/i.test(desc)
}

// ─── 4. Kalkulasi Tarif dari 1 Rate Card ─────────────────────────────────────
export interface CalculatedCardRate {
  agentRate: number
  publishRate: number | null
  commissionRp: number | null
  marginPct: number | null
  isWholesaleEstimated?: boolean
}

export function calculateRateForCard(
  card: ChoirRateCard,
  chargeableKg: number,
  category: ChoirPackageCategory
): CalculatedCardRate | null {
  if (card.aktif === false) return null
  if (!card.allowed_categories.includes(category)) return null

  const w = Math.max(1, Math.ceil(chargeableKg))
  const isElec = category === 'ELECTRONIC'
  const elecAgt = isElec ? Number(card.electronic_agent_surcharge || 125000) : 0
  const elecPub = isElec ? Number(card.electronic_publish_surcharge || 150000) : 0

  if (card.pricing_mode === 'PER_KG_TIER') {
    const tiers = card.tiers || []
    const tier = tiers.find(t => w >= t.min_kg && (t.max_kg === null || w <= t.max_kg))
    if (!tier) return null

    const agentRate = Math.round(tier.agent_per_kg * w + elecAgt)
    if (tier.publish_per_kg === null || tier.publish_per_kg === undefined) {
      return {
        agentRate,
        publishRate: null,
        commissionRp: null,
        marginPct: null,
        isWholesaleEstimated: true,
      }
    }
    const publishRate = Math.round(tier.publish_per_kg * w + elecPub)
    const commissionRp = publishRate - agentRate
    const marginPct = publishRate > 0 ? Number(((commissionRp / publishRate) * 100).toFixed(2)) : 0
    return { agentRate, publishRate, commissionRp, marginPct }
  }

  if (card.pricing_mode === 'FIRST_KG_PLUS_NEXT_KG') {
    if (
      card.first_kg_agent == null ||
      card.next_kg_agent == null ||
      card.first_kg_publish == null ||
      card.next_kg_publish == null
    ) {
      return null
    }
    const agentRate = Math.round(card.first_kg_agent + Math.max(0, w - 1) * card.next_kg_agent + elecAgt)
    const publishRate = Math.round(card.first_kg_publish + Math.max(0, w - 1) * card.next_kg_publish + elecPub)
    const commissionRp = publishRate - agentRate
    const marginPct = publishRate > 0 ? Number(((commissionRp / publishRate) * 100).toFixed(2)) : 0
    return { agentRate, publishRate, commissionRp, marginPct }
  }

  return null
}

// ─── 5. Filter Rate Card Aktif Berdasarkan Zona & Tanggal ────────────────────
export function filterActiveRateCards(
  rateCards: ChoirRateCard[],
  zone: string,
  asOfDate: string
): ChoirRateCard[] {
  const z = zone.trim().toUpperCase()
  const dt = String(asOfDate || new Date().toISOString().slice(0, 10)).slice(0, 10)
  return rateCards.filter(c => {
    if (c.aktif === false) return false
    if (c.zone.toUpperCase() !== z) return false
    if (c.effective_from && dt < c.effective_from.slice(0, 10)) return false
    if (c.effective_to && dt > c.effective_to.slice(0, 10)) return false
    return true
  })
}

// ─── 6. Simulasi / Kalkulator Ongkir Internasional ───────────────────────────
export interface ChoirServiceQuote {
  service: ChoirServiceType
  available: boolean
  publishRate: number | null
  agentRate: number | null
  commissionRp: number | null
  marginPct: number | null
  isEstimated: boolean
  note?: string
}

export function quoteChoirShipping(params: {
  zone: string
  category: ChoirPackageCategory
  actualKg: number
  lengthCm?: number
  widthCm?: number
  heightCm?: number
  asOfDate?: string
  rateCards?: ChoirRateCard[]
}): {
  zone: string
  category: ChoirPackageCategory
  volumetricKg: number
  chargeableKg: number
  quotes: ChoirServiceQuote[]
} {
  const { volumetricKg, chargeableKg } = computeChargeableWeight(
    params.actualKg,
    params.lengthCm,
    params.widthCm,
    params.heightCm
  )
  const cards = params.rateCards && params.rateCards.length > 0 ? params.rateCards : DEFAULT_CHOIR_RATE_CARDS
  const asOf = params.asOfDate || new Date().toISOString().slice(0, 10)
  const active = filterActiveRateCards(cards, params.zone, asOf)

  const quotes: ChoirServiceQuote[] = CHOIR_SERVICES.map(service => {
    const matchingCards = active.filter(c => c.service === service && c.allowed_categories.includes(params.category))
    for (const card of matchingCards) {
      const calc = calculateRateForCard(card, chargeableKg, params.category)
      if (!calc) continue

      if (calc.publishRate !== null && calc.commissionRp !== null) {
        return {
          service,
          available: true,
          publishRate: calc.publishRate,
          agentRate: calc.agentRate,
          commissionRp: calc.commissionRp,
          marginPct: calc.marginPct,
          isEstimated: false,
        }
      }

      // Wholesale tier >= 6 kg (publish_per_kg belum dikonfirmasi → pakai fallback_commission_per_kg)
      if (card.fallback_commission_per_kg && card.fallback_commission_per_kg > 0) {
        const elecKom = params.category === 'ELECTRONIC' ? 25000 : 0
        const estKom = Math.round(card.fallback_commission_per_kg * chargeableKg + elecKom)
        const estPub = calc.agentRate + estKom
        const estMargin = estPub > 0 ? Number(((estKom / estPub) * 100).toFixed(2)) : 0
        return {
          service,
          available: true,
          publishRate: estPub,
          agentRate: calc.agentRate,
          commissionRp: estKom,
          marginPct: estMargin,
          isEstimated: true,
          note: 'Estimasi tier grosir >= 6 kg (publish rate resmi belum diinput)',
        }
      }
    }

    return {
      service,
      available: false,
      publishRate: null,
      agentRate: null,
      commissionRp: null,
      marginPct: null,
      isEstimated: false,
    }
  })

  return {
    zone: params.zone,
    category: params.category,
    volumetricKg,
    chargeableKg,
    quotes,
  }
}

// ─── 7. Reverse-Inference Engine (Ongkir Excel → Publish Rate & Komisi) ──────
export interface InferenceInput {
  destination: string
  receiverPostcode?: string | null
  receiverAddress?: string | null
  shipmentDate: string // 'YYYY-MM-DD'
  actualWeightKg: number
  agentRateIdr: number // kolom Ongkir dari Excel
  goodsDescription?: string | null
}

export interface InferenceResult {
  zone: string
  inferred_chargeable_kg: number
  inferred_service: ChoirServiceType | null
  inferred_category: ChoirPackageCategory | null
  estimated_publish_rate_idr: number | null
  estimated_commission_idr: number | null
  estimated_margin_pct: number | null
  match_confidence: ChoirMatchConfidence
}

const SERVICE_PRIORITY: Record<ChoirServiceType, number> = {
  REGULER: 1,
  PROMO: 2,
  EXPRESS: 3,
  SPECIAL: 4,
}

interface CandidateMatch {
  service: ChoirServiceType
  category: ChoirPackageCategory
  publishRate: number
  commissionRp: number
  marginPct: number
  score: number
}

function findExactMatches(
  activeCards: ChoirRateCard[],
  weightKg: number,
  targetAgentRate: number,
  hasElectronicKw: boolean,
  hasGarmentKw: boolean
): CandidateMatch[] {
  const matches: CandidateMatch[] = []
  const target = Math.round(targetAgentRate)

  for (const card of activeCards) {
    // Evaluasi kategori unik yang relevan (hindari duplikasi identik antara NON_GARMENT & GARMENT)
    const catsToTest: ChoirPackageCategory[] = []
    if (card.allowed_categories.includes('NON_GARMENT') || card.allowed_categories.includes('GARMENT')) {
      catsToTest.push(hasGarmentKw && card.allowed_categories.includes('GARMENT') ? 'GARMENT' : 'NON_GARMENT')
    }
    if (card.allowed_categories.includes('ELECTRONIC')) catsToTest.push('ELECTRONIC')
    if (card.allowed_categories.includes('EXTRA_SENSITIVE')) catsToTest.push('EXTRA_SENSITIVE')

    for (const cat of catsToTest) {
      const calc = calculateRateForCard(card, weightKg, cat)
      if (!calc || calc.publishRate === null || calc.commissionRp === null) continue
      if (Math.round(calc.agentRate) !== target) continue

      let score = 0
      // (a) Kecocokan keyword electronic paling diprioritaskan
      if (cat === 'ELECTRONIC' && hasElectronicKw) score += 100
      if (cat !== 'ELECTRONIC' && !hasElectronicKw) score += 80
      // (b) Prioritas layanan: REGULER > PROMO > EXPRESS > SPECIAL
      score += (5 - SERVICE_PRIORITY[card.service]) * 10
      // (c) Prefer Non-Garment/Garment dibanding Extra Sensitive saat tarif sama (mis. Australia Promo/Express)
      if (cat === 'NON_GARMENT' || cat === 'GARMENT') score += 5

      matches.push({
        service: card.service,
        category: cat,
        publishRate: calc.publishRate,
        commissionRp: calc.commissionRp,
        marginPct: calc.marginPct || 0,
        score,
      })
    }
  }

  return matches.sort((a, b) => b.score - a.score)
}

export function inferChoirShipmentFinancials(
  input: InferenceInput,
  rateCardsInput?: ChoirRateCard[]
): InferenceResult {
  const rateCards = rateCardsInput && rateCardsInput.length > 0 ? rateCardsInput : DEFAULT_CHOIR_RATE_CARDS
  const zone = resolveChoirZone(input.destination, input.receiverPostcode, input.receiverAddress)
  const wActual = Math.max(1, Math.ceil(Number(input.actualWeightKg) || 1))
  const agentRate = Math.round(Number(input.agentRateIdr) || 0)

  if (agentRate <= 0) {
    return {
      zone,
      inferred_chargeable_kg: wActual,
      inferred_service: null,
      inferred_category: null,
      estimated_publish_rate_idr: null,
      estimated_commission_idr: null,
      estimated_margin_pct: null,
      match_confidence: 'UNMATCHED',
    }
  }

  const activeCards = filterActiveRateCards(rateCards, zone, input.shipmentDate)
  const hasElectronicKw = detectElectronicKeyword(input.goodsDescription)
  const hasGarmentKw = detectGarmentKeyword(input.goodsDescription)

  // Langkah A: Exact Match pada actual_weight
  const exactMatches = findExactMatches(activeCards, wActual, agentRate, hasElectronicKw, hasGarmentKw)
  if (exactMatches.length > 0) {
    const best = exactMatches[0]
    return {
      zone,
      inferred_chargeable_kg: wActual,
      inferred_service: best.service,
      inferred_category: best.category,
      estimated_publish_rate_idr: best.publishRate,
      estimated_commission_idr: best.commissionRp,
      estimated_margin_pct: best.marginPct,
      match_confidence: 'EXACT',
    }
  }

  // Langkah B: Deteksi Berat Volumetrik (wActual + 1 .. wActual + 10)
  for (let wVol = wActual + 1; wVol <= wActual + 10; wVol++) {
    const volMatches = findExactMatches(activeCards, wVol, agentRate, hasElectronicKw, hasGarmentKw)
    if (volMatches.length > 0) {
      const best = volMatches[0]
      return {
        zone,
        inferred_chargeable_kg: wVol,
        inferred_service: best.service,
        inferred_category: best.category,
        estimated_publish_rate_idr: best.publishRate,
        estimated_commission_idr: best.commissionRp,
        estimated_margin_pct: best.marginPct,
        match_confidence: 'VOLUMETRIC_INFERRED',
      }
    }
  }

  // Langkah C: Fallback Historical / Wholesale Tier (>= 6 kg atau tarif historis zona terkonfigurasi)
  const zoneCards = activeCards.length > 0
    ? activeCards
    : rateCards.filter(c => c.aktif !== false && c.zone.toUpperCase() === zone.toUpperCase())

  if (zoneCards.length > 0) {
    // 1. Cari dulu apakah cocok persis dengan tier wholesale (publish_per_kg = null)
    const sortedZoneCards = [...zoneCards].sort(
      (a, b) => SERVICE_PRIORITY[a.service] - SERVICE_PRIORITY[b.service]
    )

    let matchedWholesaleCard: ChoirRateCard | null = null
    let wholesaleElec = false

    for (const card of sortedZoneCards) {
      if (card.pricing_mode !== 'PER_KG_TIER' || !card.tiers) continue
      const tier = card.tiers.find(t => wActual >= t.min_kg && (t.max_kg === null || wActual <= t.max_kg))
      if (!tier) continue
      if (Math.round(tier.agent_per_kg * wActual) === agentRate) {
        matchedWholesaleCard = card
        wholesaleElec = false
        break
      }
      if (
        hasElectronicKw &&
        card.allowed_categories.includes('ELECTRONIC') &&
        Math.round(tier.agent_per_kg * wActual + card.electronic_agent_surcharge) === agentRate
      ) {
        matchedWholesaleCard = card
        wholesaleElec = true
        break
      }
    }

    const fallbackCard = matchedWholesaleCard || sortedZoneCards.find(c => c.fallback_commission_per_kg && c.fallback_commission_per_kg > 0)
    if (fallbackCard && fallbackCard.fallback_commission_per_kg && fallbackCard.fallback_commission_per_kg > 0) {
      // Cek electronic pada non-matched wholesale: hanya jika tidak habis dibagi bulat 2500*w tetapi (agentRate - 125000) habis dibagi 2500*w
      let isElec = wholesaleElec
      if (!matchedWholesaleCard && hasElectronicKw && agentRate > fallbackCard.electronic_agent_surcharge) {
        const cleanBase = agentRate % (2500 * wActual) === 0
        const cleanMinusElec = (agentRate - fallbackCard.electronic_agent_surcharge) % (2500 * wActual) === 0
        if (!cleanBase && cleanMinusElec) {
          isElec = true
        }
      }

      const elecKom = isElec ? (fallbackCard.electronic_publish_surcharge - fallbackCard.electronic_agent_surcharge) : 0
      const commission = Math.round(fallbackCard.fallback_commission_per_kg * wActual + elecKom)
      const publishRate = agentRate + commission
      const marginPct = publishRate > 0 ? Number(((commission / publishRate) * 100).toFixed(2)) : 0
      const inferredCategory: ChoirPackageCategory = isElec
        ? 'ELECTRONIC'
        : hasGarmentKw
          ? 'GARMENT'
          : 'NON_GARMENT'

      return {
        zone,
        inferred_chargeable_kg: wActual,
        inferred_service: fallbackCard.service,
        inferred_category: inferredCategory,
        estimated_publish_rate_idr: publishRate,
        estimated_commission_idr: commission,
        estimated_margin_pct: marginPct,
        match_confidence: 'ESTIMATED_FALLBACK',
      }
    }
  }

  // Langkah D: Negara / Tarif belum terkonfigurasi → UNMATCHED (dihitung 0 di akunting/summary)
  return {
    zone,
    inferred_chargeable_kg: wActual,
    inferred_service: null,
    inferred_category: null,
    estimated_publish_rate_idr: null,
    estimated_commission_idr: null,
    estimated_margin_pct: null,
    match_confidence: 'UNMATCHED',
  }
}
