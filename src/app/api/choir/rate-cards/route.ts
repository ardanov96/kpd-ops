import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { requireAuth, requireOwner, isAuthError } from '@/lib/api/auth'
import {
  DEFAULT_CHOIR_RATE_CARDS,
  inferChoirShipmentFinancials,
  normalizeRateCardRow,
} from '@/lib/pricing/choirPricingEngine'

export const dynamic = 'force-dynamic'

export async function GET(req: NextRequest) {
  const guard = await requireAuth(req)
  if (isAuthError(guard)) return guard

  try {
    const res = await query(
      `SELECT * FROM choir_rate_cards ORDER BY zone ASC, service ASC, effective_from DESC`
    )
    if (res.rows.length === 0) {
      return NextResponse.json({ rateCards: DEFAULT_CHOIR_RATE_CARDS, fromFallback: true })
    }
    return NextResponse.json({
      rateCards: res.rows.map(normalizeRateCardRow),
      fromFallback: false,
    })
  } catch (err: any) {
    console.warn('[choir/rate-cards GET] fallback:', err?.message)
    return NextResponse.json({ rateCards: DEFAULT_CHOIR_RATE_CARDS, fromFallback: true })
  }
}

export async function POST(req: NextRequest) {
  const guard = await requireOwner(req)
  if (isAuthError(guard)) return guard

  try {
    const body = await req.json()
    const zone = String(body.zone || '').trim().toUpperCase()
    const service = String(body.service || 'REGULER').trim().toUpperCase()
    const pricingMode = String(body.pricing_mode || 'PER_KG_TIER').trim().toUpperCase()
    const effectiveFrom = String(body.effective_from || '2026-01-01').slice(0, 10)
    const effectiveTo = body.effective_to ? String(body.effective_to).slice(0, 10) : null
    const allowedCategories = Array.isArray(body.allowed_categories) && body.allowed_categories.length > 0
      ? body.allowed_categories
      : ['NON_GARMENT', 'GARMENT', 'ELECTRONIC']

    if (!zone) {
      return NextResponse.json({ error: 'Zona negara wajib diisi' }, { status: 400 })
    }

    const res = await query(
      `INSERT INTO choir_rate_cards (
        zone, service, allowed_categories, effective_from, effective_to, pricing_mode,
        tiers, first_kg_publish, next_kg_publish, first_kg_agent, next_kg_agent,
        electronic_publish_surcharge, electronic_agent_surcharge, fallback_commission_per_kg,
        notes, aktif, updated_at
      ) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,NOW())
      RETURNING *`,
      [
        zone,
        service,
        JSON.stringify(allowedCategories),
        effectiveFrom,
        effectiveTo,
        pricingMode,
        pricingMode === 'PER_KG_TIER' ? JSON.stringify(body.tiers || []) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.first_kg_publish || 0) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.next_kg_publish || 0) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.first_kg_agent || 0) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.next_kg_agent || 0) : null,
        Number(body.electronic_publish_surcharge ?? 150000),
        Number(body.electronic_agent_surcharge ?? 125000),
        body.fallback_commission_per_kg != null && body.fallback_commission_per_kg !== ''
          ? Number(body.fallback_commission_per_kg)
          : null,
        body.notes ? String(body.notes).trim() : null,
        body.aktif !== false,
      ]
    )

    return NextResponse.json({ success: true, rateCard: normalizeRateCardRow(res.rows[0]) })
  } catch (err: any) {
    console.error('[choir/rate-cards POST] error:', err)
    return NextResponse.json({ error: err?.message || 'Gagal menyimpan rate card' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  const guard = await requireOwner(req)
  if (isAuthError(guard)) return guard

  try {
    const body = await req.json()

    // Action khusus: hitung ulang seluruh shipment non-override di periode belum locked
    if (body.action === 'reinfer') {
      const rcRes = await query('SELECT * FROM choir_rate_cards WHERE aktif = true ORDER BY effective_from DESC')
      const rateCards = rcRes.rows.length > 0 ? rcRes.rows.map(normalizeRateCardRow) : DEFAULT_CHOIR_RATE_CARDS

      const shipRes = await query(
        `SELECT cs.*
         FROM choir_shipments cs
         LEFT JOIN periode_closing pc
           ON pc.outlet_id = cs.outlet_id AND pc.periode = to_char(cs.shipment_date, 'YYYY-MM')
         WHERE cs.is_manual_override = false
           AND COALESCE(pc.is_locked, false) = false`
      )

      const touchedPeriods = new Set<string>()
      let updatedCount = 0

      for (const s of shipRes.rows) {
        const shipDate = s.shipment_date instanceof Date
          ? s.shipment_date.toISOString().slice(0, 10)
          : String(s.shipment_date).slice(0, 10)

        const inferred = inferChoirShipmentFinancials({
          destination: s.destination,
          receiverPostcode: s.receiver_postcode,
          receiverAddress: s.receiver_address,
          shipmentDate: shipDate,
          actualWeightKg: Number(s.actual_weight_kg || 1),
          agentRateIdr: Number(s.agent_rate_idr || 0),
          goodsDescription: s.goods_description,
        }, rateCards)

        await query(
          `UPDATE choir_shipments SET
            zone = $1,
            inferred_chargeable_kg = $2,
            inferred_service = $3,
            inferred_category = $4,
            estimated_publish_rate_idr = $5,
            estimated_commission_idr = $6,
            estimated_margin_pct = $7,
            match_confidence = $8,
            updated_at = NOW()
           WHERE id = $9`,
          [
            inferred.zone,
            inferred.inferred_chargeable_kg,
            inferred.inferred_service,
            inferred.inferred_category,
            inferred.estimated_publish_rate_idr,
            inferred.estimated_commission_idr,
            inferred.estimated_margin_pct,
            inferred.match_confidence,
            s.id,
          ]
        )

        touchedPeriods.add(`${s.outlet_id}|${shipDate.slice(0, 7)}`)
        updatedCount++
      }

      for (const key of touchedPeriods) {
        const [outletId, periode] = key.split('|')
        try {
          await query('SELECT fn_aggregate_income_choir($1, $2)', [outletId, periode])
        } catch (e: any) {
          console.warn(`[choir reinfer] aggregate ${periode} skipped:`, e?.message)
        }
      }

      return NextResponse.json({
        success: true,
        updatedCount,
        periodsAggregated: touchedPeriods.size,
      })
    }

    // Update 1 rate card by id
    const { id } = body
    if (!id) {
      return NextResponse.json({ error: 'ID rate card wajib diisi' }, { status: 400 })
    }

    const pricingMode = String(body.pricing_mode || 'PER_KG_TIER').trim().toUpperCase()
    const res = await query(
      `UPDATE choir_rate_cards SET
        zone = $1,
        service = $2,
        allowed_categories = $3,
        effective_from = $4,
        effective_to = $5,
        pricing_mode = $6,
        tiers = $7,
        first_kg_publish = $8,
        next_kg_publish = $9,
        first_kg_agent = $10,
        next_kg_agent = $11,
        electronic_publish_surcharge = $12,
        electronic_agent_surcharge = $13,
        fallback_commission_per_kg = $14,
        notes = $15,
        aktif = $16,
        updated_at = NOW()
       WHERE id = $17
       RETURNING *`,
      [
        String(body.zone || '').trim().toUpperCase(),
        String(body.service || 'REGULER').trim().toUpperCase(),
        JSON.stringify(body.allowed_categories || ['NON_GARMENT', 'GARMENT', 'ELECTRONIC']),
        String(body.effective_from || '2026-01-01').slice(0, 10),
        body.effective_to ? String(body.effective_to).slice(0, 10) : null,
        pricingMode,
        pricingMode === 'PER_KG_TIER' ? JSON.stringify(body.tiers || []) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.first_kg_publish || 0) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.next_kg_publish || 0) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.first_kg_agent || 0) : null,
        pricingMode === 'FIRST_KG_PLUS_NEXT_KG' ? Number(body.next_kg_agent || 0) : null,
        Number(body.electronic_publish_surcharge ?? 150000),
        Number(body.electronic_agent_surcharge ?? 125000),
        body.fallback_commission_per_kg != null && body.fallback_commission_per_kg !== ''
          ? Number(body.fallback_commission_per_kg)
          : null,
        body.notes ? String(body.notes).trim() : null,
        body.aktif !== false,
        id,
      ]
    )

    if (res.rows.length === 0) {
      return NextResponse.json({ error: 'Rate card tidak ditemukan' }, { status: 404 })
    }

    return NextResponse.json({ success: true, rateCard: normalizeRateCardRow(res.rows[0]) })
  } catch (err: any) {
    console.error('[choir/rate-cards PUT] error:', err)
    return NextResponse.json({ error: err?.message || 'Gagal mengupdate rate card' }, { status: 500 })
  }
}

export async function DELETE(req: NextRequest) {
  const guard = await requireOwner(req)
  if (isAuthError(guard)) return guard

  try {
    const id = req.nextUrl.searchParams.get('id')
    if (!id) {
      return NextResponse.json({ error: 'Parameter id wajib diisi' }, { status: 400 })
    }

    await query('DELETE FROM choir_rate_cards WHERE id = $1', [id])
    return NextResponse.json({ success: true })
  } catch (err: any) {
    console.error('[choir/rate-cards DELETE] error:', err)
    return NextResponse.json({ error: err?.message || 'Gagal menghapus rate card' }, { status: 500 })
  }
}
