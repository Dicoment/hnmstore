import { NextRequest, NextResponse } from 'next/server'
import { adminPool, getAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const METHODS = ['CASH', 'QRIS', 'TRANSFER', 'DANA', 'GOPAY', 'SHOPEEPAY']

// Error yang pesannya boleh ditampilkan ke kasir
class UserError extends Error {}

export async function POST(req: NextRequest) {
  const admin = await getAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Sesi login tidak valid, silakan login ulang.' }, { status: 401 })

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 })
  }

  const tokoId: string = body?.tokoId
  const customer = String(body?.customer ?? '').trim().slice(0, 100)
  const whatsapp = String(body?.whatsapp ?? '').trim().slice(0, 20)
  const isDebt = body?.isDebt === true
  const paymentMethod = String(body?.paymentMethod ?? '').trim().toUpperCase()
  const dueDate = typeof body?.dueDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(body.dueDate) ? body.dueDate : null
  const rawItems: any[] = Array.isArray(body?.items) ? body.items : []

  if (!UUID.test(tokoId ?? '')) return NextResponse.json({ error: 'Toko tidak valid' }, { status: 400 })
  if (admin.tokoId && admin.tokoId !== tokoId) {
    return NextResponse.json({ error: 'Akun ini tidak boleh berjualan di toko lain' }, { status: 403 })
  }
  if (!customer) return NextResponse.json({ error: 'Nama Seller/Pelanggan wajib diisi!' }, { status: 400 })
  if (isDebt && !dueDate) return NextResponse.json({ error: 'Pilih tanggal jatuh tempo!' }, { status: 400 })
  if (!isDebt && !METHODS.includes(paymentMethod)) {
    return NextResponse.json({ error: 'Pilih metode pembayaran!' }, { status: 400 })
  }
  if (rawItems.length === 0 || rawItems.length > 100) {
    return NextResponse.json({ error: 'Keranjang kosong atau terlalu banyak' }, { status: 400 })
  }

  // Satukan baris yang sama (kalau ada) dan cek isinya
  const merged = new Map<string, { stockId: string; quantity: number; price: number; image: string | null }>()
  for (const it of rawItems) {
    const qty = it?.quantity
    const price = Number(it?.price)
    if (!UUID.test(it?.stockId ?? '') || !Number.isInteger(qty) || qty < 1 || qty > 10000 || !Number.isFinite(price) || price <= 0) {
      return NextResponse.json({ error: 'Ada barang di keranjang yang tidak valid' }, { status: 400 })
    }
    const prev = merged.get(it.stockId)
    if (prev) prev.quantity += qty
    else merged.set(it.stockId, { stockId: it.stockId, quantity: qty, price, image: typeof it.image === 'string' ? it.image.slice(0, 300) : null })
  }
  // Urut tetap supaya dua kasir tidak saling mengunci
  const items = Array.from(merged.values()).sort((a, b) => a.stockId.localeCompare(b.stockId))

  const client = await adminPool.connect()
  try {
    await client.query('BEGIN')

    const cartForInvoice: any[] = []
    let subtotal = 0

    for (const it of items) {
      const r = await client.query(
        `SELECT pss.stock, pss."productId", pss.toko_id, p.name AS product_name, s.value AS size_value
         FROM public."ProductSizeStock" pss
         JOIN public."Product" p ON p.id = pss."productId"
         JOIN public."Size" s ON s.id = pss."sizeId"
         WHERE pss.id = $1
         FOR UPDATE OF pss`,
        [it.stockId]
      )
      const row = r.rows[0]
      if (!row) throw new UserError('Ada barang yang sudah tidak ditemukan, muat ulang halaman kasir.')
      if (row.toko_id !== tokoId) throw new UserError(`${row.product_name} bukan stok toko ini, muat ulang halaman kasir.`)
      if (row.stock < it.quantity) {
        throw new UserError(`Stok ${row.product_name} ukuran ${row.size_value} tidak cukup (sisa ${row.stock}).`)
      }

      await client.query(`UPDATE public."ProductSizeStock" SET stock = stock - $1 WHERE id = $2`, [it.quantity, it.stockId])

      await client.query(
        `INSERT INTO public."StockLog"
           (product_name, size_value, old_stock, new_stock, type, notes, created_by, toko_id, created_at)
         VALUES ($1, $2, $3, $4, 'TERJUAL', $5, $6, $7, NOW())`,
        [row.product_name, row.size_value, row.stock, row.stock - it.quantity, `Penjualan ke ${customer}`, admin.id, tokoId]
      )

      subtotal += it.price * it.quantity
      cartForInvoice.push({
        productId: row.productId,
        stockId: it.stockId,
        name: row.product_name,
        size: row.size_value,
        price: it.price,
        quantity: it.quantity,
        image: it.image,
      })
    }

    const discountRaw = Math.round(Number(body?.discount))
    const discount = Number.isFinite(discountRaw) && discountRaw > 0 ? Math.min(discountRaw, subtotal) : 0
    const total = Math.max(0, subtotal - discount)

    const trx = await client.query(
      `INSERT INTO public."Transactions"
         (customer, whatsapp, subtotal, discount, total, items, items_count, created_by, status,
          payment_status, due_date, payment_method, toko_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, 'SUCCESS', $9, $10, $11, $12)
       RETURNING id`,
      [
        customer,
        whatsapp,
        subtotal,
        discount,
        total,
        JSON.stringify(cartForInvoice),
        cartForInvoice.length,
        admin.id,
        isDebt ? 'HUTANG' : 'LUNAS',
        isDebt ? dueDate : null,
        isDebt ? 'HUTANG' : paymentMethod,
        tokoId,
      ]
    )

    await client.query('COMMIT')
    return NextResponse.json({ id: trx.rows[0].id, total })
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {})
    if (err instanceof UserError) return NextResponse.json({ error: err.message }, { status: 409 })
    console.error('❌ POST /api/admin/pos/checkout:', err.message)
    return NextResponse.json({ error: 'Checkout gagal, coba lagi.' }, { status: 500 })
  } finally {
    client.release()
  }
}