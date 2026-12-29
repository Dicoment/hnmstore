import { NextResponse } from 'next/server'
import { getTokos } from '@/lib/shop-server'

export const dynamic = 'force-dynamic'

// Data toko untuk halaman publik (nama, alamat, WhatsApp)
export async function GET() {
  try {
    const data = await getTokos()
    return NextResponse.json({ data })
  } catch (err: any) {
    console.error('❌ /api/shop/toko:', err.message)
    return NextResponse.json({ data: [], error: 'Gagal memuat data toko' }, { status: 500 })
  }
}