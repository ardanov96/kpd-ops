import { query, isDatabaseConfigured } from '@/lib/db'
import OverviewClient from '@/components/dashboard/OverviewClient'

export const dynamic = 'force-dynamic'

export default async function DashboardPage({
  searchParams,
}: {
  searchParams?: Promise<{ tab?: string }>
}) {
  const resolvedParams = searchParams ? await searchParams : {}
  const initialTab = resolvedParams?.tab || 'overview'

  let summary: any[] = []
  let recentTx: any[] = []
  let grandTotal: any[] = []
  let jneList: any[] = []
  let choirList: any[] = []
  let choirUploads: any[] = []
  let kurirList: any[] = []

  if (isDatabaseConfigured) {
    try {
      const results = await Promise.allSettled([
        query('SELECT * FROM v_summary_bulanan ORDER BY periode DESC'),
        query(`
          SELECT 
            t.id,
            t.nomor_stt,
            to_char(t.tanggal, 'YYYY-MM-DD') as tanggal,
            t.nama_produk,
            t.kota_tujuan,
            t.koli,
            t.berat_kena_biaya,
            t.total_biaya,
            t.diskon_booking,
            t.status,
            t.kurir_id,
            json_build_object('kode', k.kode, 'nama', k.nama, 'warna', k.warna) as kurir
          FROM transaksi t
          LEFT JOIN kurir k ON k.id = t.kurir_id
          ORDER BY t.tanggal DESC
          LIMIT 100
        `),
        query(`
          SELECT 
            t.total_biaya, 
            t.diskon_booking, 
            t.diskon_asuransi, 
            t.diskon_forward_rate, 
            t.koli, 
            t.status, 
            t.kurir_id, 
            t.nama_produk, 
            t.komoditas, 
            t.kota_tujuan, 
            t.berat_kena_biaya, 
            to_char(t.tanggal, 'YYYY-MM-DD') as tanggal,
            json_build_object('kode', k.kode, 'nama', k.nama, 'warna', k.warna) as kurir
          FROM transaksi t
          LEFT JOIN kurir k ON k.id = t.kurir_id
        `),
        query(`
          SELECT 
            j.id,
            j.nomor_pl,
            to_char(j.tanggal, 'YYYY-MM-DD') as tanggal,
            j.amount as total_biaya,
            j.publish_rate,
            j.discount as diskon_booking,
            COALESCE(j.disc_others, 0) as disc_others,
            j.total_net as net_profit,
            j.cnote_count,
            j.coly as koli,
            j.weight as berat_kena_biaya,
            to_char(j.date_paid, 'YYYY-MM-DD') as date_paid,
            j.outstanding,
            j.insurance,
            j.vat_amount,
            CASE WHEN j.outstanding <= 0 THEN 'LUNAS' ELSE 'BELUM_LUNAS' END as status_pembayaran,
            j.kurir_id,
            json_build_object('kode', k.kode, 'nama', k.nama, 'warna', k.warna) as kurir
          FROM jne_packing_list j
          LEFT JOIN kurir k ON k.id = j.kurir_id
          ORDER BY j.tanggal DESC
        `),
        query('SELECT id, kode, nama, warna FROM kurir WHERE aktif IS NOT FALSE ORDER BY nama ASC'),
        query(`
          SELECT
            c.id,
            c.airwaybill,
            c.connote_reff,
            to_char(c.shipment_date, 'YYYY-MM-DD') as tanggal,
            c.report_month,
            c.destination,
            c.zone,
            c.shipper_name,
            c.receiver_name,
            c.goods_description,
            c.actual_weight_kg,
            COALESCE(c.inferred_chargeable_kg, c.actual_weight_kg) as berat_kena_biaya,
            c.agent_rate_idr,
            COALESCE(c.estimated_publish_rate_idr, c.agent_rate_idr) as total_biaya,
            c.estimated_publish_rate_idr,
            COALESCE(c.estimated_commission_idr, 0) as diskon_booking,
            c.estimated_commission_idr,
            c.estimated_margin_pct,
            c.inferred_service,
            c.inferred_category,
            c.match_confidence,
            c.is_manual_override,
            c.status_normalized as status,
            c.lead_time_days,
            c.is_lead_time_anomaly,
            c.kurir_id,
            json_build_object('kode', k.kode, 'nama', k.nama, 'warna', k.warna) as kurir
          FROM choir_shipments c
          LEFT JOIN kurir k ON k.id = c.kurir_id
          ORDER BY c.shipment_date DESC
        `),
        query(`
          SELECT report_month, shipment_count, filename
          FROM choir_monthly_uploads
          ORDER BY report_month ASC
        `),
      ])

      if (results[0].status === 'fulfilled') summary = results[0].value.rows
      else console.error('Error fetching summary bulanan from Neon:', results[0].reason)

      if (results[1].status === 'fulfilled') recentTx = results[1].value.rows
      else console.error('Error fetching recent transactions from Neon:', results[1].reason)

      if (results[2].status === 'fulfilled') grandTotal = results[2].value.rows
      else console.error('Error fetching grandTotal from Neon:', results[2].reason)

      if (results[3].status === 'fulfilled') jneList = results[3].value.rows
      else console.error('Error fetching JNE packing list from Neon:', results[3].reason)

      if (results[4].status === 'fulfilled') kurirList = results[4].value.rows
      else console.error('Error fetching kurir list from Neon:', results[4].reason)

      if (results[5].status === 'fulfilled') choirList = results[5].value.rows
      // Graceful bila migration 057 belum dijalankan di DB
      if (results[6].status === 'fulfilled') choirUploads = results[6].value.rows
    } catch (e) {
      console.error('Error fetching dashboard page data from Neon:', e)
    }
  }

  return (
    <OverviewClient
      summary={summary}
      recentTx={recentTx}
      grandTotal={grandTotal}
      jneList={jneList}
      choirList={choirList}
      choirUploads={choirUploads}
      kurirList={kurirList}
      initialTab={initialTab}
    />
  )
}