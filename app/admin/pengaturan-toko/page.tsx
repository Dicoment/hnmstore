'use client'

import { useEffect, useState } from 'react'
import { Loader2, Save, MapPin, ExternalLink, CheckCircle2, AlertCircle } from 'lucide-react'

interface Toko {
  id: string
  name: string
  slug: string
  address: string | null
  whatsapp: string | null
  maps_url: string | null
}

// Link untuk tes buka peta (link Google Maps atau koordinat)
function mapsHref(value: string, address: string) {
  const v = value.trim()
  if (/^https?:\/\//i.test(v)) return v
  if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(v)) {
    return `https://www.google.com/maps?q=${encodeURIComponent(v.replace(/\s+/g, ''))}`
  }
  if (address.trim()) {
    return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`
  }
  return ''
}

function TokoCard({ toko, onSaved }: { toko: Toko; onSaved: (t: Toko) => void }) {
  const [name, setName] = useState(toko.name)
  const [address, setAddress] = useState(toko.address ?? '')
  const [whatsapp, setWhatsapp] = useState(toko.whatsapp ?? '')
  const [maps, setMaps] = useState(toko.maps_url ?? '')
  const [saving, setSaving] = useState(false)
  const [msg, setMsg] = useState<{ ok: boolean; text: string } | null>(null)

  const lengkap = !!(address.trim() && whatsapp.trim() && maps.trim())
  const href = maps.trim() ? mapsHref(maps, address) : ''

  const simpan = async () => {
    setSaving(true)
    setMsg(null)
    try {
      const res = await fetch('/api/admin/toko', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: toko.id, name, address, whatsapp, maps_url: maps }),
      })
      const json = await res.json()
      if (!res.ok) {
        setMsg({ ok: false, text: json.error || 'Gagal menyimpan' })
      } else {
        const t: Toko = json.data
        setName(t.name)
        setAddress(t.address ?? '')
        setWhatsapp(t.whatsapp ?? '')
        setMaps(t.maps_url ?? '')
        onSaved(t)
        setMsg({ ok: true, text: 'Tersimpan' })
      }
    } catch {
      setMsg({ ok: false, text: 'Gagal menyimpan, coba lagi' })
    } finally {
      setSaving(false)
    }
  }

  const input = 'w-full rounded-lg border border-gray-200 bg-white px-3 py-2.5 text-sm text-gray-900 outline-none focus:border-gray-900 transition-colors'
  const label = 'block text-sm font-medium text-gray-700 mb-1.5'
  const hint = 'text-xs text-gray-400 mt-1.5 leading-relaxed'

  return (
    <div className="rounded-xl border border-gray-200 bg-white">
      <div className="flex items-center justify-between px-5 py-4 border-b border-gray-100">
        <div>
          <p className="text-base font-semibold text-gray-900">{toko.name}</p>
          <p className="text-xs text-gray-400">{toko.slug}</p>
        </div>
        {lengkap ? (
          <span className="inline-flex items-center gap-1.5 text-xs text-green-700 bg-green-50 px-2.5 py-1 rounded-full">
            <CheckCircle2 size={13} /> Lengkap
          </span>
        ) : (
          <span className="inline-flex items-center gap-1.5 text-xs text-amber-700 bg-amber-50 px-2.5 py-1 rounded-full">
            <AlertCircle size={13} /> Belum lengkap
          </span>
        )}
      </div>

      <div className="p-5 space-y-5">
        <div>
          <label className={label}>Nama toko</label>
          <input className={input} value={name} maxLength={50} onChange={(e) => setName(e.target.value)} />
        </div>

        <div>
          <label className={label}>Alamat</label>
          <textarea
            className={`${input} min-h-24 resize-y`}
            value={address}
            maxLength={300}
            onChange={(e) => setAddress(e.target.value)}
            placeholder="Contoh: Ds. Banyuputih RT 17/05, Kalinyamatan, Jepara"
          />
          <p className={hint}>Toko baru tampil di website pembeli setelah alamatnya diisi.</p>
        </div>

        <div>
          <label className={label}>Nomor WhatsApp</label>
          <input
            className={input}
            value={whatsapp}
            inputMode="tel"
            onChange={(e) => setWhatsapp(e.target.value)}
            placeholder="08123456789"
          />
          <p className={hint}>Boleh diawali 0, otomatis diubah jadi 62. Pesanan pembeli dikirim ke nomor ini.</p>
        </div>

        <div>
          <label className={label}>Titik lokasi Google Maps</label>
          <div className="flex gap-2">
            <input
              className={input}
              value={maps}
              onChange={(e) => setMaps(e.target.value)}
              placeholder="https://maps.app.goo.gl/... atau -6.5897, 110.6718"
            />
            {href && (
              <a
                href={href}
                target="_blank"
                rel="noopener noreferrer"
                className="shrink-0 inline-flex items-center gap-1.5 rounded-lg border border-gray-200 px-3 text-sm text-gray-700 hover:border-gray-900 transition-colors"
                title="Tes buka di Google Maps"
              >
                <ExternalLink size={14} /> Tes
              </a>
            )}
          </div>
          <p className={hint}>
            Buka Google Maps, cari lokasi toko, tekan <span className="text-gray-600">Bagikan</span>, lalu{' '}
            <span className="text-gray-600">Salin link</span> dan tempel di sini. Boleh juga tempel angka koordinatnya.
          </p>
        </div>
      </div>

      <div className="flex items-center gap-3 px-5 py-4 border-t border-gray-100">
        <button
          onClick={simpan}
          disabled={saving}
          className="inline-flex items-center gap-2 rounded-lg bg-gray-900 px-4 py-2.5 text-sm font-medium text-white hover:bg-gray-700 disabled:opacity-50 transition-colors"
        >
          {saving ? <Loader2 size={15} className="animate-spin" /> : <Save size={15} />}
          Simpan
        </button>
        {msg && (
          <span className={`text-sm ${msg.ok ? 'text-green-700' : 'text-red-600'}`}>{msg.text}</span>
        )}
      </div>
    </div>
  )
}

export default function PengaturanTokoPage() {
  const [tokos, setTokos] = useState<Toko[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')

  useEffect(() => {
    fetch('/api/admin/toko')
      .then(async (r) => {
        const j = await r.json()
        if (!r.ok) throw new Error(j.error || 'Gagal memuat')
        setTokos(j.data || [])
      })
      .catch((e) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  return (
    <div className="max-w-6xl mx-auto p-4 md:p-8">
      <div className="mb-8">
        <h1 className="text-2xl font-semibold text-gray-900 flex items-center gap-2">
          <MapPin size={22} className="text-gray-400" /> Pengaturan toko
        </h1>
        <p className="text-sm text-gray-500 mt-1">
          Alamat, WhatsApp, dan titik lokasi dipakai di struk dan di website pembeli.
        </p>
      </div>

      {loading ? (
        <div className="flex justify-center py-24">
          <Loader2 className="animate-spin text-gray-400" size={28} />
        </div>
      ) : error ? (
        <p className="text-sm text-red-600">{error}</p>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
          {tokos.map((t) => (
            <TokoCard
              key={t.id}
              toko={t}
              onSaved={(n) => setTokos((prev) => prev.map((x) => (x.id === n.id ? n : x)))}
            />
          ))}
        </div>
      )}
    </div>
  )
}