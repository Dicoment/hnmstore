'use client'

import { Fragment, useState, useEffect, useCallback, useMemo } from 'react'
import { ArrowLeft, Search, Loader2, RefreshCw, ImageIcon, Printer } from 'lucide-react'
import Link from 'next/link'
import Image from 'next/image'
import EmployeeFilter from '../../pos/components/EmployeeFilter'
import DateRangeFilter from '../../pos/components/DateRangeFilter'
import CleanupModal from '../../pos/components/CleanupModal'
import Pagination from '@/components/shop/Pagination'

export const dynamic = 'force-dynamic'

const PAGE_SIZE = 20
const TZ = 'Asia/Jakarta'

type Toko = { id: string; name: string }

// Label dan warna titik untuk tiap tipe mutasi
const TYPE_INFO: Record<string, { label: string; dot: string }> = {
  MASUK: { label: 'Masuk', dot: 'bg-emerald-500' },
  TERJUAL: { label: 'Terjual', dot: 'bg-blue-500' },
  RETUR: { label: 'Retur', dot: 'bg-amber-500' },
  KOREKSI: { label: 'Koreksi', dot: 'bg-zinc-400' },
}
const typeInfo = (t: string) => TYPE_INFO[t] ?? { label: t, dot: 'bg-zinc-400' }

const fmtDay = (d: string) =>
  new Date(d).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: TZ })
const fmtTime = (d: string) =>
  new Date(d).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', timeZone: TZ })
const dayKey = (d: string) => new Date(d).toLocaleDateString('en-CA', { timeZone: TZ })

function Delta({ oldStock, newStock }: { oldStock: number; newStock: number }) {
  const diff = newStock - oldStock
  if (diff === 0) return <span className="text-zinc-400 tabular-nums">0</span>
  return (
    <span className={`tabular-nums font-medium ${diff > 0 ? 'text-emerald-600' : 'text-red-600'}`}>
      {diff > 0 ? `+${diff}` : diff}
    </span>
  )
}

function Thumb({ images, size }: { images?: string[] | null; size: number }) {
  return (
    <div
      className="relative rounded bg-zinc-100 border border-zinc-200 overflow-hidden shrink-0"
      style={{ width: size, height: size }}
    >
      {images?.[0] ? (
        <Image src={`/uploads/${images[0]}`} alt="" fill className="object-cover" unoptimized />
      ) : (
        <div className="flex items-center justify-center h-full text-zinc-300"><ImageIcon size={14} /></div>
      )}
    </div>
  )
}

