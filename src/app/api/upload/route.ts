import { NextRequest, NextResponse } from 'next/server'
import { query, withTransaction } from '@/lib/db'
import { parseXLSX } from '@/lib/parsers/xlsxParser'
import { requireAuth, isAuthError } from '@/lib/api/auth'

export async function POST(req: NextRequest) {
  const guard = await requireAuth(req)
  if (isAuthError(guard)) return guard
  const { profile } = guard

  try {
    const formData = await req.formData()
    const file = formData.get('file') as File
    const kurirId = formData.get('kurir_id') as string
    const periode = formData.get('periode') as string

    if (!file || !kurirId) {
      return NextResponse.json({ error: 'File dan ekspedisi wajib diisi' }, { status: 400 })
    }

    if (!periode || !/^\d{4}-\d{2}$/.test(periode)) {
      return NextResponse.json({
        error: 'Periode wajib dipilih dan harus dalam format YYYY-MM',
      }, { status: 400 })
    }

    // ✅ Lock check: moved below — needs outletId resolved first

    const kurirRes = await query('SELECT id, kode FROM kurir WHERE id = $1 LIMIT 1', [kurirId])
    if (kurirRes.rows.length === 0) {
      return NextResponse.json({ error: 'Ekspedisi tidak ditemukan' }, { status: 400 })
    }
    const kurirData = kurirRes.rows[0]

    if (kurirData.kode === 'JNE') {
      return NextResponse.json({
        error: 'Ekspedisi JNE harus diimport melalui endpoint PDF (/api/upload-jne).',
      }, { status: 400 })
    }

    if (kurirData.kode === 'CHOIR') {
      return NextResponse.json({
        error: 'Ekspedisi Choir Express harus diimport melalui endpoint khusus (/api/upload-choir).',
      }, { status: 400 })
    }

    if (!/\.(xlsx|xls|csv)$/i.test(file.name)) {
      return NextResponse.json({
        error: 'Format file harus .xlsx, .xls, atau .csv',
      }, { status: 400 })
    }

    const buffer = Buffer.from(await file.arrayBuffer())
    const { rows, errors, totalRows } = parseXLSX(buffer, kurirData.kode)

    if (rows.length === 0) {
      return NextResponse.json({ error: 'Tidak ada baris valid', details: errors }, { status: 400 })
    }

    const invalidDateRows = rows.filter(r => !r.tanggal || !/^\d{4}-\d{2}-\d{2}/.test(r.tanggal))
    if (invalidDateRows.length > 0) {
      return NextResponse.json({
        error: `${invalidDateRows.length} baris memiliki tanggal kosong/invalid. Periksa kolom Tanggal di file XLSX.`,
        invalidDateCount: invalidDateRows.length,
      }, { status: 400 })
    }

    const mismatchedRows = rows.filter(r => String(r.tanggal).slice(0, 7) !== periode)
    if (mismatchedRows.length > 0) {
      const periodsInFile = Array.from(new Set(
        rows.map(r => r.tanggal ? String(r.tanggal).slice(0, 7) : null).filter(Boolean)
      ))
      return NextResponse.json({
        error: `Terdapat ${mismatchedRows.length} baris dengan tanggal di luar periode ${periode}. Pilih periode yang sesuai dengan data, atau periksa file XLSX.`,
        periodeDipilih: periode,
        periodeDiFile: periodsInFile,
        mismatchedCount: mismatchedRows.length,
      }, { status: 400 })
    }

    // Resolve outlet_id dari session user, fallback ke outlet pertama jika
    // user tidak punya outlet_id (mis. owner default). Owner TIDAK boleh
    // upload ke outlet sembarangan — gunakan outlet_id dari session jika ada.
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

    // ✅ Lock check: tolak upload jika period sudah di-closing.
    // Pakai inline SQL (bukan function) supaya tetap bekerja meskipun
    // migration 021 belum dijalankan di DB.
    const lockRes = await query(
      `SELECT is_locked FROM periode_closing
       WHERE outlet_id = $1 AND periode = $2 LIMIT 1`,
      [outletId, periode]
    )
    if (lockRes.rows[0]?.is_locked === true) {
      return NextResponse.json({
        error: `Upload ditolak: periode ${periode} sudah di-closing. Buka periode terlebih dahulu jika perlu update data.`,
        rolledBack: true,
      }, { status: 403 })
    }

    const nomorSttList = rows.map(r => r.nomor_stt).filter(Boolean)
    let duplikatList: { stt: string; periode: string }[] = []

    if (nomorSttList.length > 0) {
      const existingRes = await query(
        'SELECT nomor_stt, to_char(tanggal, \'YYYY-MM\') as periode FROM transaksi WHERE kurir_id = $1 AND nomor_stt = ANY($2)',
        [kurirData.id, nomorSttList]
      )
      duplikatList = existingRes.rows.map(e => ({ stt: e.nomor_stt, periode: e.periode || '—' }))
    }

    let successRows = 0

    try {
      successRows = await withTransaction(async (run) => {
        let count = 0
        for (const row of rows) {
          await run(
            `INSERT INTO transaksi (
              outlet_id, kurir_id, nomor_stt, tanggal, jenis_kiriman, kota_tujuan, kecamatan_tujuan,
              nama_produk, komoditas, koli, berat_volume, berat_kotor, berat_kena_biaya,
              publish_rate, shipping_surcharge, forward_rate, biaya_asuransi, biaya_cod,
              total_sebelum_potongan, potongan, total_biaya, total_cod, diskon_booking,
              diskon_pickup, diskon_asuransi, diskon_forward_rate, bm, ppn, pph, status, raw_data
            ) VALUES (
              $1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14, $15, $16, $17, $18,
              $19, $20, $21, $22, $23, $24, $25, $26, $27, $28, $29, $30, $31
            )
            ON CONFLICT (kurir_id, nomor_stt) DO UPDATE SET
              tanggal = EXCLUDED.tanggal,
              jenis_kiriman = EXCLUDED.jenis_kiriman,
              kota_tujuan = EXCLUDED.kota_tujuan,
              kecamatan_tujuan = EXCLUDED.kecamatan_tujuan,
              nama_produk = EXCLUDED.nama_produk,
              komoditas = EXCLUDED.komoditas,
              koli = EXCLUDED.koli,
              berat_volume = EXCLUDED.berat_volume,
              berat_kotor = EXCLUDED.berat_kotor,
              berat_kena_biaya = EXCLUDED.berat_kena_biaya,
              publish_rate = EXCLUDED.publish_rate,
              shipping_surcharge = EXCLUDED.shipping_surcharge,
              forward_rate = EXCLUDED.forward_rate,
              biaya_asuransi = EXCLUDED.biaya_asuransi,
              biaya_cod = EXCLUDED.biaya_cod,
              total_sebelum_potongan = EXCLUDED.total_sebelum_potongan,
              potongan = EXCLUDED.potongan,
              total_biaya = EXCLUDED.total_biaya,
              total_cod = EXCLUDED.total_cod,
              diskon_booking = EXCLUDED.diskon_booking,
              diskon_pickup = EXCLUDED.diskon_pickup,
              diskon_asuransi = EXCLUDED.diskon_asuransi,
              diskon_forward_rate = EXCLUDED.diskon_forward_rate,
              bm = EXCLUDED.bm,
              ppn = EXCLUDED.ppn,
              pph = EXCLUDED.pph,
              status = EXCLUDED.status,
              raw_data = EXCLUDED.raw_data`,
            [
              outletId, kurirData.id, row.nomor_stt, row.tanggal, row.jenis_kiriman, row.kota_tujuan, row.kecamatan_tujuan,
              row.nama_produk, row.komoditas,
              Math.round(row.koli || 1),
              Number(row.berat_volume || 0),
              Number(row.berat_kotor || 0),
              Number(row.berat_kena_biaya || 0),
              Math.round(row.publish_rate || 0),
              Math.round(row.shipping_surcharge || 0),
              Math.round(row.forward_rate || 0),
              Math.round(row.biaya_asuransi || 0),
              Math.round(row.biaya_cod || 0),
              Math.round(row.total_sebelum_potongan || 0),
              Math.round(row.potongan || 0),
              Math.round(row.total_biaya || 0),
              Math.round(row.total_cod || 0),
              Math.round(row.diskon_booking || 0),
              Math.round(row.diskon_pickup || 0),
              Math.round(row.diskon_asuransi || 0),
              Math.round(row.diskon_forward_rate || 0),
              Math.round(row.bm || 0),
              Math.round(row.ppn || 0),
              Math.round(row.pph || 0),
              row.status,
              JSON.stringify(row.raw_data || {})
            ]
          )
          count++
        }
        return count
      })
    } catch (e: any) {
      console.error('[upload] transaksi insert rolled back:', e?.message)
      return NextResponse.json({
        error: `Insert transaksi gagal, semua baris di-rollback: ${e?.message}`,
        rolledBack: true,
      }, { status: 500 })
    }

    let aggregatePeriods: string[] = []
    const aggregateErrors: string[] = []
    if (successRows > 0) {
      const periodSet = new Set<string>()
      for (const row of rows) {
        if (!row.tanggal) continue
        const t = String(row.tanggal).slice(0, 7)
        if (/^\d{4}-\d{2}$/.test(t)) periodSet.add(t)
      }
      aggregatePeriods = Array.from(periodSet)
      for (const p of aggregatePeriods) {
        try {
          await query('SELECT fn_aggregate_income($1, $2)', [outletId, p])
        } catch (e: any) {
          console.error(`[upload] fn_aggregate_income(${p}) gagal:`, e?.message)
          aggregateErrors.push(`${p}: ${e?.message}`)
        }
      }
    }

    await query(
      `INSERT INTO upload_logs (kurir_id, outlet_id, filename, periode, total_rows, success_rows, error_rows, errors)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
      [
        kurirData.id, outletId, file.name, periode, totalRows, successRows,
        Math.max(0, totalRows - successRows), errors.length > 0 ? JSON.stringify(errors) : null
      ]
    )

    return NextResponse.json({
      success: true,
      totalRows,
      successRows,
      errorRows: errors.length,
      errors: errors.slice(0, 10),
      duplikat: duplikatList,
      duplikatCount: duplikatList.length,
      aggregatedPeriods: aggregatePeriods,
      aggregateErrors: aggregateErrors.length > 0 ? aggregateErrors : undefined,
    })

  } catch (err) {
    console.error('Upload error:', err)
    return NextResponse.json({ error: String(err) }, { status: 500 })
  }
}