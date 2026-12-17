import * as XLSX from 'xlsx'
import {
  ChoirMatchConfidence,
  ChoirPackageCategory,
  ChoirRateCard,
  ChoirServiceType,
  inferChoirShipmentFinancials,
  normalizeDestination,
} from '@/lib/pricing/choirPricingEngine'

export interface ChoirShipmentParsedRow {
  airwaybill: string
  connote_reff: string
  shipment_date: string // YYYY-MM-DD
  agent_code: string
  shipper_raw: string
  shipper_name: string
  shipper_address: string
  shipper_phone: string
  receiver_name: string
  receiver_phone: string
  receiver_address: string
  receiver_postcode: string
  destination: string
  zone: string
  actual_weight_kg: number
  inferred_chargeable_kg: number
  goods_description: string
  customs_value: number
  status_normalized: string
  last_status_date: string | null // ISO timestamp
  lead_time_days: number | null
  is_lead_time_anomaly: boolean
  agent_rate_idr: number
  inferred_service: ChoirServiceType | null
  inferred_category: ChoirPackageCategory | null
  estimated_publish_rate_idr: number | null
  estimated_commission_idr: number | null
  estimated_margin_pct: number | null
  match_confidence: ChoirMatchConfidence
  raw_data: Record<string, unknown>
}

export interface ChoirParseResult {
  rows: ChoirShipmentParsedRow[]
  errors: Array<{ index: number; message: string }>
  warnings: string[]
  totalRows: number
  isEmptyMonth: boolean
  agentCodeHint: string
  reportMonthHint: string | null
  unmatchedCountries: string[]
}

const REQUIRED_HEADERS = [
  'Shipment Date',
  'Airwaybill',
  'Destination',
  'Weight (Kg)',
  'Ongkir',
  'Status',
]

function str(v: unknown): string {
  if (v === null || v === undefined) return ''
  return String(v).trim()
}

function normalizeIsoDate(v: unknown): string {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return ''
    const y = v.getFullYear()
    const m = String(v.getMonth() + 1).padStart(2, '0')
    const d = String(v.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }
  const s = str(v)
  if (!s) return ''
  const isoMatch = s.match(/^(\d{4}-\d{2}-\d{2})/)
  if (isoMatch) return isoMatch[1]
  // Fallback DD/MM/YYYY or DD-MM-YYYY
  const dmyMatch = s.match(/^(\d{2})[/-](\d{2})[/-](\d{4})/)
  if (dmyMatch) return `${dmyMatch[3]}-${dmyMatch[2]}-${dmyMatch[1]}`
  return ''
}

function normalizeTimestamp(v: unknown): string | null {
  if (!v) return null
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return null
    return v.toISOString()
  }
  const s = str(v)
  if (!s || s === '-') return null
  // Format umum Choir: "YYYY-MM-DD HH:mm:ss"
  const m = s.match(/^(\d{4}-\d{2}-\d{2})(?:\s+(\d{2}:\d{2}:\d{2}))?/)
  if (m) {
    const timePart = m[2] || '00:00:00'
    return `${m[1]}T${timePart}Z`
  }
  const parsed = new Date(s)
  return isNaN(parsed.getTime()) ? null : parsed.toISOString()
}

function parseNumber(v: unknown): number {
  if (typeof v === 'number') return isNaN(v) ? 0 : v
  const s = str(v).replace(/,/g, '')
  const n = Number(s)
  return isNaN(n) ? 0 : n
}

export function extractChoirFilenameMeta(filename: string): {
  agentCode: string
  reportMonth: string | null
} {
  // Format: Shipments_CA46159_2026-10-01_2026-10-31.xlsx
  const match = filename.match(/Shipments_([A-Za-z0-9-]+)_(\d{4}-\d{2})-\d{2}_(\d{4}-\d{2})-\d{2}/i)
  if (match) {
    return {
      agentCode: match[1].toUpperCase(),
      reportMonth: match[2],
    }
  }
  const simpleMonth = filename.match(/(\d{4}-\d{2})/)
  return {
    agentCode: 'CA46159',
    reportMonth: simpleMonth ? simpleMonth[1] : null,
  }
}

