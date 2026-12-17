import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db'
import {
  ChoirPackageCategory,
  DEFAULT_CHOIR_RATE_CARDS,
  normalizeRateCardRow,
  quoteChoirShipping,
} from '@/lib/pricing/choirPricingEngine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  try {
    const sp = req.nextUrl.searchParams
    const zone = String(sp.get('zone') || 'MALAYSIA_WEST').trim().toUpperCase()
    const category = String(sp.get('category') || 'NON_GARMENT').trim().toUpperCase() as ChoirPackageCategory
    const weight = Math.max(0.1, Number(sp.get('weight') || 1))
    const length = Math.max(0, Number(sp.get('length') || 0))
    const width = Math.max(0, Number(sp.get('width') || 0))
    const height = Math.max(0, Number(sp.get('height') || 0))

    let rateCards = DEFAULT_CHOIR_RATE_CARDS
    try {
      const res = await query('SELECT * FROM choir_rate_cards WHERE aktif = true ORDER BY effective_from DESC')
      if (res.rows.length > 0) {
        rateCards = res.rows.map(normalizeRateCardRow)
      }
    } catch {
      // Fallback ke default rate cards jika tabel belum dimigrasi
    }

    const result = quoteChoirShipping({
      zone,
      category,
      actualKg: weight,
      lengthCm: length,
      widthCm: width,
      heightCm: height,
      rateCards,
    })

    return NextResponse.json(result)
  } catch (err: any) {
    return NextResponse.json({ error: err?.message || 'Gagal menghitung estimasi ongkir Choir Express' }, { status: 500 })
  }
}
