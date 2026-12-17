'use client'

import { useState, useRef, useEffect } from 'react'
import { useRouter } from 'next/navigation'
import { useConfirm } from './ConfirmDialog'

type Ekspedisi = {
  id: string; nama: string; kode: string
  warna?: string; telepon?: string; portal_url?: string; keterangan?: string; aktif: boolean
}

const PRESET_WARNA = [
  '#f97316', '#ef4444', '#22c55e', '#3b82f6', '#a855f7',
  '#ec4899', '#14b8a6', '#f59e0b', '#64748b', '#06b6d4',
]

const DEFAULT_EKSPEDISI = [
  { nama: 'Lion Parcel', kode: 'LION', warna: '#f97316' },
  { nama: 'JNE Express', kode: 'JNE', warna: '#ef4444' },
  { nama: 'J&T Express', kode: 'JNT', warna: '#22c55e' },
  { nama: 'Wahana Express', kode: 'WAHANA', warna: '#3b82f6' },
  { nama: 'Choir Express', kode: 'CHOIR', warna: '#a855f7' },
]

const LOGS_PER_PAGE = 5
const EKS_PER_PAGE = 4
const JNE_KODE = 'JNE'
const CHOIR_KODE = 'CHOIR'
const DEFAULT_PROTECTED_KODES = new Set(['LION', 'JNE', 'CHOIR'])

/**
 * Komponen paginasi sederhana.
 * Dideklarasikan di luar `UploadClient` supaya tidak dibuat ulang setiap
 * render (komponen yang dibuat saat render akan reset state-nya tiap kali).
 */
function Pagination({ page, total, onChange }: { page: number; total: number; onChange: (p: number) => void }) {
  if (total <= 1) return null
  return (
    <div style={{ display: 'flex', gap: 6, justifyContent: 'center', marginTop: 12 }}>
      <button onClick={() => onChange(page - 1)} disabled={page <= 1} style={{
        background: '#1e2433', border: 'none', borderRadius: 5, padding: '4px 10px',
        color: page <= 1 ? '#2d3748' : '#94a3b8', cursor: page <= 1 ? 'not-allowed' : 'pointer', fontSize: 12,
      }}>←</button>
      {Array.from({ length: total }, (_, i) => i + 1).map(p => (
        <button key={p} onClick={() => onChange(p)} style={{
          background: p === page ? 'linear-gradient(135deg,#f97316,#ef4444)' : '#1e2433',
          border: 'none', borderRadius: 5, padding: '4px 10px',
          color: p === page ? '#fff' : '#94a3b8', cursor: 'pointer', fontSize: 12,
          fontWeight: p === page ? 700 : 400,
        }}>{p}</button>
      ))}
      <button onClick={() => onChange(page + 1)} disabled={page >= total} style={{
        background: '#1e2433', border: 'none', borderRadius: 5, padding: '4px 10px',
        color: page >= total ? '#2d3748' : '#94a3b8', cursor: page >= total ? 'not-allowed' : 'pointer', fontSize: 12,
      }}>→</button>
    </div>
  )
}

