'use client'

import { useCallback, useEffect, useState, Suspense } from 'react'
import { useSearchParams, useRouter, usePathname } from 'next/navigation'
import Image from 'next/image'
import { Loader2, Filter, ChevronDown, X } from 'lucide-react'
import ProductCard, { type ShopProduct } from '@/components/shop/ProductCard'
import FilterSidebar, { type FilterOption } from '@/components/shop/FilterSidebar'
import Pagination from '@/components/shop/Pagination'
import { isProductType, typeLabel } from '@/lib/product-types'

const ITEMS_PER_PAGE = 12
const TOKO_STORAGE_KEY = 'hnm_toko'

// Urutan SQL-nya sekarang ada di server (lib/shop-server.ts); di sini cukup nilai dan label
const SORT_OPTIONS = [
  { value: 'newest', label: 'Terbaru' },
  { value: 'name-az', label: 'Nama A-Z' },
  { value: 'name-za', label: 'Nama Z-A' },
  { value: 'price-low', label: 'Harga Termurah' },
  { value: 'price-high', label: 'Harga Termahal' },
]

interface TokoOption {
  id: string
  name: string
  slug: string
}

function ShopContent() {
  const searchParams = useSearchParams()
  const router = useRouter()
  const pathname = usePathname()

  // URL adalah satu-satunya sumber filter: /produk?toko=toko-1&brand=asics&model=running&sort=price-low&page=2&q=nike
  const brand = searchParams.get('brand') || 'all'
  const model = searchParams.get('model') || 'all'
  const tipeParam = searchParams.get('tipe')
  const tipe = isProductType(tipeParam) ? tipeParam : 'all'
  const sort = SORT_OPTIONS.find((o) => o.value === searchParams.get('sort')) ?? SORT_OPTIONS[0]
  const currentPage = Math.max(1, Math.floor(Number(searchParams.get('page')) || 1))
  const q = (searchParams.get('q') || '').trim().slice(0, 60)
  const toko = (searchParams.get('toko') || 'all').trim().slice(0, 100) || 'all'

  const [products, setProducts] = useState<ShopProduct[]>([])
  const [totalItems, setTotalItems] = useState(0)
  const [brands, setBrands] = useState<FilterOption[]>([])
  const [models, setModels] = useState<FilterOption[]>([])
  const [tokos, setTokos] = useState<TokoOption[]>([])
  const [loading, setLoading] = useState(true)
  const [ready, setReady] = useState(false)
  const [showMobileFilter, setShowMobileFilter] = useState(false)

  // Ubah query string; nilai null / 'all' / '' menghapus parameternya
  const updateParams = useCallback(
    (changes: Record<string, string | null>, replace = false) => {
      const params = new URLSearchParams(searchParams.toString())
      Object.entries(changes).forEach(([key, value]) => {
        if (value === null || value === '' || value === 'all') params.delete(key)
        else params.set(key, value)
      })
      const qs = params.toString()
      const url = qs ? `${pathname}?${qs}` : pathname
      if (replace) router.replace(url, { scroll: false })
      else router.push(url, { scroll: false })
    },
    [searchParams, pathname, router]
  )

  // Daftar toko untuk pilihan toko
  useEffect(() => {
    fetch('/api/shop/toko')
      .then((r) => r.json())
      .then((res) => { if (Array.isArray(res.data)) setTokos(res.data) })
      .catch(console.error)
  }, [])

  // Toko yang dipilih diingat di browser. Kalau URL belum punya ?toko=, pakai pilihan terakhir.
  const tokoParam = searchParams.get('toko')
  useEffect(() => {
    if (ready) return
    if (tokoParam) {
      try { localStorage.setItem(TOKO_STORAGE_KEY, tokoParam) } catch {}
      setReady(true)
      return
    }
    let saved: string | null = null
    try { saved = localStorage.getItem(TOKO_STORAGE_KEY) } catch {}
    if (saved && saved !== 'all') updateParams({ toko: saved }, true) // ready diset setelah URL berubah
    else setReady(true)
  }, [ready, tokoParam, updateParams])

  const pickToko = (slug: string) => {
    try { localStorage.setItem(TOKO_STORAGE_KEY, slug) } catch {}
    updateParams({ toko: slug, page: null })
  }

  // Daftar brand & kategori mengikuti jenis produk yang dipilih; yang belum punya produk disembunyikan
  useEffect(() => {
    let cancelled = false
    fetch(`/api/shop/filters?tipe=${encodeURIComponent(tipe)}`)
      .then((r) => r.json())
      .then((res) => {
        if (cancelled) return
        setBrands(res.data?.brands || [])
        setModels(res.data?.models || [])
      })
      .catch(console.error)
    return () => { cancelled = true }
  }, [tipe])

  // Link lama berisi UUID (?brand=076245a4-...) dirapikan otomatis jadi slug
  useEffect(() => {
    const legacy = brands.find((b) => b.id === brand)
    if (legacy) updateParams({ brand: legacy.slug }, true)
  }, [brands, brand, updateParams])

  useEffect(() => {
    if (!ready) return
    let cancelled = false

    async function load() {
      setLoading(true)
      try {
        const qs = new URLSearchParams({
          brand,
          model,
          tipe,
          toko,
          sort: sort.value,
          page: String(currentPage),
          ...(q ? { q } : {}),
        })
        const res = await fetch(`/api/shop/products?${qs.toString()}`)
        const result = await res.json()
        if (cancelled) return
        setProducts(result.data || [])
        setTotalItems(Number(result.total ?? 0))
      } catch (err) {
        console.error(err)
        if (!cancelled) setProducts([])
      } finally {
        if (!cancelled) {
          setLoading(false)
          window.scrollTo({ top: 0, behavior: 'smooth' })
        }
      }
    }

    load()
    return () => { cancelled = true }
  }, [ready, brand, model, tipe, toko, sort.value, currentPage, q])

  const totalPages = Math.ceil(totalItems / ITEMS_PER_PAGE)
  const tokoAktif = tokos.find((t) => t.slug === toko)

  return (
    <div className="min-h-screen bg-white font-sans text-black pt-20">
      {/* 1. HERO */}
      <div className="h-[30vh] md:h-[40vh] relative flex items-center justify-center bg-zinc-900 overflow-hidden mt-2">
        <div className="absolute inset-0 bg-black/60 z-10" />
        <Image src="/images/hero-bg.jpg" alt="Banner" fill className="object-cover scale-110" priority unoptimized />
        <div className="relative z-20 text-center space-y-4 px-4 font-bold text-white">
          <h1 className="text-5xl md:text-8xl uppercase tracking-tighter leading-none">{tipe === 'all' ? 'Katalog' : typeLabel(tipe)}</h1>
          <p className="text-white/40 text-[10px] uppercase tracking-[0.5em]">HnM Authentic Selection</p>
        </div>
      </div>

      <div className="max-w-7xl mx-auto px-6 md:px-10 py-12 flex flex-col lg:flex-row gap-12 items-start">
        <button
          onClick={() => setShowMobileFilter(true)}
          className="lg:hidden w-full flex items-center justify-center gap-3 bg-black text-white py-4 rounded-xl font-bold uppercase text-xs tracking-widest"
        >
          <Filter size={18} /> Filter Koleksi
        </button>

        {/* 2. FILTER */}
        <FilterSidebar
          brands={brands}
          models={models}
          activeType={tipe}
          activeBrand={brand}
          activeModel={model}
          open={showMobileFilter}
          onClose={() => setShowMobileFilter(false)}
          onBrandChange={(slug) => updateParams({ brand: slug, page: null })}
          onModelChange={(slug) => updateParams({ model: slug, page: null })}
          onTypeChange={(t) => updateParams({ tipe: t, model: null, page: null })}
        />

        {/* 3. GRID (min-w-0 supaya konten lebar tidak mendesak sidebar) */}
        <main className="flex-1 w-full min-w-0">
          {/* PILIHAN TOKO */}
          <div className="mb-8">
            <p className="text-[10px] font-bold uppercase text-zinc-400 tracking-[0.2em] mb-3">Toko</p>
            <div className="flex flex-wrap gap-2">
              {[{ id: 'all', name: 'Semua toko', slug: 'all' }, ...tokos].map((t) => (
                <button
                  key={t.id}
                  onClick={() => pickToko(t.slug)}
                  className={`px-5 py-3 rounded-xl border-2 text-[10px] font-bold uppercase tracking-widest transition-all ${
                    toko === t.slug ? 'bg-black border-black text-white' : 'border-zinc-100 hover:border-black'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          </div>

          <div className="flex flex-col sm:flex-row items-center justify-between gap-4 mb-12 border-b-2 border-zinc-50 pb-6">
            <div className="flex flex-wrap items-center gap-3">
              <p className="text-[11px] font-bold uppercase tracking-widest text-zinc-400">
                Menampilkan <span className="text-black">{products.length} dari {totalItems}</span> Koleksi
                {tokoAktif && <> di <span className="text-black">{tokoAktif.name}</span></>}
              </p>
              {q && (
                <button
                  onClick={() => updateParams({ q: null, page: null })}
                  className="flex items-center gap-2 bg-black text-white pl-4 pr-3 py-2 rounded-full text-[10px] font-bold uppercase tracking-widest hover:bg-zinc-800 transition-colors"
                  aria-label="Hapus pencarian"
                >
                  Hasil untuk &quot;{q}&quot;
                  <X size={12} />
                </button>
              )}
            </div>

            <div className="relative group w-full sm:w-auto">
              <select
                value={sort.value}
                onChange={(e) => updateParams({ sort: e.target.value === 'newest' ? null : e.target.value, page: null })}
                className="w-full sm:w-auto appearance-none bg-zinc-50 border-2 border-zinc-100 px-6 py-3 rounded-xl font-bold text-[10px] uppercase tracking-widest cursor-pointer hover:border-black transition-all outline-none pr-12"
              >
                {SORT_OPTIONS.map((o) => (
                  <option key={o.value} value={o.value}>Urutkan: {o.label}</option>
                ))}
              </select>
              <ChevronDown size={14} className="absolute right-4 top-1/2 -translate-y-1/2 pointer-events-none text-zinc-400 group-hover:text-black transition-colors" />
            </div>
          </div>

          {loading ? (
            <div className="flex flex-col items-center justify-center py-40 gap-6 font-bold text-black">
              <Loader2 className="animate-spin" size={40} strokeWidth={3} />
              <p className="text-[10px] uppercase tracking-[0.5em] text-zinc-400">Refreshing Stock...</p>
            </div>
          ) : products.length === 0 ? (
            <p className="py-40 text-center text-[11px] font-bold uppercase tracking-widest text-zinc-400">
              {q
                ? `Tidak ada produk untuk "${q}"`
                : tokoAktif
                  ? `Belum ada produk di ${tokoAktif.name}`
                  : 'Belum ada produk untuk filter ini'}
            </p>
          ) : (
            <>
              <div className="grid grid-cols-2 xl:grid-cols-3 gap-x-4 gap-y-12 md:gap-x-8 md:gap-y-16">
                {products.map((p) => (
                  <ProductCard key={p.id} product={p} />
                ))}
              </div>
              <Pagination
                currentPage={currentPage}
                totalPages={totalPages}
                onChange={(page) => updateParams({ page: page === 1 ? null : String(page) })}
              />
            </>
          )}
        </main>
      </div>
    </div>
  )
}

export default function ShopPage() {
  return (
    <Suspense
      fallback={
        <div className="min-h-screen flex flex-col items-center justify-center bg-white font-bold">
          <Loader2 className="animate-spin" size={40} />
          <p className="mt-4 text-[10px] uppercase tracking-widest text-zinc-400">Loading Collection...</p>
        </div>
      }
    >
      <ShopContent />
    </Suspense>
  )
}