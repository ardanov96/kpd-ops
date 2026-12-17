'use client'

import { useState } from 'react'
import { useRouter, usePathname } from 'next/navigation'
import { formatCurrencyAccounting, formatCurrencyShort } from '@/lib/format/currency'
import {
  CHOIR_CATEGORIES,
  CHOIR_SERVICES,
  CHOIR_ZONES,
  ChoirPackageCategory,
  ChoirRateCard,
  ChoirServiceType,
} from '@/lib/pricing/choirPricingEngine'

const CONFIDENCE_BADGE: Record<string, { label: string; bg: string; color: string }> = {
  EXACT: { label: 'Exact', bg: '#22c55e20', color: '#22c55e' },
  VOLUMETRIC_INFERRED: { label: 'Volumetric', bg: '#3b82f620', color: '#60a5fa' },
  ESTIMATED_FALLBACK: { label: 'Estimated', bg: '#f59e0b20', color: '#fbbf24' },
  UNMATCHED: { label: 'Unmatched', bg: '#ef444420', color: '#f87171' },
}

const STATUS_BADGE: Record<string, { bg: string; color: string }> = {
  DELIVERED: { bg: '#22c55e20', color: '#22c55e' },
  PENDING: { bg: '#f59e0b20', color: '#f59e0b' },
  CANCELLED: { bg: '#ef444420', color: '#ef4444' },
  CNX: { bg: '#ef444420', color: '#ef4444' },
}

