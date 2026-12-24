'use client'

import { useEffect, useState } from 'react'
import { Loader2, Save, Store } from 'lucide-react'

type Toko = { id: string; name: string; slug: string; address: string | null; whatsapp: string | null }
type Notice = { id: string; type: 'ok' | 'error'; text: string }

export default function PengaturanTokoPage() {
  const [tokos, setTokos] = useState<Toko[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [savingId, setSavingId] = useState('')
  const [notice, setNotice] = useState<Notice | null>(null)

  useEffect(() => {
    fetch('/api/admin/toko', { cache: 'no-store' })
      .then(async (r) => {
        const json = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(json.error || 'Gagal memuat data toko')
        setTokos(json.data)
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  // Pesan hilang sendiri setelah 4 detik
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  const edit = (id: string, field: 'name' | 'address' | 'whatsapp', value: string) =>
    setTokos((prev) => prev.map((t) => (t.id === id ? { ...t, [field]: value } : t)))

  const save = async (t: Toko) => {
    setSavingId(t.id)
    setNotice(null)
    try {
      const res = await fetch('/api/admin/toko', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: t.id, name: t.name, address: t.address ?? '', whatsapp: t.whatsapp ?? '' })
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Gagal menyimpan')
      // Pakai data dari server (nomor WA sudah dirapikan jadi awalan 62)
      setTokos((prev) => prev.map((x) => (x.id === t.id ? json.data : x)))
      setNotice({ id: t.id, type: 'ok', text: `${json.data.name} tersimpan` })
    } catch (e: any) {
      setNotice({ id: t.id, type: 'error', text: e?.message || 'Gagal menyimpan' })
    } finally {
      setSavingId('')
    }
  }

  const input =
    'w-full px-4 py-3 border border-zinc-300 rounded-md text-sm outline-none focus:border-zinc-900 transition-colors bg-white'

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center gap-3 text-sm text-zinc-500">
        <Loader2 className="animate-spin" size={18} /> Memuat data toko...
      </div>
    )
  }

  return (
    <div className="min-h-screen bg-white text-zinc-900 font-sans px-4 lg:px-10 py-8 pb-32">
      <div className="max-w-3xl space-y-6">
        <div>
          <h1 className="text-xl lg:text-2xl font-semibold tracking-tight">Pengaturan toko</h1>
          <p className="text-sm text-zinc-500 mt-1">
            Alamat dan nomor WhatsApp dipakai di struk, dan nanti di website pembeli.
          </p>
        </div>

        {error && <p className="text-sm text-red-600 border border-red-200 bg-red-50 rounded-md p-3">{error}</p>}

        {tokos.map((t) => (
          <div key={t.id} className="border border-zinc-200 rounded-md p-5 space-y-4">
            <div className="flex items-center gap-2 text-sm font-medium text-zinc-500">
              <Store size={16} /> {t.slug}
            </div>

            <div className="space-y-1.5">
              <label className="text-sm text-zinc-700">Nama toko</label>
              <input className={input} value={t.name} maxLength={50} onChange={(e) => edit(t.id, 'name', e.target.value)} />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm text-zinc-700">Alamat</label>
              <textarea
                className={`${input} min-h-24`}
                value={t.address ?? ''}
                maxLength={300}
                placeholder="Contoh: Jl. Raya Banyuputih No. 1, Kalinyamatan, Jepara"
                onChange={(e) => edit(t.id, 'address', e.target.value)}
              />
            </div>

            <div className="space-y-1.5">
              <label className="text-sm text-zinc-700">Nomor WhatsApp</label>
              <input
                className={input}
                inputMode="tel"
                value={t.whatsapp ?? ''}
                placeholder="Contoh: 081234567890"
                onChange={(e) => edit(t.id, 'whatsapp', e.target.value)}
              />
              <p className="text-xs text-zinc-400">Boleh diawali 0, otomatis diubah jadi 62.</p>
            </div>

            <div className="flex items-center gap-3">
              <button
                onClick={() => save(t)}
                disabled={savingId === t.id}
                className="inline-flex items-center gap-2 bg-zinc-900 text-white px-5 py-2.5 rounded-md text-sm hover:bg-zinc-800 disabled:bg-zinc-400 transition-colors"
              >
                {savingId === t.id ? <Loader2 className="animate-spin" size={15} /> : <Save size={15} />} Simpan
              </button>
              {notice?.id === t.id && (
                <span className={`text-sm ${notice.type === 'ok' ? 'text-emerald-600' : 'text-red-600'}`}>{notice.text}</span>
              )}
            </div>
          </div>
        ))}
      </div>
    </div>
  )
}