'use client'

import { useState, useEffect, useCallback, useRef } from 'react'
import { Menu, Search as SearchIcon, ShoppingCart, Loader2 } from 'lucide-react'
import { useRouter } from 'next/navigation'

import GridProduk from './components/gridproduk'
import PanelKeranjang from './components/panelkeranjang'

// Helper: lempar error kalau database menolak (tidak diam-diam diabaikan)
async function runSql(sql: string, params: any[] = []) {
  const res = await fetch('/api/vps-db', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ sql, params })
  })
  let result: any = null
  try { result = await res.json() } catch { /* body bukan JSON */ }
  if (!res.ok || !result || result.error) {
    throw new Error(result?.error || `HTTP ${res.status}`)
  }
  return (result.data || []) as any[]
}

const PAGE_SIZE = 8
const LAST_TOKO_KEY = 'hnm_pos_toko'   // toko terakhir yang dipakai kasir
const CART_TOKO_KEY = 'hnm_temp_toko'  // toko milik keranjang yang sedang dibawa ke checkout
const CART_KEY = 'hnm_temp_cart'

type Toko = { id: string; name: string }

export default function POSPage() {
  const router = useRouter()
  const [products, setProducts] = useState<any[]>([])
  const [searchTerm, setSearchTerm] = useState('')
  const [cart, setCart] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [productLimit, setProductLimit] = useState(PAGE_SIZE)
  const [hasMoreProducts, setHasMoreProducts] = useState(true)
  const [isSidebarOpen, setIsSidebarOpen] = useState(false)
  const [tokos, setTokos] = useState<Toko[]>([])
  const [tokoId, setTokoId] = useState('')
  const reqId = useRef(0)

  const subtotal = cart.reduce((sum, item) => sum + ((item.price || 0) * (item.quantity || 0)), 0)

  // Daftar toko + pilih toko awal
  useEffect(() => {
    runSql(`SELECT id, name FROM public."Toko" ORDER BY sort_order, name`)
      .then((rows) => {
        setTokos(rows)
        const ids = rows.map((r) => r.id)
        let pick = ''
        try {
          const hasCart = (JSON.parse(localStorage.getItem(CART_KEY) || '[]') || []).length > 0
          const cartToko = localStorage.getItem(CART_TOKO_KEY)
          const last = localStorage.getItem(LAST_TOKO_KEY)
          if (hasCart && cartToko && ids.includes(cartToko)) {
            pick = cartToko // kembali dari checkout: toko keranjang tetap sama
          } else {
            if (hasCart) {
              // keranjang lama tanpa catatan toko: tidak aman dipakai
              localStorage.removeItem(CART_KEY)
              setCart([])
            }
            if (last && ids.includes(last)) pick = last
          }
        } catch { /* abaikan */ }
        setTokoId(pick || rows[0]?.id || '')
      })
      .catch((err) => setError(err.message || 'Gagal memuat daftar toko'))
  }, [])

  const fetchProducts = useCallback(async (currentLimit: number, search: string, tId: string) => {
    const myReq = ++reqId.current
    try {
      setLoading(true)
      setError('')
      const rows = await runSql(
        `SELECT p.id, p.name, p.price_regular, p.price_promo, p.images,
                json_agg(json_build_object('id', pss.id, 'stock', pss.stock, 'sizeId', pss."sizeId", 'Size', json_build_object('value', s.value)) ORDER BY s.value ASC) as "ProductSizeStock"
                FROM public."Product" p
                JOIN public."ProductSizeStock" pss ON p.id = pss."productId"
                JOIN public."Size" s ON s.id = pss."sizeId"
                WHERE p.name ILIKE $2 AND pss.toko_id = $3
                GROUP BY p.id, p.name, p.price_regular, p.price_promo, p.images
                ORDER BY p.name ASC LIMIT $1`,
        [currentLimit + 1, `%${search}%`, tId]
      )
      // Ada request yang lebih baru: hasil ini sudah usang, abaikan
      if (myReq !== reqId.current) return
      setProducts(rows.length > currentLimit ? rows.slice(0, currentLimit) : rows)
      setHasMoreProducts(rows.length > currentLimit)
    } catch (err: any) {
      if (myReq !== reqId.current) return
      console.error(err)
      setError(err.message || 'Gagal memuat produk')
    } finally {
      if (myReq === reqId.current) setLoading(false)
    }
  }, [])

  // Ganti pencarian atau toko -> kembali ke batas awal
  useEffect(() => { setProductLimit(PAGE_SIZE) }, [searchTerm, tokoId])

  useEffect(() => {
    if (!tokoId) return
    const delayDebounceFn = setTimeout(() => fetchProducts(productLimit, searchTerm, tokoId), 300)
    return () => clearTimeout(delayDebounceFn)
  }, [searchTerm, productLimit, tokoId, fetchProducts])

  useEffect(() => {
    if (typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches) setIsSidebarOpen(true)
  }, [])

  // Kembali dari checkout: pulihkan keranjang yang tadi disimpan
  useEffect(() => {
    try {
      const saved = localStorage.getItem(CART_KEY)
      if (!saved) return
      const parsed = JSON.parse(saved)
      if (Array.isArray(parsed) && parsed.length > 0) setCart(parsed)
    } catch { /* data rusak: abaikan, mulai keranjang kosong */ }
  }, [])

  const changeToko = (id: string) => {
    if (id === tokoId) return
    if (cart.length > 0 && !confirm('Ganti toko akan mengosongkan keranjang. Lanjutkan?')) return
    setCart([])
    try {
      localStorage.removeItem(CART_KEY)
      localStorage.removeItem(CART_TOKO_KEY)
      localStorage.setItem(LAST_TOKO_KEY, id)
    } catch { /* abaikan */ }
    setTokoId(id)
  }

  const addToCart = (product: any, ss: any) => {
    if (ss.stock <= 0) return alert('Stok Habis!')
    const finalPrice = product.price_promo && Number(product.price_promo) > 0
      ? Number(product.price_regular) - Number(product.price_promo)
      : Number(product.price_regular);

    // Jangan biarkan produk berharga 0 / kosong / minus masuk keranjang
    if (!Number.isFinite(finalPrice) || finalPrice <= 0) {
      return alert('Harga produk ini belum diatur dengan benar, cek data produk.')
    }

    const existing = cart.find(i => i.stockId === ss.id)
    if (existing && existing.quantity >= ss.stock) return alert('Stok Mentok!')

    setCart(prev => {
      const found = prev.find(i => i.stockId === ss.id)
      if (found) {
        return prev.map(i => i.stockId === ss.id ? { ...i, quantity: Math.min(ss.stock, i.quantity + 1) } : i)
      }
      return [...prev, {
        productId: product.id, stockId: ss.id, name: product.name,
        size: ss.Size.value, price: finalPrice, quantity: 1,
        maxStock: ss.stock, image: product.images?.[0]
      }]
    })
  }

  const handleProceedToCheckout = () => {
    if (cart.length === 0) return alert("Pilih produk dulu!")
    localStorage.setItem(CART_KEY, JSON.stringify(cart))
    localStorage.setItem(CART_TOKO_KEY, tokoId)
    localStorage.setItem(LAST_TOKO_KEY, tokoId)
    router.push('/admin/pos/checkout')
  }

  return (
    <div className="flex h-screen w-full bg-white text-black overflow-hidden font-sans">

      {/* 1. PANEL KERANJANG DI KIRI (RESPONSIVE FIXED) */}
      <aside className={`
        lg:block lg:w-100 transition-all duration-300
        ${isSidebarOpen ? 'lg:flex' : 'lg:hidden'}
      `}>
        <PanelKeranjang
          cart={cart}
          subtotal={subtotal}
          handleCheckout={handleProceedToCheckout}
          updateQty={(sid, delta) => {
            setCart(prev => prev.map(i => i.stockId === sid ? {...i, quantity: Math.min(i.maxStock, Math.max(1, i.quantity + delta))} : i))
          }}
          removeFromCart={(sid) => setCart(prev => prev.filter(i => i.stockId !== sid))}
          showMobileCart={isSidebarOpen}
          setShowMobileCart={setIsSidebarOpen}
        />
      </aside>

      {/* 2. AREA UTAMA */}
      <main className="flex-1 flex flex-col min-w-0 bg-gray-50/30">
        <header className="flex items-center gap-2 p-2 lg:px-8 border-b border-gray-100 bg-white sticky top-0 z-10">
          <button onClick={() => setIsSidebarOpen(!isSidebarOpen)} className="p-3 bg-black text-white rounded-xl shadow-lg shrink-0">
            <Menu size={20}/>
          </button>

          {/* PILIH TOKO */}
          {tokos.length > 0 && (
            <div className="flex shrink-0 border border-gray-200 rounded-xl overflow-hidden text-xs font-bold uppercase">
              {tokos.map((t) => (
                <button
                  key={t.id}
                  onClick={() => changeToko(t.id)}
                  className={`px-3 py-3.5 border-r border-gray-200 last:border-r-0 transition-colors ${
                    tokoId === t.id ? 'bg-black text-white' : 'bg-white text-gray-500 hover:bg-gray-50'
                  }`}
                >
                  <span className="sm:hidden">{t.name.replace(/toko\s*/i, 'T')}</span>
                  <span className="hidden sm:inline">{t.name}</span>
                </button>
              ))}
            </div>
          )}

          <div className="flex-1 max-w-xl relative min-w-0">
            <SearchIcon className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={16} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="CARI PRODUK..."
              className="w-full pl-12 pr-10 py-4 bg-gray-50 rounded-xl text-xs font-bold uppercase outline-none border-none"
            />
            {loading && (
              <Loader2 className="absolute right-4 top-1/2 -translate-y-1/2 text-gray-400 animate-spin" size={16} />
            )}
          </div>
        </header>

        <div className="flex-1 overflow-y-auto p-4 lg:p-8 custom-scrollbar">
          {error && (
            <div className="mb-4 bg-red-50 border border-red-100 text-red-600 rounded-2xl p-4 text-xs font-bold uppercase">
              {error}
            </div>
          )}
          <GridProduk
            products={products}
            searchTerm={searchTerm}
            setSearchTerm={setSearchTerm}
            addToCart={addToCart}
            hasMore={hasMoreProducts}
            onLoadMore={() => setProductLimit(prev => prev + PAGE_SIZE)}
          />
        </div>

        {/* FLOATING CART BUTTON (MOBILE ONLY) */}
        {!isSidebarOpen && cart.length > 0 && (
          <div className="lg:hidden fixed bottom-15 left-1/2 -translate-x-1/2 z-50 w-full">
            <button
              onClick={() => setIsSidebarOpen(true)}
              className="w-full bg-black text-white  p-5 shadow-2xl flex items-center justify-between"
            >
              <div className="flex items-center gap-3">
                <ShoppingCart size={20}/>
                <p className="text-sm font-bold tracking-tight">RP {subtotal.toLocaleString()}</p>
              </div>
              <span className="text-xs font-bold bg-white text-black px-2 py-1 rounded-md">{cart.length} ITEM</span>
            </button>
          </div>
        )}
      </main>

      <style jsx global>{`
        .custom-scrollbar::-webkit-scrollbar { width: 3px; }
        .custom-scrollbar::-webkit-scrollbar-thumb { background: #000; border-radius: 10px; }
      `}</style>
    </div>
  )
}