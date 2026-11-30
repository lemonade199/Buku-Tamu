'use client';

import React, { useState, useEffect, useCallback } from 'react';
import api from '@/lib/api';
import { Search, ChevronDown, RefreshCw, ShieldAlert, ArrowLeft, AlertTriangle } from 'lucide-react';
import { useAuth } from '@/hooks/useAuth';
import Link from 'next/link';
import PassRack from '@/components/PassRack';

interface PassMonitoringItem {
  id_visitor: number;
  no_pass: string;
  guest_name: string;
  institution: string;
  check_in_time: string;
  check_out_time: string;
  handed_over_by: string;
  received_by: string;
  status: 'Menunggu' | 'Dipakai' | 'Selesai';
  date?: string;
}

interface PassCounts {
  available: number;
  pending: number;
  in_use: number;
  warning_limit?: number;
  is_warning?: boolean;
}

function MonitoringPassPage() {
  const { user, loading: authLoading } = useAuth();
  const hasAccess = user?.permissions?.includes('*') || user?.permissions?.includes('pass.read');

  const [items, setItems] = useState<PassMonitoringItem[]>([]);
  const [counts, setCounts] = useState<PassCounts>({ available: 0, pending: 0, in_use: 0 });
  const [loading, setLoading] = useState(true);
  // Angka kartu baru ditampilkan setelah data pertama berhasil dimuat, supaya tidak sempat terbaca "0" dan memicu peringatan stok.
  const [loaded, setLoaded] = useState(false);
  const [loadFailed, setLoadFailed] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');

  const [selectedStatus, setSelectedStatus] = useState('Semua status');
  const [statusFilterOpen, setStatusFilterOpen] = useState(false);

  const [selectedReceptionist, setSelectedReceptionist] = useState('Semua resepsionis');
  const [receptionistFilterOpen, setReceptionistFilterOpen] = useState(false);
  const [receptionistOptions, setReceptionistOptions] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const pageSize = 20;

  // Daftar resepsionis dari database: akun aktif berperan resepsionis, sama seperti filter di halaman Laporan.
  useEffect(() => {
    api
      .get<{ success: boolean; data: string[] }>('/auth/receptionists')
      .then((res) => setReceptionistOptions(res.data.data || []))
      .catch((err) => console.error('Gagal mengambil daftar resepsionis:', err));
  }, []);

  const fetchMonitoringData = useCallback(async () => {
    if (!hasAccess) {
      setLoading(false);
      return;
    }
    try {
      const res = await api.get<{
        success: boolean;
        counts: PassCounts;
        data: PassMonitoringItem[];
      }>('/pass/monitoring?limit=500');

      if (res.data.counts) {
        setCounts(res.data.counts);
      }
      setItems(res.data.data || []);
      setLoaded(true);
      setLoadFailed(false);
    } catch {
      // Tidak menyuntikkan data palsu agar operator tidak terkecoh
      setLoadFailed(true);
    } finally {
      setLoading(false);
    }
  }, [hasAccess]);

  useEffect(() => {
    fetchMonitoringData();
    const interval = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      fetchMonitoringData();
    }, 5000);

    const onVisibilityChange = () => {
      if (typeof document !== 'undefined' && !document.hidden) {
        fetchMonitoringData();
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [fetchMonitoringData]);

  // Nama yang benar-benar tercatat menyerahkan atau menerima kartu ikut dimasukkan, supaya filter selalu cocok dengan tabel.
  const receptionistChoices = Array.from(
    new Set(
      [...receptionistOptions, ...items.map((i) => i.handed_over_by)].filter(
        (n): n is string => Boolean(n) && n !== '-'
      )
    )
  ).sort((a, b) => a.localeCompare(b, 'id'));

  // Monitoring hanya untuk kartu yang sedang dipegang tamu. Kunjungan selesai sudah ada di halaman Laporan.
  const activeItems = items.filter((item) => item.status !== 'Selesai');

  const filteredItems = activeItems.filter((item) => {
    const term = searchTerm.toLowerCase().trim();
    const matchesSearch =
      !term ||
      item.no_pass.toLowerCase().includes(term) ||
      item.guest_name.toLowerCase().includes(term) ||
      item.institution.toLowerCase().includes(term);

    const matchesStatus =
      selectedStatus === 'Semua status' || item.status === selectedStatus;

    const matchesReceptionist =
      selectedReceptionist === 'Semua resepsionis' ||
      item.handed_over_by.toLowerCase() === selectedReceptionist.toLowerCase();

    return matchesSearch && matchesStatus && matchesReceptionist;
  });

  // Tamu yang masuk sebelum hari ini diberi tanggal di depan jamnya, supaya kartu yang lupa dikembalikan mudah terlihat.
  const pad = (n: number) => String(n).padStart(2, '0');
  const now = new Date();
  const todayStr = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  const checkInLabel = (item: PassMonitoringItem) =>
    item.date && item.date !== todayStr
      ? `${item.date.slice(8, 10)}/${item.date.slice(5, 7)} ${item.check_in_time}`
      : item.check_in_time;

  useEffect(() => {
    setPage(1);
  }, [searchTerm, selectedStatus, selectedReceptionist]);

  const totalPages = Math.max(1, Math.ceil(filteredItems.length / pageSize));
  const paginatedItems = filteredItems.slice((page - 1) * pageSize, page * pageSize);

  const stockLow = loaded && counts.available <= (counts.warning_limit ?? 5);
  const countLabel = (n: number) => (loaded ? n : '–');

  if (!authLoading && !hasAccess) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[450px] text-center p-8 bg-white rounded-2xl border border-gray-200 shadow-sm max-w-xl mx-auto mt-12 animate-fadeIn">
        <div className="w-16 h-16 rounded-full bg-red-100 text-[#8A001A] flex items-center justify-center mb-4">
          <ShieldAlert className="w-8 h-8" />
        </div>
        <h2 className="text-xl font-bold text-gray-900 mb-2">Akses Ditolak</h2>
        <p className="text-sm text-gray-600 mb-6 leading-relaxed">
          Akun Anda tidak memiliki izin untuk mengakses halaman <strong>Monitoring Kartu Pass</strong>. Hubungi Administrator sistem jika Anda membutuhkan hak akses ini.
        </p>
        <Link
          href="/dashboard"
          className="inline-flex items-center space-x-2 bg-[#8A001A] hover:bg-[#6D0015] text-white px-5 py-2.5 rounded-xl font-medium text-sm transition shadow-sm"
        >
          <ArrowLeft className="w-4 h-4" />
          <span>Kembali ke Dashboard</span>
        </Link>
      </div>
    );
  }

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      <div className="flex items-center justify-between">
        <h1 className="text-2xl sm:text-3xl font-bold text-[#3B0A11] tracking-tight">
          Monitoring Kartu Pass
        </h1>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            fetchMonitoringData();
          }}
          className="inline-flex items-center space-x-1.5 px-3 py-1.5 bg-white border border-gray-300 rounded-full text-xs font-semibold text-gray-700 hover:bg-gray-50 shadow-2xs transition-colors cursor-pointer"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-[#8A001A]' : ''}`} />
          <span>Segarkan</span>
        </button>
      </div>

      {loadFailed && !loaded && (
        <div role="alert" className="p-4 rounded-xl border border-red-200 bg-red-50 text-red-800 text-xs md:text-sm">
          Data kartu pass belum bisa dimuat. Periksa koneksi, lalu klik <span className="font-semibold">Segarkan</span>.
        </div>
      )}

      {stockLow && (
        <div className="p-4 rounded-xl border border-amber-300 bg-amber-50 text-amber-900 flex items-start space-x-3 shadow-2xs animate-fadeIn">
          <AlertTriangle className="w-5 h-5 text-amber-600 shrink-0 mt-0.5" />
          <div className="text-xs md:text-sm leading-relaxed">
            <span className="font-bold">Peringatan Stok Kartu Pass:</span> Sisa kartu pass yang tersedia di rak hanya tersisa <span className="font-extrabold text-[#8A001A]">{counts.available}</span> kartu (batas minimum: {counts.warning_limit ?? 5}). Harap segera ingatkan pengunjung untuk mengembalikan kartu pass.
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-5 max-w-3xl">
        <div
          className={`bg-white rounded-2xl py-4 px-5 border shadow-sm flex items-center ${
            stockLow ? 'border-amber-400 ring-2 ring-amber-300/50' : 'border-gray-200'
          }`}
        >
          <div className="min-w-0 w-full">
            <div className="flex items-center justify-between gap-2">
              <span className="text-sm font-medium text-gray-600 block">Tersedia</span>
              {stockLow && (
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-amber-100 text-amber-900 border border-amber-300">
                  Stok Menipis
                </span>
              )}
            </div>
            <span className="text-3xl sm:text-4xl font-bold text-[#8A001A] mt-1 block tabular-nums">
              {countLabel(counts.available)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl py-4 px-5 border border-gray-200 shadow-sm flex items-center">
          <div className="min-w-0">
            <span className="text-sm font-medium text-gray-600 block">
              Menunggu
            </span>
            <span className="text-3xl sm:text-4xl font-bold text-[#8A001A] mt-1 block tabular-nums">
              {countLabel(counts.pending)}
            </span>
          </div>
        </div>

        <div className="bg-white rounded-2xl py-4 px-5 border border-gray-200 shadow-sm flex items-center">
          <div className="min-w-0">
            <span className="text-sm font-medium text-gray-600 block">
              Dipakai
            </span>
            <span className="text-3xl sm:text-4xl font-bold text-[#8A001A] mt-1 block tabular-nums">
              {countLabel(counts.in_use)}
            </span>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-3 pt-2">
        <div className="relative w-full sm:w-64">
          <Search className="w-4 h-4 text-gray-500 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => setSearchTerm(e.target.value)}
            placeholder="Cari nama / no. pass"
            aria-label="Cari nama atau nomor pass"
            className="w-full bg-white border border-gray-300 rounded-full pl-11 pr-4 py-1.5 text-xs text-gray-800 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A] shadow-xs font-medium"
          />
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setStatusFilterOpen(!statusFilterOpen)}
            className="inline-flex items-center space-x-2 bg-white border border-gray-300 rounded-full px-4 py-1.5 text-xs font-semibold text-gray-800 shadow-xs hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <span>{selectedStatus}</span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-700 ml-1" />
          </button>

          {statusFilterOpen && (
            <div className="absolute left-0 mt-2 py-1 bg-white border border-gray-300 rounded-2xl shadow-xl z-20 w-40 text-xs">
              {['Semua status', 'Menunggu', 'Dipakai'].map((s) => (
                <button
                  key={s}
                  type="button"
                  onClick={() => {
                    setSelectedStatus(s);
                    setStatusFilterOpen(false);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-gray-100 font-medium text-gray-800 cursor-pointer"
                >
                  {s}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setReceptionistFilterOpen(!receptionistFilterOpen)}
            className="inline-flex items-center space-x-2 bg-white border border-gray-300 rounded-full px-4 py-1.5 text-xs font-semibold text-gray-800 shadow-xs hover:bg-gray-50 transition-colors cursor-pointer"
          >
            <span>{selectedReceptionist}</span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-700 ml-1" />
          </button>

          {receptionistFilterOpen && (
            <div className="absolute left-0 mt-2 py-1 bg-white border border-gray-300 rounded-2xl shadow-xl z-20 w-52 max-h-60 overflow-y-auto text-xs">
              {['Semua resepsionis', ...receptionistChoices].map((r) => (
                <button
                  key={r}
                  type="button"
                  onClick={() => {
                    setSelectedReceptionist(r);
                    setReceptionistFilterOpen(false);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-gray-100 font-medium text-gray-800 cursor-pointer"
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Layar HP: kartu bertumpuk supaya status dan resepsionis tidak terdorong ke luar layar. */}
      <ul className="md:hidden space-y-3" aria-label="Kartu yang sedang dipegang tamu">
        {loading && items.length === 0 ? (
          <li className="bg-white rounded-2xl border border-[#E8DCCB] p-6 text-center text-xs text-gray-500">
            Memuat data monitoring kartu pass...
          </li>
        ) : paginatedItems.length > 0 ? (
          paginatedItems.map((r) => (
            <li key={r.id_visitor} className="bg-white rounded-2xl border border-[#E8DCCB] shadow-sm p-4">
              <div className="flex items-start gap-3">
                <span className="shrink-0 inline-block bg-[#4A000E] text-white font-extrabold text-xs px-3.5 py-0.5 rounded-full min-w-[36px] text-center">
                  {r.no_pass}
                </span>
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-semibold text-gray-900 break-words">{r.guest_name}</p>
                  <p className="text-xs text-gray-700 break-words">{r.institution}</p>
                </div>
                <span
                  className={`shrink-0 inline-block px-3 py-0.5 text-white text-[11px] font-bold rounded-full ${
                    r.status === 'Menunggu' ? 'bg-[#D97706]' : 'bg-[#6B0014]'
                  }`}
                >
                  {r.status}
                </span>
              </div>
              <dl className="mt-3 grid grid-cols-2 gap-2 text-xs">
                <div>
                  <dt className="text-gray-500">Jam masuk</dt>
                  <dd className="font-medium text-gray-800 tabular-nums">{checkInLabel(r)}</dd>
                </div>
                <div className="min-w-0">
                  <dt className="text-gray-500">Resepsionis</dt>
                  <dd className="font-medium text-gray-800 break-words">{r.handed_over_by}</dd>
                </div>
              </dl>
            </li>
          ))
        ) : (
          <li className="bg-white rounded-2xl border border-[#E8DCCB] p-6 text-center text-xs text-gray-500">
            {activeItems.length === 0
              ? 'Tidak ada kartu yang sedang dipegang tamu.'
              : 'Tidak ada kartu pass yang cocok dengan filter pencarian.'}
          </li>
        )}
      </ul>

      <div className="hidden md:block overflow-x-auto bg-white rounded-2xl border border-[#E8DCCB] shadow-sm">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-gray-400">
              <th scope="col" className="py-3 px-3 text-xs font-semibold text-gray-600">No. pass</th>
              <th scope="col" className="py-3 px-3 text-xs font-semibold text-gray-600">Tamu</th>
              <th scope="col" className="py-3 px-3 text-xs font-semibold text-gray-600">Instansi</th>
              <th scope="col" className="py-3 px-3 text-xs font-semibold text-gray-600">Jam masuk</th>
              <th scope="col" className="py-3 px-3 text-xs font-semibold text-gray-600">Resepsionis</th>
              <th scope="col" className="py-3 px-3 text-xs font-semibold text-gray-600 text-center">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-300/80 text-xs text-gray-800">
            {loading && items.length === 0 ? (
              <tr>
                <td colSpan={6} className="py-12 text-center text-gray-500 font-medium">
                  <div className="w-6 h-6 border-2 border-[#8A001A] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <span>Memuat data monitoring kartu pass...</span>
                </td>
              </tr>
            ) : paginatedItems.length > 0 ? (
              paginatedItems.map((r) => (
                <tr key={r.id_visitor} className="hover:bg-black/5 transition-colors">
                  <td className="py-3 px-3">
                    <span className="inline-block bg-[#4A000E] text-white font-extrabold text-xs px-3.5 py-0.5 rounded-full shadow-2xs min-w-[36px] text-center">
                      {r.no_pass}
                    </span>
                  </td>

                  <td className="py-3 px-3 font-semibold text-gray-900 whitespace-nowrap">
                    {r.guest_name}
                  </td>

                  <td className="py-3 px-3 text-gray-800 font-medium">
                    {r.institution}
                  </td>

                  <td className="py-3 px-3 font-medium text-gray-800 whitespace-nowrap tabular-nums">
                    {checkInLabel(r)}
                  </td>

                  <td className="py-3 px-3 text-gray-800 font-medium whitespace-nowrap">
                    {r.handed_over_by}
                  </td>


                  <td className="py-3 px-3 text-center whitespace-nowrap">
                    {r.status === 'Menunggu' ? (
                      <span className="inline-block px-4 py-0.5 bg-[#D97706] text-white text-[11px] font-bold rounded-full min-w-[80px] text-center shadow-2xs">
                        Menunggu
                      </span>
                    ) : (
                      <span className="inline-block px-4 py-0.5 bg-[#6B0014] text-white text-[11px] font-bold rounded-full min-w-[80px] text-center shadow-2xs">
                        Dipakai
                      </span>
                    )}
                  </td>
                </tr>
              ))
            ) : (
              <tr>
                <td colSpan={6} className="py-12 text-center text-gray-500 font-medium">
                  {activeItems.length === 0
                    ? 'Tidak ada kartu yang sedang dipegang tamu.'
                    : 'Tidak ada kartu pass yang cocok dengan filter pencarian.'}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {filteredItems.length > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-600 px-1">
          <span>
            Menampilkan {(page - 1) * pageSize + 1}–{Math.min(page * pageSize, filteredItems.length)} dari {filteredItems.length} entri
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1}
              className="px-3.5 py-1.5 bg-white border border-gray-300 rounded-full font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              Sebelumnya
            </button>
            <span className="font-semibold text-gray-800 px-2 tabular-nums">
              Halaman {page} / {totalPages}
            </span>
            <button
              type="button"
              onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
              disabled={page >= totalPages}
              className="px-3.5 py-1.5 bg-white border border-gray-300 rounded-full font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Resepsionis melihat rak kartu pass, admin tetap melihat tabel monitoring.
export default function PassPage() {
  const { user } = useAuth();
  return user?.role_code === 'ADMIN' ? <MonitoringPassPage /> : <PassRack />;
}
