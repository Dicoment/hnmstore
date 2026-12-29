'use client'

import { useEffect, useState, useCallback, useMemo } from 'react'
import Image from 'next/image'
import Link from 'next/link'
import { 
  Plus, Search, Edit3, Trash2, Eye, Loader2, X, Save, 
  Square, CheckCircle2, ImageIcon, RefreshCw, Upload,
  CheckSquare, Zap
} from 'lucide-react'
import MediaLibraryModal from '@/components/admin/MediaLibraryModal'
import { uploadImage } from '@/lib/upload'
import Pagination from '@/components/shop/Pagination'
import ProductTypeSelect from '@/components/admin/ProductTypeSelect'
import DescriptionEditor from '@/components/admin/DescriptionEditor'
import { PRODUCT_TYPES } from '@/lib/product-types'

// --- DEFINISI INTERFACE ---
interface Brand { id: string; name: string }
interface Toko { id: string; name: string }

interface ProductSizeStock {
  id?: string
  stock: number
  sizeId: string
  toko_id: string
  Size?: { value: string }
}

interface Product {
  id: string
  name: string
  slug: string
  type?: string
  description: string
  price_regular: number
  price_promo: number | null
  brand_id: string
  model_id: string
  images: string[]
  createdAt: string
  Brand?: { name: string }
  Model?: { name: string }
  ProductSizeStock: ProductSizeStock[]
}

// Urutan ukuran: angka dulu, lalu S < M < L < XL < XXL
const SIZE_ORDER = ['S', 'M', 'L', 'XL', 'XXL']
const cmpSize = (a: string, b: string) => {
  const na = Number(a), nb = Number(b)
  const aNum = !isNaN(na), bNum = !isNaN(nb)
  if (aNum && bNum) return na - nb
  if (aNum) return -1
  if (bNum) return 1
  return SIZE_ORDER.indexOf(a) - SIZE_ORDER.indexOf(b)
}

// Chip stok per ukuran, mengikuti toko yang dipilih ('all' = dijumlahkan semua toko)
function StockChips({ p, filterToko, tokos }: { p: Product; filterToko: string; tokos: Toko[] }) {
  const rows = filterToko === 'all' ? p.ProductSizeStock : p.ProductSizeStock.filter((s) => s.toko_id === filterToko)
  const bySize = new Map<string, number>()
  rows.forEach((s) => {
    const v = s.Size?.value ?? '?'
    bySize.set(v, (bySize.get(v) || 0) + s.stock)
  })
  const chips = [...bySize.entries()].sort((a, b) => cmpSize(a[0], b[0]))

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap gap-1.5 max-w-sm">
        {chips.length === 0 && (
          <span className="text-[10px] font-bold uppercase tracking-widest text-gray-300">Belum ada stok</span>
        )}
        {chips.map(([v, n]) => (
          <span key={v} className={`px-2 py-1 rounded-md text-[10px] font-bold border ${n < 5 ? 'bg-red-50 border-red-100 text-red-600' : 'bg-gray-100 border-gray-200 text-gray-500'}`}>
            SZ {v}: {n}
          </span>
        ))}
      </div>
      {filterToko === 'all' && tokos.length > 0 && (
        <p className="text-[10px] font-bold uppercase tracking-widest text-gray-400">
          {tokos
            .map((t) => `${t.name}: ${p.ProductSizeStock.filter((s) => s.toko_id === t.id).reduce((a, s) => a + s.stock, 0)}`)
            .join(' · ')}
        </p>
      )}
    </div>
  )
}

