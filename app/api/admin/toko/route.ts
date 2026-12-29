import { NextRequest, NextResponse } from 'next/server'
import { adminPool, getAdmin } from '@/lib/admin-auth'

export const dynamic = 'force-dynamic'

const MAPS_HOSTS = ['maps.app.goo.gl', 'goo.gl', 'google.com', 'www.google.com', 'maps.google.com', 'g.co']

// Terima link Google Maps atau koordinat "lat,lng". Kosong = null.
function normMaps(raw: unknown): { value: string | null; error?: string } {
  const v = String(raw ?? '').trim()
  if (!v) return { value: null }
  if (v.length > 500) return { value: null, error: 'Link peta terlalu panjang' }

  const coord = v.match(/^(-?\d{1,3}(?:\.\d+)?)\s*,\s*(-?\d{1,3}(?:\.\d+)?)$/)
  if (coord) {
    const lat = Number(coord[1])
    const lng = Number(coord[2])
    if (lat < -90 || lat > 90 || lng < -180 || lng > 180) {
      return { value: null, error: 'Koordinat tidak valid' }
    }
    return { value: `${lat},${lng}` }
  }

  try {
    const u = new URL(v)
    if (u.protocol !== 'https:' && u.protocol !== 'http:') throw new Error()
    if (!MAPS_HOSTS.includes(u.hostname)) {
      return { value: null, error: 'Link harus dari Google Maps (maps.app.goo.gl atau google.com/maps)' }
    }
    return { value: u.toString() }
  } catch {
    return { value: null, error: 'Isi dengan link Google Maps atau koordinat, contoh: -6.5897, 110.6718' }
  }
}

export async function GET(req: NextRequest) {
  try {
    const admin = await getAdmin(req)
    if (!admin) return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 })

    const r = await adminPool.query(
      `SELECT id, name, slug, address, whatsapp, maps_url
       FROM "Toko"
       ORDER BY sort_order, name`
    )
    return NextResponse.json({ data: r.rows })
  } catch (err: any) {
    console.error('❌ GET /api/admin/toko:', err.message)
    return NextResponse.json({ error: 'Gagal memuat data toko' }, { status: 500 })
  }
}

export async function PUT(req: NextRequest) {
  try {
    const admin = await getAdmin(req)
    if (!admin) return NextResponse.json({ error: 'Tidak diizinkan' }, { status: 401 })
    if (admin.role === 'KARYAWAN') {
      return NextResponse.json({ error: 'Hanya admin yang boleh mengubah pengaturan toko' }, { status: 403 })
    }

    const body = await req.json()
    const id = String(body.id ?? '')
    if (!/^[0-9a-f-]{36}$/i.test(id)) {
      return NextResponse.json({ error: 'ID toko tidak valid' }, { status: 400 })
    }

    const name = String(body.name ?? '').trim()
    if (!name || name.length > 50) {
      return NextResponse.json({ error: 'Nama toko wajib diisi (maksimal 50 huruf)' }, { status: 400 })
    }

    const address = String(body.address ?? '').trim()
    if (address.length > 300) {
      return NextResponse.json({ error: 'Alamat maksimal 300 huruf' }, { status: 400 })
    }

    let whatsapp: string | null = null
    const waRaw = String(body.whatsapp ?? '').replace(/[\s\-+()]/g, '')
    if (waRaw) {
      if (!/^\d+$/.test(waRaw)) {
        return NextResponse.json({ error: 'Nomor WhatsApp hanya boleh angka' }, { status: 400 })
      }
      whatsapp = waRaw.startsWith('0') ? '62' + waRaw.slice(1) : waRaw
      if (whatsapp.length < 9 || whatsapp.length > 15) {
        return NextResponse.json({ error: 'Nomor WhatsApp harus 9 sampai 15 angka' }, { status: 400 })
      }
    }

    const maps = normMaps(body.maps_url)
    if (maps.error) return NextResponse.json({ error: maps.error }, { status: 400 })

    const r = await adminPool.query(
      `UPDATE "Toko"
       SET name = $2, address = $3, whatsapp = $4, maps_url = $5
       WHERE id = $1
       RETURNING id, name, slug, address, whatsapp, maps_url`,
      [id, name, address || null, whatsapp, maps.value]
    )
    if (r.rowCount === 0) return NextResponse.json({ error: 'Toko tidak ditemukan' }, { status: 404 })

    return NextResponse.json({ ok: true, data: r.rows[0] })
  } catch (err: any) {
    console.error('❌ PUT /api/admin/toko:', err.message)
    return NextResponse.json({ error: 'Gagal menyimpan' }, { status: 500 })
  }
}