export default function UploadClient({ logs }: { logs: any[] }) {
  const [ekspedisiList, setEkspedisiList] = useState<Ekspedisi[]>([])
  const [loadingEkspedisi, setLoadingEkspedisi] = useState(true)

  const [file, setFile] = useState<File | null>(null)
  const [kurirId, setKurirId] = useState('')
  const [periode, setPeriode] = useState('')
  const [loading, setLoading] = useState(false)
  const [result, setResult] = useState<any>(null)
  const [error, setError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)

  const [logPage, setLogPage] = useState(1)
  const [eksPage, setEksPage] = useState(1)

  const [showForm, setShowForm] = useState(false)
  const [editTarget, setEditTarget] = useState<Ekspedisi | null>(null)
  const [form, setForm] = useState({
    nama: '', kode: '', warna: '#f97316', telepon: '', portal_url: '', keterangan: '',
  })
  const [saving, setSaving] = useState(false)
  const [formError, setFormError] = useState('')

  const router = useRouter()
  const { confirm: confirmDialog, ConfirmNode } = useConfirm()

  // ✅ Computed JNE & Choir Express detection
  const selectedEkspedisi = ekspedisiList.find(e => e.id === kurirId)
  const isJNE = selectedEkspedisi?.kode === JNE_KODE
  const isChoir = selectedEkspedisi?.kode === CHOIR_KODE
  const acceptFile = isJNE ? '.pdf' : '.xlsx,.xls'
  const fileLabel = isJNE ? 'File PDF' : isChoir ? 'File Excel Choir (Shipments_*.xlsx)' : 'File XLSX'
  const apiEndpoint = isJNE ? '/api/upload-jne' : isChoir ? '/api/upload-choir' : '/api/upload'
  const activeAccent = isJNE ? '#ef4444' : isChoir ? '#a855f7' : '#f97316'

  async function fetchEkspedisi() {
    setLoadingEkspedisi(true)
    try {
      const res = await fetch('/api/ekspedisi', { cache: 'no-store' })
      const data = await res.json()
      setEkspedisiList(Array.isArray(data) ? data : [])
    } catch {
      setEkspedisiList([])
    } finally {
      setLoadingEkspedisi(false)
    }
  }

  // Load daftar ekspedisi saat mount.
  // setState dipanggil di dalam callback promise (bukan langsung di body
  // effect) agar tidak memicu cascading render. `cancelled` mencegah
  // setState dijalankan setelah component di-unmount.
  useEffect(() => {
    let cancelled = false
    fetch('/api/ekspedisi', { cache: 'no-store' })
      .then((res) => res.json())
      .then((data) => {
        if (cancelled) return
        setEkspedisiList(Array.isArray(data) ? data : [])
      })
      .catch(() => {
        if (cancelled) return
        setEkspedisiList([])
      })
      .finally(() => {
        if (cancelled) return
        setLoadingEkspedisi(false)
      })
    return () => {
      cancelled = true
    }
  }, [])

  // Reset file saat ekspedisi berubah (agar tidak salah format).
  // Dilakukan langsung di event handler, bukan di effect, agar tidak
  // memicu cascading render.
  function handleKurirChange(id: string) {
    setFile(null)
    setResult(null)
    setError('')
    if (fileRef.current) fileRef.current.value = ''
    setKurirId(id)
  }

  function openAdd() {
    setEditTarget(null)
    setForm({ nama: '', kode: '', warna: '#f97316', telepon: '', portal_url: '', keterangan: '' })
    setFormError('')
    setShowForm(true)
  }

  function openEdit(e: Ekspedisi) {
    setEditTarget(e)
    setForm({
      nama: e.nama, kode: e.kode, warna: e.warna || '#64748b',
      telepon: e.telepon || '', portal_url: e.portal_url || '', keterangan: e.keterangan || '',
    })
    setFormError('')
    setShowForm(true)
  }

  function fillPreset(p: typeof DEFAULT_EKSPEDISI[0]) {
    setForm(f => ({ ...f, nama: p.nama, kode: p.kode, warna: p.warna }))
  }

  async function saveEkspedisi() {
    if (!form.nama || !form.kode) { setFormError('Nama dan kode wajib diisi'); return }
    setSaving(true); setFormError('')
    const url = editTarget ? `/api/ekspedisi/${editTarget.id}` : '/api/ekspedisi'
    const method = editTarget ? 'PUT' : 'POST'
    const res = await fetch(url, {
      method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(form),
    })
    const data = await res.json()
    if (!res.ok) { setFormError(data.error || 'Gagal menyimpan'); setSaving(false); return }
    await fetchEkspedisi()
    setShowForm(false)
    setSaving(false)
  }

  async function deleteEkspedisi(id: string, nama: string) {
    const ok = await confirmDialog({
      title: `Nonaktifkan ekspedisi "${nama}"?`,
      description: 'Ekspedisi akan dinonaktifkan (soft-delete) dan tidak muncul di pilihan upload.',
      confirmLabel: 'Nonaktifkan',
      variant: 'warning',
    })
    if (!ok) return
    await fetch(`/api/ekspedisi/${id}`, { method: 'DELETE' })
    await fetchEkspedisi()
    if (kurirId === id) setKurirId('')
  }

  async function handleUpload(e: React.FormEvent) {
    e.preventDefault()
    if (!file || !kurirId) { setError('Lengkapi semua field'); return }

    // ✅ Validasi format file sesuai ekspedisi
    if (isJNE && !file.name.toLowerCase().endsWith('.pdf')) {
      setError('JNE hanya menerima file PDF (.pdf)'); return
    }
    if (isChoir && !file.name.match(/\.(xlsx|xls|csv)$/i)) {
      setError('Choir Express menerima file .xlsx, .xls, atau .csv'); return
    }
    if (!isJNE && !isChoir && !file.name.match(/\.(xlsx|xls)$/i)) {
      setError('Format file harus .xlsx atau .xls'); return
    }

    // ✅ Validasi client-side: periode wajib untuk XLSX standar (JNE & Choir auto-detect)
    if (!isJNE && !isChoir) {
      if (!periode || !/^\d{4}-\d{2}$/.test(periode)) {
        setError('Pilih periode bulan (YYYY-MM) sebelum upload XLSX')
        return
      }
    }

    setLoading(true); setError(''); setResult(null)
    const fd = new FormData()
    fd.append('file', file)
    fd.append('kurir_id', kurirId)
    fd.append('periode', periode)

    try {
      const res = await fetch(apiEndpoint, { method: 'POST', body: fd })
      const data = await res.json()
      if (!res.ok) { setError(data.error || 'Upload gagal'); return }
      setResult(data); setFile(null)
      if (fileRef.current) fileRef.current.value = ''
      setLogPage(1)
      router.refresh()
    } catch (err) { setError(String(err)) }
    finally { setLoading(false) }
  }

  const inp: React.CSSProperties = {
    width: '100%', background: '#0d111c', border: '1px solid #1e2433',
    borderRadius: 8, padding: '9px 12px', color: '#f1f5f9', fontSize: 13,
    boxSizing: 'border-box', outline: 'none',
  }
  const lbl: React.CSSProperties = { fontSize: 12, color: '#94a3b8', display: 'block', marginBottom: 5 }

  const totalLogPages = Math.ceil(logs.length / LOGS_PER_PAGE)
  const pagedLogs = logs.slice((logPage - 1) * LOGS_PER_PAGE, logPage * LOGS_PER_PAGE)
  const totalEksPages = Math.ceil(ekspedisiList.length / EKS_PER_PAGE)
  const pagedEks = ekspedisiList.slice((eksPage - 1) * EKS_PER_PAGE, eksPage * EKS_PER_PAGE)

  return (
    <div style={{ padding: 28 }}>
      <div style={{ marginBottom: 24 }}>
        <h1 style={{ fontSize: 22, fontWeight: 800 }}>Import Laporan</h1>
        <p style={{ fontSize: 13, color: '#64748b', marginTop: 3 }}>
          Upload file laporan bulanan dari masing-masing ekspedisi
        </p>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '400px 1fr', gap: 24, alignItems: 'start' }}>

        {/* ── Kolom kiri: Upload ── */}
        <div className="card" style={{ padding: 24 }}>
          {/* ✅ Header dinamis sesuai ekspedisi */}
          <div style={{ fontSize: 14, fontWeight: 700, color: '#94a3b8', marginBottom: 20 }}>
            {isJNE
              ? '📋 Upload Packing List JNE (PDF)'
              : isChoir
                ? '✈️ Upload Laporan Choir Express (XLSX)'
                : '📤 Upload File XLSX'}
          </div>

          {/* ✅ Info mode JNE / Choir */}
          {isJNE && (
            <div style={{
              background: '#ef444415', border: '1px solid #ef444430', borderRadius: 8,
              padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#ef4444',
            }}>
              📋 Mode JNE — Upload file <b>Rekapitulasi Packing List Agen</b> dalam format PDF
            </div>
          )}
          {isChoir && (
            <div style={{
              background: '#a855f715', border: '1px solid #a855f730', borderRadius: 8,
              padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#c084fc',
            }}>
              ✈️ Mode Choir Express — Upload file <b>Shipments_CA46159_YYYY-MM-DD_*.xlsx</b> (sheet <code>Shipments</code>). Sistem otomatis mendeteksi periode, menghitung estimasi Publish Rate &amp; Komisi via <i>Rate Card</i>, serta menerima bulan 0 transaksi.
            </div>
          )}

          {/* ✅ Info mode Choir Express */}
          {isChoir && (
            <div style={{
              background: '#a855f715', border: '1px solid #a855f730', borderRadius: 8,
              padding: '10px 14px', marginBottom: 16, fontSize: 12, color: '#c084fc',
            }}>
              🚚 Mode Choir Express — Upload laporan bulanan dalam format <b>.xlsx</b>, <b>.xls</b>, atau <b>.csv</b>.
            </div>
          )}

          <form onSubmit={handleUpload} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div>
              <label style={lbl}>Ekspedisi *</label>
              <select className="input-base" value={kurirId} onChange={e => handleKurirChange(e.target.value)} required>
                <option value="">-- Pilih Ekspedisi --</option>
                {ekspedisiList.filter(k => k.aktif !== false).map(k => (
                  <option key={k.id} value={k.id}>{k.nama} ({k.kode})</option>
                ))}
              </select>
              {selectedEkspedisi && (
                <div style={{ marginTop: 8, display: 'flex', alignItems: 'center', gap: 8 }}>
                  <span style={{
                    background: `${selectedEkspedisi.warna}25`, color: selectedEkspedisi.warna,
                    border: `1px solid ${selectedEkspedisi.warna}40`,
                    padding: '3px 10px', borderRadius: 6, fontSize: 12, fontWeight: 700,
                  }}>{selectedEkspedisi.kode}</span>
                  {selectedEkspedisi.portal_url && (
                    <a href={selectedEkspedisi.portal_url} target="_blank" rel="noopener noreferrer"
                      style={{ fontSize: 11, color: '#3b82f6', textDecoration: 'none' }}>
                      🔗 Buka Portal
                    </a>
                  )}
                </div>
              )}
            </div>

            <div>
              <label style={lbl}>Periode (Bulan)</label>
              <input
                type="month"
                className="input-base"
                value={periode}
                onChange={e => setPeriode(e.target.value)}
                style={{ colorScheme: 'dark' }}
              />
              {(isJNE || isChoir) && (
                <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>
                  {isJNE
                    ? 'Opsional — periode akan dideteksi otomatis dari PDF'
                    : 'Opsional — periode otomatis dideteksi dari nama file Shipments_*.xlsx'}
                </div>
              )}
            </div>

            {/* ✅ File drop zone dinamis */}
            <div>
              <label style={lbl}>{fileLabel} *</label>
              <div onClick={() => fileRef.current?.click()} style={{
                border: `2px dashed ${file ? activeAccent : '#1e2433'}`,
                borderRadius: 10, padding: '20px 16px', textAlign: 'center', cursor: 'pointer',
                background: file ? `${activeAccent}08` : 'transparent',
                transition: 'all 0.2s',
              }}>
                {file ? (
                  <div>
                    <div style={{ fontSize: 20, marginBottom: 6 }}>{isJNE ? '📋' : isChoir ? '✈️' : '📄'}</div>
                    <div style={{ fontSize: 13, fontWeight: 600, color: activeAccent }}>{file.name}</div>
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 2 }}>{(file.size / 1024).toFixed(1)} KB</div>
                  </div>
                ) : (
                  <div>
                    <div style={{ fontSize: 24, marginBottom: 8 }}>{isJNE ? '📋' : isChoir ? '✈️' : '📂'}</div>
                    <div style={{ fontSize: 13, color: '#64748b' }}>Klik untuk pilih file</div>
                    <div style={{ fontSize: 11, color: '#475569', marginTop: 4 }}>
                      {isJNE
                        ? 'Format: .pdf (Rekapitulasi Packing List Agen)'
                        : isChoir
                          ? 'Format: .xlsx (Sheet "Shipments", 18 kolom Choir Express)'
                          : 'Format: .xlsx, .xls'}
                    </div>
                  </div>
                )}
              </div>
              <input
                ref={fileRef}
                type="file"
                accept={acceptFile}
                style={{ display: 'none' }}
                onChange={e => {
                  const f = e.target.files?.[0] || null
                  setFile(f)
                  if (f && isChoir) {
                    const m = f.name.match(/Shipments_[A-Za-z0-9-]+_(\d{4}-\d{2})-\d{2}/i) || f.name.match(/(\d{4}-\d{2})/)
                    if (m) setPeriode(m[1])
                  }
                }}
              />
            </div>

            {error && (
              <div style={{ background: '#ef444420', border: '1px solid #ef444440', borderRadius: 8, padding: '10px 14px', fontSize: 13, color: '#ef4444' }}>
                ⚠️ {error}
              </div>
            )}

            {/* ✅ Result box dinamis */}
            {result && (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
                <div style={{ background: '#22c55e20', border: '1px solid #22c55e40', borderRadius: 8, padding: '12px 14px', fontSize: 13 }}>
                  <div style={{ color: '#22c55e', fontWeight: 700, marginBottom: 4 }}>✅ Import Berhasil!</div>
                  <div style={{ color: '#94a3b8' }}>
                    {isJNE ? 'Packing List' : isChoir ? 'Pengiriman AWB' : 'Total'}: <b>{result.totalRows}</b> · Sukses: <b style={{ color: '#22c55e' }}>{result.successRows}</b>
                    {result.errorRows > 0 && <> · Error: <b style={{ color: '#f59e0b' }}>{result.errorRows}</b></>}
                  </div>
                  {isChoir && result.isEmptyMonth && (
                    <div style={{ fontSize: 11, color: '#c084fc', marginTop: 4 }}>
                      📭 Bulan tanpa pengiriman (0 transaksi) dicatat valid agar tren bulanan tetap utuh.
                    </div>
                  )}
                  {/* ✅ Periode terdeteksi otomatis dari PDF JNE / XLSX Choir */}
                  {(isJNE || isChoir) && (result.periodeUsed || result.periodeHint) && (
                    <div style={{ fontSize: 11, color: '#64748b', marginTop: 4 }}>
                      📅 Periode: <b style={{ color: activeAccent }}>{result.periodeUsed || result.periodeHint}</b>
                    </div>
                  )}
                  {isChoir && result.confidenceSummary && result.successRows > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8, fontSize: 11 }}>
                      <span style={{ background: '#22c55e20', color: '#22c55e', padding: '2px 7px', borderRadius: 4 }}>Exact: {result.confidenceSummary.EXACT}</span>
                      <span style={{ background: '#3b82f620', color: '#60a5fa', padding: '2px 7px', borderRadius: 4 }}>Volumetric: {result.confidenceSummary.VOLUMETRIC_INFERRED}</span>
                      <span style={{ background: '#f59e0b20', color: '#fbbf24', padding: '2px 7px', borderRadius: 4 }}>Fallback: {result.confidenceSummary.ESTIMATED_FALLBACK}</span>
                      {result.confidenceSummary.UNMATCHED > 0 && (
                        <span style={{ background: '#ef444420', color: '#f87171', padding: '2px 7px', borderRadius: 4 }}>Unmatched: {result.confidenceSummary.UNMATCHED}</span>
                      )}
                    </div>
                  )}
                </div>

                {/* Warnings (e.g. row overlap, format anomaly, fallback/unmatched Choir) */}
                {(isJNE || isChoir) && result.warnings && result.warnings.length > 0 && (
                  <div style={{ background: '#3b82f615', border: '1px solid #3b82f640', borderRadius: 8, padding: '10px 12px', fontSize: 12 }}>
                    <div style={{ color: '#3b82f6', fontWeight: 700, marginBottom: 4 }}>⚠️ Catatan Import</div>
                    <ul style={{ margin: 0, paddingLeft: 18, color: '#94a3b8' }}>
                      {result.warnings.map((w: string, i: number) => <li key={i}>{w}</li>)}
                    </ul>
                  </div>
                )}

                {result.duplikatCount > 0 && (
                  <div style={{ background: '#f59e0b15', border: '1px solid #f59e0b40', borderRadius: 8, padding: '12px 14px', fontSize: 13 }}>
                    <div style={{ color: '#f59e0b', fontWeight: 700, marginBottom: 8 }}>
                      ⚠️ {result.duplikatCount} {isJNE ? 'PL' : isChoir ? 'AWB' : 'STT'} duplikat ditemukan — data diperbarui
                    </div>
                    <div style={{ fontSize: 11, color: '#64748b', marginBottom: 8 }}>
                      {isJNE
                        ? 'Nomor Packing List berikut sudah ada dan telah diperbarui:'
                        : isChoir
                          ? 'Airwaybill berikut sudah ada dan diperbarui (manual override tetap dipertahankan):'
                          : 'STT berikut sudah ada di database dan telah diperbarui:'}
                    </div>
                    <div style={{ maxHeight: 120, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 4 }}>
                      {result.duplikat.slice(0, 20).map((d: any) => (
                        <div key={d.stt || d.pl} style={{
                          display: 'flex', justifyContent: 'space-between',
                          background: '#0d111c', borderRadius: 6, padding: '5px 10px',
                        }}>
                          <span style={{ fontFamily: 'monospace', fontSize: 11, color: '#94a3b8' }}>{d.stt || d.pl}</span>
                          <span style={{ fontSize: 11, color: '#f59e0b' }}>periode {d.periode}</span>
                        </div>
                      ))}
                      {result.duplikat.length > 20 && (
                        <div style={{ fontSize: 11, color: '#475569', textAlign: 'center', paddingTop: 4 }}>
                          ...dan {result.duplikat.length - 20} lainnya
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </div>
            )}

            <button type="submit" className="btn-primary" disabled={loading || !file || !kurirId}>
              {loading ? '⏳ Mengimport...' : isJNE ? '📋 Import Packing List' : isChoir ? '✈️ Import Choir Express' : '📤 Import Sekarang'}
            </button>
          </form>
        </div>

        {/* ── Kolom kanan: Riwayat + Kelola Ekspedisi ── */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>

          {/* Riwayat Import */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#94a3b8' }}>🕐 Riwayat Import</div>
              {logs.length > 0 && (
                <span style={{ fontSize: 11, color: '#475569' }}>{logs.length} total · hal {logPage}/{totalLogPages}</span>
              )}
            </div>
            {logs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '32px 0', color: '#475569' }}>
                <div style={{ fontSize: 28, marginBottom: 8 }}>📂</div>
                Belum ada riwayat import
              </div>
            ) : (
              <>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                  {pagedLogs.map((log: any) => {
                    const warna = ekspedisiList.find(e => e.kode === log.kurir?.kode)?.warna || '#64748b'
                    const logIsJNE = log.kurir?.kode === JNE_KODE
                    return (
                      <div key={log.id} style={{ background: '#0d111c', borderRadius: 10, padding: '12px 14px', border: '1px solid #1e2433' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 6 }}>
                          <div>
                            <div style={{ display: 'flex', alignItems: 'center', gap: 8, marginBottom: 3 }}>
                              <span style={{
                                background: `${warna}25`, color: warna, border: `1px solid ${warna}40`,
                                padding: '2px 8px', borderRadius: 4, fontSize: 11, fontWeight: 700,
                              }}>{log.kurir?.kode || '—'}</span>
                              {/* ✅ Badge tipe file */}
                              <span style={{
                                background: logIsJNE ? '#ef444420' : '#1e2433',
                                color: logIsJNE ? '#ef4444' : '#475569',
                                padding: '1px 6px', borderRadius: 4, fontSize: 10,
                              }}>{logIsJNE ? 'PDF' : 'XLSX'}</span>
                              <span style={{ fontSize: 13, fontWeight: 600 }}>{log.filename}</span>
                            </div>
                            <div style={{ fontSize: 11, color: '#64748b' }}>
                              {log.kurir?.nama} · {log.periode || '—'} · {new Date(log.created_at).toLocaleString('id-ID')}
                            </div>
                          </div>
                          <div style={{ textAlign: 'right', flexShrink: 0 }}>
                            <div style={{ fontSize: 13, color: '#22c55e', fontWeight: 700 }}>{log.success_rows} ✓</div>
                            {log.error_rows > 0 && <div style={{ fontSize: 11, color: '#ef4444' }}>{log.error_rows} ✗</div>}
                          </div>
                        </div>
                        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
                          <div style={{ flex: 1, background: '#1e2433', borderRadius: 4, height: 3, overflow: 'hidden' }}>
                            <div style={{ width: `${(log.success_rows / Math.max(log.total_rows, 1)) * 100}%`, height: '100%', background: '#22c55e' }} />
                          </div>
                          <span style={{ fontSize: 10, color: '#475569', whiteSpace: 'nowrap' }}>
                            {((log.success_rows / Math.max(log.total_rows, 1)) * 100).toFixed(0)}%
                          </span>
                        </div>
                      </div>
                    )
                  })}
                </div>
                <Pagination page={logPage} total={totalLogPages} onChange={setLogPage} />
              </>
            )}
          </div>

          {/* Kelola Ekspedisi */}
          <div className="card" style={{ padding: 20 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 16 }}>
              <div style={{ fontSize: 14, fontWeight: 700, color: '#94a3b8' }}>🚚 Kelola Ekspedisi</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
                {ekspedisiList.length > 0 && (
                  <span style={{ fontSize: 11, color: '#475569' }}>{ekspedisiList.length} ekspedisi</span>
                )}
                <button onClick={openAdd} style={{
                  background: '#f97316', border: 'none', borderRadius: 6, padding: '6px 14px',
                  color: '#fff', fontSize: 12, fontWeight: 600, cursor: 'pointer',
                }}>+ Tambah</button>
              </div>
            </div>

            {loadingEkspedisi ? (
              <div style={{ textAlign: 'center', padding: '16px 0', color: '#475569', fontSize: 13 }}>Memuat...</div>
            ) : ekspedisiList.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '16px 0', color: '#475569', fontSize: 13 }}>Belum ada ekspedisi.</div>
            ) : (
              <>
                <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                  {pagedEks.map(k => (
                    <div key={k.id} style={{
                      background: '#0d111c', borderRadius: 8, padding: '10px 14px',
                      border: `1px solid ${k.id === kurirId ? (k.warna || '#64748b') + '60' : '#1e2433'}`,
                      display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: 8, minWidth: 0 }}>
                        <span style={{
                          background: `${k.warna || '#64748b'}25`, color: k.warna || '#64748b',
                          border: `1px solid ${k.warna || '#64748b'}50`,
                          padding: '2px 8px', borderRadius: 5, fontSize: 11, fontWeight: 700, flexShrink: 0,
                        }}>{k.kode}</span>
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontSize: 12, fontWeight: 600, color: '#f1f5f9', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{k.nama}</div>
                          {/* ✅ Badge format file per ekspedisi */}
                          <div style={{ fontSize: 10, color: k.kode === JNE_KODE ? '#ef4444' : k.kode === CHOIR_KODE ? '#a855f7' : '#475569', marginTop: 1 }}>
                            {k.kode === JNE_KODE ? '📋 PDF' : k.kode === CHOIR_KODE ? '✈️ XLSX' : '📊 XLSX'}
                          </div>
                        </div>
                      </div>
                      <div style={{ display: 'flex', gap: 4, flexShrink: 0, marginLeft: 6 }}>
                        <button onClick={() => openEdit(k)} style={{
                          background: '#1e2433', border: 'none', borderRadius: 5,
                          padding: '4px 7px', color: '#94a3b8', fontSize: 11, cursor: 'pointer',
                        }}>✏️</button>
                        {!DEFAULT_PROTECTED_KODES.has(k.kode) && (
                          <button onClick={() => deleteEkspedisi(k.id, k.nama)} style={{
                            background: '#ef444415', border: 'none', borderRadius: 5,
                            padding: '4px 7px', color: '#ef4444', fontSize: 11, cursor: 'pointer',
                          }}>🗑️</button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
                <Pagination page={eksPage} total={totalEksPages} onChange={setEksPage} />
              </>
            )}
          </div>
        </div>
      </div>

      {/* ── Modal Tambah/Edit Ekspedisi ── */}
      {showForm && (
        <>
          <div onClick={() => setShowForm(false)} style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.65)',
            zIndex: 50, backdropFilter: 'blur(3px)',
          }} />
          <div style={{
            position: 'fixed', top: '50%', left: '50%',
            transform: 'translate(-50%, -50%)',
            zIndex: 51, width: 500, maxWidth: '92vw', maxHeight: '90vh', overflowY: 'auto',
            background: '#111827', borderRadius: 14,
            border: '1px solid #1e2433', padding: 28,
            boxShadow: '0 30px 80px rgba(0,0,0,0.7)',
          }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 22 }}>
              <div style={{ fontSize: 16, fontWeight: 700, color: '#f1f5f9' }}>
                {editTarget ? '✏️ Edit Ekspedisi' : '➕ Ekspedisi Baru'}
              </div>
              <button onClick={() => setShowForm(false)} style={{
                background: '#1e2433', border: 'none', borderRadius: 7,
                width: 30, height: 30, color: '#64748b', fontSize: 16,
                cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center',
              }}>✕</button>
            </div>

            {!editTarget && (
              <div style={{ marginBottom: 18 }}>
                <div style={{ fontSize: 11, color: '#475569', marginBottom: 8 }}>Pilih preset atau isi manual:</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                  {DEFAULT_EKSPEDISI.map(p => (
                    <button key={p.kode} onClick={() => fillPreset(p)} style={{
                      background: `${p.warna}20`, border: `1px solid ${p.warna}50`,
                      color: p.warna, borderRadius: 6, padding: '5px 12px',
                      fontSize: 12, fontWeight: 700, cursor: 'pointer',
                    }}>{p.kode}</button>
                  ))}
                </div>
              </div>
            )}

            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 110px', gap: 12 }}>
                <div>
                  <label style={lbl}>Nama Ekspedisi *</label>
                  <input style={inp} value={form.nama} onChange={e => setForm(f => ({ ...f, nama: e.target.value }))} placeholder="cth: Lion Parcel" />
                </div>
                <div>
                  <label style={lbl}>Kode *</label>
                  <input style={{ ...inp, textTransform: 'uppercase' }} value={form.kode}
                    onChange={e => setForm(f => ({ ...f, kode: e.target.value.toUpperCase() }))} placeholder="LION" maxLength={8} />
                </div>
              </div>

              <div>
                <label style={lbl}>Warna Badge</label>
                <div style={{ display: 'flex', gap: 8, alignItems: 'center', flexWrap: 'wrap' }}>
                  {PRESET_WARNA.map(c => (
                    <button key={c} onClick={() => setForm(f => ({ ...f, warna: c }))} style={{
                      width: 26, height: 26, borderRadius: '50%', background: c, border: 'none',
                      cursor: 'pointer', flexShrink: 0,
                      outline: form.warna === c ? '2px solid #fff' : '2px solid transparent',
                      outlineOffset: 2,
                    }} />
                  ))}
                  <input type="color" value={form.warna} onChange={e => setForm(f => ({ ...f, warna: e.target.value }))}
                    style={{ width: 26, height: 26, borderRadius: '50%', border: '2px solid #1e2433', cursor: 'pointer', padding: 0, background: 'none' }} />
                </div>
                <div style={{ marginTop: 10 }}>
                  <span style={{
                    background: `${form.warna}25`, color: form.warna, border: `1px solid ${form.warna}60`,
                    padding: '4px 14px', borderRadius: 6, fontSize: 13, fontWeight: 700,
                  }}>{form.kode || 'KODE'}</span>
                  <span style={{ fontSize: 11, color: '#475569', marginLeft: 10 }}>{form.warna}</span>
                </div>
              </div>

              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 12 }}>
                <div>
                  <label style={lbl}>Telepon / CS</label>
                  <input style={inp} value={form.telepon} onChange={e => setForm(f => ({ ...f, telepon: e.target.value }))} placeholder="08xx..." />
                </div>
                <div>
                  <label style={lbl}>URL Portal Laporan</label>
                  <input style={inp} value={form.portal_url} onChange={e => setForm(f => ({ ...f, portal_url: e.target.value }))} placeholder="https://..." />
                </div>
              </div>

              <div>
                <label style={lbl}>Keterangan</label>
                <input style={inp} value={form.keterangan} onChange={e => setForm(f => ({ ...f, keterangan: e.target.value }))} placeholder="Catatan tambahan..." />
              </div>

              {formError && (
                <div style={{ fontSize: 12, color: '#ef4444', background: '#ef444415', padding: '8px 12px', borderRadius: 6 }}>
                  ⚠️ {formError}
                </div>
              )}

              <div style={{ display: 'flex', gap: 10, justifyContent: 'flex-end', marginTop: 4 }}>
                <button onClick={() => setShowForm(false)} style={{
                  background: 'transparent', border: '1px solid #1e2433', borderRadius: 7,
                  padding: '9px 20px', color: '#64748b', fontSize: 13, cursor: 'pointer',
                }}>Batal</button>
                <button onClick={saveEkspedisi} disabled={saving} style={{
                  background: '#f97316', border: 'none', borderRadius: 7,
                  padding: '9px 20px', color: '#fff', fontSize: 13, fontWeight: 600,
                  cursor: saving ? 'not-allowed' : 'pointer', opacity: saving ? 0.7 : 1,
                }}>{saving ? 'Menyimpan...' : 'Simpan'}</button>
              </div>
            </div>
          </div>
        </>
      )}
      {ConfirmNode}
    </div>
  )
}