export default function HistoryStokPage() {
  const [logs, setLogs] = useState<any[]>([])
  const [loading, setLoading] = useState(true)
  const [searchInput, setSearchInput] = useState('')
  const [searchTerm, setSearchTerm] = useState('')
  const [employeeId, setEmployeeId] = useState('')
  const [tokoId, setTokoId] = useState('')
  const [tokos, setTokos] = useState<Toko[]>([])
  const [dateFrom, setDateFrom] = useState('')
  const [dateTo, setDateTo] = useState('')

  const [currentPage, setCurrentPage] = useState(1)
  const [totalData, setTotalData] = useState(0)

  // Daftar toko untuk tombol filter
  useEffect(() => {
    fetch('/api/vps-db', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sql: `SELECT id, name FROM public."Toko" ORDER BY sort_order, name`,
        params: []
      })
    })
      .then((r) => r.json())
      .then((res) => setTokos(res.data || []))
      .catch(console.error)
  }, [])

  // Jeda 0,4 detik setelah selesai mengetik, baru cari ke database
  useEffect(() => {
    const t = setTimeout(() => {
      setSearchTerm(searchInput)
      setCurrentPage(1)
    }, 400)
    return () => clearTimeout(t)
  }, [searchInput])

  const fetchLogs = useCallback(async () => {
    try {
      setLoading(true)
      const offset = (currentPage - 1) * PAGE_SIZE

      // Gambar diambil lewat subquery LIMIT 1 supaya log tidak berlipat
      // kalau ada beberapa produk dengan nama yang sama
      const sql = `
        SELECT 
          sl.*, 
          p.full_name,
          t.name AS toko_name,
          COUNT(*) OVER() AS full_count,
          (
            SELECT prod.images FROM public."Product" prod
            WHERE prod.name = sl.product_name
            LIMIT 1
          ) AS product_images
        FROM public."StockLog" sl
        LEFT JOIN public."Profiles" p ON sl.created_by = p.id
        LEFT JOIN public."Toko" t ON sl.toko_id = t.id
        WHERE sl.product_name ILIKE $1
          AND ($2::uuid IS NULL OR sl.created_by = $2::uuid)
          AND ($3::date IS NULL OR (sl.created_at AT TIME ZONE 'Asia/Jakarta')::date >= $3::date)
          AND ($4::date IS NULL OR (sl.created_at AT TIME ZONE 'Asia/Jakarta')::date <= $4::date)
          AND ($7::uuid IS NULL OR sl.toko_id = $7::uuid)
        ORDER BY sl.created_at DESC
        LIMIT $5 OFFSET $6
      `
      const res = await fetch('/api/vps-db', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          sql,
          params: [
            `%${searchTerm}%`,
            employeeId || null,
            dateFrom || null,
            dateTo || null,
            PAGE_SIZE,
            offset,
            tokoId || null
          ]
        })
      })
      const result = await res.json()
      const rows = result.data || []
      setLogs(rows)
      setTotalData(Number(rows[0]?.full_count) || 0)
    } catch (err) {
      console.error('Gagal sinkron history:', err)
      setLogs([])
      setTotalData(0)
    } finally {
      setLoading(false)
    }
  }, [searchTerm, employeeId, tokoId, dateFrom, dateTo, currentPage])

  useEffect(() => {
    fetchLogs()
  }, [fetchLogs])

  // Kelompokkan per hari (WIB)
  const groups = useMemo(() => {
    const out: { key: string; label: string; rows: any[] }[] = []
    logs.forEach((log) => {
      const key = dayKey(log.created_at)
      const last = out[out.length - 1]
      if (last && last.key === key) last.rows.push(log)
      else out.push({ key, label: fmtDay(log.created_at), rows: [log] })
    })
    return out
  }, [logs])

  const totalPages = Math.ceil(totalData / PAGE_SIZE)

  const btn =
    'inline-flex items-center justify-center gap-2 border border-zinc-300 bg-white text-zinc-800 px-3.5 py-2 rounded-md text-sm hover:bg-zinc-50 active:bg-zinc-100 transition-colors'

  return (
    <div className="min-h-screen bg-white text-zinc-900 font-sans w-full overflow-x-hidden pb-10">
      {/* BAR ATAS */}
      <div className="border-b border-zinc-200 px-4 lg:px-10 py-4 flex flex-wrap items-center justify-between gap-3 sticky top-0 z-40 bg-white print:hidden">
        <Link href="/admin/stok" className="inline-flex items-center gap-2 text-sm text-zinc-500 hover:text-zinc-900 transition-colors">
          <ArrowLeft size={16} /> Stok
        </Link>
        <div className="flex flex-wrap items-center gap-2">
          <CleanupModal
            target="stocklog"
            onDone={() => { if (currentPage === 1) fetchLogs(); else setCurrentPage(1) }}
          />
          <button onClick={() => window.print()} className={btn}>
            <Printer size={15} /> Cetak
          </button>
          <button onClick={fetchLogs} className={btn}>
            <RefreshCw size={14} className={loading ? 'animate-spin' : ''} /> Muat ulang
          </button>
        </div>
      </div>

      <div className="w-full px-4 lg:px-10 py-6 lg:py-8 space-y-6">
        {/* JUDUL */}
        <div>
          <h1 className="text-xl lg:text-2xl font-semibold tracking-tight">Riwayat mutasi stok</h1>
          <p className="text-sm text-zinc-500 mt-1">HnM Store · {totalData} catatan</p>
        </div>

        {/* FILTER */}
        <div className="space-y-3 print:hidden">
          {tokos.length > 0 && (
            <div className="inline-flex border border-zinc-300 rounded-md overflow-hidden text-sm">
              {[{ id: '', name: 'Semua toko' }, ...tokos].map((t) => (
                <button
                  key={t.id || 'all'}
                  onClick={() => { setTokoId(t.id); setCurrentPage(1) }}
                  className={`px-4 py-2 border-r border-zinc-300 last:border-r-0 transition-colors ${
                    tokoId === t.id ? 'bg-zinc-900 text-white' : 'bg-white text-zinc-700 hover:bg-zinc-50'
                  }`}
                >
                  {t.name}
                </button>
              ))}
            </div>
          )}

          <div className="flex flex-col xl:flex-row gap-3 w-full">
            <EmployeeFilter
              value={employeeId}
              onChange={(id) => { setEmployeeId(id); setCurrentPage(1) }}
            />
            <DateRangeFilter
              from={dateFrom}
              to={dateTo}
              onChange={(f, t) => { setDateFrom(f); setDateTo(t); setCurrentPage(1) }}
            />
            <div className="relative w-full xl:w-80 xl:ml-auto">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 text-zinc-400" size={16} />
              <input
                type="text"
                value={searchInput}
                placeholder="Cari nama produk"
                className="w-full pl-9 pr-3 py-2.5 border border-zinc-300 rounded-md text-sm outline-none focus:border-zinc-900 transition-colors"
                onChange={(e) => setSearchInput(e.target.value)}
              />
            </div>
          </div>
        </div>

        {/* LOADING */}
        {loading && (
          <div className="py-20 flex items-center justify-center gap-3 text-sm text-zinc-500">
            <Loader2 className="animate-spin" size={18} /> Memuat riwayat...
          </div>
        )}

        {!loading && logs.length === 0 && (
          <div className="py-24 text-center text-sm text-zinc-400 border border-dashed border-zinc-200 rounded-md">
            Belum ada catatan mutasi stok
          </div>
        )}

        {/* TABEL (desktop) */}
        {!loading && logs.length > 0 && (
          <div className="hidden lg:block border border-zinc-200 rounded-md overflow-hidden">
            <table className="w-full text-left text-sm">
              <thead className="bg-zinc-50 text-xs text-zinc-500 border-b border-zinc-200">
                <tr>
                  <th className="font-medium px-4 py-2.5 w-20">Jam</th>
                  <th className="font-medium px-4 py-2.5">Produk</th>
                  <th className="font-medium px-4 py-2.5">Toko</th>
                  <th className="font-medium px-4 py-2.5">Tipe</th>
                  <th className="font-medium px-4 py-2.5">Stok</th>
                  <th className="font-medium px-4 py-2.5">Oleh</th>
                </tr>
              </thead>
              <tbody>
                {groups.map((g) => (
                  <Fragment key={g.key}>
                    <tr className="bg-zinc-50/70 border-y border-zinc-200 print:break-after-avoid">
                      <td colSpan={6} className="px-4 py-2 text-xs font-medium text-zinc-600">{g.label}</td>
                    </tr>
                    {g.rows.map((log) => {
                      const info = typeInfo(log.type)
                      return (
                        <tr key={log.id} className="border-b border-zinc-100 last:border-b-0 hover:bg-zinc-50 print:break-inside-avoid">
                          <td className="px-4 py-3 text-zinc-500 tabular-nums">{fmtTime(log.created_at)}</td>
                          <td className="px-4 py-3">
                            <div className="flex items-center gap-3">
                              <Thumb images={log.product_images} size={36} />
                              <div className="min-w-0">
                                <div className="font-medium truncate max-w-64">{log.product_name}</div>
                                <div className="text-xs text-zinc-500">Ukuran {log.size_value}</div>
                              </div>
                            </div>
                          </td>
                          <td className="px-4 py-3 text-zinc-700">{log.toko_name || '-'}</td>
                          <td className="px-4 py-3">
                            <span className="inline-flex items-center gap-2 text-zinc-700">
                              <span className={`w-2 h-2 rounded-full ${info.dot}`} />
                              {info.label}
                            </span>
                          </td>
                          <td className="px-4 py-3">
                            <span className="tabular-nums text-zinc-500">{log.old_stock} → {log.new_stock}</span>
                            <span className="ml-3"><Delta oldStock={log.old_stock} newStock={log.new_stock} /></span>
                          </td>
                          <td className="px-4 py-3 text-zinc-700">{log.full_name || 'Sistem'}</td>
                        </tr>
                      )
                    })}
                  </Fragment>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {/* DAFTAR (HP) */}
        {!loading && logs.length > 0 && (
          <div className="lg:hidden space-y-5">
            {groups.map((g) => (
              <div key={g.key}>
                <p className="text-xs font-medium text-zinc-500 mb-2">{g.label}</p>
                <div className="border border-zinc-200 rounded-md divide-y divide-zinc-100">
                  {g.rows.map((log) => {
                    const info = typeInfo(log.type)
                    return (
                      <div key={log.id} className="flex items-center gap-3 p-3">
                        <Thumb images={log.product_images} size={44} />
                        <div className="min-w-0 flex-1">
                          <div className="text-sm font-medium truncate">{log.product_name}</div>
                          <div className="text-xs text-zinc-500 mt-0.5">
                            Ukuran {log.size_value} · {log.toko_name || '-'}
                          </div>
                          <div className="text-xs text-zinc-500 mt-0.5 flex items-center gap-1.5">
                            <span className={`w-1.5 h-1.5 rounded-full ${info.dot}`} />
                            {info.label} · {fmtTime(log.created_at)} · {log.full_name || 'Sistem'}
                          </div>
                        </div>
                        <div className="text-right shrink-0">
                          <div className="text-sm"><Delta oldStock={log.old_stock} newStock={log.new_stock} /></div>
                          <div className="text-xs text-zinc-400 tabular-nums mt-0.5">{log.old_stock} → {log.new_stock}</div>
                        </div>
                      </div>
                    )
                  })}
                </div>
              </div>
            ))}
          </div>
        )}

        {/* HALAMAN */}
        {!loading && totalData > 0 && (
          <div className="flex flex-col items-center gap-3 pt-2 print:hidden">
            <p className="text-xs text-zinc-500">
              Halaman {currentPage} dari {totalPages} · {totalData} catatan
            </p>
            <Pagination
              currentPage={currentPage}
              totalPages={totalPages}
              onChange={setCurrentPage}
              className=""
            />
          </div>
        )}
      </div>
    </div>
  )
}