'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { formatCurrencyShort, formatCurrency, formatCurrencyAccounting } from '@/lib/format/currency'

const fmt = (n: number) =>
  n >= 1_000_000 ? `Rp ${(n / 1_000_000).toFixed(1)}jt`
  : n >= 1_000   ? `Rp ${(n / 1_000).toFixed(0)}rb`
  : `Rp ${n}`

const fmtFull = (n: number) =>
  'Rp. ' + Math.round(n).toLocaleString('id-ID') + ',-'

const fmtBerat = (val: any): string => {
  if (val === null || val === undefined || val === '') return '0 kg'
  const n = Number(val)
  if (isNaN(n)) return '0 kg'
  return `${n.toLocaleString('id-ID', { maximumFractionDigits: 2 })} kg`
}

const STATUS_COLOR: Record<string, string> = {
  POD: '#22c55e', DELIVERED: '#22c55e', LUNAS: '#22c55e',
  CNX: '#ef4444', CANCELLED: '#ef4444', BELUM_LUNAS: '#ef4444',
  PENDING: '#f59e0b', TRANSIT: '#3b82f6', RETURN: '#a855f7',
}

export default function TransaksiClient({
  transaksi, totalCount, page, pageSize, kurirList, filters, summary,
}: {
  transaksi: any[]
  totalCount: number
  page: number
  pageSize: number
  kurirList: any[]
  filters: any
  summary: {
    subtotalBiaya: number
    subtotalDiskon: number
    subtotalDiskonAsuransi: number
    subtotalDiskonFwdRate: number
    subtotalNetProfit: number
    totalPenalty?: number
    penaltyCount?: number
    produkTerpopuler: [string, number] | null
    komoditasTop3: [string, number, number][]
    totalOmzetKomoditasTop3: number
  }
}) {
  const router = useRouter()
  const pathname = usePathname()
  const totalPages = Math.ceil(totalCount / pageSize)

  const tableWrapRef = useRef<HTMLDivElement>(null)
  const topScrollRef = useRef<HTMLDivElement>(null)
  const [tableWidth, setTableWidth] = useState(0)

  useEffect(() => {
    const el = tableWrapRef.current
    if (!el) return
    const update = () => setTableWidth(el.scrollWidth)
    update()
    const ro = new ResizeObserver(update)
    ro.observe(el)
    return () => ro.disconnect()
  }, [transaksi])

  function onTopScroll() {
    if (tableWrapRef.current && topScrollRef.current)
      tableWrapRef.current.scrollLeft = topScrollRef.current.scrollLeft
  }
  function onTableScroll() {
    if (tableWrapRef.current && topScrollRef.current)
      topScrollRef.current.scrollLeft = tableWrapRef.current.scrollLeft
  }

  function updateFilter(key: string, value: string) {
    const params = new URLSearchParams(filters)
    if (value) params.set(key, value)
    else params.delete(key)
    params.delete('page')
    router.push(`${pathname}?${params.toString()}`)
  }

  function goPage(p: number) {
    const params = new URLSearchParams(filters)
    params.set('page', String(p))
    router.push(`${pathname}?${params.toString()}`)
  }

  function pageRange() {
    const delta = 2
    const range: number[] = []
    for (let i = Math.max(1, page - delta); i <= Math.min(totalPages, page + delta); i++) {
      range.push(i)
    }
    return range
  }

  const COLS = [
    { label: 'Tanggal', w: 90 },
    { label: 'No. Resi / STT', w: 160 },
    { label: 'Kurir', w: 70 },
    { label: 'Kota Tujuan', w: 130 },
    { label: 'Produk', w: 90 },
    { label: 'Komoditas', w: 150 },
    { label: 'Koli', w: 50 },
    { label: 'Berat', w: 70 },
    { label: 'Biaya Asuransi', w: 110 },   // ✅ tambah
    { label: 'Total Biaya', w: 100 },
    { label: 'Potongan', w: 90 },           // ✅ tambah
    { label: 'Diskon Booking', w: 110 },    // ✅ pecah diskon
    { label: 'Diskon Asuransi', w: 110 },   // ✅ pecah diskon
    { label: 'Diskon Fwd Rate', w: 110 },   // ✅ pecah diskon
    { label: 'Status', w: 90 },
  ]

  return (
    
    <div style={{ padding: 28 }}>
      <div style={{ marginBottom: 16 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800 }}>Transaksi</h1>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 3 }}>{totalCount.toLocaleString('id-ID')} total data transaksi</p>
      </div>

      {/* Kurir Quick Switcher */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          onClick={() => updateFilter('kurir', '')}
          style={{
            background: !filters.kurir ? 'linear-gradient(135deg, #f97316, #ef4444)' : '#1e2433',
            color: !filters.kurir ? '#fff' : '#94a3b8',
            border: `1px solid ${!filters.kurir ? '#f97316' : '#2d3748'}`,
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          Semua Ekspedisi
        </button>
        {kurirList
          .filter((k: any) => k.kode !== 'JNE')
          .map((k: any) => {
            const active = filters.kurir === k.kode
            const color = k.warna || '#f97316'
            return (
              <button
                key={k.kode}
                onClick={() => updateFilter('kurir', k.kode)}
                style={{
                  background: active ? color : '#1e2433',
                  color: active ? '#fff' : '#94a3b8',
                  border: `1px solid ${active ? color : '#2d3748'}`,
                  borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
                }}
              >
                📦 {k.nama} (Resi STT)
              </button>
            )
          })}
        <button
          onClick={() => updateFilter('kurir', 'JNE')}
          style={{
            background: '#1e2433',
            color: '#ef4444',
            border: '1px solid #ef444460',
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          📋 JNE Express (Packing List) ➔
        </button>
        <button
          onClick={() => updateFilter('kurir', 'CHOIR')}
          style={{
            background: '#1e2433',
            color: '#c084fc',
            border: '1px solid #a855f760',
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          ✈️ Choir Express (Internasional) ➔
        </button>
      </div>

      {/* Filter */}
      <div className="card" style={{ padding: '12px 16px', marginBottom: 16, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input-base" style={{ width: 'auto', minWidth: 150 }}
          value={filters.kurir || ''} onChange={e => updateFilter('kurir', e.target.value)}>
          <option value="">Semua Kurir</option>
          {kurirList.map((k: any) => <option key={k.kode} value={k.kode}>{k.nama}</option>)}
        </select>

        <select className="input-base" style={{ width: 'auto', minWidth: 150 }}
          value={filters.status || ''} onChange={e => updateFilter('status', e.target.value)}>
          <option value="">Semua Status</option>
          {['POD', 'LUNAS', 'BELUM_LUNAS', 'CNX', 'PENDING', 'TRANSIT', 'RETURN'].map(s => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>

        <input className="input-base" style={{ width: 160, colorScheme: 'dark' }}
          type="month" value={filters.periode && /^\d{4}-\d{2}$/.test(filters.periode) ? filters.periode : ''}
          onChange={e => updateFilter('periode', e.target.value)} />

        {/* Filter Cepat Tahun */}
        <select className="input-base" style={{ width: 'auto', minWidth: 130 }}
          value={filters.periode && /^\d{4}$/.test(filters.periode) ? filters.periode : ''}
          onChange={e => updateFilter('periode', e.target.value)}>
          <option value="">Pilih Tahun</option>
          <option value="2026">Tahun 2026</option>
          <option value="2025">Tahun 2025</option>
          <option value="2024">Tahun 2024</option>
        </select>

        {(filters.kurir || filters.status || filters.periode) && (
          <button onClick={() => router.push(pathname)} style={{
            background: '#1e2433', border: '1px solid #2d3748', borderRadius: 8,
            padding: '8px 14px', color: '#94a3b8', fontSize: 13, cursor: 'pointer',
          }}>✕ Reset</button>
        )}

        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#475569' }}>
          Hal {page} dari {totalPages || 1} · {totalCount.toLocaleString('id-ID')} data
        </span>
      </div>

{/* ✅ Ringkasan bawah — baris 1 */}
<div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: 16, marginTop: 20 }}>

  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{ background: '#f9731620', borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>💰</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Subtotal Biaya</div>
        <div style={{ fontSize: 10, color: '#475569' }}>Exclude CNX{filters.status ? ` · ${filters.status}` : ''}</div>
      </div>
    </div>
    <div style={{ fontSize: 22, fontWeight: 800, color: '#f97316' }}>{formatCurrency(summary.subtotalBiaya)}</div>
  </div>

  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{ background: '#a855f720', borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🏷️</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Subtotal Diskon Booking</div>
        <div style={{ fontSize: 10, color: '#475569' }}>Exclude CNX</div>
      </div>
    </div>
    <div style={{ fontSize: 22, fontWeight: 800, color: '#a855f7' }}>{formatCurrency(summary.subtotalDiskon)}</div>
  </div>

  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{ background: '#06b6d420', borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🛡️</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Subtotal Diskon Asuransi</div>
        <div style={{ fontSize: 10, color: '#475569' }}>Exclude CNX</div>
      </div>
    </div>
    <div style={{ fontSize: 22, fontWeight: 800, color: '#06b6d4' }}>{formatCurrency(summary.subtotalDiskonAsuransi)}</div>
  </div>

</div>

{/* ✅ Ringkasan bawah — baris 2 */}
<div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 16, marginTop: 16, marginBottom: 24 }}>

  {/* Subtotal Net Profit */}
  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{
        background: (summary.subtotalNetProfit < 0 || (summary.totalPenalty ?? 0) > 0) ? '#ef444420' : '#22c55e20',
        borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18
      }}>💹</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Subtotal Net Profit</div>
        <div style={{ fontSize: 10, color: '#475569' }}>
          {(summary.totalPenalty ?? 0) > 0
            ? `Komisi Franchise − Penalty ${formatCurrency(summary.totalPenalty ?? 0)}`
            : 'Booking + Asuransi + Fwd Rate (excl. CNX)'}
        </div>
      </div>
    </div>
    <div style={{
      fontSize: 22,
      fontWeight: 800,
      color: (summary.subtotalNetProfit < 0 || (summary.totalPenalty ?? 0) > 0) ? '#ef4444' : '#22c55e'
    }}>
      {formatCurrency(summary.subtotalNetProfit)}
    </div>
  </div>

  {/* Total Penalty */}
  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{
        background: (summary.totalPenalty ?? 0) > 0 ? '#ef444420' : '#22c55e20',
        borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18
      }}>⚠️</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Total Penalty</div>
        <div style={{ fontSize: 10, color: '#475569' }}>
          {(summary.penaltyCount ?? 0) > 0
            ? `${summary.penaltyCount} bulan × Rp 500rb — Lion Parcel < 3jt`
            : 'Tidak ada penalty aktif (semua bulan ≥ 3jt)'}
        </div>
      </div>
    </div>
    <div style={{
      fontSize: 22,
      fontWeight: 800,
      color: (summary.totalPenalty ?? 0) > 0 ? '#ef4444' : '#22c55e'
    }}>
      {formatCurrency(summary.totalPenalty ?? 0)}
    </div>
  </div>

  {/* Produk Terpopuler */}
  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{ background: '#22c55e20', borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>📦</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Produk Terpopuler</div>
        <div style={{ fontSize: 10, color: '#475569' }}>Exclude CNX</div>
      </div>
    </div>
    {summary.produkTerpopuler ? (
      <div>
        <div style={{ fontSize: 18, fontWeight: 800, color: '#22c55e' }}>{summary.produkTerpopuler[0]}</div>
        <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>{summary.produkTerpopuler[1].toLocaleString('id-ID')} pengiriman</div>
      </div>
    ) : <div style={{ fontSize: 14, color: '#475569' }}>—</div>}
  </div>

  {/* Top 3 Komoditas */}
  <div className="card" style={{ padding: '18px 20px' }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 10 }}>
      <div style={{ background: '#f59e0b20', borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>🏷️</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Top 3 Komoditas</div>
        <div style={{ fontSize: 10, color: '#475569' }}>Berdasarkan jumlah pengiriman</div>
      </div>
    </div>
    {summary.komoditasTop3.length > 0 ? (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
        {summary.komoditasTop3.map(([name, count], i) => (
          <div key={name} style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
            <span style={{
              background: i === 0 ? '#f9731630' : i === 1 ? '#64748b30' : '#cd7f3230',
              color: i === 0 ? '#f97316' : i === 1 ? '#94a3b8' : '#cd7f32',
              width: 20, height: 20, borderRadius: '50%', display: 'flex', alignItems: 'center',
              justifyContent: 'center', fontSize: 10, fontWeight: 800, flexShrink: 0,
            }}>{i + 1}</span>
            <div style={{ flex: 1, minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: 13, fontWeight: 700, color: '#f1f5f9' }}>{name}</span>
            </div>
            <span style={{ fontSize: 12, color: '#f59e0b', fontWeight: 700 }}>{count.toLocaleString('id-ID')}×</span>
          </div>
        ))}
      </div>
    ) : <div style={{ fontSize: 14, color: '#475569' }}>—</div>}
  </div>

</div>

{/* ✅ Section summary tambahan: Omzet Top 3 Komoditas Terpopuler */}
<div className="card" style={{ padding: '18px 20px', marginTop: 16, marginBottom: 24 }}>
  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: 12, marginBottom: 14 }}>
    <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
      <div style={{ background: '#f9731620', borderRadius: 8, width: 36, height: 36, display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: 18 }}>💰</div>
      <div>
        <div style={{ fontSize: 12, color: '#64748b' }}>Omzet Top 3 Komoditas Terpopuler</div>
        <div style={{ fontSize: 10, color: '#475569' }}>Exclude CNX · berdasarkan total_biaya</div>
      </div>
    </div>
    <div style={{ textAlign: 'right' }}>
      <div style={{ fontSize: 11, color: '#475569' }}>Total Omzet</div>
      <div style={{ fontSize: 20, fontWeight: 800, color: '#f97316' }}>{formatCurrency(summary.totalOmzetKomoditasTop3)}</div>
    </div>
  </div>

  {summary.komoditasTop3.length > 0 ? (() => {
    const maxOmzet = Math.max(...summary.komoditasTop3.map(([, , omzet]) => omzet), 1)
    return (
      <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
        {summary.komoditasTop3.map(([name, count, omzet], i) => {
          const pct = (omzet / maxOmzet) * 100
          const shareOfAll = summary.subtotalBiaya > 0 ? (omzet / summary.subtotalBiaya * 100).toFixed(1) : '0'
          return (
            <div key={name} style={{ background: '#0d111c', borderRadius: 10, padding: '12px 14px', border: '1px solid #1e2433' }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                  <span style={{
                    background: i === 0 ? '#f9731630' : i === 1 ? '#64748b30' : '#cd7f3230',
                    color: i === 0 ? '#f97316' : i === 1 ? '#94a3b8' : '#cd7f32',
                    width: 22, height: 22, borderRadius: '50%', display: 'flex', alignItems: 'center',
                    justifyContent: 'center', fontSize: 11, fontWeight: 800, flexShrink: 0,
                  }}>{i + 1}</span>
                  <span style={{ fontSize: 13, fontWeight: 700, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {name}
                  </span>
                  <span style={{ fontSize: 11, color: '#64748b' }}>· {count}×</span>
                </div>
                <div style={{ textAlign: 'right', flexShrink: 0 }}>
                  <div style={{ fontSize: 14, fontWeight: 800, color: '#f97316' }}>{formatCurrency(omzet)}</div>
                  <div style={{ fontSize: 10, color: '#475569' }}>{shareOfAll}% dari total</div>
                </div>
              </div>
              <div style={{ background: '#1e2433', borderRadius: 4, height: 6, overflow: 'hidden' }}>
                <div style={{ width: `${pct}%`, height: '100%', background: 'linear-gradient(90deg, #f97316, #ef4444)', borderRadius: 4, transition: 'width 0.6s' }} />
              </div>
            </div>
          )
        })}
      </div>
    )
  })() : (
    <div style={{ color: '#475569', textAlign: 'center', padding: 24 }}>— Belum ada data komoditi —</div>
  )}
</div>

      {/* Table card */}
      <div className="card" style={{ overflow: 'hidden' }}>

        {/* ✅ Scrollbar mirror atas */}
        <div ref={topScrollRef} onScroll={onTopScroll}
          style={{ overflowX: 'auto', overflowY: 'hidden', height: 12, borderBottom: '1px solid #1e2433' }}>
          <div style={{ width: tableWidth, height: 1 }} />
        </div>

        {/* Tabel */}
        <div ref={tableWrapRef} onScroll={onTableScroll} style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 900 }}>
            <thead>
              <tr style={{ background: '#0d111c' }}>
                {COLS.map(h => (
                  <th key={h.label} style={{
                    padding: '11px 14px', textAlign: 'left', color: '#64748b', fontWeight: 600,
                    borderBottom: '1px solid #1e2433', whiteSpace: 'nowrap', minWidth: h.w,
                    position: 'sticky', top: 0, background: '#0d111c', zIndex: 1,
                  }}>{h.label}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {transaksi.map((tx) => (
                <tr key={tx.id}
                  style={{ borderBottom: '1px solid #1e2433', transition: 'background 0.1s' }}
                  onMouseEnter={e => (e.currentTarget.style.background = '#1e243330')}
                  onMouseLeave={e => (e.currentTarget.style.background = 'transparent')}>
                  <td style={{ padding: '9px 14px', color: '#64748b', whiteSpace: 'nowrap' }}>{String(tx.tanggal || '').slice(0, 10)}</td>
                  <td style={{ padding: '9px 14px', fontFamily: 'monospace', fontSize: 11, color: '#94a3b8', whiteSpace: 'nowrap' }}>{tx.nomor_stt}</td>
                  <td style={{ padding: '9px 14px' }}>
                    <span style={{
                      background: `${tx.kurir?.warna || '#64748b'}25`, color: tx.kurir?.warna || '#94a3b8',
                      padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700,
                    }}>{tx.kurir?.kode || '—'}</span>
                  </td>
                  <td style={{ padding: '9px 14px', maxWidth: 130, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {tx.kota_tujuan?.split('-')[1]?.trim() || tx.kota_tujuan || '—'}
                  </td>
                  <td style={{ padding: '9px 14px', color: '#94a3b8', whiteSpace: 'nowrap' }}>{tx.nama_produk || '—'}</td>
                  <td style={{ padding: '9px 14px', color: '#94a3b8', maxWidth: 150, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{tx.komoditas || '—'}</td>
                  <td style={{ padding: '9px 14px', color: '#64748b', textAlign: 'center' }}>{tx.koli}</td>
                  <td style={{ padding: '9px 14px', color: '#64748b', whiteSpace: 'nowrap' }}>{fmtBerat(tx.berat_kena_biaya)}</td>

                  {/* ✅ Biaya Asuransi */}
                  <td style={{ padding: '9px 14px', color: '#06b6d4', whiteSpace: 'nowrap' }}>
                    {tx.biaya_asuransi ? formatCurrencyShort(tx.biaya_asuransi) : '—'}
                  </td>

                  <td style={{ padding: '9px 14px', fontWeight: 700, color: '#f97316', whiteSpace: 'nowrap' }}>{formatCurrencyShort(tx.total_biaya || 0)}</td>

                  {/* ✅ Potongan */}
                  <td style={{ padding: '9px 14px', color: '#ef4444', whiteSpace: 'nowrap' }}>
                    {tx.potongan ? formatCurrencyShort(tx.potongan) : '—'}
                  </td>

                  {/* ✅ Diskon Booking */}
                  <td style={{ padding: '9px 14px', color: '#a855f7', whiteSpace: 'nowrap' }}>
                    {tx.diskon_booking ? formatCurrencyShort(tx.diskon_booking) : '—'}
                  </td>

                  {/* ✅ Diskon Asuransi */}
                  <td style={{ padding: '9px 14px', color: '#a855f7', whiteSpace: 'nowrap' }}>
                    {tx.diskon_asuransi ? formatCurrencyShort(tx.diskon_asuransi) : '—'}
                  </td>

                  {/* ✅ Diskon Forward Rate */}
                  <td style={{ padding: '9px 14px', color: '#a855f7', whiteSpace: 'nowrap' }}>
                    {tx.diskon_forward_rate ? formatCurrencyShort(tx.diskon_forward_rate) : '—'}
                  </td>

                  <td style={{ padding: '9px 14px' }}>
                    <span style={{
                      background: `${STATUS_COLOR[tx.status] || '#64748b'}25`,
                      color: STATUS_COLOR[tx.status] || '#64748b',
                      padding: '3px 10px', borderRadius: 6, fontSize: 11, fontWeight: 700, whiteSpace: 'nowrap',
                    }}>{tx.status || '—'}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>

          {transaksi.length === 0 && (
            <div style={{ textAlign: 'center', padding: '48px 0', color: '#475569' }}>
              <div style={{ fontSize: 32, marginBottom: 8 }}>📭</div>
              <div>Tidak ada transaksi ditemukan.</div>
            </div>
          )}
        </div>

        {/* Pagination */}
        {totalPages > 1 && (
          <div style={{
            padding: '14px 16px', borderTop: '1px solid #1e2433',
            display: 'flex', gap: 6, alignItems: 'center', justifyContent: 'center',
          }}>
            <button onClick={() => goPage(1)} disabled={page <= 1} style={{
              background: '#1e2433', border: 'none', borderRadius: 6, padding: '6px 10px',
              color: page <= 1 ? '#2d3748' : '#94a3b8', cursor: page <= 1 ? 'not-allowed' : 'pointer', fontSize: 12,
            }}>«</button>
            <button onClick={() => goPage(page - 1)} disabled={page <= 1} style={{
              background: '#1e2433', border: 'none', borderRadius: 6, padding: '6px 12px',
              color: page <= 1 ? '#2d3748' : '#94a3b8', cursor: page <= 1 ? 'not-allowed' : 'pointer', fontSize: 12,
            }}>← Prev</button>

            {pageRange()[0] > 1 && <span style={{ color: '#475569', fontSize: 12 }}>…</span>}
            {pageRange().map(p => (
              <button key={p} onClick={() => goPage(p)} style={{
                background: p === page ? 'linear-gradient(135deg, #f97316, #ef4444)' : '#1e2433',
                border: 'none', borderRadius: 6, padding: '6px 12px',
                color: p === page ? '#fff' : '#94a3b8', cursor: 'pointer',
                fontSize: 13, fontWeight: p === page ? 700 : 400, minWidth: 36,
              }}>{p}</button>
            ))}
            {pageRange()[pageRange().length - 1] < totalPages && <span style={{ color: '#475569', fontSize: 12 }}>…</span>}

            <button onClick={() => goPage(page + 1)} disabled={page >= totalPages} style={{
              background: '#1e2433', border: 'none', borderRadius: 6, padding: '6px 12px',
              color: page >= totalPages ? '#2d3748' : '#94a3b8', cursor: page >= totalPages ? 'not-allowed' : 'pointer', fontSize: 12,
            }}>Next →</button>
            <button onClick={() => goPage(totalPages)} disabled={page >= totalPages} style={{
              background: '#1e2433', border: 'none', borderRadius: 6, padding: '6px 10px',
              color: page >= totalPages ? '#2d3748' : '#94a3b8', cursor: page >= totalPages ? 'not-allowed' : 'pointer', fontSize: 12,
            }}>»</button>
          </div>
        )}
      </div>

    </div>
  )
}