export function parseChoirXlsx(
  buffer: Buffer,
  filename: string,
  rateCards?: ChoirRateCard[]
): ChoirParseResult {
  const { agentCode: filenameAgent, reportMonth: reportMonthHint } = extractChoirFilenameMeta(filename)
  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: false, raw: false })

  // Wajib sheet "Shipments" (case-insensitive fallback)
  const sheetName = workbook.SheetNames.find(n => n.trim().toLowerCase() === 'shipments')
  if (!sheetName) {
    throw new Error(
      `Sheet "Shipments" tidak ditemukan di file Excel (sheet tersedia: ${workbook.SheetNames.join(', ')}).`
    )
  }

  const sheet = workbook.Sheets[sheetName]
  const matrix = XLSX.utils.sheet_to_json<unknown[]>(sheet, { header: 1, defval: '' })

  if (matrix.length === 0) {
    throw new Error('File Excel kosong (tidak ada baris header).')
  }

  const headerRow = (matrix[0] || []).map(h => str(h))
  const missingHeaders = REQUIRED_HEADERS.filter(req => !headerRow.includes(req))
  if (missingHeaders.length > 0) {
    throw new Error(
      `Kolom wajib Choir Express tidak ditemukan di sheet Shipments: ${missingHeaders.join(', ')}`
    )
  }

  // Raw objects memakai raw:true untuk angka tapi tetap mempertahankan string AWB/postcode/phone lewat matrix
  const rawWorkbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const rawSheet = rawWorkbook.Sheets[sheetName]
  const rawRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(rawSheet, { defval: '' })
  const textRecords = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '' })

  const rows: ChoirShipmentParsedRow[] = []
  const errors: Array<{ index: number; message: string }> = []
  const warnings: string[] = []
  const unmatchedCountrySet = new Set<string>()
  let detectedAgentCode = filenameAgent

  rawRecords.forEach((raw, idx) => {
    const textRow = textRecords[idx] || {}
    const excelRowNum = idx + 2

    // Lewati baris kosong penuh
    const isEmpty = Object.values(raw).every(v => v === '' || v === null || v === undefined)
    if (isEmpty) return

    try {
      // Gunakan textRow untuk field string sensitif (AWB, Connote, PostCode, Phone) agar tidak kena scientific notation / hilang leading zero
      const airwaybill = str(textRow['Airwaybill'] || raw['Airwaybill'])
      const shipmentDate = normalizeIsoDate(raw['Shipment Date'] || textRow['Shipment Date'])

      if (!airwaybill && !shipmentDate) return
      if (!airwaybill) {
        errors.push({ index: excelRowNum, message: 'Airwaybill kosong, baris dilewati' })
        return
      }
      if (!shipmentDate) {
        errors.push({ index: excelRowNum, message: `Shipment Date kosong/invalid pada AWB ${airwaybill}` })
        return
      }

      const connoteReff = str(textRow['Connote Reff'] || raw['Connote Reff']) || airwaybill
      const shipperRaw = str(textRow['Shipper'] || raw['Shipper'])
      const agentMatch = shipperRaw.match(/^([A-Za-z0-9]+)/)
      const agentCode = agentMatch ? agentMatch[1].toUpperCase() : filenameAgent
      if (agentCode) detectedAgentCode = agentCode

      const receiverName = str(textRow['Receiver Name'] || raw['Receiver Name'])
      const receiverPhone = str(textRow['Receiver Phone'] || raw['Receiver Phone'])
      const receiverAddress = str(textRow['Receiver Address'] || raw['Receiver Address'])
      const receiverPostcode = str(textRow['Receiver PostCode'] || raw['Receiver PostCode'])
      const destination = normalizeDestination(str(textRow['Destination'] || raw['Destination']))
      const actualWeightKg = parseNumber(raw['Weight (Kg)']) || 1
      const goodsDescription = str(textRow['Goods Description'] || raw['Goods Description'])
      const customsValue = parseNumber(raw['Customs Value'])
      const statusNormalized = str(textRow['Status'] || raw['Status']).toUpperCase() || 'PENDING'
      const lastStatusDate = normalizeTimestamp(raw['Last Status Date'] || textRow['Last Status Date'])
      const agentRateIdr = Math.round(parseNumber(raw['Ongkir']))
      const shipperName = str(textRow['Shipper Name'] || raw['Shipper Name'])
      const shipperAddress = str(textRow['Shipper Address'] || raw['Shipper Address'])
      const shipperPhone = str(textRow['Shipper Phone'] || raw['Shipper Phone'])

      if (!destination) {
        errors.push({ index: excelRowNum, message: `Destination kosong pada AWB ${airwaybill}` })
        return
      }

      // Hitung Lead Time + Outlier Guard (< 0 atau > 30 hari)
      let leadTimeDays: number | null = null
      let isLeadTimeAnomaly = false
      if (lastStatusDate) {
        const startMs = new Date(`${shipmentDate}T00:00:00Z`).getTime()
        const endDateOnly = lastStatusDate.slice(0, 10)
        const endMs = new Date(`${endDateOnly}T00:00:00Z`).getTime()
        if (!isNaN(startMs) && !isNaN(endMs)) {
          leadTimeDays = Math.round((endMs - startMs) / (1000 * 60 * 60 * 24))
          if (leadTimeDays < 0 || leadTimeDays > 30) {
            isLeadTimeAnomaly = true
          }
        }
      }

      // Jalankan Reverse-Inference Engine
      const inferred = inferChoirShipmentFinancials(
        {
          destination,
          receiverPostcode,
          receiverAddress,
          shipmentDate,
          actualWeightKg,
          agentRateIdr,
          goodsDescription,
        },
        rateCards
      )

      if (inferred.match_confidence === 'UNMATCHED') {
        unmatchedCountrySet.add(destination)
      }

      rows.push({
        airwaybill,
        connote_reff: connoteReff,
        shipment_date: shipmentDate,
        agent_code: agentCode,
        shipper_raw: shipperRaw,
        shipper_name: shipperName,
        shipper_address: shipperAddress,
        shipper_phone: shipperPhone,
        receiver_name: receiverName,
        receiver_phone: receiverPhone,
        receiver_address: receiverAddress,
        receiver_postcode: receiverPostcode,
        destination,
        zone: inferred.zone,
        actual_weight_kg: actualWeightKg,
        inferred_chargeable_kg: inferred.inferred_chargeable_kg,
        goods_description: goodsDescription,
        customs_value: customsValue,
        status_normalized: statusNormalized,
        last_status_date: lastStatusDate,
        lead_time_days: leadTimeDays,
        is_lead_time_anomaly: isLeadTimeAnomaly,
        agent_rate_idr: agentRateIdr,
        inferred_service: inferred.inferred_service,
        inferred_category: inferred.inferred_category,
        estimated_publish_rate_idr: inferred.estimated_publish_rate_idr,
        estimated_commission_idr: inferred.estimated_commission_idr,
        estimated_margin_pct: inferred.estimated_margin_pct,
        match_confidence: inferred.match_confidence,
        raw_data: raw,
      })
    } catch (err) {
      errors.push({ index: excelRowNum, message: String(err) })
    }
  })

  const unmatchedCountries = Array.from(unmatchedCountrySet)
  if (unmatchedCountries.length > 0) {
    warnings.push(
      `Tarif negara belum dikonfigurasi (${unmatchedCountries.join(', ')}): komisi sementara dihitung Rp 0 sampai di-override atau rate card ditambahkan.`
    )
  }

  const fallbackCount = rows.filter(r => r.match_confidence === 'ESTIMATED_FALLBACK').length
  if (fallbackCount > 0) {
    warnings.push(
      `${fallbackCount} pengiriman memakai estimasi fallback (tier >= 6 kg / historis). Dapat disesuaikan melalui Manual Override atau Rate Card Manager.`
    )
  }

  const volumetricCount = rows.filter(r => r.match_confidence === 'VOLUMETRIC_INFERRED').length
  if (volumetricCount > 0) {
    warnings.push(`${volumetricCount} pengiriman terdeteksi memakai berat volumetrik (chargeable > aktual).`)
  }

  return {
    rows,
    errors,
    warnings,
    totalRows: rows.length + errors.length,
    isEmptyMonth: rows.length === 0 && errors.length === 0,
    agentCodeHint: detectedAgentCode,
    reportMonthHint,
    unmatchedCountries,
  }
}