export default function ChoirTransaksiWrapper({
  data,
  totalCount,
  page,
  pageSize,
  kurirList,
  destinations,
  filters,
  summary,
}: {
  data: any[]
  totalCount: number
  page: number
  pageSize: number
  kurirList: any[]
  destinations: string[]
  filters: any
  kurirInfo?: any
  summary: {
    total_shipments: number
    delivered_count: number
    total_actual_weight: number
    total_chargeable_weight: number
    total_agent_rate: number
    total_publish_rate: number
    total_commission: number
    exact_count: number
    volumetric_count: number
    fallback_count: number
    unmatched_count: number
    override_count: number
  } | null
}) {
  const router = useRouter()
  const pathname = usePathname()
  const totalPages = Math.ceil(totalCount / pageSize)

  // Modal Manual Override
  const [editRow, setEditRow] = useState<any | null>(null)
  const [overrideForm, setOverrideForm] = useState({
    inferred_service: 'REGULER' as ChoirServiceType,
    inferred_category: 'NON_GARMENT' as ChoirPackageCategory,
    inferred_chargeable_kg: '',
    estimated_publish_rate_idr: '',
    override_notes: '',
  })
  const [savingOverride, setSavingOverride] = useState(false)
  const [overrideError, setOverrideError] = useState('')

  // Modal Rate Card Manager
  const [showRateManager, setShowRateManager] = useState(false)
  const [rateCards, setRateCards] = useState<ChoirRateCard[]>([])
  const [loadingRates, setLoadingRates] = useState(false)
  const [rateMsg, setRateMsg] = useState('')
  const [reinferring, setReinferring] = useState(false)
  const [editingCard, setEditingCard] = useState<ChoirRateCard | null>(null)
  const [showCardForm, setShowCardForm] = useState(false)
  const [cardForm, setCardForm] = useState({
    zone: 'MALAYSIA_WEST',
    service: 'REGULER' as ChoirServiceType,
    allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'] as ChoirPackageCategory[],
    effective_from: '2026-05-01',
    effective_to: '',
    pricing_mode: 'PER_KG_TIER' as 'PER_KG_TIER' | 'FIRST_KG_PLUS_NEXT_KG',
    tiersText: '[\n  {"min_kg": 1, "max_kg": 5, "publish_per_kg": 72500, "agent_per_kg": 57500},\n  {"min_kg": 6, "max_kg": null, "publish_per_kg": 55000, "agent_per_kg": 40000}\n]',
    first_kg_publish: '',
    next_kg_publish: '',
    first_kg_agent: '',
    next_kg_agent: '',
    fallback_commission_per_kg: '15000',
    notes: '',
  })
  const [savingCard, setSavingCard] = useState(false)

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

  function openOverrideModal(row: any) {
    setEditRow(row)
    setOverrideError('')
    setOverrideForm({
      inferred_service: (row.inferred_service || 'REGULER') as ChoirServiceType,
      inferred_category: (row.inferred_category || 'NON_GARMENT') as ChoirPackageCategory,
      inferred_chargeable_kg: String(row.inferred_chargeable_kg ?? row.actual_weight_kg ?? 1),
      estimated_publish_rate_idr: row.estimated_publish_rate_idr != null ? String(Math.round(Number(row.estimated_publish_rate_idr))) : '',
      override_notes: row.override_notes || '',
    })
  }

  async function saveOverride(reset = false) {
    if (!editRow) return
    setSavingOverride(true)
    setOverrideError('')
    try {
      const payload = reset
        ? { reset_override: true }
        : {
            inferred_service: overrideForm.inferred_service,
            inferred_category: overrideForm.inferred_category,
            inferred_chargeable_kg: Number(overrideForm.inferred_chargeable_kg) || Number(editRow.actual_weight_kg) || 1,
            estimated_publish_rate_idr: overrideForm.estimated_publish_rate_idr === '' ? null : Number(overrideForm.estimated_publish_rate_idr),
            override_notes: overrideForm.override_notes,
          }
      const res = await fetch(`/api/choir/shipments/${editRow.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        setOverrideError(json.error || 'Gagal menyimpan override')
        return
      }
      setEditRow(null)
      router.refresh()
    } catch (e: any) {
      setOverrideError(e?.message || 'Terjadi kesalahan')
    } finally {
      setSavingOverride(false)
    }
  }

  async function loadRateCards() {
    setLoadingRates(true)
    setRateMsg('')
    try {
      const res = await fetch('/api/choir/rate-cards', { cache: 'no-store' })
      const json = await res.json()
      setRateCards(Array.isArray(json.rateCards) ? json.rateCards : [])
    } catch {
      setRateCards([])
    } finally {
      setLoadingRates(false)
    }
  }

  function openRateManager() {
    setShowRateManager(true)
    void loadRateCards()
  }

  function openNewCardForm() {
    setEditingCard(null)
    setCardForm({
      zone: 'MALAYSIA_WEST',
      service: 'REGULER',
      allowed_categories: ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
      effective_from: new Date().toISOString().slice(0, 10),
      effective_to: '',
      pricing_mode: 'PER_KG_TIER',
      tiersText: JSON.stringify([{ min_kg: 1, max_kg: 5, publish_per_kg: 72500, agent_per_kg: 57500 }], null, 2),
      first_kg_publish: '',
      next_kg_publish: '',
      first_kg_agent: '',
      next_kg_agent: '',
      fallback_commission_per_kg: '15000',
      notes: '',
    })
    setShowCardForm(true)
  }

  function openEditCardForm(card: ChoirRateCard) {
    setEditingCard(card)
    setCardForm({
      zone: card.zone,
      service: card.service,
      allowed_categories: card.allowed_categories || ['NON_GARMENT', 'GARMENT', 'ELECTRONIC'],
      effective_from: card.effective_from || '2026-01-01',
      effective_to: card.effective_to || '',
      pricing_mode: card.pricing_mode,
      tiersText: JSON.stringify(card.tiers || [], null, 2),
      first_kg_publish: card.first_kg_publish != null ? String(card.first_kg_publish) : '',
      next_kg_publish: card.next_kg_publish != null ? String(card.next_kg_publish) : '',
      first_kg_agent: card.first_kg_agent != null ? String(card.first_kg_agent) : '',
      next_kg_agent: card.next_kg_agent != null ? String(card.next_kg_agent) : '',
      fallback_commission_per_kg: card.fallback_commission_per_kg != null ? String(card.fallback_commission_per_kg) : '',
      notes: card.notes || '',
    })
    setShowCardForm(true)
  }

  async function saveRateCard() {
    setSavingCard(true)
    setRateMsg('')
    try {
      let parsedTiers = null
      if (cardForm.pricing_mode === 'PER_KG_TIER') {
        try {
          parsedTiers = JSON.parse(cardForm.tiersText)
        } catch {
          setRateMsg('⚠️ Format JSON tiers tidak valid')
          setSavingCard(false)
          return
        }
      }
      const payload = {
        id: editingCard?.id,
        zone: cardForm.zone,
        service: cardForm.service,
        allowed_categories: cardForm.allowed_categories,
        effective_from: cardForm.effective_from,
        effective_to: cardForm.effective_to || null,
        pricing_mode: cardForm.pricing_mode,
        tiers: parsedTiers,
        first_kg_publish: cardForm.first_kg_publish ? Number(cardForm.first_kg_publish) : null,
        next_kg_publish: cardForm.next_kg_publish ? Number(cardForm.next_kg_publish) : null,
        first_kg_agent: cardForm.first_kg_agent ? Number(cardForm.first_kg_agent) : null,
        next_kg_agent: cardForm.next_kg_agent ? Number(cardForm.next_kg_agent) : null,
        fallback_commission_per_kg: cardForm.fallback_commission_per_kg ? Number(cardForm.fallback_commission_per_kg) : null,
        notes: cardForm.notes,
        aktif: true,
      }
      const res = await fetch('/api/choir/rate-cards', {
        method: editingCard?.id ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const json = await res.json()
      if (!res.ok) {
        setRateMsg(`⚠️ ${json.error || 'Gagal menyimpan rate card'}`)
        return
      }
      setShowCardForm(false)
      setRateMsg('✅ Rate card tersimpan. Klik "Hitung Ulang Pengiriman" untuk menerapkan ke transaksi terbuka.')
      await loadRateCards()
    } finally {
      setSavingCard(false)
    }
  }

  async function runReinferAll() {
    setReinferring(true)
    setRateMsg('')
    try {
      const res = await fetch('/api/choir/rate-cards', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'reinfer' }),
      })
      const json = await res.json()
      if (!res.ok) {
        setRateMsg(`⚠️ ${json.error || 'Re-infer gagal'}`)
        return
      }
      setRateMsg(`✅ ${json.updatedCount} pengiriman dihitung ulang (${json.periodsAggregated} periode disinkronkan ke Akunting).`)
      router.refresh()
    } finally {
      setReinferring(false)
    }
  }

  const s = summary || {
    total_shipments: 0,
    delivered_count: 0,
    total_actual_weight: 0,
    total_chargeable_weight: 0,
    total_agent_rate: 0,
    total_publish_rate: 0,
    total_commission: 0,
    exact_count: 0,
    volumetric_count: 0,
    fallback_count: 0,
    unmatched_count: 0,
    override_count: 0,
  }

  const deliveryRate = s.total_shipments > 0
    ? ((Number(s.delivered_count) / Number(s.total_shipments)) * 100).toFixed(1)
    : '0.0'
  const avgMargin = Number(s.total_publish_rate) > 0
    ? ((Number(s.total_commission) / Number(s.total_publish_rate)) * 100).toFixed(1)
    : '0.0'
  const avgWeight = s.total_shipments > 0
    ? (Number(s.total_actual_weight) / Number(s.total_shipments)).toFixed(2)
    : '0'

  const previewPublish = overrideForm.estimated_publish_rate_idr !== '' ? Number(overrideForm.estimated_publish_rate_idr) : null
  const previewAgent = editRow ? Number(editRow.agent_rate_idr || 0) : 0
  const previewCommission = previewPublish !== null ? previewPublish - previewAgent : null
  const previewMargin = previewPublish && previewPublish > 0 && previewCommission !== null
    ? ((previewCommission / previewPublish) * 100).toFixed(2)
    : null

  return (
    <div style={{ padding: 28 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', flexWrap: 'wrap', gap: 12, marginBottom: 16 }}>
        <div>
          <h1 style={{ fontSize: 22, fontWeight: 800 }}>Transaksi</h1>
          <p style={{ fontSize: 13, color: '#64748b', marginTop: 3 }}>
            {totalCount.toLocaleString('id-ID')} pengiriman internasional Choir Express (CA46159)
          </p>
        </div>
        <button
          onClick={openRateManager}
          style={{
            background: '#a855f720',
            color: '#c084fc',
            border: '1px solid #a855f750',
            borderRadius: 8,
            padding: '8px 14px',
            fontSize: 12,
            fontWeight: 700,
            cursor: 'pointer',
          }}
        >
          ⚙️ Rate Card Manager
        </button>
      </div>

      {/* Kurir Quick Switcher */}
      <div style={{ display: 'flex', gap: 8, marginBottom: 16, flexWrap: 'wrap', alignItems: 'center' }}>
        <button
          onClick={() => updateFilter('kurir', '')}
          style={{
            background: '#1e2433', color: '#94a3b8', border: '1px solid #2d3748',
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          Semua Ekspedisi
        </button>
        <button
          onClick={() => updateFilter('kurir', 'LION')}
          style={{
            background: '#1e2433', color: '#f97316', border: '1px solid #f9731650',
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          📦 Lion Parcel (Resi STT)
        </button>
        <button
          onClick={() => updateFilter('kurir', 'JNE')}
          style={{
            background: '#1e2433', color: '#ef4444', border: '1px solid #ef444450',
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          📋 JNE Express (Packing List)
        </button>
        <button
          onClick={() => updateFilter('kurir', 'CHOIR')}
          style={{
            background: 'linear-gradient(135deg, #a855f7, #7c3aed)',
            color: '#fff', border: '1px solid #a855f7',
            borderRadius: 8, padding: '7px 16px', fontSize: 12, fontWeight: 700, cursor: 'pointer',
          }}
        >
          ✈️ Choir Express (Internasional) ✓
        </button>
      </div>

      {/* Filter Bar */}
      <div className="card" style={{ padding: '12px 16px', marginBottom: 20, display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
        <select className="input-base" style={{ width: 'auto', minWidth: 150 }}
          value={filters.kurir || 'CHOIR'} onChange={e => updateFilter('kurir', e.target.value)}>
          <option value="">Semua Kurir</option>
          {kurirList.map((k: any) => <option key={k.kode} value={k.kode}>{k.nama}</option>)}
        </select>

        <select className="input-base" style={{ width: 'auto', minWidth: 140 }}
          value={filters.destination || ''} onChange={e => updateFilter('destination', e.target.value)}>
          <option value="">Semua Negara</option>
          {destinations.map(d => <option key={d} value={d}>{d}</option>)}
        </select>

        <select className="input-base" style={{ width: 'auto', minWidth: 140 }}
          value={filters.confidence || ''} onChange={e => updateFilter('confidence', e.target.value)}>
          <option value="">Semua Inference</option>
          <option value="EXACT">✓ Exact</option>
          <option value="VOLUMETRIC_INFERRED">📦 Volumetric</option>
          <option value="ESTIMATED_FALLBACK">⚡ Estimated Fallback</option>
          <option value="UNMATCHED">⚠️ Unmatched</option>
        </select>

        <select className="input-base" style={{ width: 'auto', minWidth: 130 }}
          value={filters.status || ''} onChange={e => updateFilter('status', e.target.value)}>
          <option value="">Semua Status</option>
          <option value="DELIVERED">DELIVERED</option>
          <option value="PENDING">PENDING</option>
          <option value="CANCELLED">CANCELLED</option>
        </select>

        <input className="input-base" style={{ width: 155, colorScheme: 'dark' }}
          type="month" value={filters.periode && /^\d{4}-\d{2}$/.test(filters.periode) ? filters.periode : ''}
          onChange={e => updateFilter('periode', e.target.value)} />

        <select className="input-base" style={{ width: 'auto', minWidth: 120 }}
          value={filters.periode && /^\d{4}$/.test(filters.periode) ? filters.periode : ''}
          onChange={e => updateFilter('periode', e.target.value)}>
          <option value="">Pilih Tahun</option>
          <option value="2026">Tahun 2026</option>
          <option value="2025">Tahun 2025</option>
        </select>

        {(filters.periode || filters.status || filters.destination || filters.confidence) && (
          <button onClick={() => router.push(`${pathname}?kurir=CHOIR`)} style={{
            background: '#1e2433', border: '1px solid #2d3748', borderRadius: 8,
            padding: '8px 12px', color: '#94a3b8', fontSize: 12, cursor: 'pointer',
          }}>✕ Reset</button>
        )}

        <span style={{ marginLeft: 'auto', fontSize: 12, color: '#475569' }}>
          Hal {page} dari {totalPages || 1} · {totalCount} AWB
        </span>
      </div>

      {/* Warning jika ada Unmatched / Fallback */}
      {(Number(s.unmatched_count) > 0 || Number(s.fallback_count) > 0) && (
        <div style={{
          background: '#f59e0b12', border: '1px solid #f59e0b40', borderRadius: 10,
          padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#fbbf24',
          display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 8,
        }}>
          <div>
            ⚠️ Terdapat <b>{s.fallback_count}</b> transaksi <b>Estimated Fallback</b> (tier ≥ 6 kg / historis)
            {Number(s.unmatched_count) > 0 && <> dan <b>{s.unmatched_count}</b> transaksi <b>Unmatched</b> (komisi Rp 0)</>}.
            Gunakan tombol <b>Edit</b> pada baris transaksi atau update <b>Rate Card Manager</b>.
          </div>
          <button
            onClick={openRateManager}
            style={{ background: '#f59e0b25', color: '#fbbf24', border: '1px solid #f59e0b50', borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 700, cursor: 'pointer' }}
          >
            Buka Rate Card
          </button>
        </div>
      )}

      {/* KPI Summary Cards */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))', gap: 14, marginBottom: 20 }}>
        <div className="card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>✈️ Total Pengiriman</div>
          <div style={{ fontSize: 22, fontWeight: 800, color: '#f1f5f9' }}>{Number(s.total_shipments).toLocaleString('id-ID')} AWB</div>
          <div style={{ fontSize: 11, color: '#22c55e', marginTop: 4 }}>Delivery Rate: {deliveryRate}% ({s.delivered_count} delivered)</div>
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>⚖️ Berat Aktual / Chargeable</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#60a5fa' }}>
            {Number(s.total_actual_weight).toLocaleString('id-ID')} / {Number(s.total_chargeable_weight).toLocaleString('id-ID')} kg
          </div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Rata-rata {avgWeight} kg/paket · {s.volumetric_count} volumetric</div>
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>🏷️ Biaya Agen (COGS / Ongkir)</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#f97316' }}>{formatCurrencyAccounting(Number(s.total_agent_rate))}</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Nilai eksak setoran ke Choir Express</div>
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>💰 Est. Omzet (Publish Rate)</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#c084fc' }}>{formatCurrencyAccounting(Number(s.total_publish_rate))}</div>
          <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>Tagihan pelanggan ({s.exact_count} exact · {s.override_count} override)</div>
        </div>

        <div className="card" style={{ padding: '16px 18px' }}>
          <div style={{ fontSize: 11, color: '#64748b', marginBottom: 6 }}>📈 Est. Komisi Agen (Hak Mitra)</div>
          <div style={{ fontSize: 20, fontWeight: 800, color: '#22c55e' }}>{formatCurrencyAccounting(Number(s.total_commission))}</div>
          <div style={{ fontSize: 11, color: '#22c55e', marginTop: 4 }}>Rata-rata Margin: {avgMargin}% (Akun 4100)</div>
        </div>
      </div>

      {/* Table */}
      <div className="card" style={{ overflowX: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12, minWidth: 1180 }}>
          <thead>
            <tr style={{ background: '#0d111c', color: '#64748b', textAlign: 'left', borderBottom: '1px solid #1e2433' }}>
              <th style={{ padding: '12px 14px' }}>Tanggal</th>
              <th style={{ padding: '12px 14px' }}>Airwaybill</th>
              <th style={{ padding: '12px 14px' }}>Tujuan &amp; Zona</th>
              <th style={{ padding: '12px 14px' }}>Pengirim → Penerima</th>
              <th style={{ padding: '12px 14px' }}>Isi Paket</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>Berat</th>
              <th style={{ padding: '12px 14px' }}>Layanan / Kategori</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>Agent Rate</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>Est. Publish</th>
              <th style={{ padding: '12px 14px', textAlign: 'right' }}>Est. Komisi</th>
              <th style={{ padding: '12px 14px' }}>Status &amp; Match</th>
              <th style={{ padding: '12px 14px', textAlign: 'center' }}>Aksi</th>
            </tr>
          </thead>
          <tbody>
            {data.length === 0 ? (
              <tr>
                <td colSpan={12} style={{ textAlign: 'center', padding: '40px 20px', color: '#64748b' }}>
                  Belum ada data pengiriman Choir Express untuk filter ini. Upload file <code>Shipments_CA46159_*.xlsx</code> di menu Import Laporan.
                </td>
              </tr>
            ) : (
              data.map(row => {
                const conf = CONFIDENCE_BADGE[row.match_confidence] || CONFIDENCE_BADGE.UNMATCHED
                const st = STATUS_BADGE[row.status_normalized] || { bg: '#64748b20', color: '#94a3b8' }
                const isVol = Number(row.inferred_chargeable_kg || 0) > Number(row.actual_weight_kg || 0)
                return (
                  <tr key={row.id} style={{ borderBottom: '1px solid #1e2433' }}>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap', color: '#94a3b8' }}>
                      {String(row.shipment_date).slice(0, 10)}
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ fontFamily: 'monospace', fontWeight: 700, color: '#f1f5f9' }}>{row.airwaybill}</div>
                      {row.connote_reff && row.connote_reff !== row.airwaybill && (
                        <div style={{ fontFamily: 'monospace', fontSize: 10, color: '#64748b' }}>Ref: {row.connote_reff}</div>
                      )}
                    </td>
                    <td style={{ padding: '10px 14px' }}>
                      <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{row.destination}</div>
                      <div style={{ fontSize: 10, color: '#a855f7' }}>{row.zone}</div>
                    </td>
                    <td style={{ padding: '10px 14px', maxWidth: 190 }}>
                      <div style={{ fontWeight: 600, color: '#cbd5e1', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {row.shipper_name || '—'}
                      </div>
                      <div style={{ fontSize: 11, color: '#64748b', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        → {row.receiver_name || '—'}
                      </div>
                    </td>
                    <td style={{ padding: '10px 14px', maxWidth: 200 }}>
                      <div style={{ color: '#94a3b8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={row.goods_description || ''}>
                        {row.goods_description || '—'}
                      </div>
                      {Number(row.customs_value) > 0 && (
                        <div style={{ fontSize: 10, color: '#475569' }}>Customs: USD {Number(row.customs_value).toFixed(2)}</div>
                      )}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700 }}>{Number(row.actual_weight_kg)} kg</div>
                      {isVol && (
                        <div style={{ fontSize: 10, color: '#60a5fa', fontWeight: 700 }}>
                          Vol → {Number(row.inferred_chargeable_kg)} kg
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                      <div style={{ fontWeight: 700, color: '#e2e8f0' }}>{row.inferred_service || '—'}</div>
                      <div style={{ fontSize: 10, color: row.inferred_category === 'ELECTRONIC' ? '#f59e0b' : '#64748b' }}>
                        {row.inferred_category || '—'}
                      </div>
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap', color: '#f97316', fontWeight: 600 }}>
                      {formatCurrencyShort(Number(row.agent_rate_idr || 0))}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap', color: '#c084fc', fontWeight: 600 }}>
                      {row.estimated_publish_rate_idr != null ? formatCurrencyShort(Number(row.estimated_publish_rate_idr)) : '—'}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'right', whiteSpace: 'nowrap' }}>
                      <div style={{ color: '#22c55e', fontWeight: 700 }}>
                        {row.estimated_commission_idr != null ? formatCurrencyShort(Number(row.estimated_commission_idr)) : 'Rp 0'}
                      </div>
                      {row.estimated_margin_pct != null && (
                        <div style={{ fontSize: 10, color: '#64748b' }}>{Number(row.estimated_margin_pct).toFixed(1)}%</div>
                      )}
                    </td>
                    <td style={{ padding: '10px 14px', whiteSpace: 'nowrap' }}>
                      <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap', alignItems: 'center' }}>
                        <span style={{ background: st.bg, color: st.color, padding: '2px 7px', borderRadius: 4, fontSize: 10, fontWeight: 700 }}>
                          {row.status_normalized}
                        </span>
                        <span style={{ background: conf.bg, color: conf.color, padding: '2px 7px', borderRadius: 4, fontSize: 10, fontWeight: 700 }}>
                          {conf.label}{row.is_manual_override ? ' ✎' : ''}
                        </span>
                      </div>
                      {row.lead_time_days != null && (
                        <div style={{ fontSize: 10, color: row.is_lead_time_anomaly ? '#f59e0b' : '#475569', marginTop: 3 }}>
                          Lead: {row.lead_time_days} hr{row.is_lead_time_anomaly ? ' (anomali)' : ''}
                        </div>
                      )}
                    </td>
                    <td style={{ padding: '10px 14px', textAlign: 'center' }}>
                      <button
                        onClick={() => openOverrideModal(row)}
                        style={{
                          background: '#1e2433', color: '#cbd5e1', border: '1px solid #2d3748',
                          borderRadius: 6, padding: '4px 10px', fontSize: 11, fontWeight: 600, cursor: 'pointer',
                        }}
                      >
                        ✏️ Edit
                      </button>
                    </td>
                  </tr>
                )
              })
            )}
          </tbody>
        </table>
      </div>

      {/* Pagination */}
      {totalPages > 1 && (
        <div style={{ display: 'flex', justifyContent: 'center', gap: 6, marginTop: 16 }}>
          <button onClick={() => goPage(page - 1)} disabled={page <= 1} className="input-base" style={{ width: 'auto', cursor: page <= 1 ? 'not-allowed' : 'pointer' }}>←</button>
          <span style={{ padding: '8px 14px', fontSize: 12, color: '#94a3b8' }}>Hal {page} / {totalPages}</span>
          <button onClick={() => goPage(page + 1)} disabled={page >= totalPages} className="input-base" style={{ width: 'auto', cursor: page >= totalPages ? 'not-allowed' : 'pointer' }}>→</button>
        </div>
      )}

      {/* ── MODAL MANUAL OVERRIDE ── */}
      {editRow && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.75)', zIndex: 999,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
        }}>
          <div className="card" style={{ width: '100%', maxWidth: 480, padding: 24, background: '#111624', border: '1px solid #2d3748' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div>
                <h3 style={{ fontSize: 16, fontWeight: 800 }}>Manual Override — {editRow.airwaybill}</h3>
                <div style={{ fontSize: 11, color: '#64748b' }}>
                  {editRow.destination} ({editRow.zone}) · Berat aktual {editRow.actual_weight_kg} kg · Agent Rate {formatCurrencyAccounting(previewAgent)}
                </div>
              </div>
              <button onClick={() => setEditRow(null)} style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: 18, cursor: 'pointer' }}>✕</button>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 }}>Layanan</label>
                <select className="input-base" value={overrideForm.inferred_service}
                  onChange={e => setOverrideForm(f => ({ ...f, inferred_service: e.target.value as ChoirServiceType }))}>
                  {CHOIR_SERVICES.map(sv => <option key={sv} value={sv}>{sv}</option>)}
                </select>
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 }}>Kategori Paket</label>
                <select className="input-base" value={overrideForm.inferred_category}
                  onChange={e => setOverrideForm(f => ({ ...f, inferred_category: e.target.value as ChoirPackageCategory }))}>
                  {CHOIR_CATEGORIES.map(c => <option key={c.value} value={c.value}>{c.label}</option>)}
                </select>
              </div>
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12, marginBottom: 12 }}>
              <div>
                <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 }}>Chargeable Weight (Kg)</label>
                <input type="number" step="0.5" min="1" className="input-base" value={overrideForm.inferred_chargeable_kg}
                  onChange={e => setOverrideForm(f => ({ ...f, inferred_chargeable_kg: e.target.value }))} />
              </div>
              <div>
                <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 }}>Publish Rate Aktual (IDR)</label>
                <input type="number" min="0" className="input-base" value={overrideForm.estimated_publish_rate_idr}
                  placeholder="Contoh: 385000"
                  onChange={e => setOverrideForm(f => ({ ...f, estimated_publish_rate_idr: e.target.value }))} />
              </div>
            </div>

            <div style={{ marginBottom: 14 }}>
              <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 }}>Catatan Override</label>
              <input type="text" className="input-base" value={overrideForm.override_notes}
                placeholder="Mis: Tarif grosir 7kg sesuai nota customer"
                onChange={e => setOverrideForm(f => ({ ...f, override_notes: e.target.value }))} />
            </div>

            {/* Live Preview */}
            <div style={{ background: '#0d111c', border: '1px solid #1e2433', borderRadius: 8, padding: 12, marginBottom: 14, fontSize: 12 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: '#64748b' }}>Agent Rate (COGS):</span>
                <span style={{ color: '#f97316', fontWeight: 700 }}>{formatCurrencyAccounting(previewAgent)}</span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                <span style={{ color: '#64748b' }}>Komisi Agen Baru:</span>
                <span style={{ color: previewCommission !== null && previewCommission >= 0 ? '#22c55e' : '#ef4444', fontWeight: 800 }}>
                  {previewCommission !== null ? formatCurrencyAccounting(previewCommission) : 'Rp 0 (Unmatched)'}
                </span>
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span style={{ color: '#64748b' }}>Margin:</span>
                <span style={{ color: '#c084fc', fontWeight: 700 }}>{previewMargin ? `${previewMargin}%` : '—'}</span>
              </div>
            </div>

            {overrideError && (
              <div style={{ background: '#ef444420', color: '#ef4444', padding: '8px 12px', borderRadius: 6, fontSize: 12, marginBottom: 12 }}>
                ⚠️ {overrideError}
              </div>
            )}

            <div style={{ display: 'flex', justifyContent: 'space-between', gap: 8 }}>
              {editRow.is_manual_override ? (
                <button onClick={() => saveOverride(true)} disabled={savingOverride}
                  style={{ background: '#1e2433', color: '#f59e0b', border: '1px solid #f59e0b50', borderRadius: 8, padding: '8px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  ↺ Reset ke Otomatis
                </button>
              ) : <div />}
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={() => setEditRow(null)} style={{ background: '#1e2433', color: '#94a3b8', border: '1px solid #2d3748', borderRadius: 8, padding: '8px 14px', fontSize: 12, cursor: 'pointer' }}>
                  Batal
                </button>
                <button onClick={() => saveOverride(false)} disabled={savingOverride} className="btn-primary" style={{ padding: '8px 16px', fontSize: 12 }}>
                  {savingOverride ? 'Menyimpan...' : 'Simpan Override'}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MODAL RATE CARD MANAGER ── */}
      {showRateManager && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.78)', zIndex: 999,
          display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20,
        }}>
          <div className="card" style={{ width: '100%', maxWidth: 920, maxHeight: '88vh', overflowY: 'auto', padding: 24, background: '#111624', border: '1px solid #2d3748' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14, flexWrap: 'wrap', gap: 10 }}>
              <div>
                <h3 style={{ fontSize: 17, fontWeight: 800 }}>⚙️ Choir Express — Rate Card Manager</h3>
                <p style={{ fontSize: 12, color: '#64748b', marginTop: 2 }}>
                  Kelola tarif per zona, tier berat (termasuk grosir ≥ 6 kg), dan periode efektif.
                </p>
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                <button onClick={openNewCardForm} className="btn-primary" style={{ padding: '7px 12px', fontSize: 12 }}>
                  + Tambah Rate Card
                </button>
                <button onClick={runReinferAll} disabled={reinferring}
                  style={{ background: '#22c55e20', color: '#22c55e', border: '1px solid #22c55e50', borderRadius: 8, padding: '7px 12px', fontSize: 12, fontWeight: 700, cursor: 'pointer' }}>
                  {reinferring ? '⏳ Menghitung...' : '🔄 Hitung Ulang Pengiriman'}
                </button>
                <button onClick={() => setShowRateManager(false)} style={{ background: '#1e2433', color: '#94a3b8', border: '1px solid #2d3748', borderRadius: 8, padding: '7px 12px', fontSize: 12, cursor: 'pointer' }}>
                  Tutup
                </button>
              </div>
            </div>

            {rateMsg && (
              <div style={{ background: '#1e2433', border: '1px solid #2d3748', borderRadius: 8, padding: '9px 12px', fontSize: 12, color: '#e2e8f0', marginBottom: 14 }}>
                {rateMsg}
              </div>
            )}

            {showCardForm && (
              <div style={{ background: '#0d111c', border: '1px solid #a855f750', borderRadius: 10, padding: 16, marginBottom: 16 }}>
                <div style={{ fontSize: 13, fontWeight: 700, color: '#c084fc', marginBottom: 12 }}>
                  {editingCard ? `Edit Rate Card (${editingCard.zone} - ${editingCard.service})` : 'Tambah Rate Card Baru'}
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 10 }}>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Zona / Negara</label>
                    <input className="input-base" list="choir-zone-list" value={cardForm.zone}
                      onChange={e => setCardForm(f => ({ ...f, zone: e.target.value.toUpperCase() }))} />
                    <datalist id="choir-zone-list">
                      {CHOIR_ZONES.map(z => <option key={z.zone} value={z.zone}>{z.label}</option>)}
                    </datalist>
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Layanan</label>
                    <select className="input-base" value={cardForm.service}
                      onChange={e => setCardForm(f => ({ ...f, service: e.target.value as ChoirServiceType }))}>
                      {CHOIR_SERVICES.map(sv => <option key={sv} value={sv}>{sv}</option>)}
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Mode Tarif</label>
                    <select className="input-base" value={cardForm.pricing_mode}
                      onChange={e => setCardForm(f => ({ ...f, pricing_mode: e.target.value as any }))}>
                      <option value="PER_KG_TIER">PER_KG_TIER</option>
                      <option value="FIRST_KG_PLUS_NEXT_KG">FIRST_KG_PLUS_NEXT_KG</option>
                    </select>
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Komisi Fallback /kg (IDR)</label>
                    <input type="number" className="input-base" value={cardForm.fallback_commission_per_kg}
                      onChange={e => setCardForm(f => ({ ...f, fallback_commission_per_kg: e.target.value }))} />
                  </div>
                </div>

                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 2fr', gap: 10, marginBottom: 10 }}>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Effective From</label>
                    <input type="date" className="input-base" style={{ colorScheme: 'dark' }} value={cardForm.effective_from}
                      onChange={e => setCardForm(f => ({ ...f, effective_from: e.target.value }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Effective To (kosong = aktif)</label>
                    <input type="date" className="input-base" style={{ colorScheme: 'dark' }} value={cardForm.effective_to}
                      onChange={e => setCardForm(f => ({ ...f, effective_to: e.target.value }))} />
                  </div>
                  <div>
                    <label style={{ fontSize: 11, color: '#94a3b8' }}>Catatan</label>
                    <input type="text" className="input-base" value={cardForm.notes}
                      onChange={e => setCardForm(f => ({ ...f, notes: e.target.value }))} />
                  </div>
                </div>

                {cardForm.pricing_mode === 'PER_KG_TIER' ? (
                  <div style={{ marginBottom: 12 }}>
                    <label style={{ fontSize: 11, color: '#94a3b8', display: 'block', marginBottom: 4 }}>
                      Tiers JSON (isi <code>publish_per_kg</code> untuk tier ≥ 6 kg jika sudah tersedia)
                    </label>
                    <textarea className="input-base" rows={4} style={{ fontFamily: 'monospace', fontSize: 11 }}
                      value={cardForm.tiersText} onChange={e => setCardForm(f => ({ ...f, tiersText: e.target.value }))} />
                  </div>
                ) : (
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 10, marginBottom: 12 }}>
                    <div>
                      <label style={{ fontSize: 11, color: '#94a3b8' }}>Publish 1 Kg</label>
                      <input type="number" className="input-base" value={cardForm.first_kg_publish}
                        onChange={e => setCardForm(f => ({ ...f, first_kg_publish: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: '#94a3b8' }}>Publish +1 Kg</label>
                      <input type="number" className="input-base" value={cardForm.next_kg_publish}
                        onChange={e => setCardForm(f => ({ ...f, next_kg_publish: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: '#94a3b8' }}>Agent 1 Kg</label>
                      <input type="number" className="input-base" value={cardForm.first_kg_agent}
                        onChange={e => setCardForm(f => ({ ...f, first_kg_agent: e.target.value }))} />
                    </div>
                    <div>
                      <label style={{ fontSize: 11, color: '#94a3b8' }}>Agent +1 Kg</label>
                      <input type="number" className="input-base" value={cardForm.next_kg_agent}
                        onChange={e => setCardForm(f => ({ ...f, next_kg_agent: e.target.value }))} />
                    </div>
                  </div>
                )}

                <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
                  <button onClick={() => setShowCardForm(false)} style={{ background: '#1e2433', color: '#94a3b8', border: '1px solid #2d3748', borderRadius: 6, padding: '6px 12px', fontSize: 12, cursor: 'pointer' }}>
                    Batal
                  </button>
                  <button onClick={saveRateCard} disabled={savingCard} className="btn-primary" style={{ padding: '6px 14px', fontSize: 12 }}>
                    {savingCard ? 'Menyimpan...' : 'Simpan Rate Card'}
                  </button>
                </div>
              </div>
            )}

            {loadingRates ? (
              <div style={{ padding: 24, textAlign: 'center', color: '#64748b' }}>Memuat rate cards...</div>
            ) : (
              <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: 12 }}>
                <thead>
                  <tr style={{ background: '#0d111c', color: '#64748b', textAlign: 'left', borderBottom: '1px solid #1e2433' }}>
                    <th style={{ padding: '9px 10px' }}>Zona</th>
                    <th style={{ padding: '9px 10px' }}>Layanan</th>
                    <th style={{ padding: '9px 10px' }}>Periode Efektif</th>
                    <th style={{ padding: '9px 10px' }}>Struktur Tarif</th>
                    <th style={{ padding: '9px 10px', textAlign: 'right' }}>Fallback Kom/kg</th>
                    <th style={{ padding: '9px 10px', textAlign: 'center' }}>Aksi</th>
                  </tr>
                </thead>
                <tbody>
                  {rateCards.map((rc, i) => (
                    <tr key={rc.id || rc.seed_key || i} style={{ borderBottom: '1px solid #1e2433' }}>
                      <td style={{ padding: '8px 10px', fontWeight: 700 }}>{rc.zone}</td>
                      <td style={{ padding: '8px 10px' }}>
                        <span style={{ color: '#c084fc', fontWeight: 700 }}>{rc.service}</span>
                        <div style={{ fontSize: 10, color: '#64748b' }}>{(rc.allowed_categories || []).join(', ')}</div>
                      </td>
                      <td style={{ padding: '8px 10px', whiteSpace: 'nowrap', color: '#94a3b8' }}>
                        {rc.effective_from} → {rc.effective_to || 'Sekarang'}
                      </td>
                      <td style={{ padding: '8px 10px', fontSize: 11, color: '#cbd5e1' }}>
                        {rc.pricing_mode === 'PER_KG_TIER' && rc.tiers ? (
                          rc.tiers.map((t, ti) => (
                            <div key={ti}>
                              {t.min_kg}–{t.max_kg ?? '∞'} kg: Pub {t.publish_per_kg != null ? formatCurrencyShort(t.publish_per_kg) : <span style={{ color: '#fbbf24' }}>(belum diisi)</span>} | Agt {formatCurrencyShort(t.agent_per_kg)}
                            </div>
                          ))
                        ) : (
                          <div>
                            1kg: Pub {formatCurrencyShort(rc.first_kg_publish || 0)} / Agt {formatCurrencyShort(rc.first_kg_agent || 0)} · +1kg: {formatCurrencyShort(rc.next_kg_publish || 0)} / {formatCurrencyShort(rc.next_kg_agent || 0)}
                          </div>
                        )}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'right', color: '#22c55e', fontWeight: 700 }}>
                        {rc.fallback_commission_per_kg ? formatCurrencyShort(rc.fallback_commission_per_kg) : '—'}
                      </td>
                      <td style={{ padding: '8px 10px', textAlign: 'center' }}>
                        {rc.id && (
                          <button onClick={() => openEditCardForm(rc)} style={{ background: '#1e2433', color: '#cbd5e1', border: '1px solid #2d3748', borderRadius: 5, padding: '3px 8px', fontSize: 11, cursor: 'pointer' }}>
                            Edit
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </div>
        </div>
      )}
    </div>
  )
}
