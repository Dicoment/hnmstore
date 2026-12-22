'use client'

import { useState, useEffect } from 'react'
import { CheckCircle2, Loader2, ShoppingBag } from 'lucide-react'
import { useRouter } from 'next/navigation'

const CART_KEY = 'hnm_temp_cart'
const CART_TOKO_KEY = 'hnm_temp_toko'

export default function CheckoutPage() {
  const router = useRouter()
  const [cart, setCart] = useState<any[]>([])
  const [tokoId, setTokoId] = useState('')
  const [tokoName, setTokoName] = useState('')
  const [customerName, setCustomerName] = useState('')
  const [whatsapp, setWhatsapp] = useState('')
  const [discount, setDiscount] = useState(0)
  const [paymentMethod, setPaymentMethod] = useState('')
  const [isDebt, setIsDebt] = useState(false)
  const [dueDate, setDueDate] = useState('')
  const [isProcessing, setIsProcessing] = useState(false)

  useEffect(() => {
    try {
      const saved = localStorage.getItem(CART_KEY)
      const savedToko = localStorage.getItem(CART_TOKO_KEY)
      if (!saved || !savedToko) {
        router.push('/admin/pos')
        return
      }
      setCart(JSON.parse(saved))
      setTokoId(savedToko)
    } catch {
      router.push('/admin/pos')
    }
  }, [router])

  // Nama toko untuk ditampilkan
  useEffect(() => {
    if (!tokoId) return
    fetch('/api/vps-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ sql: `SELECT name FROM public."Toko" WHERE id = $1`, params: [tokoId] })
    })
      .then((r) => r.json())
      .then((res) => setTokoName(res.data?.[0]?.name || ''))
      .catch(console.error)
  }, [tokoId])

  const subtotal = cart.reduce((sum, item) => sum + (item.price * item.quantity), 0)
  const total = Math.max(0, subtotal - discount)

  const handleFinish = async () => {
    if (isProcessing) return
    if (!customerName) return alert("Nama Seller/Pelanggan wajib diisi!")
    if (isDebt && !dueDate) return alert("Pilih tanggal jatuh tempo!")
    if (!isDebt && !paymentMethod) return alert("Pilih metode pembayaran!")

    setIsProcessing(true)
    try {
      // Semua proses (potong stok, mutasi, transaksi) dikerjakan server dalam satu transaksi
      const res = await fetch('/api/admin/pos/checkout', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          tokoId,
          customer: customerName,
          whatsapp,
          discount,
          isDebt,
          dueDate: dueDate || null,
          paymentMethod,
          items: cart.map((i) => ({
            stockId: i.stockId,
            quantity: i.quantity,
            price: i.price,
            image: i.image ?? null,
          })),
        }),
      })
      const json = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(json.error || 'Checkout gagal')

      alert("Transaksi Sukses & Mutasi Tercatat!")
      localStorage.removeItem(CART_KEY)
      localStorage.removeItem(CART_TOKO_KEY)
      router.push(isDebt ? '/admin/pos/hutang' : '/admin/pos/riwayat')
    } catch (e: any) {
      console.error(e)
      alert("Checkout Gagal: " + (e?.message || ''))
    } finally {
      setIsProcessing(false)
    }
  }

  return (
    <div className="min-h-screen bg-white text-black font-sans relative">
      <div className="max-w-7xl mx-auto p-5 lg:p-12 pb-32 lg:pb-12">

        <div className="grid grid-cols-1 lg:grid-cols-12 text-center gap-10">
          <div className="lg:col-span-12 space-y-2">
            <h1 className='lg:text-4xl text-3xl font-bold text-gray-800'>Halaman Checkout</h1>
            {tokoName && (
              <p className="text-xs font-bold uppercase tracking-widest text-gray-400">Penjualan di {tokoName}</p>
            )}
          </div>
          {/* FORM INPUT */}
          <div className="lg:col-span-8 space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <label className="text-xs font-bold uppercase text-gray-700 tracking-widest">Nama Seller</label>
                <input type="text" value={customerName} onChange={(e)=>setCustomerName(e.target.value)} placeholder="NAMA..." className="w-full px-5 py-4 bg-gray-50 rounded-2xl text-sm font-bold outline-none border-none shadow-sm"/>
              </div>
              <div className="space-y-3">
                <label className="text-xs font-bold uppercase text-gray-700 tracking-widest">WhatsApp</label>
                <input type="text" value={whatsapp} onChange={(e)=>setWhatsapp(e.target.value)} placeholder="6281..." className="w-full px-5 py-4 bg-gray-50 rounded-2xl text-sm font-bold outline-none border-none shadow-sm"/>
              </div>
            </div>

            <div onClick={() => setIsDebt(!isDebt)} className={`p-6 border rounded-3xl cursor-pointer transition-all ${isDebt ? 'bg-red-50 border-red-100' : 'bg-gray-50 border-gray-100'}`}>
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-4">
                  <div className={`w-12 h-7 rounded-full relative transition-colors ${isDebt ? 'bg-red-600' : 'bg-gray-200'}`}>
                    <div className={`absolute top-1 left-1 bg-white rounded-full h-5 w-5 transition-transform ${isDebt ? 'translate-x-5' : 'translate-x-0'}`}></div>
                  </div>
                  <span className={`text-sm font-bold uppercase ${isDebt ? 'text-red-600' : 'text-gray-400'}`}>Hutang Seller</span>
                </div>
                {isDebt && <input type="date" value={dueDate} onClick={(e)=>e.stopPropagation()} onChange={(e)=>setDueDate(e.target.value)} className="bg-white px-3 py-2 rounded-xl text-xs font-bold outline-none border border-red-100 uppercase"/>}
              </div>
            </div>

            {!isDebt && (
              <div className="space-y-4">
                <label className="text-xs font-bold uppercase text-gray-400 tracking-widest">Metode Bayar</label>
                <div className="grid grid-cols-3 gap-3">
                  {['CASH', 'QRIS', 'TRANSFER', 'DANA', 'GOPAY', 'SHOPEEPAY'].map(m => (
                    <button key={m} onClick={()=>setPaymentMethod(m)} className={`py-4 rounded-xl text-[10px] font-bold border transition-all ${paymentMethod === m ? 'bg-black text-white border-black shadow-md' : 'bg-white border-gray-100'}`}>{m}</button>
                  ))}
                </div>
              </div>
            )}

            <div className="space-y-3">
              <label className="text-xs font-bold uppercase text-gray-400 tracking-widest">Diskon (Rp)</label>
              <input type="number" value={discount} onChange={(e)=>setDiscount(Math.max(0, Number(e.target.value) || 0))} className="w-full px-5 py-4 bg-gray-50 rounded-2xl text-sm font-bold outline-none border-none shadow-sm text-red-600"/>
            </div>

            <div className="space-y-4">
               <label className="text-xs font-bold uppercase text-gray-400 tracking-widest flex justify-between">
                 <span>Ringkasan Barang</span>
                 <span>{cart.length} Item</span>
               </label>
               <div className="bg-gray-50 rounded-2xl p-5 space-y-3">
                  {cart.map((it, i) => (
                    <div key={i} className="flex justify-between items-center border-b border-gray-200/50 pb-2">
                      <p className="text-xs font-bold uppercase truncate max-w-50">{it.name} <span className="ml-2 text-gray-400 text-[10px]">SZ {it.size}</span></p>
                      <p className="text-xs font-bold">RP {(it.price * it.quantity).toLocaleString()}</p>
                    </div>
                  ))}
               </div>
            </div>
          </div>

          {/* SIDEBAR TOTAL */}
          <div className="hidden lg:block lg:col-span-4">
            <div className="sticky top-10 bg-gray-50 p-8 rounded-xl border border-gray-100 shadow-sm space-y-6">
              <h2 className="text-xs font-bold uppercase tracking-widest text-gray-400 flex items-center gap-3">
                <ShoppingBag size={18}/> Total Pembayaran
              </h2>
              <div className="space-y-4 border-b border-gray-200 pb-6">
                <div className="flex justify-between text-sm font-bold text-gray-500 uppercase"><span>Subtotal</span><span>RP {subtotal.toLocaleString()}</span></div>
                <div className="flex justify-between text-sm font-bold text-red-500 uppercase"><span>Diskon</span><span>-RP {discount.toLocaleString()}</span></div>
              </div>
              <div className="flex justify-between items-end">
                <span className="text-xs font-bold uppercase">Total Akhir</span>
                <span className="text-3xl font-bold tracking-tighter">RP {total.toLocaleString()}</span>
              </div>
              <button
                disabled={isProcessing} onClick={handleFinish}
                className={`w-full py-6 rounded-3xl font-bold text-xs uppercase tracking-widest transition-all active:scale-95 shadow-xl ${isDebt ? 'bg-red-600 text-white shadow-red-100' : 'bg-black text-white'}`}
              >
                {isProcessing ? <Loader2 className="animate-spin mx-auto" size={20}/> : (isDebt ? 'SIMPAN PIUTANG' : 'SELESAIKAN ORDER')}
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* MOBILE FOOTER */}
      <div className="fixed bottom-15 left-0 right-0 bg-white border-t border-gray-100 px-4 py-8 z-50 lg:hidden shadow-[0_-8px_30px_rgb(0,0,0,0.08)]">
        <div className="flex items-center justify-between gap-4">
          <div className="flex flex-col">
            <span className="text-[10px] font-bold text-gray-400 uppercase tracking-widest">Total Akhir</span>
            <span className="text-lg font-bold tracking-tighter">RP {total.toLocaleString()}</span>
          </div>
          <button
            disabled={isProcessing} onClick={handleFinish}
            className={`flex-1 py-4 rounded-2xl font-bold text-xs uppercase tracking-widest transition-all active:scale-95 shadow-lg flex items-center justify-center gap-2 ${isDebt ? 'bg-red-600 text-white' : 'bg-black text-white'}`}
          >
            {isProcessing ? <Loader2 className="animate-spin" size={16}/> : <CheckCircle2 size={16}/>}
            {isDebt ? 'SIMPAN' : 'KONFIRMASI'}
          </button>
        </div>
      </div>
    </div>
  )
}