import { NextRequest, NextResponse } from 'next/server'
import { adminPool, getAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// GET: daftar toko beserta alamat dan WhatsApp
export async function GET(req: NextRequest) {
  const admin = await getAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })

  try {
    const r = await adminPool.query(
      `SELECT id, name, slug, address, whatsapp FROM public."Toko" ORDER BY sort_order, name`
    )
    return NextResponse.json({ data: r.rows })
  } catch (err: any) {
    console.error('❌ GET /api/admin/toko:', err.message)
    return NextResponse.json({ error: 'Gagal memuat data toko' }, { status: 500 })
  }
}

// PUT: ubah nama, alamat, WhatsApp satu toko
export async function PUT(req: NextRequest) {
  const admin = await getAdmin(req)
  if (!admin) return NextResponse.json({ error: 'Sesi login tidak valid' }, { status: 401 })
  if (admin.role === 'KARYAWAN') {
    return NextResponse.json({ error: 'Hanya admin/pemilik yang boleh mengubah data toko' }, { status: 403 })
  }

  let body: any
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: 'Data tidak valid' }, { status: 400 })
  }

  const id: string = body?.id
  const name = String(body?.name ?? '').trim()
  const address = String(body?.address ?? '').trim()
  let whatsapp = String(body?.whatsapp ?? '').replace(/\D/g, '')

  if (!UUID.test(id ?? '')) return NextResponse.json({ error: 'Toko tidak valid' }, { status: 400 })
  if (!name || name.length > 50) return NextResponse.json({ error: 'Nama toko wajib diisi (maks 50 huruf)' }, { status: 400 })
  if (address.length > 300) return NextResponse.json({ error: 'Alamat terlalu panjang (maks 300 huruf)' }, { status: 400 })

  // 0812... atau 812... dijadikan 62812...
  if (whatsapp.startsWith('0')) whatsapp = '62' + whatsapp.slice(1)
  if (whatsapp && (whatsapp.length < 9 || whatsapp.length > 15)) {
    return NextResponse.json({ error: 'Nomor WhatsApp tidak valid' }, { status: 400 })
  }

  try {
    const r = await adminPool.query(
      `UPDATE public."Toko" SET name = $2, address = $3, whatsapp = $4 WHERE id = $1
       RETURNING id, name, slug, address, whatsapp`,
      [id, name, address || null, whatsapp || null]
    )
    if (r.rowCount === 0) return NextResponse.json({ error: 'Toko tidak ditemukan' }, { status: 404 })
    return NextResponse.json({ data: r.rows[0] })
  } catch (err: any) {
    console.error('❌ PUT /api/admin/toko:', err.message)
    return NextResponse.json({ error: 'Gagal menyimpan data toko' }, { status: 500 })
  }
}