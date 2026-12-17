import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { requireOwner, isAuthError } from '@/lib/api/auth'
import {
  ChoirPackageCategory,
  ChoirServiceType,
  DEFAULT_CHOIR_RATE_CARDS,
  inferChoirShipmentFinancials,
  normalizeRateCardRow,
} from '@/lib/pricing/choirPricingEngine'

export async function PATCH(
  req: NextRequest,
  context: { params: Promise<{ id: string }> }
) {
  const guard = await requireOwner(req)
  if (isAuthError(guard)) return guard

  try {
    const { id } = await context.params
    const body = await req.json()

    const existingRes = await query(
      'SELECT * FROM choir_shipments WHERE id = $1 LIMIT 1',
      [id]
    )
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: 'Pengiriman Choir Express tidak ditemukan' }, { status: 404 })
    }
    const existing = existingRes.rows[0]
    const periode = String(existing.shipment_date instanceof Date
      ? existing.shipment_date.toISOString().slice(0, 7)
      : String(existing.shipment_date).slice(0, 7))

    // Lock check
    const lockRes = await query(
      `SELECT is_locked FROM periode_closing WHERE outlet_id = $1 AND periode = $2 LIMIT 1`,
      [existing.outlet_id, periode]
    )
    if (lockRes.rows[0]?.is_locked === true) {
      return NextResponse.json({
        error: `Override ditolak: periode ${periode} sudah di-closing. Buka periode terlebih dahulu.`,
      }, { status: 403 })
    }

    // Mode reset override: hitung ulang dari rate card
    if (body.reset_override === true) {
      const rcRes = await query(
        `SELECT * FROM choir_rate_cards WHERE aktif = true AND (outlet_id IS NULL OR outlet_id = $1)`,
        [existing.outlet_id]
      )
      const rateCards = rcRes.rows.length > 0 ? rcRes.rows.map(normalizeRateCardRow) : DEFAULT_CHOIR_RATE_CARDS
      const shipDateStr = existing.shipment_date instanceof Date
        ? existing.shipment_date.toISOString().slice(0, 10)
        : String(existing.shipment_date).slice(0, 10)

      const inferred = inferChoirShipmentFinancials({
        destination: existing.destination,
        receiverPostcode: existing.receiver_postcode,
        receiverAddress: existing.receiver_address,
        shipmentDate: shipDateStr,
        actualWeightKg: Number(existing.actual_weight_kg || 1),
        agentRateIdr: Number(existing.agent_rate_idr || 0),
        goodsDescription: existing.goods_description,
      }, rateCards)

      const updated = await query(
        `UPDATE choir_shipments SET
          inferred_chargeable_kg = $1,
          inferred_service = $2,
          inferred_category = $3,
          estimated_publish_rate_idr = $4,
          estimated_commission_idr = $5,
          estimated_margin_pct = $6,
          match_confidence = $7,
          is_manual_override = false,
          override_notes = NULL,
          updated_at = NOW()
         WHERE id = $8
         RETURNING *`,
        [
          inferred.inferred_chargeable_kg,
          inferred.inferred_service,
          inferred.inferred_category,
          inferred.estimated_publish_rate_idr,
          inferred.estimated_commission_idr,
          inferred.estimated_margin_pct,
          inferred.match_confidence,
          id,
        ]
      )

      await query('SELECT fn_aggregate_income_choir($1, $2)', [existing.outlet_id, periode])
      return NextResponse.json({ success: true, shipment: updated.rows[0] })
    }

    // Manual override
    const agentRate = Number(existing.agent_rate_idr || 0)
    const publishRate = body.estimated_publish_rate_idr !== undefined && body.estimated_publish_rate_idr !== null && body.estimated_publish_rate_idr !== ''
      ? Math.round(Number(body.estimated_publish_rate_idr))
      : null

    if (publishRate !== null && (isNaN(publishRate) || publishRate < 0)) {
      return NextResponse.json({ error: 'Publish rate harus berupa angka >= 0' }, { status: 400 })
    }

    const chargeableKg = body.inferred_chargeable_kg !== undefined && body.inferred_chargeable_kg !== ''
      ? Number(body.inferred_chargeable_kg)
      : Number(existing.inferred_chargeable_kg || existing.actual_weight_kg || 1)

    const service = (body.inferred_service || existing.inferred_service || null) as ChoirServiceType | null
    const category = (body.inferred_category || existing.inferred_category || null) as ChoirPackageCategory | null
    const overrideNotes = body.override_notes !== undefined ? String(body.override_notes || '').trim() || null : existing.override_notes

    const commission = publishRate !== null ? publishRate - agentRate : null
    const marginPct = publishRate && publishRate > 0 && commission !== null
      ? Number(((commission / publishRate) * 100).toFixed(2))
      : null
    const confidence = publishRate !== null ? 'EXACT' : 'UNMATCHED'

    const updated = await query(
      `UPDATE choir_shipments SET
        inferred_chargeable_kg = $1,
        inferred_service = $2,
        inferred_category = $3,
        estimated_publish_rate_idr = $4,
        estimated_commission_idr = $5,
        estimated_margin_pct = $6,
        match_confidence = $7,
        is_manual_override = true,
        override_notes = $8,
        updated_at = NOW()
       WHERE id = $9
       RETURNING *`,
      [
        chargeableKg,
        service,
        category,
        publishRate,
        commission,
        marginPct,
        confidence,
        overrideNotes,
        id,
      ]
    )

    // Re-aggregate akunting periode terkait
    await query('SELECT fn_aggregate_income_choir($1, $2)', [existing.outlet_id, periode])

    return NextResponse.json({ success: true, shipment: updated.rows[0] })
  } catch (err: any) {
    console.error('[choir/shipments PATCH] error:', err)
    return NextResponse.json({ error: err?.message || 'Gagal mengupdate pengiriman Choir' }, { status: 500 })
  }
}
