import { NextRequest } from 'next/server'
import { Pool } from 'pg'
import { jwtVerify } from 'jose'

export const adminPool = new Pool({
  connectionString: process.env.DATABASE_URL,
  max: 5,
  connectionTimeoutMillis: 5000,
  ssl: false,
})

export type AdminUser = {
  id: string
  name: string
  role: string | null
  tokoId: string | null // kosong = boleh mengelola semua toko
}

// Baca cookie login, lalu ambil data akun dari tabel Profiles
export async function getAdmin(req: NextRequest): Promise<AdminUser | null> {
  const token = req.cookies.get('session-token')?.value
  const jwtSecret = process.env.JWT_SECRET
  if (!token || !jwtSecret) return null

  try {
    const { payload } = await jwtVerify(token, new TextEncoder().encode(jwtSecret))
    const p = payload as Record<string, any>
    const id: string | null = p.id ?? p.sub ?? p.userId ?? p.user_id ?? null
    const email: string | null = p.email ?? null
    if (!id && !email) return null

    const r = id
      ? await adminPool.query(
          `SELECT id, full_name, role, toko_id FROM public."Profiles" WHERE id = $1 LIMIT 1`,
          [id]
        )
      : await adminPool.query(
          `SELECT id, full_name, role, toko_id FROM public."Profiles" WHERE email = $1 LIMIT 1`,
          [email]
        )
    const row = r.rows[0]
    if (!row) return null

    return { id: row.id, name: row.full_name, role: row.role ?? null, tokoId: row.toko_id ?? null }
  } catch {
    return null
  }
}