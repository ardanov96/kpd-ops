import { NextRequest, NextResponse } from 'next/server'
import { query, withTransaction } from '@/lib/db'
import { requireAuth, isAuthError } from '@/lib/api/auth'
import { parseChoirXlsx } from '@/lib/parsers/choirXlsxParser'
import {
  ChoirRateCard,
  DEFAULT_CHOIR_RATE_CARDS,
  normalizeRateCardRow,
} from '@/lib/pricing/choirPricingEngine'

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req)
  if (isAuthError(guard)) return guard
  const { profile } = guard

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File
    const kurirId = formData.get('kurir_id') as string
    const periodeManual = String(formData.get('periode') || '').trim()

    if (!file || !kurirId) {
      return NextResponse.json({ error: 'File dan ekspedisi wajib diisi' }, { status: 400 })
    }

    const lowerName = file.name.toLowerCase()
    if (!lowerName.endsWith('.xlsx') && !lowerName.endsWith('.xls')) {
      return NextResponse.json({ error: 'Choir Express hanya menerima file Excel (.xlsx / .xls)' }, { status: 400 })
    }

    // Validasi kurir benar-benar CHOIR
    const kurirRes = await query('SELECT id, kode, nama FROM kurir WHERE id = $1 LIMIT 1', [kurirId])
    if (kurirRes.rows.length === 0) {
      return NextResponse.json({ error: 'Ekspedisi tidak ditemukan' }, { status: 400 })
    }
    const kurirData = kurirRes.rows[0]
    if (kurirData.kode !== 'CHOIR') {
      return NextResponse.json({
        error: `Endpoint ini khusus Choir Express. Kurir '${kurirData.nama}' tidak cocok.`,
      }, { status: 400 })
    }

    // Resolve outlet_id
    let outletId: string | null = profile.outlet_id ?? null
    if (!outletId) {
      const outletRes = await query('SELECT id FROM outlets ORDER BY created_at ASC LIMIT 1')
      outletId = outletRes.rows[0]?.id ?? null
    }
    if (!outletId) {
      return NextResponse.json({
        error: 'Outlet belum ada di database. Silakan buat outlet terlebih dahulu.',
      }, { status: 400 })
    }

    // Load rate cards dari DB (fallback ke default jika kosong/belum dimigrasi)
    let rateCards: ChoirRateCard[] = DEFAULT_CHOIR_RATE_CARDS
    try {
      const rcRes = await query(
        `SELECT * FROM choir_rate_cards
         WHERE aktif = true AND (outlet_id IS NULL OR outlet_id = $1)
         ORDER BY effective_from DESC`,
        [outletId]
      )
      if (rcRes.rows.length > 0) {
        rateCards = rcRes.rows.map(normalizeRateCardRow)
      }
    } catch (e: any) {
      console.warn('[upload-choir] fallback ke DEFAULT_CHOIR_RATE_CARDS:', e?.message)
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    let parseResult
    try {
      parseResult = parseChoirXlsx(buffer, file.name, rateCards)
    } catch (e: any) {
      return NextResponse.json({ error: e?.message || 'Gagal membaca file Excel Choir Express' }, { status: 400 })
    }

    const { rows, errors, warnings, totalRows, isEmptyMonth, agentCodeHint, reportMonthHint, unmatchedCountries } = parseResult

    // Resolve periode: prioritas input user -> nama file -> derived dari baris data
    const periodsInRows = Array.from(
      new Set(rows.map(r => r.shipment_date.slice(0, 7)).filter(p => /^\d{4}-\d{2}$/.test(p)))
    )
    if (periodsInRows.length > 1) {
      return NextResponse.json({
        error: `File mengandung transaksi dari ${periodsInRows.length} periode (${periodsInRows.join(', ')}). Upload 1 file per bulan.`,
        periodsInRows,
      }, { status: 400 })
    }

    const periode = periodeManual || reportMonthHint || periodsInRows[0] || ''
    if (!periode || !/^\d{4}-\d{2}$/.test(periode)) {
      return NextResponse.json({
        error: 'Periode (YYYY-MM) tidak terdeteksi dari nama file maupun data. Silakan pilih periode secara manual.',
      }, { status: 400 })
    }

    if (periodsInRows.length === 1 && periodsInRows[0] !== periode) {
      return NextResponse.json({
        error: `Tanggal pengiriman pada file (${periodsInRows[0]}) tidak cocok dengan periode dipilih (${periode}).`,
        periodeDipilih: periode,
        periodeDiFile: periodsInRows,
      }, { status: 400 })
    }

    // Lock check: tolak upload jika periode sudah di-closing
    const lockRes = await query(
      `SELECT is_locked FROM periode_closing WHERE outlet_id = $1 AND periode = $2 LIMIT 1`,
      [outletId, periode]
    )
    if (lockRes.rows[0]?.is_locked === true) {
      return NextResponse.json({
        error: `Upload ditolak: periode ${periode} sudah di-closing. Buka periode terlebih dahulu jika perlu update data.`,
        rolledBack: true,
      }, { status: 403 })
    }

    // Cek duplikat AWB
    const awbList = rows.map(r => r.airwaybill)
    let duplikatList: Array<{ stt: string; periode: string }> = []
    if (awbList.length > 0) {
      const existingRes = await query(
        `SELECT airwaybill, report_month FROM choir_shipments
         WHERE outlet_id = $1 AND kurir_id = $2 AND airwaybill = ANY($3)`,
        [outletId, kurirData.id, awbList]
      )
      duplikatList = existingRes.rows.map(e => ({
        stt: e.airwaybill,
        periode: e.report_month || periode,
      }))
    }

    let successRows = 0
    try {
      successRows = await withTransaction(async (run) => {
        // 1. Upsert monthly upload record (termasuk bulan 0 transaksi!)
        const uploadRes = await run(
          `INSERT INTO choir_monthly_uploads (outlet_id, kurir_id, agent_code, report_month, filename, shipment_count, uploaded_at)
           VALUES ($1, $2, $3, $4, $5, $6, NOW())
           ON CONFLICT (outlet_id, kurir_id, report_month) DO UPDATE SET
             agent_code = EXCLUDED.agent_code,
             filename = EXCLUDED.filename,
             shipment_count = EXCLUDED.shipment_count,
             uploaded_at = NOW()
           RETURNING id`,
          [outletId, kurirData.id, agentCodeHint || 'CA46159', periode, file.name, rows.length]
        )
        const uploadId = uploadRes.rows[0]?.id

        let count = 0
        for (const row of rows) {
          // Upsert per AWB: jika is_manual_override = true, pertahankan angka finansial override
          await run(
            `INSERT INTO choir_shipments (
              outlet_id, kurir_id, upload_id, airwaybill, connote_reff, report_month, shipment_date,
              agent_code, shipper_raw, shipper_name, shipper_address, shipper_phone,
              receiver_name, receiver_phone, receiver_address, receiver_postcode,
              destination, zone, actual_weight_kg, inferred_chargeable_kg,
              goods_description, customs_value, status_normalized, last_status_date,
              lead_time_days, is_lead_time_anomaly, agent_rate_idr,
              inferred_service, inferred_category, estimated_publish_rate_idr,
              estimated_commission_idr, estimated_margin_pct, match_confidence,
              is_manual_override, raw_data, updated_at
            ) VALUES (
              $1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,
              $17,$18,$19,$20,$21,$22,$23,$24,$25,$26,$27,$28,$29,$30,$31,$32,$33,false,$34,NOW()
            )
            ON CONFLICT (outlet_id, kurir_id, airwaybill) DO UPDATE SET
              upload_id = EXCLUDED.upload_id,
              connote_reff = EXCLUDED.connote_reff,
              report_month = EXCLUDED.report_month,
              shipment_date = EXCLUDED.shipment_date,
              agent_code = EXCLUDED.agent_code,
              shipper_raw = EXCLUDED.shipper_raw,
              shipper_name = EXCLUDED.shipper_name,
              shipper_address = EXCLUDED.shipper_address,
              shipper_phone = EXCLUDED.shipper_phone,
              receiver_name = EXCLUDED.receiver_name,
              receiver_phone = EXCLUDED.receiver_phone,
              receiver_address = EXCLUDED.receiver_address,
              receiver_postcode = EXCLUDED.receiver_postcode,
              destination = EXCLUDED.destination,
              zone = EXCLUDED.zone,
              actual_weight_kg = EXCLUDED.actual_weight_kg,
              goods_description = EXCLUDED.goods_description,
              customs_value = EXCLUDED.customs_value,
              status_normalized = EXCLUDED.status_normalized,
              last_status_date = EXCLUDED.last_status_date,
              lead_time_days = EXCLUDED.lead_time_days,
              is_lead_time_anomaly = EXCLUDED.is_lead_time_anomaly,
              agent_rate_idr = EXCLUDED.agent_rate_idr,
              inferred_chargeable_kg = CASE WHEN choir_shipments.is_manual_override THEN choir_shipments.inferred_chargeable_kg ELSE EXCLUDED.inferred_chargeable_kg END,
              inferred_service = CASE WHEN choir_shipments.is_manual_override THEN choir_shipments.inferred_service ELSE EXCLUDED.inferred_service END,
              inferred_category = CASE WHEN choir_shipments.is_manual_override THEN choir_shipments.inferred_category ELSE EXCLUDED.inferred_category END,
              estimated_publish_rate_idr = CASE WHEN choir_shipments.is_manual_override THEN choir_shipments.estimated_publish_rate_idr ELSE EXCLUDED.estimated_publish_rate_idr END,
              estimated_commission_idr = CASE
                WHEN choir_shipments.is_manual_override AND choir_shipments.estimated_publish_rate_idr IS NOT NULL
                  THEN choir_shipments.estimated_publish_rate_idr - EXCLUDED.agent_rate_idr
                WHEN choir_shipments.is_manual_override
                  THEN choir_shipments.estimated_commission_idr
                ELSE EXCLUDED.estimated_commission_idr
              END,
              estimated_margin_pct = CASE
                WHEN choir_shipments.is_manual_override AND choir_shipments.estimated_publish_rate_idr > 0
                  THEN ROUND(((choir_shipments.estimated_publish_rate_idr - EXCLUDED.agent_rate_idr) / choir_shipments.estimated_publish_rate_idr) * 100, 2)
                WHEN choir_shipments.is_manual_override
                  THEN choir_shipments.estimated_margin_pct
                ELSE EXCLUDED.estimated_margin_pct
              END,
              match_confidence = CASE WHEN choir_shipments.is_manual_override THEN choir_shipments.match_confidence ELSE EXCLUDED.match_confidence END,
              raw_data = EXCLUDED.raw_data,
              updated_at = NOW()`,
            [
              outletId, kurirData.id, uploadId, row.airwaybill, row.connote_reff, periode, row.shipment_date,
              row.agent_code, row.shipper_raw, row.shipper_name, row.shipper_address, row.shipper_phone,
              row.receiver_name, row.receiver_phone, row.receiver_address, row.receiver_postcode,
              row.destination, row.zone, row.actual_weight_kg, row.inferred_chargeable_kg,
              row.goods_description, row.customs_value, row.status_normalized, row.last_status_date,
              row.lead_time_days, row.is_lead_time_anomaly, row.agent_rate_idr,
              row.inferred_service, row.inferred_category, row.estimated_publish_rate_idr,
              row.estimated_commission_idr, row.estimated_margin_pct, row.match_confidence,
              JSON.stringify(row.raw_data || {}),
            ]
          )
          count++
        }
        return count
      })
    } catch (e: any) {
      console.error('[upload-choir] transaction rolled back:', e?.message)
      return NextResponse.json({
        error: `Insert Choir Express gagal, semua baris di-rollback: ${e?.message}`,
        rolledBack: true,
      }, { status: 500 })
    }

    // Aggregate ke transaksi_keuangan (Akun 4100, sumber = 'CHOIR')
    const aggregateWarnings = [...warnings]
    try {
      await query('SELECT fn_aggregate_income_choir($1, $2)', [outletId, periode])
    } catch (e: any) {
      console.error(`[upload-choir] fn_aggregate_income_choir(${periode}) gagal:`, e?.message)
      aggregateWarnings.push(`Aggregate akunting Choir gagal: ${e?.message}`)
    }

    await query(
      `INSERT INTO upload_logs (outlet_id, kurir_id, filename, periode, total_rows, success_rows, error_rows, errors)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        outletId, kurirData.id, file.name, periode, totalRows, successRows,
        Math.max(0, totalRows - successRows),
        errors.length > 0 ? JSON.stringify(errors.slice(0, 20)) : null,
      ]
    )

    // Ringkasan confidence untuk feedback UI
    const confidenceSummary = {
      EXACT: rows.filter(r => r.match_confidence === 'EXACT').length,
      VOLUMETRIC_INFERRED: rows.filter(r => r.match_confidence === 'VOLUMETRIC_INFERRED').length,
      ESTIMATED_FALLBACK: rows.filter(r => r.match_confidence === 'ESTIMATED_FALLBACK').length,
      UNMATCHED: rows.filter(r => r.match_confidence === 'UNMATCHED').length,
    }

    return NextResponse.json({
      success: true,
      isEmptyMonth,
      periodeUsed: periode,
      periodeHint: reportMonthHint,
      agentCode: agentCodeHint,
      totalRows,
      successRows,
      errorRows: errors.length,
      errors: errors.slice(0, 10),
      warnings: aggregateWarnings,
      unmatchedCountries,
      confidenceSummary,
      duplikat: duplikatList,
      duplikatCount: duplikatList.length,
    })
  } catch (err) {
    console.error('Choir upload error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}