export default function InventoryHnMStore() {
  const [products, setProducts] = useState<Product[]>([])
  const [brands, setBrands] = useState<Brand[]>([])
  const [tokos, setTokos] = useState<Toko[]>([])
  const [loading, setLoading] = useState(true)
  const [isSaving, setIsSaving] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [filterBrand, setFilterBrand] = useState('all')
  const [filterType, setFilterType] = useState('all')
  const [filterToko, setFilterToko] = useState('all')
  const [filterStock, setFilterStock] = useState<'all' | 'ready' | 'empty'>('all')
  const [selectedProduct, setSelectedProduct] = useState<Product | null>(null)
  const [existingImages, setExistingImages] = useState<any[]>([])
  const [showMediaModal, setShowMediaModal] = useState(false)
  const [selectedIds, setSelectedIds] = useState<string[]>([])
  const [isDeletingBulk, setIsDeletingBulk] = useState(false)
  const [uploading, setUploading] = useState(false)

  // --- STATE BARU: MODAL BULK EDIT ---
  const [showBulkModal, setShowBulkModal] = useState(false)
  const [bulkData, setBulkData] = useState({ price_regular: '', price_promo: '' })

  const [currentPage, setCurrentPage] = useState(1)
  const itemsPerPage = 10

  const fetchInitialData = useCallback(async () => {
    try {
      setLoading(true)
      const productQuery = `
        SELECT p.id, p.name, p.slug, p.type, p.description, p.price_regular, p.price_promo, p.images, p."brandId", p."modelId", p."createdAt", b.name as "brandName", m.name as "modelName",
        (SELECT json_agg(json_build_object('id', pss.id, 'stock', pss.stock, 'sizeId', pss."sizeId", 'toko_id', pss.toko_id, 'Size', json_build_object('value', s.value)))
         FROM public."ProductSizeStock" pss JOIN public."Size" s ON s.id = pss."sizeId" WHERE pss."productId" = p.id) as "vps_stocks"
        FROM public."Product" p
        LEFT JOIN public."Brand" b ON p."brandId" = b.id
        LEFT JOIN public."Model" m ON p."modelId" = m.id
        ORDER BY p."createdAt" DESC
      `;
      const [pRes, bRes, tRes, imgRes] = await Promise.all([
        fetch('/api/vps-db', { method: 'POST', body: JSON.stringify({ sql: productQuery }) }).then(r => r.json()),
        fetch('/api/vps-db', { method: 'POST', body: JSON.stringify({ sql: 'SELECT * FROM public."Brand" ORDER BY name ASC' }) }).then(r => r.json()),
        fetch('/api/shop/toko').then(r => r.json()),
        fetch('/api/media').then(r => r.json())
      ])
      const mapped = (pRes.data || []).map((p: any) => ({
        ...p,
        brand_id: p.brandId || "", 
        model_id: p.modelId || "",
        Brand: { name: p.brandName || "No Brand" },
        Model: { name: p.modelName || "No Model" },
        ProductSizeStock: p.vps_stocks || []
      }))
      setProducts(mapped); setBrands(bRes.data || []);
      setTokos(Array.isArray(tRes.data) ? tRes.data : [])
      if (imgRes.data) setExistingImages(imgRes.data)
    } catch (err) { console.error(err) } finally { setLoading(false) }
  }, [])

  useEffect(() => { fetchInitialData() }, [fetchInitialData])

  // --- FUNGSI BARU: LOGIK BULK UPDATE HARGA ---
  async function handleBulkUpdate(e: React.FormEvent) {
    e.preventDefault();
    if (!bulkData.price_regular && !bulkData.price_promo) return alert("Isi minimal satu kolom!");
    setIsSaving(true);
    try {
      let setClause = [];
      let params = [selectedIds];
      if (bulkData.price_regular) { setClause.push(`price_regular = $${params.length + 1}`); params.push(bulkData.price_regular as any); }
      if (bulkData.price_promo) { setClause.push(`price_promo = $${params.length + 1}`); params.push(bulkData.price_promo as any); }

      await fetch('/api/vps-db', {
        method: 'POST',
        body: JSON.stringify({
          sql: `UPDATE public."Product" SET ${setClause.join(', ')} WHERE id = ANY($1::uuid[])`,
          params: params
        })
      });

      alert(`Berhasil update ${selectedIds.length} produk!`);
      setShowBulkModal(false); setSelectedIds([]); setBulkData({ price_regular: '', price_promo: '' });
      fetchInitialData();
    } catch (err) { alert("Gagal update massal"); } finally { setIsSaving(false); }
  }

  async function handleDelete(id: string) {
    if(!confirm("Hapus item?")) return;
    await fetch('/api/vps-db', { method: 'POST', body: JSON.stringify({ sql: `DELETE FROM public."Product" WHERE id = $1`, params: [id] }) });
    fetchInitialData();
  }

  // Total stok produk pada toko yang dipilih ('all' = semua toko)
  const stockInScope = useCallback(
    (p: Product) =>
      (filterToko === 'all' ? p.ProductSizeStock : p.ProductSizeStock.filter((s) => s.toko_id === filterToko))
        .reduce((a, s) => a + s.stock, 0),
    [filterToko]
  )

  const filteredProducts = useMemo(() => {
    return products
      .filter(p => (p.name || '').toLowerCase().includes(searchTerm.toLowerCase()))
      .filter(p => filterBrand === 'all' || p.brand_id === filterBrand)
      .filter(p => filterType === 'all' || (p.type || 'sepatu') === filterType)
      .filter(p => filterStock === 'all' || (filterStock === 'ready' ? stockInScope(p) > 0 : stockInScope(p) <= 0))
  }, [products, searchTerm, filterBrand, filterType, filterStock, stockInScope])

  const totalPages = Math.ceil(filteredProducts.length / itemsPerPage)
  const displayProducts = useMemo(() => {
    const start = (currentPage - 1) * itemsPerPage
    return filteredProducts.slice(start, start + itemsPerPage)
  }, [filteredProducts, currentPage])

  const toggleSelect = (id: string) => {
    setSelectedIds(prev => prev.includes(id) ? prev.filter(i => i !== id) : [...prev, id])
  }

  const toggleSelectAll = () => {
    const currentDisplayIds = displayProducts.map(p => p.id)
    const allSelected = currentDisplayIds.every(id => selectedIds.includes(id))
    if (allSelected) {
      setSelectedIds(prev => prev.filter(id => !currentDisplayIds.includes(id)))
    } else {
      setSelectedIds(prev => [...new Set([...prev, ...currentDisplayIds])])
    }
  }

  async function handleBulkDelete() {
    if (!confirm(`Hapus ${selectedIds.length} produk?`)) return
    setIsDeletingBulk(true)
    try {
      await fetch('/api/vps-db', { 
        method: 'POST', 
        body: JSON.stringify({ 
          sql: `DELETE FROM public."Product" WHERE id = ANY($1::uuid[])`, 
          params: [selectedIds] 
        }) 
      })
      setSelectedIds([]); fetchInitialData()
    } finally { setIsDeletingBulk(false) }
  }

  const handleUploadFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    if (!e.target.files || !selectedProduct) return
    setUploading(true)
    try {
      const fileName = await uploadImage(e.target.files[0], selectedProduct.name)
      setSelectedProduct({ ...selectedProduct, images: [...(selectedProduct.images || []), fileName] })
    } catch (err: any) { alert(err.message || "Upload gagal!") } finally { setUploading(false) }
  }

  // Hanya data produk. Stok TIDAK disentuh di sini: atur lewat halaman Stok Produk (per toko, tercatat riwayatnya).
  async function handleFullUpdate(e: React.FormEvent) {
    e.preventDefault(); if (!selectedProduct) return; setIsSaving(true)
    try {
      const res = await fetch('/api/vps-db', {
        method: 'POST',
        body: JSON.stringify({
          sql: `UPDATE public."Product" SET name = $1, price_regular = $2, price_promo = $3, description = $4, "brandId" = $5, "modelId" = $6, images = $7, type = $9 WHERE id = $8`,
          params: [selectedProduct.name, selectedProduct.price_regular, selectedProduct.price_promo, selectedProduct.description, selectedProduct.brand_id, selectedProduct.model_id, selectedProduct.images, selectedProduct.id, selectedProduct.type || 'sepatu']
        })
      });
      const result = await res.json().catch(() => null)
      if (!res.ok || result?.error) throw new Error(result?.error || `HTTP ${res.status}`)
      alert('Berhasil Update!'); setSelectedProduct(null); fetchInitialData()
    } catch (err: any) { alert(err.message) } finally { setIsSaving(false) }
  }

  if (loading) return <div className="h-screen flex items-center justify-center bg-white text-black text-xs font-bold uppercase tracking-widest"><Loader2 className="animate-spin mr-3" size={24} /> Syncing...</div>

  return (
    <div className="min-h-screen bg-white text-black font-sans w-full pb-20 lg:pb-0">
      <div className="border-b border-gray-100 lg:px-10 py-6 flex flex-col md:flex-row items-center justify-between sticky top-10 z-40 bg-white w-full gap-4">
        <div className="space-y-1 text-center md:text-left">
          <p className="text-md text-gray-700 font-medium uppercase tracking-widest mt-1">Inventori Produk HnM Store</p>
        </div>
        <div className="flex items-center gap-3 w-full md:w-auto">
          {selectedIds.length > 0 && (
            <div className="flex gap-2 w-full md:w-auto">
              {/* TOMBOL BARU: BULK EDIT HARGA */}
              <button onClick={() => setShowBulkModal(true)} className="flex-1 md:flex-none bg-yellow-400 text-black px-5 py-3 lg:py-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-widest active:scale-95 transition-all shadow-lg hover:bg-yellow-500">
                <Zap size={14} fill="black" /> Bulk Harga ({selectedIds.length})
              </button>
              <button onClick={handleBulkDelete} disabled={isDeletingBulk} className="flex-1 md:flex-none bg-red-600 text-white px-5 py-3 lg:py-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-widest active:scale-95 shadow-lg">
                {isDeletingBulk ? <Loader2 className="animate-spin" size={14} /> : <Trash2 size={14} />} Hapus
              </button>
            </div>
          )}
          <Link href="/admin/produk/tambah" className="flex-1 md:flex-none bg-black text-white px-6 py-3 lg:py-4 rounded-xl text-xs font-bold flex items-center justify-center gap-2 uppercase tracking-widest active:scale-95 transition-all">
            <Plus size={16} /> Tambah Item
          </Link>
        </div>
      </div>

      <div className="w-full py-6 lg:py-8 space-y-6 lg:space-y-8">
        <div className="flex flex-col xl:flex-row gap-4 items-center bg-gray-50 p-4 rounded-2xl border border-gray-100 font-bold">
          <div className="relative flex-1 w-full">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-gray-400" size={18} />
            <input type="text" placeholder="Cari item di gudang..." className="w-full pl-12 pr-4 py-3 bg-white border border-gray-200 rounded-xl outline-none text-xs font-bold focus:ring-1 focus:ring-black transition-all text-black" onChange={(e) => { setSearchTerm(e.target.value); setCurrentPage(1) }} />
          </div>
          <div className="flex flex-wrap gap-2 w-full xl:w-auto">
            <select value={filterToko} className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-xs font-bold uppercase text-black outline-none" onChange={(e) => { setFilterToko(e.target.value); setCurrentPage(1) }}>
              <option value="all">Semua Toko</option>
              {tokos.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
            </select>
            <select value={filterStock} className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-xs font-bold uppercase text-black outline-none" onChange={(e) => { setFilterStock(e.target.value as 'all' | 'ready' | 'empty'); setCurrentPage(1) }}>
              <option value="all">Semua Stok</option>
              <option value="ready">Tersedia</option>
              <option value="empty">Stok Habis</option>
            </select>
            <select className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-xs font-bold uppercase text-black outline-none" onChange={(e) => { setFilterBrand(e.target.value); setCurrentPage(1) }}>
              <option value="all">Semua Brand</option>
              {brands.map(b => <option key={b.id} value={b.id}>{b.name}</option>)}
            </select>
            <select className="flex-1 bg-white border border-gray-200 rounded-xl px-4 py-3 text-xs font-bold uppercase text-black outline-none" onChange={(e) => { setFilterType(e.target.value); setCurrentPage(1) }}>
              <option value="all">Semua Tipe</option>
              {PRODUCT_TYPES.map(t => <option key={t.value} value={t.value}>{t.label}</option>)}
            </select>
            <button onClick={fetchInitialData} className="p-3 bg-black text-white rounded-xl active:scale-95 transition-all shadow-lg"><RefreshCw size={16} /></button>
          </div>
        </div>

        <div className="bg-white lg:border lg:border-gray-100 lg:rounded-xl overflow-hidden lg:shadow-sm">
          <div className="hidden lg:block">
            <table className="w-full text-left border-collapse">
              <thead className="bg-gray-50 text-xs font-bold text-gray-400 uppercase tracking-widest border-b">
                <tr>
                  <th className="pl-8 py-6 w-12">
                    <button onClick={toggleSelectAll}>
                      {displayProducts.length > 0 && displayProducts.every(p => selectedIds.includes(p.id)) ? <CheckSquare size={25} className="text-black" /> : <Square size={25} />}
                    </button>
                  </th>
                  <th className="px-6 py-6 text-black">Produk</th>
                  <th className="px-6 py-6 text-black">Varian & Stock</th>
                  <th className="px-6 py-6 text-black">Harga</th>
                  <th className="px-6 py-6 text-right text-black">Aksi</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-gray-50 text-black font-bold">
                {displayProducts.map((p) => (
                  <tr key={p.id} className={`group transition-all ${selectedIds.includes(p.id) ? 'bg-zinc-50' : 'hover:bg-gray-50'}`}>
                    <td className="pl-8 py-5">
                      <button onClick={() => toggleSelect(p.id)}>
                        {selectedIds.includes(p.id) ? <CheckCircle2 size={25} className="text-black" /> : <Square size={25} className="text-gray-200 group-hover:text-gray-400" />}
                      </button>
                    </td>
                    <td className="px-6 py-5">
                      <div className="flex items-center gap-4">
                        <div className="w-12 h-12 relative rounded-lg overflow-hidden bg-gray-100 border border-gray-200 shrink-0">
                          <Image src={p.images?.[0] ? `/uploads/${p.images[0]}` : '/placeholder.png'} alt={p.name} fill className="object-cover" unoptimized />
                        </div>
                        <div className="min-w-0">
                          <p className="text-xs font-bold uppercase truncate text-black">{p.name || 'NONAME'}</p>
                          <p className="text-[10px] text-gray-400 uppercase tracking-widest font-bold">{p.Brand?.name}</p>
                        </div>
                      </div>
                    </td>
                    <td className="px-6 py-5">
                      <StockChips p={p} filterToko={filterToko} tokos={tokos} />
                    </td>
                    <td className="px-6 py-5 text-xs text-black font-bold">
                      {/* HARGA CORET DI TABEL ADMIN */}
                      <div className="flex flex-col gap-1">
                        {p.price_promo && Number(p.price_promo) > 0 ? (
                          <>
                            <p className="text-red-600 font-bold">RP {(Number(p.price_regular) - Number(p.price_promo)).toLocaleString('id-ID')}</p>
                            <p className="text-zinc-400 line-through text-[10px]">RP {Number(p.price_regular).toLocaleString('id-ID')}</p>
                          </>
                        ) : (
                          <p className="text-black font-bold">RP {Number(p.price_regular || 0).toLocaleString('id-ID')}</p>
                        )}
                      </div>
                    </td>
                    <td className="px-6 py-5 text-right">
                      <div className="flex justify-end gap-2">
                        <Link href={`/produk/${p.slug}`} target="_blank" className="p-3 bg-white border border-gray-100 rounded-xl hover:bg-black hover:text-white transition-all shadow-sm text-black"><Eye size={14}/></Link>
                        <button onClick={() => setSelectedProduct(p)} className="p-3 bg-white border border-gray-100 rounded-xl hover:bg-black hover:text-white transition-all shadow-sm text-black"><Edit3 size={14}/></button>
                        <button onClick={() => handleDelete(p.id)} className="p-3 bg-white border border-red-50 rounded-xl hover:bg-red-600 hover:text-white text-red-400 transition-all shadow-sm"><Trash2 size={14}/></button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="lg:hidden space-y-4">
            {displayProducts.map((p) => (
              <div key={p.id} className={`p-4 rounded-2xl border transition-all ${selectedIds.includes(p.id) ? 'bg-zinc-50 border-black' : 'bg-white border-gray-100 shadow-sm'}`}>
                <div className="flex items-start gap-4 text-black">
                  <button onClick={() => toggleSelect(p.id)} className="mt-1">
                    {selectedIds.includes(p.id) ? <CheckCircle2 size={25} className="text-black" /> : <Square size={25} className="text-gray-200" />}
                  </button>
                  <div className="w-16 h-16 relative rounded-xl overflow-hidden bg-gray-50 border border-gray-100 shrink-0">
                    <Image src={p.images?.[0] ? `/uploads/${p.images[0]}` : '/placeholder.png'} alt={p.name} fill className="object-cover" unoptimized />
                  </div>
                  <div className="flex-1 min-w-0">
                    <h3 className="text-xs font-bold uppercase truncate text-black">{p.name || 'NONAME'}</h3>
                    <p className="text-[10px] text-gray-400 font-bold uppercase tracking-widest">{p.Brand?.name}</p>
                    <p className="text-xs font-bold text-black mt-1">Rp {(p.price_regular || 0).toLocaleString()}</p>
                  </div>
                </div>
                <div className="mt-4 border-t border-gray-50 pt-4">
                  <StockChips p={p} filterToko={filterToko} tokos={tokos} />
                </div>
                <div className="mt-4 flex gap-2">
                  <Link href={`/produk/${p.slug}`} target="_blank" className="flex-1 flex justify-center items-center py-3 bg-gray-50 rounded-xl text-black border border-gray-100 transition-all"><Eye size={16}/></Link>
                  <button onClick={() => setSelectedProduct(p)} className="flex-1 flex justify-center items-center py-3 bg-gray-50 rounded-xl text-black border border-gray-100 transition-all"><Edit3 size={16}/></button>
                  <button onClick={() => handleDelete(p.id)} className="flex-1 flex justify-center items-center py-3 bg-red-50 rounded-xl text-red-600 border border-red-100 transition-all"><Trash2 size={16}/></button>
                </div>
              </div>
            ))}
          </div>
        </div>

        <div className="flex flex-col sm:flex-row items-center justify-between gap-6 pb-10 text-black">
          <p className="text-xs font-bold text-gray-400 uppercase tracking-widest shrink-0">
            {filteredProducts.length === 0
              ? 'Tidak ada produk untuk filter ini'
              : `Showing ${(currentPage - 1) * itemsPerPage + 1} to ${Math.min(currentPage * itemsPerPage, filteredProducts.length)} of ${filteredProducts.length} items`}
          </p>
          <Pagination currentPage={currentPage} totalPages={totalPages} onChange={setCurrentPage} className="" />
        </div>
      </div>

      {/* --- MODAL BULK EDIT HARGA --- */}
      {showBulkModal && (
        <div className="fixed inset-0 z-100 flex items-center justify-center p-4">
          <div className="absolute inset-0 bg-black/80 backdrop-blur-md" onClick={() => setShowBulkModal(false)} />
          <form onSubmit={handleBulkUpdate} className="relative bg-white w-full max-w-md rounded-3xl overflow-hidden shadow-2xl flex flex-col font-bold">
            <div className="p-8 border-b border-gray-100 flex justify-between items-center bg-yellow-400 text-black">
              <h2 className="text-xl font-black uppercase tracking-tight leading-none"><Zap size={24} className="inline mr-2 fill-black"/> Bulk Edit Harga</h2>
              <button type="button" onClick={() => setShowBulkModal(false)} className="p-2 bg-black/10 rounded-xl hover:bg-black/20"><X size={20}/></button>
            </div>
            <div className="p-8 space-y-6">
              <p className="text-[10px] text-gray-400 uppercase tracking-widest">Update massal untuk {selectedIds.length} produk. Kosongkan kolom yang tidak ingin diubah.</p>
              <div className="space-y-2">
                <label className="text-[10px] uppercase text-zinc-400 tracking-widest">Harga Normal Baru</label>
                <input type="number" value={bulkData.price_regular} onChange={(e) => setBulkData({...bulkData, price_regular: e.target.value})} className="w-full p-5 bg-gray-50 border border-gray-100 rounded-2xl outline-none focus:ring-1 focus:ring-black text-black" placeholder="Contoh: 280000" />
              </div>
              <div className="space-y-2">
                <label className="text-[10px] uppercase text-red-600 tracking-widest">Potongan Promo Baru</label>
                <input type="number" value={bulkData.price_promo} onChange={(e) => setBulkData({...bulkData, price_promo: e.target.value})} className="w-full p-5 bg-gray-50 border border-gray-100 rounded-2xl outline-none focus:ring-1 focus:ring-red-500 text-red-600" placeholder="Contoh: 20000" />
              </div>
              <button type="submit" disabled={isSaving} className="w-full py-6 bg-black text-white rounded-2xl font-black text-xs uppercase tracking-widest shadow-xl flex items-center justify-center gap-4 active:scale-95 transition-all">
                {isSaving ? <Loader2 className="animate-spin" size={24} /> : <Save size={24} />} Update {selectedIds.length} Produk
              </button>
            </div>
          </form>
        </div>
      )}

      {/* --- MODAL EDITOR SATUAN (DESKRIPSI TETAP ADA) --- */}
      {selectedProduct && (
        <div className="fixed inset-0 z-50 flex justify-end">
          <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setSelectedProduct(null)} />
          <div className="relative w-full md:max-w-xl bg-white h-full shadow-2xl flex flex-col overflow-hidden text-black font-bold">
            <div className="p-6 lg:p-8 border-b border-gray-100 flex justify-between items-center bg-white sticky top-0 z-10 text-black">
              <div className="space-y-1">
                <h2 className="text-xl lg:text-2xl font-bold uppercase tracking-tight">Editor Produk</h2>
                <p className="text-xs text-gray-400 font-medium uppercase tracking-widest">Update Data Produk di Gudang</p>
              </div>
              <button onClick={() => setSelectedProduct(null)} className="p-2.5 bg-gray-50 rounded-xl hover:bg-red-500 hover:text-white transition-all text-black"><X size={24} /></button>
            </div>

            <div className="flex-1 overflow-y-auto p-6 lg:p-8 space-y-8 lg:space-y-10 pb-32 bg-white text-black font-bold">
              <div className="space-y-4">
                <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block">Galeri Produk</label>
                <div className="grid grid-cols-3 gap-3">
                  {selectedProduct.images?.map((img, i) => (
                    <div key={i} className="relative aspect-square rounded-xl overflow-hidden border border-gray-100 bg-gray-50 group">
                      <Image src={`/uploads/${img}`} fill className="object-cover" alt="p" unoptimized />
                      <button type="button" onClick={() => setSelectedProduct({...selectedProduct, images: selectedProduct.images.filter((_, idx) => idx !== i)})} className="absolute top-1 right-1 bg-black text-white p-1.5 rounded-lg opacity-0 group-hover:opacity-100 transition-all shadow-xl hover:bg-red-600"><X size={12}/></button>
                    </div>
                  ))}
                  <label className="aspect-square flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl hover:border-black transition-all cursor-pointer group">
                    <Upload size={20} className={uploading ? "animate-bounce" : "text-gray-300"} />
                    <span className="text-[10px] font-bold mt-1 uppercase tracking-widest text-gray-400">New Photo</span>
                    <input type="file" className="hidden" onChange={handleUploadFile} accept="image/*" />
                  </label>
                  <button type="button" onClick={() => setShowMediaModal(true)} className="aspect-square flex flex-col items-center justify-center border-2 border-dashed border-gray-200 rounded-xl hover:border-black transition-all group text-black">
                    <ImageIcon size={20} className="text-gray-300 group-hover:text-black" />
                    <span className="text-[10px] font-bold mt-1 uppercase tracking-widest text-gray-400 group-hover:text-black">Library</span>
                  </button>
                </div>
              </div>

              <div className="space-y-6">
                <div className="space-y-2 border-b border-gray-100 focus-within:border-black transition-all pb-2 text-black">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block">Nama Produk</label>
                  <input type="text" value={selectedProduct.name} onChange={(e) => setSelectedProduct({...selectedProduct, name: e.target.value})} className="w-full outline-none font-bold text-xl uppercase tracking-tighter bg-transparent text-black" />
                </div>
                
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block">Tipe Produk</label>
                  <ProductTypeSelect value={selectedProduct.type || 'sepatu'} onChange={(v) => setSelectedProduct({...selectedProduct, type: v})} />
                </div>

                {/* DESKRIPSI PRODUK */}
                <div className="space-y-2">
                  <label className="text-xs font-bold text-gray-400 uppercase tracking-widest block">Deskripsi Produk</label>
                  <DescriptionEditor
                    value={selectedProduct.description || ''}
                    onChange={(v) => setSelectedProduct({...selectedProduct, description: v})}
                  />
                </div>
                
                {/* STOK PER TOKO (hanya tampil; atur stok di halaman Stok Produk) */}
                <div className="space-y-4">
                  <label className="text-xs font-bold uppercase tracking-widest block text-black">Stok per toko</label>
                  <div className="space-y-3">
                    {tokos.map((t) => {
                      const rows = selectedProduct.ProductSizeStock
                        .filter((s) => s.toko_id === t.id)
                        .sort((a, b) => cmpSize(a.Size?.value ?? '', b.Size?.value ?? ''))
                      return (
                        <div key={t.id} className="bg-gray-50 p-4 rounded-xl border border-gray-100">
                          <p className="text-xs font-bold uppercase mb-2">{t.name}</p>
                          <div className="flex flex-wrap gap-1.5">
                            {rows.length === 0 && (
                              <span className="text-[10px] font-bold uppercase tracking-widest text-gray-300">Belum ada stok</span>
                            )}
                            {rows.map((s, i) => (
                              <span key={i} className={`px-2 py-1 rounded-md text-[10px] font-bold border ${s.stock < 5 ? 'bg-red-50 border-red-100 text-red-600' : 'bg-white border-gray-200 text-gray-500'}`}>
                                SZ {s.Size?.value}: {s.stock}
                              </span>
                            ))}
                          </div>
                        </div>
                      )
                    })}
                    <Link href="/admin/stok" className="block w-full py-4 border-2 border-dashed border-gray-100 rounded-xl text-xs text-center font-bold uppercase text-gray-400 hover:border-black hover:text-black transition-all">
                      Atur stok di halaman Stok Produk
                    </Link>
                  </div>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  <div className="space-y-2 text-black">
                    <label className="text-xs font-bold uppercase text-gray-400 tracking-widest block">Harga Normal</label>
                    <input type="number" value={selectedProduct.price_regular} onChange={(e) => setSelectedProduct({...selectedProduct, price_regular: parseInt(e.target.value)})} className="w-full bg-gray-50 border border-gray-100 p-4 rounded-xl outline-none focus:ring-1 focus:ring-black font-bold text-lg text-black" />
                  </div>
                  <div className="space-y-2 text-black">
                    <label className="text-xs font-bold uppercase text-gray-400 tracking-widest block">Harga Promo (Potongan)</label>
                    <input type="number" value={selectedProduct.price_promo || 0} onChange={(e) => setSelectedProduct({...selectedProduct, price_promo: parseInt(e.target.value)})} className="w-full bg-gray-50 border border-red-100 p-4 rounded-xl outline-none focus:ring-1 focus:ring-red-500 font-bold text-lg text-red-600" />
                  </div>
                </div>
              </div>
            </div>

            <div className="p-6 lg:p-8 bg-white border-t border-gray-100 sticky bottom-15 text-black font-bold">
              <button type="submit" onClick={handleFullUpdate} disabled={isSaving} className="w-full py-5 bg-black rounded-xl font-bold text-xs uppercase tracking-widest shadow-xl flex items-center justify-center gap-4 active:scale-95 transition-all text-white">
                {isSaving ? <Loader2 className="animate-spin" size={20} /> : <Save size={20} />} Update Item Katalog
              </button>
            </div>
          </div>
        </div>
      )}

<MediaLibraryModal
        open={showMediaModal}
        files={existingImages}
        selected={selectedProduct?.images ?? []}
        onToggle={(fileName) => {
          if (!selectedProduct) return
          const has = selectedProduct.images.includes(fileName)
          setSelectedProduct({
            ...selectedProduct,
            images: has ? selectedProduct.images.filter(u => u !== fileName) : [...selectedProduct.images, fileName],
          })
        }}
        onClose={() => setShowMediaModal(false)}
        title="Cloud Library"
      />
    </div>
  )
}