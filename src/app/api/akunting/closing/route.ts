import { NextRequest, NextResponse } from 'next/server'
import { query } from '@/lib/db'
import { requireOwner, isAuthError } from '@/lib/api/auth'
import { apiBadRequest, apiError, apiOk } from '@/lib/api/response'

export const dynamic = 'force-dynamic'

export async function POST(req: NextRequest) {
  const guard = await requireOwner(req)
  if (isAuthError(guard)) return guard
  const { profile } = guard

  let body: any
  try {
    body = await req.json()
  } catch {
    return apiBadRequest('Body harus JSON')
  }
  const { outlet_id, periode } = body

  if (!outlet_id) return apiBadRequest('outlet_id wajib')
  if (!periode || !/^\d{4}-\d{2}$/.test(periode)) {
    return apiBadRequest('periode harus YYYY-MM')
  }

  if (profile.role !== 'owner' && profile.outlet_id !== outlet_id) {
    return NextResponse.json({ error: 'Akses ditolak ke outlet ini' }, { status: 403 })
  }

  try {
    await query('SELECT fn_closing_periode($1, $2, $3)', [outlet_id, periode, profile.id])

    const res = await query(
      'SELECT * FROM periode_closing WHERE outlet_id = $1 AND periode = $2 LIMIT 1',
      [outlet_id, periode]
    )

    const closing = res.rows[0]

    return apiOk({
      ok: true,
      closing,
      laba: closing?.laba,
      total_income: closing?.total_income,
      total_expense: closing?.total_expense,
    })
  } catch (error: any) {
    return apiError(error, 500, '[POST closing]', 'Gagal menutup periode')
  }
}

export async function PATCH(req: NextRequest) {
  const guard = await requireOwner(req)
  if (isAuthError(guard)) return guard
  const { profile } = guard

  let body: any
  try {
    body = await req.json()
  } catch {
    return apiBadRequest('Body harus JSON')
  }

  const { outlet_id, periode, catatan } = body
  if (!outlet_id) return apiBadRequest('outlet_id wajib')
  if (!periode || !/^\d{4}-\d{2}$/.test(periode)) {
    return apiBadRequest('periode harus YYYY-MM')
  }

  if (profile.role !== 'owner' && profile.outlet_id !== outlet_id) {
    return NextResponse.json({ error: 'Akses ditolak ke outlet ini' }, { status: 403 })
  }

  try {
    const existingRes = await query(
      'SELECT * FROM periode_closing WHERE outlet_id = $1 AND periode = $2 LIMIT 1',
      [outlet_id, periode]
    )
    if (existingRes.rows.length === 0) {
      return NextResponse.json({ error: `Periode ${periode} belum pernah di-closing` }, { status: 404 })
    }

    const noteText = catatan
      ? String(catatan).trim()
      : `Dibuka sementara oleh ${profile.nama || 'Owner'} (${new Date().toISOString().slice(0, 10)})`

    const updated = await query(
      `UPDATE periode_closing
       SET is_locked = false,
           catatan = $3
       WHERE outlet_id = $1 AND periode = $2
       RETURNING *`,
      [outlet_id, periode, noteText]
    )

    return apiOk({
      ok: true,
      closing: updated.rows[0],
    })
  } catch (error: any) {
    return apiError(error, 500, '[PATCH closing]', 'Gagal membuka kunci periode')
  }
}