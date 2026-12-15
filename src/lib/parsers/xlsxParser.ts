import * as XLSX from 'xlsx'
import { extractChoirRawRows, parseChoirRow } from './choirParser'

export interface TransaksiRow {
  nomor_stt: string
  tanggal: string
  jenis_kiriman: string
  kota_tujuan: string
  kecamatan_tujuan: string
  nama_produk: string
  komoditas: string
  koli: number
  berat_volume: number
  berat_kotor: number
  berat_kena_biaya: number
  publish_rate: number
  shipping_surcharge: number
  forward_rate: number
  biaya_asuransi: number
  biaya_cod: number
  total_sebelum_potongan: number
  potongan: number
  total_biaya: number
  total_cod: number
  diskon_booking: number
  diskon_pickup: number
  diskon_asuransi: number
  diskon_forward_rate: number
  bm: number
  ppn: number
  pph: number
  status: string
  raw_data: Record<string, unknown>
}

// ─── Helper: normalisasi tanggal dari cell XLSX ────────────────────────────
// Cell bisa berupa Date object (kalau cellDates:true di XLSX.read) atau string
// "YYYY-MM-DD HH:mm:ss +ZZZZ". Dulu bug: String(Date) → "Tue Sep 15 ..." lalu
// split(' ')[0] = "Tue" → tersimpan sbg tanggal invalid di DB.
function normalizeDate(v: unknown): string {
  if (v instanceof Date) {
    if (isNaN(v.getTime())) return ''
    return v.toISOString().slice(0, 10)
  }
  const str = String(v || '').trim()
  if (!str) return ''
  return str.split(' ')[0] || str
}

// ─── LION PARCEL parser ───────────────────────────────────────────────────────
function parseLionRow(row: Record<string, unknown>): TransaksiRow {
  const n = (v: unknown) => Math.round(Number(v) || 0)
  const f = (v: unknown) => Number(v) || 0
  const s = (v: unknown) => String(v || '').trim()

  const tanggal = normalizeDate(row['Tanggal Booking'])

  return {
    nomor_stt: s(row['Nomor STT']),
    tanggal,
    jenis_kiriman: s(row['Jenis Kiriman']) || 'NON-COD',
    kota_tujuan: s(row['Kota Tujuan']),
    kecamatan_tujuan: s(row['Kecamatan Tujuan']),
    nama_produk: s(row['Nama Produk']),
    komoditas: s(row['Nama Komoditas']),
    koli: n(row['Koli']) || 1,
    berat_volume: f(row['Berat Volume']),
    berat_kotor: f(row['Berat Kotor']),
    berat_kena_biaya: f(row['Berat Kena Biaya']),
    publish_rate: n(row['Publish Rate']),
    shipping_surcharge: n(row['Shipping Surcharge']),
    forward_rate: n(row['Origin Forward Rate']) + n(row['Destination Forward Rate']),
    biaya_asuransi: n(row['Biaya Asuransi']),
    biaya_cod: n(row['Biaya COD']),
    total_sebelum_potongan: n(row['Total Biaya Kirim Sebelum Potongan']),
    potongan: n(row['Potongan Harga']),
    total_biaya: n(row['Total Biaya Kirim']),
    total_cod: n(row['Total COD']),
    diskon_booking: n(row['Diskon Booking POS']),
    diskon_pickup: n(row['Diskon Pickup POS']),
    diskon_asuransi: n(row['Diskon Asuransi POS']),
    diskon_forward_rate: n(row['Diskon Forward Rate']),
    bm: n(row['BM']),
    ppn: n(row['PPN']),
    pph: n(row['PPH']),
    status: s(row['Status Terakhir']) || 'PENDING',
    raw_data: row as Record<string, unknown>,
  }
}

