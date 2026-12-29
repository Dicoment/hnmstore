'use client'

import { useEffect, useState } from 'react'
import Link from 'next/link'
import { ArrowRight, Loader2, MapPin, MessageCircle } from 'lucide-react'

interface Toko {
  id: string
  name: string
  slug: string
  address: string | null
  whatsapp: string | null
  maps_url: string | null
}

// Titik lokasi dari admin (link Google Maps atau koordinat); kalau kosong, cari lewat alamat
function mapsHref(t: Toko) {
  const v = (t.maps_url || '').trim()
  if (/^https?:\/\//i.test(v)) return v
  if (/^-?\d+(\.\d+)?\s*,\s*-?\d+(\.\d+)?$/.test(v)) {
    return `https://www.google.com/maps?q=${encodeURIComponent(v.replace(/\s+/g, ''))}`
  }
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`HnM Store ${t.address}`)}`
}

export default function HomePage() {
  const [tokos, setTokos] = useState<Toko[]>([])
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    fetch('/api/shop/toko')
      .then(r => r.json())
      .then(j => { if (Array.isArray(j.data)) setTokos(j.data) })
      .catch(() => {})
      .finally(() => setLoading(false))
  }, [])

  return (
    <main className="min-h-screen bg-white text-black font-sans flex items-center pt-28 pb-16">
      <section className="w-full max-w-5xl mx-auto px-4 md:px-6">
        <div className="mb-12 md:mb-16">
          <p className="text-[10px] font-bold uppercase text-zinc-400 tracking-[0.4em] mb-4">
            HnM Store Jepara
          </p>
          <h1 className="text-5xl md:text-7xl font-bold uppercase tracking-tighter leading-[0.95]">
            Mau belanja <br />
            <span className="text-zinc-300">di toko mana?</span>
          </h1>
          <p className="text-sm text-zinc-500 mt-6 max-w-xl leading-relaxed">
            Stok tiap toko berbeda. Pilih tokonya dulu, nanti kamu hanya melihat
            produk yang tersedia di toko itu.
          </p>
        </div>

        {loading ? (
          <div className="flex justify-center py-20">
            <Loader2 className="animate-spin text-black" size={32} />
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {tokos.map(t => {
              const buka = !!(t.address && t.address.trim())
              const wa = (t.whatsapp || '').replace(/[^0-9]/g, '')

              return (
                <div
                  key={t.id}
                  className={`rounded-2xl border-2 p-8 flex flex-col gap-6 ${buka ? 'border-zinc-100 bg-white' : 'border-zinc-100 bg-zinc-50'}`}
                >
                  <div className="space-y-3">
                    <h2 className="text-3xl font-bold uppercase tracking-tight">{t.name}</h2>
                    {buka ? (
                      <p className="flex items-start gap-2 text-sm text-zinc-600 leading-relaxed">
                        <MapPin size={16} className="mt-0.5 shrink-0 text-zinc-400" />
                        <span>{t.address}</span>
                      </p>
                    ) : (
                      <p className="text-sm text-zinc-400">Segera buka</p>
                    )}
                  </div>

                  {buka && (
                    <div className="flex flex-wrap gap-3 text-[10px] font-bold uppercase tracking-widest">
                      <a
                        href={mapsHref(t)}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-2 border-2 border-zinc-200 px-5 py-3 rounded-full hover:border-black transition-all"
                      >
                        <MapPin size={14} /> Peta
                      </a>
                      {wa && (
                        <a
                          href={`https://wa.me/${wa}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="inline-flex items-center gap-2 border-2 border-zinc-200 px-5 py-3 rounded-full hover:border-black transition-all"
                        >
                          <MessageCircle size={14} /> WhatsApp
                        </a>
                      )}
                    </div>
                  )}

                  {buka && (
                    <Link
                      href={`/produk?toko=${t.slug}`}
                      className="mt-auto inline-flex items-center justify-center gap-3 bg-black text-white px-8 py-5 rounded-full font-bold text-xs uppercase tracking-widest hover:bg-zinc-800 transition-all"
                    >
                      Belanja di {t.name} <ArrowRight size={16} />
                    </Link>
                  )}
                </div>
              )
            })}
          </div>
        )}
      </section>
    </main>
  )
}