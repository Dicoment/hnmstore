'use client'

import { useCallback, useEffect, useMemo, useState } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { Loader2, Save, Search, History, X, Plus } from 'lucide-react'

const LOW_STOCK = 2 // stok 1 sampai 2 dianggap menipis
const PAGE_STEP = 30

type Toko = { id: string; name: string; slug: string }
type SizeRow = { sizeId: string; value: string; stocks: Record<string, number> }
type Product = {
  id: string
  name: string
  images: string[] | null
  type: string | null
  brand_id: string
  brand_name: string
  sizes: SizeRow[]
}
type Me = { id: string; name: string; role: string | null; tokoId: string | null }
type Notice = { type: 'ok' | 'error'; text: string }

const keyOf = (productId: string, sizeId: string, tokoId: string) => `${productId}|${sizeId}|${tokoId}`

export default function StokHnMStore() {
  const [me, setMe] = useState<Me | null>(null)
  const [tokos, setTokos] = useState<Toko[]>([])
  const [products, setProducts] = useState<Product[]>([])
  const [tokoId, setTokoId] = useState('')
  // Perubahan yang belum disimpan: { "produk|ukuran|toko": stokBaru }
  const [edits, setEdits] = useState<Record<string, number>>({})
  // Produk yang baru ditambahkan ke sebuah toko dan belum punya stok tersimpan: "toko|produk"
  const [addedKeys, setAddedKeys] = useState<string[]>([])

  const [loading, setLoading] = useState(true)
  const [loadError, setLoadError] = useState('')
  const [saving, setSaving] = useState(false)
  const [notice, setNotice] = useState<Notice | null>(null)

  const [search, setSearch] = useState('')
  const [tipe, setTipe] = useState<'all' | 'sepatu' | 'baju'>('all')
  const [brand, setBrand] = useState('all')
  const [status, setStatus] = useState<'all' | 'habis' | 'menipis'>('all')
  const [visible, setVisible] = useState(PAGE_STEP)

  const [showPicker, setShowPicker] = useState(false)
  const [pickerQuery, setPickerQuery] = useState('')

  const load = useCallback(async () => {
    try {
      const res = await fetch('/api/admin/stok', { cache: 'no-store' })
      if (res.status === 401) {
        setLoadError('Sesi login habis, silakan login ulang.')
        return
      }
      const json = await res.json()
      if (!res.ok) throw new Error(json.error || 'Gagal memuat stok')
      setMe(json.me)
      setTokos(json.tokos)
      setProducts(json.products)
      setLoadError('')
      setTokoId((cur) => cur || json.me.tokoId || json.tokos[0]?.id || '')
    } catch (err: any) {
      setLoadError(err?.message || 'Gagal memuat stok')
    } finally {
      setLoading(false)
    }
  }, [])

  useEffect(() => { load() }, [load])

  // Pesan hilang sendiri setelah 4 detik
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => setNotice(null), 4000)
    return () => clearTimeout(t)
  }, [notice])

  // Filter atau toko berubah: tampilkan dari awal lagi
  useEffect(() => { setVisible(PAGE_STEP) }, [search, tipe, brand, status, tokoId])
  useEffect(() => { setShowPicker(false); setPickerQuery('') }, [tokoId])

  // Peringatan kalau menutup halaman saat masih ada perubahan
  const changeCount = Object.keys(edits).length
  useEffect(() => {
    if (changeCount === 0) return
    const warn = (e: BeforeUnloadEvent) => { e.preventDefault() }
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [changeCount])

  const visibleTokos = useMemo(
    () => (me?.tokoId ? tokos.filter((t) => t.id === me.tokoId) : tokos),
    [tokos, me]
  )
  const currentToko = tokos.find((t) => t.id === tokoId)

  // Produk "ada di toko ini" kalau sudah punya baris stok di toko itu (walau 0) atau baru ditambahkan
  const inToko = useCallback(
    (p: Product) => p.sizes.some((s) => tokoId in s.stocks) || addedKeys.includes(`${tokoId}|${p.id}`),
    [tokoId, addedKeys]
  )

  const brands = useMemo(() => {
    const map = new Map<string, string>()
    products.filter(inToko).forEach((p) => map.set(p.brand_id, p.brand_name))
    return Array.from(map, ([id, name]) => ({ id, name })).sort((a, b) => a.name.localeCompare(b.name))
  }, [products, inToko])

  // Filter memakai stok yang sudah tersimpan, supaya kartu tidak hilang saat sedang mengetik
  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase()
    return products.filter((p) => {
      if (!inToko(p)) return false
      if (q && !p.name.toLowerCase().includes(q)) return false
      if (tipe !== 'all' && (p.type || '').toLowerCase() !== tipe) return false
      if (brand !== 'all' && p.brand_id !== brand) return false
      if (status !== 'all') {
        const saved = p.sizes.map((s) => s.stocks[tokoId] ?? 0)
        if (status === 'habis' && saved.some((n) => n > 0)) return false
        if (status === 'menipis' && !saved.some((n) => n >= 1 && n <= LOW_STOCK)) return false
      }
      return true
    })
  }, [products, search, tipe, brand, status, tokoId, inToko])

  // Produk yang belum ada di toko ini, untuk tombol "Tambah produk"
  const candidates = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase()
    if (!q) return []
    return products.filter((p) => !inToko(p) && p.name.toLowerCase().includes(q)).slice(0, 8)
  }, [products, pickerQuery, inToko])

  const addProduct = (p: Product) => {
    setAddedKeys((prev) => [...prev, `${tokoId}|${p.id}`])
    setPickerQuery('')
    setShowPicker(false)
    setSearch('')
    setTipe('all')
    setBrand('all')
    setStatus('all')
  }

  const setStock = (p: Product, s: SizeRow, raw: string) => {
    const n = Math.min(100000, Math.max(0, parseInt(raw) || 0))
    const key = keyOf(p.id, s.sizeId, tokoId)
    const original = s.stocks[tokoId] ?? 0
    setEdits((prev) => {
      const next = { ...prev }
      if (n === original) delete next[key]
      else next[key] = n
      return next
    })
  }

  async function save() {
    setSaving(true)
    setNotice(null)
    try {
      const byToko: Record<string, { productId: string; sizeId: string; stock: number }[]> = {}
      for (const [key, stock] of Object.entries(edits)) {
        const [productId, sizeId, tId] = key.split('|')
        ;(byToko[tId] ??= []).push({ productId, sizeId, stock })
      }

      let saved = 0
      for (const [tId, changes] of Object.entries(byToko)) {
        const res = await fetch('/api/admin/stok', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ tokoId: tId, changes }),
        })
        const json = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(json.error || 'Gagal menyimpan stok')
        saved += json.saved ?? 0
      }

      setEdits({})
      await load()
      setAddedKeys([])
      setNotice({ type: 'ok', text: saved ? `${saved} perubahan stok tersimpan` : 'Tidak ada perubahan stok' })
    } catch (err: any) {
      setNotice({ type: 'error', text: err?.message || 'Gagal menyimpan stok' })
    } finally {
      setSaving(false)
    }
  }

  const chip = (active: boolean) =>
    `px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest border transition-all whitespace-nowrap ${
      active ? 'bg-black text-white border-black' : 'bg-white text-gray-500 border-gray-200 hover:border-black hover:text-black'
    }`

  if (loading) {
    return (
      <div className="h-screen flex items-center justify-center bg-white text-black text-xs font-bold uppercase tracking-widest">
        <Loader2 className="animate-spin mr-3" /> Memuat stok...
      </div>
    )
  }

  if (loadError && products.length === 0) {
    return (
      <div className="h-screen flex flex-col items-center justify-center gap-4 bg-white text-black text-xs font-bold uppercase tracking-widest">
        <p>{loadError}</p>
        <button onClick={() => { setLoading(true); load() }} className="bg-black text-white px-6 py-3 rounded-xl">Coba lagi</button>
      </div>
    )
  }

  const otherTokos = tokos.filter((t) => t.id !== tokoId)
  const shown = filtered.slice(0, visible)
  const noFilter = !search && tipe === 'all' && brand === 'all' && status === 'all'

  return (
    <div className="min-h-screen bg-white text-black font-sans w-full overflow-x-hidden">
      {/* HEADER */}
      <div className="border-b border-gray-100 px-4 lg:px-10 py-5 sticky top-0 z-40 bg-white/90 backdrop-blur-md space-y-4">
        <div className="flex items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl lg:text-3xl font-bold uppercase tracking-tighter leading-none">Stok</h1>
            <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold mt-2">
              {filtered.length} produk di {currentToko?.name}
            </p>
          </div>
          <Link
            href="/admin/stok/history"
            className="flex items-center gap-2 bg-gray-50 border border-gray-100 px-4 py-3 rounded-xl text-[10px] font-bold uppercase tracking-widest hover:bg-gray-100 transition-all"
          >
            <History size={14} /> Riwayat
          </Link>
        </div>

        {/* PILIH TOKO */}
        <div className="flex gap-2 overflow-x-auto">
          {visibleTokos.map((t) => (
            <button key={t.id} onClick={() => setTokoId(t.id)} className={chip(tokoId === t.id)}>
              {t.name}
            </button>
          ))}
        </div>
      </div>

      <div className="w-full px-4 lg:px-10 py-6 space-y-5 pb-40">
        {/* CARI */}
        <div className="relative w-full">
          <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
          <input
            type="text"
            value={search}
            placeholder="CARI NAMA PRODUK..."
            className="w-full pl-12 pr-4 py-4 bg-gray-50 border border-gray-100 rounded-2xl outline-none text-xs font-bold uppercase tracking-wider focus:ring-1 focus:ring-black transition-all text-black"
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>

        {/* FILTER */}
        <div className="flex flex-wrap gap-2 items-center">
          {(['all', 'sepatu', 'baju'] as const).map((t) => (
            <button key={t} onClick={() => setTipe(t)} className={chip(tipe === t)}>
              {t === 'all' ? 'Semua' : t === 'sepatu' ? 'Sepatu' : 'Baju'}
            </button>
          ))}
          <span className="hidden sm:block w-px h-6 bg-gray-200 mx-1" />
          {(['all', 'habis', 'menipis'] as const).map((s) => (
            <button key={s} onClick={() => setStatus(s)} className={chip(status === s)}>
              {s === 'all' ? 'Semua stok' : s === 'habis' ? 'Habis' : 'Menipis'}
            </button>
          ))}
          <select
            value={brand}
            onChange={(e) => setBrand(e.target.value)}
            className="px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest border border-gray-200 bg-white outline-none cursor-pointer hover:border-black"
          >
            <option value="all">Semua brand</option>
            {brands.map((b) => (
              <option key={b.id} value={b.id}>{b.name}</option>
            ))}
          </select>
          <button
            onClick={() => setShowPicker((v) => !v)}
            className="sm:ml-auto flex items-center gap-2 px-4 py-2.5 rounded-xl text-[10px] font-bold uppercase tracking-widest border-2 border-black hover:bg-black hover:text-white transition-all"
          >
            <Plus size={14} /> Tambah produk
          </button>
        </div>

        {/* TAMBAH PRODUK KE TOKO INI */}
        {showPicker && (
          <div className="border-2 border-black rounded-2xl p-4 space-y-3">
            <p className="text-[10px] font-bold uppercase tracking-widest text-gray-500">
              Cari produk yang belum ada di {currentToko?.name}
            </p>
            <input
              autoFocus
              type="text"
              value={pickerQuery}
              placeholder="KETIK NAMA PRODUK..."
              onChange={(e) => setPickerQuery(e.target.value)}
              className="w-full px-4 py-3 bg-gray-50 border border-gray-100 rounded-xl outline-none text-xs font-bold uppercase tracking-wider focus:ring-1 focus:ring-black"
            />
            {pickerQuery.trim() && candidates.length === 0 && (
              <p className="text-[10px] font-bold uppercase tracking-widest text-gray-300 py-2">
                Tidak ada produk yang cocok, atau sudah ada di toko ini
              </p>
            )}
            <div className="space-y-2">
              {candidates.map((p) => (
                <button
                  key={p.id}
                  onClick={() => addProduct(p)}
                  className="w-full flex items-center gap-3 p-2 rounded-xl border border-gray-100 hover:border-black text-left transition-all"
                >
                  <div className="w-10 h-10 relative rounded-lg overflow-hidden bg-gray-50 shrink-0">
                    <Image
                      src={p.images?.[0] ? `/uploads/${p.images[0]}` : '/placeholder.png'}
                      alt={p.name}
                      fill
                      className="object-cover"
                      unoptimized
                    />
                  </div>
                  <div className="min-w-0">
                    <p className="text-xs font-bold uppercase truncate">{p.name}</p>
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">
                      {p.brand_name}{p.type ? ` • ${p.type}` : ''}
                    </p>
                  </div>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* DAFTAR PRODUK */}
        <div className="space-y-3">
          {shown.map((p) => {
            const total = p.sizes.reduce((sum, s) => sum + (edits[keyOf(p.id, s.sizeId, tokoId)] ?? s.stocks[tokoId] ?? 0), 0)
            return (
              <div key={p.id} className="flex gap-4 bg-white border border-gray-100 p-4 rounded-2xl shadow-sm">
                <div className="w-16 h-16 lg:w-20 lg:h-20 relative rounded-xl overflow-hidden border border-gray-100 shrink-0 bg-gray-50">
                  <Image
                    src={p.images?.[0] ? `/uploads/${p.images[0]}` : '/placeholder.png'}
                    alt={p.name}
                    fill
                    className="object-cover"
                    unoptimized
                  />
                </div>

                <div className="flex-1 min-w-0">
                  <div className="flex items-start justify-between gap-3 mb-3">
                    <div className="min-w-0">
                      <h2 className="font-bold uppercase text-sm lg:text-base tracking-tight leading-tight truncate">{p.name}</h2>
                      <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold mt-1">
                        {p.brand_name}{p.type ? ` • ${p.type}` : ''}
                      </p>
                    </div>
                    <span
                      className={`shrink-0 px-3 py-1.5 rounded-lg text-[10px] font-bold uppercase tracking-widest border ${
                        total === 0 ? 'bg-red-50 text-red-600 border-red-100' : 'bg-gray-50 text-gray-500 border-gray-100'
                      }`}
                    >
                      {total === 0 ? 'Habis' : `Total ${total}`}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 sm:grid-cols-4 md:grid-cols-6 xl:grid-cols-8 gap-2">
                    {p.sizes.map((s) => {
                      const key = keyOf(p.id, s.sizeId, tokoId)
                      const changed = key in edits
                      const val = edits[key] ?? s.stocks[tokoId] ?? 0
                      const tone =
                        val === 0
                          ? 'bg-red-50 border-red-200 text-red-700'
                          : val <= LOW_STOCK
                          ? 'bg-amber-50 border-amber-200 text-amber-700'
                          : 'bg-gray-50 border-gray-100 text-black'
                      return (
                        <div key={s.sizeId} className={`p-2.5 rounded-xl border transition-all ${tone} ${changed ? 'ring-2 ring-black' : ''}`}>
                          <p className="text-[10px] font-bold uppercase tracking-widest opacity-60">SZ {s.value}</p>
                          <input
                            type="number"
                            inputMode="numeric"
                            min={0}
                            value={val}
                            onFocus={(e) => e.target.select()}
                            onChange={(e) => setStock(p, s, e.target.value)}
                            className="w-full bg-transparent outline-none font-bold text-lg"
                          />
                          {otherTokos.length > 0 && (
                            <p className="text-[9px] text-gray-400 font-bold uppercase tracking-wider mt-0.5">
                              {otherTokos.map((t) => `${t.name}: ${s.stocks[t.id] ?? 0}`).join(' • ')}
                            </p>
                          )}
                        </div>
                      )
                    })}
                  </div>
                </div>
              </div>
            )
          })}

          {filtered.length === 0 && (
            <div className="text-center py-32 border border-dashed border-gray-200 rounded-3xl text-gray-300 font-bold uppercase text-[10px] tracking-widest leading-loose px-6">
              {noFilter
                ? `Belum ada produk di ${currentToko?.name}. Klik "Tambah produk" untuk memasukkan produk dari katalog.`
                : 'Barang tidak ditemukan'}
            </div>
          )}

          {filtered.length > visible && (
            <button
              onClick={() => setVisible((v) => v + PAGE_STEP)}
              className="w-full py-4 rounded-2xl border border-gray-200 text-[10px] font-bold uppercase tracking-widest hover:border-black transition-all"
            >
              Tampilkan lebih banyak ({filtered.length - visible} lagi)
            </button>
          )}
        </div>
      </div>

      {/* PESAN */}
      {notice && (
        <div
          className={`fixed top-24 left-1/2 -translate-x-1/2 z-50 px-6 py-3 rounded-xl text-[11px] font-bold uppercase tracking-widest shadow-xl ${
            notice.type === 'ok' ? 'bg-black text-white' : 'bg-red-600 text-white'
          }`}
        >
          {notice.text}
        </div>
      )}

      {/* TOMBOL SIMPAN MELAYANG: muncul kalau ada perubahan */}
      {changeCount > 0 && (
        <div className="fixed right-4 lg:right-10 bottom-24 lg:bottom-8 z-50 flex items-center gap-2">
          <button
            onClick={() => setEdits({})}
            disabled={saving}
            className="bg-white border border-gray-200 text-black p-4 rounded-2xl shadow-xl active:scale-95 transition-all disabled:opacity-50"
            aria-label="Batalkan perubahan"
          >
            <X size={16} />
          </button>
          <button
            onClick={save}
            disabled={saving}
            className="bg-black text-white px-7 py-4 rounded-2xl text-xs font-bold uppercase tracking-widest shadow-2xl active:scale-95 transition-all flex items-center gap-3 disabled:bg-gray-400"
          >
            {saving ? <Loader2 className="animate-spin" size={16} /> : <Save size={16} />}
            Simpan ({changeCount})
          </button>
        </div>
      )}

      <style jsx global>{`
        input::-webkit-outer-spin-button, input::-webkit-inner-spin-button { -webkit-appearance: none; margin: 0; }
      `}</style>
    </div>
  )
}