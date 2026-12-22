import { NextRequest, NextResponse } from 'next/server'
import { adminPool, getAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET: semua produk + stok tiap toko (satu kali ambil, pindah tab toko tanpa loading)
export async function GET(req: NextRequest) {
  const admin = await getAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const tokos = (
      await adminPool.query(`SELECT id, name, slug FROM public."Toko" ORDER BY sort_order, name`)
    ).rows

    const products = (
      await adminPool.query(`
        SELECT
          p.id, p.name, p.images, p.type,
          b.id AS brand_id, b.name AS brand_name,
          json_agg(
            json_build_object('sizeId', s.id, 'value', s.value, 'stocks', COALESCE(st.stocks, '{}'::json))
            ORDER BY
              CASE WHEN s.value ~ '^[0-9]+$' THEN s.value::int END,
              array_position(ARRAY['XS','S','M','L','XL','XXL','XXXL'], s.value),
              s.value
          ) AS sizes
        FROM public."Product" p
        JOIN public."Brand" b ON b.id = p."brandId"
        JOIN (SELECT DISTINCT "productId", "sizeId" FROM public."ProductSizeStock") ps ON ps."productId" = p.id
        JOIN public."Size" s ON s.id = ps."sizeId"
        LEFT JOIN LATERAL (
          SELECT json_object_agg(x.toko_id, x.stock) AS stocks
          FROM public."ProductSizeStock" x
          WHERE x."productId" = p.id AND x."sizeId" = s.id
        ) st ON true
        GROUP BY p.id, b.id
        ORDER BY p.name
      `)
    ).rows

    return NextResponse.json({
      me: { id: admin.id, name: admin.name, role: admin.role, tokoId: admin.tokoId },
      tokos,
      products,
    })
  } catch (err: any) {
    console.error('❌ GET /api/admin/stok:', err.message)
    return NextResponse.json({ error: 'Gagal memuat stok' }, { status: 500 })
  }
}

// POST: simpan perubahan stok satu toko; stok dan riwayat tersimpan bersamaan
export async function POST(req: NextRequest) {
  const admin = await getAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Sesi login tidak valid' }, { status: 401 })

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 })
  }

  const tokoId: string = body?.tokoId
  const changes: any[] = Array.isArray(body?.changes) ? body.changes : []

  if (!UUID.test(tokoId ?? '')) return NextResponse.json({ error: 'Toko tidak valid' }, { status: 400 })
  if (admin.tokoId && admin.tokoId !== tokoId) {
    return NextResponse.json({ error: 'Akun ini tidak boleh mengubah stok toko lain' }, { status: 403 })
  }
  if (changes.length === 0) return NextResponse.json({ saved: 0 })
  if (changes.length > 500) return NextResponse.json({ error: 'Terlalu banyak perubahan sekaligus' }, { status: 400 })

  for (const c of changes) {
    const ok =
      UUID.test(c?.productId ?? '') &&
      UUID.test(c?.sizeId ?? '') &&
      Number.isInteger(c?.stock) &&
      c.stock >= 0 &&
      c.stock <= 100000
    if (!ok) return NextResponse.json({ error: 'Ada data stok yang tidak valid' }, { status: 400 })
  }

  const client = await adminPool.connect()
  try {
    const toko = await client.query(`SELECT 1 FROM public."Toko" WHERE id = $1`, [tokoId])
    if (toko.rowCount === 0) return NextResponse.json({ error: 'Toko tidak ditemukan' }, { status: 400 })

    await client.query('BEGIN')
    let saved = 0

    for (const c of changes) {
      const cur = await client.query(
        `SELECT stock FROM public."ProductSizeStock"
         WHERE "productId" = $1 AND "sizeId" = $2 AND toko_id = $3 FOR UPDATE`,
        [c.productId, c.sizeId, tokoId]
      )
      const oldStock: number = cur.rows[0]?.stock ?? 0
      if (oldStock === c.stock) continue

      const info = await client.query(
        `SELECT p.name AS product_name, s.value AS size_value
         FROM public."Product" p, public."Size" s
         WHERE p.id = $1 AND s.id = $2`,
        [c.productId, c.sizeId]
      )
      if (info.rowCount === 0) throw new Error('Produk atau ukuran tidak ditemukan')

      await client.query(
        `INSERT INTO public."ProductSizeStock" ("productId", "sizeId", toko_id, stock)
         VALUES ($1, $2, $3, $4)
         ON CONFLICT ("productId", "sizeId", toko_id) DO UPDATE SET stock = EXCLUDED.stock`,
        [c.productId, c.sizeId, tokoId, c.stock]
      )

      await client.query(
        `INSERT INTO public."StockLog"
           (product_name, size_value, old_stock, new_stock, type, notes, created_by, toko_id, created_at)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8, NOW())`,
        [
          info.rows[0].product_name,
          info.rows[0].size_value,
          oldStock,
          c.stock,
          c.stock > oldStock ? 'MASUK' : 'KOREKSI',
          'Penyesuaian stok manual',
          admin.id,
          tokoId,
        ]
      )
      saved++
    }

    await client.query('COMMIT')
    return NextResponse.json({ saved })
  } catch (err: any) {
    await client.query('ROLLBACK').catch(() => {})
    console.error('❌ POST /api/admin/stok:', err.message)
    return NextResponse.json({ error: 'Gagal menyimpan stok' }, { status: 500 })
  } finally {
    client.release()
  }
}