// ─── JNE parser (akan dilengkapi setelah dapat sample) ───────────────────────
function parseJNERow(row: Record<string, unknown>): TransaksiRow {
  const n = (v: unknown) => Math.round(Number(v) || 0)
  const f = (v: unknown) => Number(v) || 0
  const s = (v: unknown) => String(v || '').trim()

  return {
    nomor_stt: s(row['No Resi'] || row['Nomor Resi'] || row['AWB']),
    tanggal: normalizeDate(row['Tanggal'] || row['Tgl Kiriman'] || row['Booking Date']),
    jenis_kiriman: s(row['Jenis'] || 'NON-COD'),
    kota_tujuan: s(row['Kota Tujuan'] || row['Destination']),
    kecamatan_tujuan: s(row['Kecamatan Tujuan'] || ''),
    nama_produk: s(row['Layanan'] || row['Service'] || row['Produk']),
    komoditas: s(row['Isi Kiriman'] || row['Komoditas'] || ''),
    koli: n(row['Koli'] || row['Colly']) || 1,
    berat_volume: f(row['Berat Volume'] || row['Vol Weight']),
    berat_kotor: f(row['Berat Kotor'] || row['Berat']),
    berat_kena_biaya: f(row['Berat Kena Biaya'] || row['Charge Weight']),
    publish_rate: n(row['Tarif'] || row['Ongkir'] || row['Freight']),
    shipping_surcharge: 0,
    forward_rate: 0,
    biaya_asuransi: n(row['Asuransi'] || row['Insurance']),
    biaya_cod: n(row['Biaya COD'] || 0),
    total_sebelum_potongan: n(row['Total'] || row['Total Biaya']),
    potongan: n(row['Potongan'] || row['Diskon'] || 0),
    total_biaya: n(row['Total Tagihan'] || row['Grand Total'] || row['Total']),
    total_cod: n(row['Total COD'] || 0),
    diskon_booking: n(row['Diskon'] || row['Potongan'] || 0),
    diskon_pickup: 0,
    diskon_asuransi: 0,
    diskon_forward_rate: 0,
    bm: 0, ppn: 0, pph: 0,
    status: s(row['Status'] || row['Status Terakhir'] || 'PENDING'),
    raw_data: row as Record<string, unknown>,
  }
}

// ─── J&T parser (akan dilengkapi setelah dapat sample) ───────────────────────
function parseJNTRow(row: Record<string, unknown>): TransaksiRow {
  const n = (v: unknown) => Math.round(Number(v) || 0)
  const f = (v: unknown) => Number(v) || 0
  const s = (v: unknown) => String(v || '').trim()

  return {
    nomor_stt: s(row['Waybill'] || row['No Waybill'] || row['Nomor STT']),
    tanggal: normalizeDate(row['Tanggal Buat'] || row['Create Date'] || row['Tanggal']),
    jenis_kiriman: s(row['Tipe'] || 'NON-COD'),
    kota_tujuan: s(row['Kota Tujuan'] || row['Dest City']),
    kecamatan_tujuan: s(row['Kecamatan Tujuan'] || ''),
    nama_produk: s(row['Produk'] || row['Service Type'] || ''),
    komoditas: s(row['Komoditas'] || row['Item'] || ''),
    koli: n(row['Koli'] || row['Qty']) || 1,
    berat_volume: f(row['Berat Volume'] || 0),
    berat_kotor: f(row['Berat'] || row['Weight']),
    berat_kena_biaya: f(row['Berat Tagih'] || row['Charge Weight']),
    publish_rate: n(row['Ongkir'] || row['Freight']),
    shipping_surcharge: n(row['Surcharge'] || 0),
    forward_rate: 0,
    biaya_asuransi: n(row['Asuransi'] || 0),
    biaya_cod: n(row['COD Fee'] || 0),
    total_sebelum_potongan: n(row['Total'] || 0),
    potongan: n(row['Potongan'] || 0),
    total_biaya: n(row['Total Tagihan'] || row['Total'] || 0),
    total_cod: n(row['COD Amount'] || 0),
    diskon_booking: n(row['Diskon'] || 0),
    diskon_pickup: 0,
    diskon_asuransi: 0,
    diskon_forward_rate: 0,
    bm: 0, ppn: 0, pph: 0,
    status: s(row['Status'] || 'PENDING'),
    raw_data: row as Record<string, unknown>,
  }
}

