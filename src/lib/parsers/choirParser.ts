import * as XLSX from 'xlsx'
import type { TransaksiRow } from './xlsxParser'

/**
 * Parser khusus franchise Choir Express (CHOIR).
 *
 * Catatan: Struktur file laporan bulanan & rumus perhitungan spesifik
 * Choir Express akan disesuaikan setelah sample laporan tersedia.
 * Saat ini parser mendukung deteksi header otomatis (XLSX/XLS/CSV),
 * pemetaan alias kolom umum ekspedisi, serta menyimpan seluruh baris
 * asli ke `raw_data` untuk audit/rekalkulasi.
 */

const MONTHS_MAP: Record<string, string> = {
  jan: '01', januari: '01', january: '01',
  feb: '02', februari: '02', february: '02',
  mar: '03', maret: '03', march: '03',
  apr: '04', april: '04',
  mei: '05', may: '05',
  jun: '06', juni: '06', june: '06',
  jul: '07', juli: '07', july: '07',
  agu: '08', ags: '08', agustus: '08', aug: '08', august: '08',
  sep: '09', sept: '09', september: '09',
  okt: '10', oktober: '10', oct: '10', october: '10',
  nov: '11', november: '11',
  des: '12', desember: '12', dec: '12', december: '12',
}

function normalizeHeaderKey(key: string): string {
  return String(key || '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

function buildNormalizedRow(row: Record<string, unknown>): Record<string, unknown> {
  const out: Record<string, unknown> = {}
  for (const [k, v] of Object.entries(row)) {
    const norm = normalizeHeaderKey(k)
    if (norm && !(norm in out)) {
      out[norm] = v
    }
  }
  return out
}

function pickValue(normRow: Record<string, unknown>, aliases: string[]): unknown {
  for (const alias of aliases) {
    const val = normRow[alias]
    if (val !== undefined && val !== null && String(val).trim() !== '') {
      return val
    }
  }
  return ''
}

function parseChoirDate(v: unknown): string {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return ''
    if (v.getUTCHours() === 0 && v.getUTCMinutes() === 0 && v.getUTCSeconds() === 0) {
      return v.toISOString().slice(0, 10)
    }
    const y = v.getFullYear()
    const m = String(v.getMonth() + 1).padStart(2, '0')
    const d = String(v.getDate()).padStart(2, '0')
    return `${y}-${m}-${d}`
  }

  // Excel serial number fallback
  if (typeof v === 'number' && Number.isFinite(v) && v > 20000 && v < 80000) {
    const utcDays = Math.floor(v - 25569)
    const dt = new Date(utcDays * 86400 * 1000)
    if (!isNaN(dt.getTime())) return dt.toISOString().slice(0, 10)
  }

  const raw = String(v || '').trim()
  if (!raw) return ''

  // YYYY-MM-DD (or YYYY-MM-DD HH:mm:ss)
  const isoMatch = raw.match(/^(\d{4})[-/](\d{1,2})[-/](\d{1,2})/)
  if (isoMatch) {
    return `${isoMatch[1]}-${isoMatch[2].padStart(2, '0')}-${isoMatch[3].padStart(2, '0')}`
  }

  // DD/MM/YYYY or DD-MM-YYYY
  const dmyNum = raw.match(/^(\d{1,2})[-/](\d{1,2})[-/](\d{2,4})/)
  if (dmyNum) {
    const day = dmyNum[1].padStart(2, '0')
    const month = dmyNum[2].padStart(2, '0')
    let year = dmyNum[3]
    if (year.length === 2) year = (parseInt(year, 10) > 50 ? '19' : '20') + year
    return `${year}-${month}-${day}`
  }

  // DD-MMM-YYYY or DD MMM YYYY
  const dmyText = raw.match(/^(\d{1,2})[\s-/]+([A-Za-z]+)[\s-/]+(\d{2,4})/)
  if (dmyText) {
    const day = dmyText[1].padStart(2, '0')
    const month = MONTHS_MAP[dmyText[2].toLowerCase()]
    let year = dmyText[3]
    if (year.length === 2) year = (parseInt(year, 10) > 50 ? '19' : '20') + year
    if (month) return `${year}-${month}-${day}`
  }

  return ''
}

function parseNumericToken(v: unknown, integerCurrencyMode: boolean): number {
  if (typeof v === 'number') {
    if (!Number.isFinite(v)) return 0
    return integerCurrencyMode ? Math.round(v) : v
  }
  let str = String(v || '').trim()
  if (!str) return 0

  let negative = false
  if (str.startsWith('(') && str.endsWith(')')) {
    negative = true
    str = str.slice(1, -1)
  }

  str = str.replace(/rp\.?|idr|\s+/gi, '')
  if (!str || str === '-') return 0

  const dots = (str.match(/\./g) || []).length
  const commas = (str.match(/,/g) || []).length

  if (dots > 0 && commas > 0) {
    // Separator terakhir adalah desimal
    if (str.lastIndexOf(',') > str.lastIndexOf('.')) {
      str = str.replace(/\./g, '').replace(',', '.')
    } else {
      str = str.replace(/,/g, '')
    }
  } else if (dots > 1) {
    str = str.replace(/\./g, '')
  } else if (commas > 1) {
    str = str.replace(/,/g, '')
  } else if (dots === 1) {
    if (integerCurrencyMode && /^\-?\d{1,3}\.\d{3}$/.test(str)) {
      str = str.replace('.', '')
    }
  } else if (commas === 1) {
    if (integerCurrencyMode && /^\-?\d{1,3},\d{3}$/.test(str)) {
      str = str.replace(',', '')
    } else {
      str = str.replace(',', '.')
    }
  }

  const parsed = Number(str)
  if (!Number.isFinite(parsed)) return 0
  const val = negative ? -parsed : parsed
  return integerCurrencyMode ? Math.round(val) : val
}

const parseCurrency = (v: unknown) => parseNumericToken(v, true)
const parseDecimal = (v: unknown) => parseNumericToken(v, false)
const parseText = (v: unknown) => String(v || '').trim()

/**
 * Memetakan satu baris laporan Choir Express ke format standar `TransaksiRow`.
 */
export function parseChoirRow(row: Record<string, unknown>): TransaksiRow {
  const norm = buildNormalizedRow(row)

  const nomorStt = parseText(
    pickValue(norm, [
      'nomor stt', 'no stt', 'stt', 'no resi', 'nomor resi', 'resi',
      'awb', 'no awb', 'nomor awb', 'connote', 'no order', 'nomor order',
      'waybill', 'no waybill', 'kode booking',
    ])
  )

  const tanggal = parseChoirDate(
    pickValue(norm, [
      'tanggal', 'tgl', 'tanggal booking', 'tgl booking', 'tanggal transaksi',
      'tgl transaksi', 'tanggal kirim', 'tgl kirim', 'booking date', 'create date',
      'date', 'created at',
    ])
  )

  const jenisKirimanRaw = parseText(
    pickValue(norm, ['jenis kiriman', 'tipe kiriman', 'tipe', 'jenis', 'pembayaran', 'payment type'])
  ).toUpperCase()
  const jenisKiriman = jenisKirimanRaw.includes('COD') && !jenisKirimanRaw.includes('NON')
    ? 'COD'
    : (jenisKirimanRaw || 'NON-COD')

  const publishRate = parseCurrency(
    pickValue(norm, ['publish rate', 'tarif', 'ongkir', 'biaya kirim', 'freight', 'harga publish'])
  )
  const shippingSurcharge = parseCurrency(
    pickValue(norm, ['shipping surcharge', 'surcharge', 'biaya tambahan'])
  )
  const forwardRate = parseCurrency(
    pickValue(norm, ['forward rate', 'biaya forward', 'forwarding'])
  )
  const biayaAsuransi = parseCurrency(
    pickValue(norm, ['biaya asuransi', 'asuransi', 'insurance'])
  )
  const biayaCod = parseCurrency(
    pickValue(norm, ['biaya cod', 'cod fee', 'fee cod'])
  )
  const potongan = parseCurrency(
    pickValue(norm, ['potongan', 'potongan harga', 'potongan pelanggan'])
  )

  const totalSebelumPotonganRaw = parseCurrency(
    pickValue(norm, ['total sebelum potongan', 'total biaya kirim sebelum potongan', 'subtotal', 'gross'])
  )
  const totalBiayaRaw = parseCurrency(
    pickValue(norm, [
      'total biaya', 'total biaya kirim', 'total tagihan', 'grand total',
      'total', 'amount', 'net tagihan', 'total bayar',
    ])
  )

  const computedGross = publishRate + shippingSurcharge + forwardRate + biayaAsuransi + biayaCod
  const totalSebelumPotongan = totalSebelumPotonganRaw || computedGross || totalBiayaRaw
  const totalBiaya = totalBiayaRaw || Math.max(0, totalSebelumPotongan - potongan)

  const diskonBooking = parseCurrency(
    pickValue(norm, ['diskon booking', 'diskon booking pos', 'komisi', 'komisi agen', 'diskon agen', 'diskon', 'discount', 'cashback'])
  )
  const diskonPickup = parseCurrency(pickValue(norm, ['diskon pickup', 'diskon pickup pos']))
  const diskonAsuransi = parseCurrency(pickValue(norm, ['diskon asuransi', 'diskon asuransi pos']))
  const diskonForwardRate = parseCurrency(pickValue(norm, ['diskon forward rate']))

  return {
    nomor_stt: nomorStt,
    tanggal,
    jenis_kiriman: jenisKiriman,
    kota_tujuan: parseText(pickValue(norm, ['kota tujuan', 'tujuan', 'destination', 'dest city', 'kota'])),
    kecamatan_tujuan: parseText(pickValue(norm, ['kecamatan tujuan', 'kecamatan', 'district'])),
    nama_produk: parseText(pickValue(norm, ['nama produk', 'produk', 'layanan', 'service', 'service type'])),
    komoditas: parseText(pickValue(norm, ['komoditas', 'nama komoditas', 'isi kiriman', 'isi', 'item'])),
    koli: parseCurrency(pickValue(norm, ['koli', 'coly', 'colly', 'qty', 'jumlah koli'])) || 1,
    berat_volume: parseDecimal(pickValue(norm, ['berat volume', 'vol weight', 'volume weight'])),
    berat_kotor: parseDecimal(pickValue(norm, ['berat kotor', 'berat', 'weight', 'actual weight'])),
    berat_kena_biaya: parseDecimal(
      pickValue(norm, ['berat kena biaya', 'berat tagih', 'charge weight', 'chargeable weight', 'berat'])
    ),
    publish_rate: publishRate,
    shipping_surcharge: shippingSurcharge,
    forward_rate: forwardRate,
    biaya_asuransi: biayaAsuransi,
    biaya_cod: biayaCod,
    total_sebelum_potongan: totalSebelumPotongan,
    potongan,
    total_biaya: totalBiaya,
    total_cod: parseCurrency(pickValue(norm, ['total cod', 'cod amount', 'nilai cod'])),
    diskon_booking: diskonBooking,
    diskon_pickup: diskonPickup,
    diskon_asuransi: diskonAsuransi,
    diskon_forward_rate: diskonForwardRate,
    bm: parseCurrency(pickValue(norm, ['bm', 'bea masuk'])),
    ppn: parseCurrency(pickValue(norm, ['ppn', 'vat'])),
    pph: parseCurrency(pickValue(norm, ['pph'])),
    status: parseText(pickValue(norm, ['status terakhir', 'status', 'state'])).toUpperCase() || 'PENDING',
    raw_data: row,
  }
}

const HEADER_STT_TOKENS = new Set([
  'nomor stt', 'no stt', 'stt', 'no resi', 'nomor resi', 'resi',
  'awb', 'no awb', 'nomor awb', 'connote', 'no order', 'nomor order',
  'waybill', 'no waybill', 'kode booking',
])

const HEADER_DATE_TOKENS = new Set([
  'tanggal', 'tgl', 'tanggal booking', 'tgl booking', 'tanggal transaksi',
  'tgl transaksi', 'tanggal kirim', 'tgl kirim', 'booking date', 'create date', 'date',
])

/**
 * Mengekstrak baris mentah dari workbook Choir Express dengan deteksi baris header
 * otomatis (menangani file laporan yang memiliki baris judul/kop di bagian atas).
 */
export function extractChoirRawRows(workbook: XLSX.WorkBook): Record<string, unknown>[] {
  const sheetName = workbook.SheetNames.find((name) => {
    const s = workbook.Sheets[name]
    return s && Boolean(s['!ref'])
  }) || workbook.SheetNames[0]

  const sheet = workbook.Sheets[sheetName]
  if (!sheet) return []

  const matrix = XLSX.utils.sheet_to_json(sheet, { header: 1, defval: '' }) as unknown[][]
  if (matrix.length === 0) return []

  let headerRowIdx = 0
  const maxScan = Math.min(matrix.length, 20)
  for (let r = 0; r < maxScan; r++) {
    const cells = (matrix[r] || []).map((c) => normalizeHeaderKey(String(c || '')))
    const hasStt = cells.some((c) => HEADER_STT_TOKENS.has(c))
    const hasDate = cells.some((c) => HEADER_DATE_TOKENS.has(c))
    if (hasStt && hasDate) {
      headerRowIdx = r
      break
    }
    if (hasStt && headerRowIdx === 0) {
      headerRowIdx = r
    }
  }

  const headers = (matrix[headerRowIdx] || []).map((h, idx) => {
    const cleaned = String(h || '').trim()
    return cleaned || `__col_${idx}`
  })

  const rawRows: Record<string, unknown>[] = []
  const SUMMARY_ROW_RE = /^(grand\s*)?total$|^sub\s*total$|^jumlah$/i
  for (let r = headerRowIdx + 1; r < matrix.length; r++) {
    const rowArr = matrix[r] || []
    const firstNonEmpty = rowArr.find((cell) => String(cell ?? '').trim() !== '')
    if (firstNonEmpty !== undefined && SUMMARY_ROW_RE.test(String(firstNonEmpty).trim())) {
      continue
    }
    const obj: Record<string, unknown> = {}
    for (let c = 0; c < headers.length; c++) {
      obj[headers[c]] = rowArr[c] ?? ''
    }
    rawRows.push(obj)
  }
  return rawRows
}