// ─── WAHANA parser (akan dilengkapi setelah dapat sample) ────────────────────
function parseWahanaRow(row: Record<string, unknown>): TransaksiRow {
  const n = (v: unknown) => Math.round(Number(v) || 0)
  const f = (v: unknown) => Number(v) || 0
  const s = (v: unknown) => String(v || '').trim()

  return {
    nomor_stt: s(row['No Resi'] || row['Nomor Resi'] || row['STT']),
    tanggal: normalizeDate(row['Tanggal'] || row['Tgl'] || ''),
    jenis_kiriman: 'NON-COD',
    kota_tujuan: s(row['Tujuan'] || row['Kota Tujuan'] || ''),
    kecamatan_tujuan: '',
    nama_produk: s(row['Layanan'] || row['Service'] || ''),
    komoditas: s(row['Isi'] || row['Komoditas'] || ''),
    koli: n(row['Koli'] || 1) || 1,
    berat_volume: 0,
    berat_kotor: f(row['Berat']),
    berat_kena_biaya: f(row['Berat Tagih'] || row['Berat']),
    publish_rate: n(row['Ongkir'] || row['Tarif']),
    shipping_surcharge: 0,
    forward_rate: 0,
    biaya_asuransi: n(row['Asuransi'] || 0),
    biaya_cod: 0,
    total_sebelum_potongan: n(row['Total'] || 0),
    potongan: n(row['Diskon'] || 0),
    total_biaya: n(row['Total Tagihan'] || row['Total'] || 0),
    total_cod: 0,
    diskon_booking: n(row['Diskon'] || 0),
    diskon_pickup: 0,
    diskon_asuransi: 0,
    diskon_forward_rate: 0,
    bm: 0, ppn: 0, pph: 0,
    status: s(row['Status'] || 'PENDING'),
    raw_data: row as Record<string, unknown>,
  }
}

// ─── MAIN PARSER ─────────────────────────────────────────────────────────────
const PARSERS: Record<string, (row: Record<string, unknown>) => TransaksiRow> = {
  LION: parseLionRow,
  JNE: parseJNERow,
  JNT: parseJNTRow,
  WAHANA: parseWahanaRow,
  CHOIR: parseChoirRow,
}

export interface ParseResult {
  rows: TransaksiRow[]
  errors: Array<{ index: number; message: string }>
  totalRows: number
}

export function parseXLSX(buffer: Buffer, kurirKode: string): ParseResult {
  const code = kurirKode.toUpperCase()
  const parser = PARSERS[code]
  if (!parser) throw new Error(`Parser untuk kurir "${kurirKode}" belum tersedia`)

  const workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true })
  const rawRows = code === 'CHOIR'
    ? extractChoirRawRows(workbook)
    : (() => {
        const sheetName = workbook.SheetNames[0]
        const sheet = workbook.Sheets[sheetName]
        return XLSX.utils.sheet_to_json(sheet, { defval: '' }) as Record<string, unknown>[]
      })()

  const rows: TransaksiRow[] = []
  const errors: Array<{ index: number; message: string }> = []

  rawRows.forEach((raw, i) => {
    try {
      // Abaikan baris yang sepenuhnya kosong (trailing empty rows dari Excel)
      const isCompletelyEmpty = Object.values(raw).every(v => v === '' || v === null || v === undefined)
      if (isCompletelyEmpty) return

      const parsed = parser(raw)

      // Abaikan baris footer / summary / spacer (misal baris TOTAL di bawah tabel)
      if (!parsed.nomor_stt && !parsed.tanggal) {
        return
      }

      if (!parsed.nomor_stt) {
        errors.push({ index: i + 2, message: 'Nomor STT kosong, baris dilewati' })
        return
      }
      if (!parsed.tanggal) {
        errors.push({ index: i + 2, message: 'Tanggal kosong/invalid, baris dilewati' })
        return
      }
      rows.push(parsed)
    } catch (err) {
      errors.push({ index: i + 2, message: String(err) })
    }
  })

  return { rows, errors, totalRows: rows.length + errors.length }
}
