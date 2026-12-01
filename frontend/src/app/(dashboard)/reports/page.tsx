'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { formatJam, parseServerDate } from '@/lib/datetime';
import api, { getVisitorPhotoUrl } from '@/lib/api';
import { useAuth } from '@/hooks/useAuth';
import { VisitorItem } from '@/types';
import MonthlyVisitsChart from '@/components/MonthlyVisitsChart';
import {
  Search,
  Calendar,
  ChevronDown,
  User,
  X,
  CheckCircle2,
  AlertCircle,
  Pencil,
} from 'lucide-react';
import { useAutoDismiss } from '@/hooks/useAutoDismiss';

export default function ReportsPage() {
  const { user } = useAuth();
  const perms = user?.permissions || [];
  const canEditVisitor =
    perms.includes('*') ||
    perms.includes('master.manage') ||
    perms.includes('visitors.create') ||
    perms.includes('visitors.update') ||
    perms.includes('visitors.manage');

  const [visitors, setVisitors] = useState<VisitorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [searchTerm, setSearchTerm] = useState('');
  const [dateFilterOpen, setDateFilterOpen] = useState(false);
  const [receptionistFilterOpen, setReceptionistFilterOpen] = useState(false);
  const [selectedReceptionist, setSelectedReceptionist] = useState<string>('Semua resepsionis');

  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [dateError, setDateError] = useState('');

  const [previewPhotoUrl, setPreviewPhotoUrl] = useState<string | null>(null);
  const [downloadingExport, setDownloadingExport] = useState<'excel' | 'pdf' | null>(null);

  const [receptionistOptions, setReceptionistOptions] = useState<string[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const limit = 20;
  const [feedback, setFeedback] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  useAutoDismiss(feedback, () => setFeedback(null));

  const [editingVisitor, setEditingVisitor] = useState<VisitorItem | null>(null);
  const [editFullname, setEditFullname] = useState('');
  const [editInstitution, setEditInstitution] = useState('');
  const [editPurpose, setEditPurpose] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const openEditModal = (v: VisitorItem) => {
    setEditingVisitor(v);
    setEditFullname(v.fullname || '');
    setEditInstitution(v.institution || '');
    setEditPurpose(v.purpose || '');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingVisitor || !editFullname.trim()) return;
    setSavingEdit(true);
    setFeedback(null);
    try {
      const res = await api.put(`/visitors/${editingVisitor.id_visitor}`, {
        fullname: editFullname.trim(),
        institution: editInstitution.trim(),
        purpose: editPurpose.trim(),
      });
      setFeedback({
        type: 'success',
        text: res.data.message || `Data pengunjung '${editFullname.trim()}' berhasil diperbarui.`,
      });
      setEditingVisitor(null);
      fetchVisitors();
    } catch (err: any) {
      setFeedback({
        type: 'error',
        text: err.response?.data?.message || 'Gagal memperbarui data pengunjung.',
      });
    } finally {
      setSavingEdit(false);
    }
  };

  const handleStartDateChange = (val: string) => {
    setStartDate(val);
    setPage(1);
    setDateError('');
    if (endDate && val && endDate < val) {
      setEndDate(val);
    }
  };

  const handleEndDateChange = (val: string) => {
    if (startDate && val && val < startDate) {
      setDateError('Tanggal selesai tidak bisa kurang dari tanggal masuk.');
      return;
    }
    setDateError('');
    setEndDate(val);
    setPage(1);
  };

  const buildReportParams = useCallback((includePagination: boolean) => {
    const params = new URLSearchParams();
    if (searchTerm) params.append('search', searchTerm);
    if (startDate) params.append('start_date', startDate);
    if (endDate) params.append('end_date', endDate);
    if (selectedReceptionist !== 'Semua resepsionis') {
      params.append('approved_by', selectedReceptionist);
    }
    // Laporan hanya berisi kunjungan selesai: tamu disetujui dan kartu pass sudah dikembalikan.
    params.append('status', 'COMPLETED');
    if (includePagination) {
      params.append('page', String(page));
      params.append('limit', String(limit));
    }
    return params;
  }, [searchTerm, startDate, endDate, selectedReceptionist, page]);

  const fetchVisitors = useCallback(async () => {
    setLoading(true);
    try {
      const params = buildReportParams(true);

      const res = await api.get<{
        success: boolean;
        data: VisitorItem[];
        meta?: { page: number; limit: number; total: number };
      }>(`/visitors?${params.toString()}`);

      setVisitors(res.data.data || []);
      setTotal(res.data.meta?.total ?? (res.data.data?.length || 0));
    } catch (err) {
      console.error('Gagal mengambil laporan kunjungan:', err);
    } finally {
      setLoading(false);
    }
  }, [buildReportParams]);

  useEffect(() => {
    fetchVisitors();
  }, [fetchVisitors]);

  // Daftar resepsionis diambil dari database (akun aktif berperan resepsionis) untuk admin maupun resepsionis,
  // ditambah nama penyetuju yang benar-benar tercatat di data kunjungan.
  useEffect(() => {
    api
      .get<{ success: boolean; data: string[] }>('/auth/receptionists')
      .then((res) => setReceptionistOptions(res.data.data || []))
      .catch((err) => console.error('Gagal mengambil daftar resepsionis:', err));
  }, []);

  const receptionistChoices = Array.from(
    new Set([...receptionistOptions, ...visitors.map((v) => v.approved_by).filter((n): n is string => Boolean(n))])
  ).sort((a, b) => a.localeCompare(b, 'id'));

  const totalPages = Math.max(1, Math.ceil(total / limit));

  const handleExportExcel = async () => {
    setDownloadingExport('excel');
    try {
      const params = buildReportParams(false);

      const res = await api.get(`/visitors/export/excel?${params.toString()}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Laporan_Kunjungan_${new Date().toISOString().slice(0, 10)}.xlsx`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal mengunduh berkas Excel. Silakan coba kembali.',
      });
    } finally {
      setDownloadingExport(null);
    }
  };

  const handleExportPDF = async () => {
    setDownloadingExport('pdf');
    try {
      const params = buildReportParams(false);

      const res = await api.get(`/visitors/export/pdf?${params.toString()}`, {
        responseType: 'blob',
      });
      const blob = new Blob([res.data], {
        type: 'application/pdf',
      });
      const url = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.setAttribute('download', `Laporan_Kunjungan_${new Date().toISOString().slice(0, 10)}.pdf`);
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      window.URL.revokeObjectURL(url);
    } catch {
      setFeedback({
        type: 'error',
        text: 'Gagal mengunduh berkas PDF. Silakan coba kembali.',
      });
    } finally {
      setDownloadingExport(null);
    }
  };

  return (
    <div className="w-full max-w-7xl mx-auto space-y-6">
      <h1 className="text-2xl sm:text-3xl font-bold text-[#3B0A11] tracking-tight">
        Laporan Kunjungan
      </h1>

      {feedback && (
        <div
          role="status"
          aria-live="polite"
          className={`fixed z-[60] top-20 inset-x-4 sm:inset-x-auto sm:right-6 sm:w-[420px] shadow-lg p-4 rounded-2xl border text-xs sm:text-sm flex items-center justify-between shadow-xs ${
            feedback.type === 'success'
              ? 'bg-emerald-50 border-emerald-300 text-emerald-800'
              : 'bg-red-50 border-red-300 text-red-800'
          }`}
        >
          <div className="flex items-center space-x-2">
            {feedback.type === 'success' ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
            ) : (
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0" />
            )}
            <span className="font-semibold">{feedback.text}</span>
          </div>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            className="text-xs font-bold text-gray-500 hover:text-gray-800 px-2 py-1 cursor-pointer"
            aria-label="Tutup notifikasi"
          >
            ✕
          </button>
        </div>
      )}

      <MonthlyVisitsChart />

      <div className="flex flex-wrap items-center gap-3">
        <div className="relative">
          <button
            type="button"
            onClick={() => setDateFilterOpen(!dateFilterOpen)}
            className="inline-flex items-center space-x-2 bg-white border border-gray-300 rounded-full px-4 py-1.5 text-xs font-semibold text-gray-800 shadow-xs hover:bg-gray-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A]"
            aria-expanded={dateFilterOpen}
          >
            <Calendar className="w-3.5 h-3.5 text-gray-700" />
            <span>
              {startDate && endDate
                ? `${startDate.slice(8, 10)}/${startDate.slice(5, 7)} – ${endDate.slice(8, 10)}/${endDate.slice(5, 7)}/${endDate.slice(0, 4)}`
                : startDate
                ? `Mulai ${startDate.slice(8, 10)}/${startDate.slice(5, 7)}/${startDate.slice(0, 4)}`
                : 'Semua tanggal'}
            </span>
            <ChevronDown className="w-3.5 h-3.5 text-gray-700 ml-1" />
          </button>

          {dateFilterOpen && (
            <div className="absolute left-0 mt-2 p-3 bg-white border border-gray-300 rounded-2xl shadow-xl z-20 space-y-2 w-64">
              <div className="text-[11px] font-bold text-gray-700">Pilih Rentang Tanggal:</div>
              <div className="space-y-1">
                <label htmlFor="filter-start-date" className="text-[10px] text-gray-500">Mulai:</label>
                <input
                  id="filter-start-date"
                  type="date"
                  value={startDate}
                  onChange={(e) => handleStartDateChange(e.target.value)}
                  className="w-full text-xs border border-gray-300 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-[#8A001A]"
                />
              </div>
              <div className="space-y-1">
                <label htmlFor="filter-end-date" className="text-[10px] text-gray-500">Selesai:</label>
                <input
                  id="filter-end-date"
                  type="date"
                  value={endDate}
                  min={startDate || undefined}
                  onChange={(e) => handleEndDateChange(e.target.value)}
                  className="w-full text-xs border border-gray-300 rounded-lg p-1.5 focus:outline-none focus:ring-1 focus:ring-[#8A001A]"
                />
              </div>

              {dateError && (
                <div role="alert" className="text-[10px] text-red-600 font-semibold bg-red-50 p-1.5 rounded-lg border border-red-200">
                  {dateError}
                </div>
              )}

              <div className="flex justify-end space-x-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    setStartDate('');
                    setEndDate('');
                    setDateError('');
                    setDateFilterOpen(false);
                  }}
                  className="text-[10px] text-gray-500 hover:text-gray-800 px-2 py-1 cursor-pointer"
                >
                  Reset
                </button>
                <button
                  type="button"
                  disabled={Boolean(dateError) || Boolean(startDate && endDate && endDate < startDate)}
                  onClick={() => setDateFilterOpen(false)}
                  className="text-[10px] bg-[#8A001A] text-white font-bold px-3 py-1 rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  Terapkan
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="relative">
          <button
            type="button"
            onClick={() => setReceptionistFilterOpen(!receptionistFilterOpen)}
            className="inline-flex items-center space-x-2 bg-white border border-gray-300 rounded-full px-4 py-1.5 text-xs font-semibold text-gray-800 shadow-xs hover:bg-gray-50 transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A]"
            aria-expanded={receptionistFilterOpen}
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
                    setPage(1);
                    setReceptionistFilterOpen(false);
                  }}
                  className="w-full text-left px-4 py-2 hover:bg-gray-100 font-medium text-gray-800 transition-colors cursor-pointer"
                >
                  {r}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>

      <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-between gap-4">
        <div className="relative w-full max-w-md">
          <Search className="w-4 h-4 text-gray-500 absolute left-4 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchTerm}
            onChange={(e) => {
              setSearchTerm(e.target.value);
              setPage(1);
            }}
            placeholder="Cari nama / instansi / no. pass"
            aria-label="Cari nama, instansi, atau nomor pass tamu"
            className="w-full bg-white border border-gray-300 rounded-full pl-11 pr-4 py-2 text-xs text-gray-800 placeholder:text-gray-500 focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A] shadow-xs font-medium"
          />
        </div>

        <div className="flex items-center space-x-2.5 shrink-0">
          <button
            type="button"
            onClick={handleExportExcel}
            disabled={downloadingExport !== null}
            className="px-5 py-2 rounded-full text-xs font-bold text-white bg-[#5E6D74] hover:bg-[#505D63] disabled:opacity-60 shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#5E6D74]"
          >
            {downloadingExport === 'excel' ? 'Mengunduh...' : 'Ekspor Excel'}
          </button>
          <button
            type="button"
            onClick={handleExportPDF}
            disabled={downloadingExport !== null}
            className="px-5 py-2 rounded-full text-xs font-bold text-white bg-[#8A001A] hover:bg-[#700015] disabled:opacity-60 shadow-xs transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:ring-[#8A001A]"
          >
            {downloadingExport === 'pdf' ? 'Mengunduh...' : 'Ekspor PDF'}
          </button>
        </div>
      </div>

      {/* Layar HP: setiap kunjungan tampil sebagai kartu, tanpa perlu menggeser tabel ke samping. */}
      <ul className="md:hidden space-y-3" aria-label="Daftar kunjungan">
        {loading ? (
          <li className="bg-white rounded-2xl border border-[#E8DCCB] p-6 text-center text-xs text-gray-500">
            Memuat data laporan...
          </li>
        ) : visitors.length > 0 ? (
          visitors.map((v) => {
            const checkIn = parseServerDate(v.check_in_at);
            const dateDisplay = checkIn
              ? `${String(checkIn.getDate()).padStart(2, '0')}/${String(checkIn.getMonth() + 1).padStart(2, '0')}/${checkIn.getFullYear()}`
              : '-';
            const passNo = (v.no_pass || String(v.id_pass)).padStart(2, '0');
            return (
              <li key={v.id_visitor} className="bg-white rounded-2xl border border-[#E8DCCB] shadow-sm p-4">
                <div className="flex items-start gap-3">
                  <button
                    type="button"
                    onClick={() => setPreviewPhotoUrl(getVisitorPhotoUrl(v.id_visitor))}
                    className="relative w-11 h-11 rounded-full overflow-hidden bg-gray-400 flex items-center justify-center shrink-0 cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A]"
                    aria-label={`Perbesar foto ${v.fullname}`}
                  >
                    <User className="w-5 h-5 text-white absolute" aria-hidden="true" />
                    <img
                      src={getVisitorPhotoUrl(v.id_visitor)}
                      alt=""
                      width={44}
                      height={44}
                      className="w-full h-full object-cover relative"
                      onError={(e) => {
                        (e.currentTarget as HTMLElement).style.display = 'none';
                      }}
                    />
                  </button>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-bold text-gray-900 break-words">{v.fullname}</p>
                    <p className="text-xs text-gray-700 break-words">{v.institution || '-'}</p>
                  </div>
                  <span className="shrink-0 inline-block px-3 py-0.5 bg-[#4A000E] text-white text-xs font-bold rounded-full tabular-nums">
                    {passNo}
                  </span>
                </div>
                <p className="mt-2 text-xs text-gray-700 break-words">{v.purpose || '-'}</p>
                <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 text-xs">
                  <div>
                    <dt className="text-gray-500">Tanggal</dt>
                    <dd className="font-medium text-gray-800 tabular-nums">{dateDisplay}</dd>
                  </div>
                  <div>
                    <dt className="text-gray-500">Masuk – keluar</dt>
                    <dd className="font-medium text-gray-800 tabular-nums">
                      {formatJam(v.check_in_at)} – {v.check_out_at ? formatJam(v.check_out_at) : '-'}
                    </dd>
                  </div>
                  <div className="col-span-2 min-w-0">
                    <dt className="text-gray-500">Resepsionis</dt>
                    <dd className="font-medium text-gray-800 break-words">{v.approved_by || '-'}</dd>
                  </div>
                </dl>
                {canEditVisitor && (
                  <button
                    type="button"
                    onClick={() => openEditModal(v)}
                    className="mt-3 w-full min-h-[44px] inline-flex items-center justify-center gap-1.5 bg-gray-100 hover:bg-gray-200 active:bg-gray-300 text-gray-800 text-sm font-semibold rounded-full cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A]"
                  >
                    <Pencil className="w-4 h-4" aria-hidden="true" />
                    <span>Edit data</span>
                  </button>
                )}
              </li>
            );
          })
        ) : (
          <li className="bg-white rounded-2xl border border-[#E8DCCB] p-6 text-center text-xs text-gray-500">
            Tidak ada data kunjungan yang sesuai dengan filter pencarian.
          </li>
        )}
      </ul>

      <div className="hidden md:block overflow-x-auto bg-white rounded-2xl border border-[#E8DCCB] shadow-sm">
        {/* Lebar kolom tetap supaya header dan isi selalu sejajar, sama dengan tabel di halaman lain. */}
        <table className="w-full min-w-[1080px] table-fixed text-left border-collapse">
          {/* Keperluan mengisi sisa lebar; kolom lain diberi lebar tetap supaya kolom Resepsionis tidak terdorong keluar layar. */}
          <colgroup>
            <col className="w-[72px]" />
            <col className="w-[112px]" />
            <col className="w-[15%]" />
            <col className="w-[16%]" />
            <col />
            <col className="w-[96px]" />
            <col className="w-[80px]" />
            <col className="w-[80px]" />
            <col className="w-[140px]" />
            {canEditVisitor && <col className="w-[84px]" />}
          </colgroup>
          <thead>
            <tr className="border-b border-gray-200 bg-[#FAF7F0]">
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600">Foto</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600">Tanggal</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600">Nama</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600">Instansi</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600">Keperluan</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600 text-center whitespace-nowrap">No. pass</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600 text-center">Masuk</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600 text-center">Keluar</th>
              <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600">Resepsionis</th>
              {canEditVisitor && <th scope="col" className="px-4 py-3 text-xs font-semibold text-gray-600 text-center">Aksi</th>}
            </tr>
          </thead>
          <tbody className="divide-y divide-gray-100 text-xs text-gray-800">
            {loading ? (
              <tr>
                <td colSpan={canEditVisitor ? 10 : 9} className="px-4 py-10 text-center text-gray-500">
                  Memuat data laporan...
                </td>
              </tr>
            ) : visitors.length > 0 ? (
              visitors.map((v) => {
                const checkInDate = parseServerDate(v.check_in_at) ?? new Date();
                const day = String(checkInDate.getDate()).padStart(2, '0');
                const month = String(checkInDate.getMonth() + 1).padStart(2, '0');
                const year = checkInDate.getFullYear();
                const dateDisplay = `${day}/${month}/${year}`;

                const inHours = String(checkInDate.getHours()).padStart(2, '0');
                const inMinutes = String(checkInDate.getMinutes()).padStart(2, '0');
                const inTimeDisplay = `${inHours}.${inMinutes}`;

                let outTimeDisplay = '-';
                if (v.check_out_at) {
                  const checkOutDate = parseServerDate(v.check_out_at) ?? new Date();
                  const outHours = String(checkOutDate.getHours()).padStart(2, '0');
                  const outMinutes = String(checkOutDate.getMinutes()).padStart(2, '0');
                  outTimeDisplay = `${outHours}.${outMinutes}`;
                }

                const passNo = (v.no_pass || String(v.id_pass)).padStart(2, '0');

                return (
                  <tr key={v.id_visitor} className="hover:bg-gray-50/70 transition-colors">
                    <td className="px-4 py-3">
                      <button
                        type="button"
                        onClick={() => setPreviewPhotoUrl(getVisitorPhotoUrl(v.id_visitor))}
                        className="relative w-9 h-9 rounded-full overflow-hidden bg-gray-400 flex items-center justify-center cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A] hover:ring-2 hover:ring-[#8A001A]/40"
                        aria-label={`Perbesar foto ${v.fullname}`}
                      >
                        <User className="w-5 h-5 text-white absolute" aria-hidden="true" />
                        <img
                          src={getVisitorPhotoUrl(v.id_visitor)}
                          alt=""
                          width={36}
                          height={36}
                          className="w-full h-full object-cover relative"
                          onError={(e) => {
                            (e.currentTarget as HTMLElement).style.display = 'none';
                          }}
                        />
                      </button>
                    </td>
                    <td className="px-4 py-3 text-gray-700 tabular-nums whitespace-nowrap">{dateDisplay}</td>
                    <td className="px-4 py-3 font-bold text-gray-900 truncate" title={v.fullname}>
                      {v.fullname}
                    </td>
                    <td className="px-4 py-3 text-gray-700 truncate" title={v.institution || '-'}>
                      {v.institution || '-'}
                    </td>
                    <td className="px-4 py-3 text-gray-700 truncate" title={v.purpose || '-'}>
                      {v.purpose || '-'}
                    </td>
                    <td className="px-4 py-3 text-center">
                      <span className="inline-block px-3 py-0.5 bg-[#4A000E] text-white text-xs font-bold rounded-full tabular-nums">
                        {passNo}
                      </span>
                    </td>
                    <td className="px-4 py-3 text-center text-gray-700 tabular-nums">{inTimeDisplay}</td>
                    <td className="px-4 py-3 text-center text-gray-700 tabular-nums">{outTimeDisplay}</td>
                    <td className="px-4 py-3 text-gray-700 truncate" title={v.approved_by || '-'}>
                      {v.approved_by || '-'}
                    </td>
                    {canEditVisitor && (
                      <td className="px-4 py-3 text-center">
                        <button
                          type="button"
                          onClick={() => openEditModal(v)}
                          title="Edit data pengunjung"
                          aria-label={`Edit data ${v.fullname}`}
                          className="p-1.5 bg-gray-100 hover:bg-gray-200 text-gray-700 rounded-full transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A]"
                        >
                          <Pencil className="w-3.5 h-3.5" aria-hidden="true" />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })
            ) : (
              <tr>
                <td colSpan={canEditVisitor ? 10 : 9} className="px-4 py-10 text-center text-gray-500">
                  Tidak ada data kunjungan yang sesuai dengan filter pencarian.
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      {total > 0 && (
        <div className="flex flex-col sm:flex-row items-center justify-between gap-3 text-xs text-gray-600 px-1">
          <span>
            Menampilkan {(page - 1) * limit + 1}–{Math.min(page * limit, total)} dari {total} kunjungan
          </span>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setPage((p) => Math.max(1, p - 1))}
              disabled={page <= 1 || loading}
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
              disabled={page >= totalPages || loading}
              className="px-3.5 py-1.5 bg-white border border-gray-300 rounded-full font-semibold text-gray-700 hover:bg-gray-50 disabled:opacity-50 disabled:cursor-not-allowed cursor-pointer"
            >
              Berikutnya
            </button>
          </div>
        </div>
      )}

      {previewPhotoUrl && (
        <div
          onClick={() => setPreviewPhotoUrl(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-xs"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="relative bg-white rounded-3xl overflow-hidden shadow-2xl max-w-sm w-full border border-gray-200 p-4 space-y-3"
          >
            <div className="flex items-center justify-between pb-2 border-b border-gray-200">
              <h2 className="text-xs font-bold text-gray-800">Foto Pengunjung</h2>
              <button
                type="button"
                onClick={() => setPreviewPhotoUrl(null)}
                className="p-1 rounded-full text-gray-500 hover:text-gray-800 cursor-pointer"
                aria-label="Tutup pratinjau foto"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="aspect-[4/3] rounded-2xl overflow-hidden bg-gray-100 border border-gray-200 flex items-center justify-center relative">
              <User className="w-12 h-12 text-gray-400 absolute" />
              <img
                src={previewPhotoUrl}
                alt="Foto Pengunjung"
                className="w-full h-full object-cover relative z-10"
                onError={(e) => {
                  (e.currentTarget as HTMLElement).style.display = 'none';
                }}
              />
            </div>
            <button
              type="button"
              onClick={() => setPreviewPhotoUrl(null)}
              className="w-full py-2 bg-gray-100 hover:bg-gray-200 text-gray-800 text-xs font-semibold rounded-xl cursor-pointer"
            >
              Tutup Pratinjau
            </button>
          </div>
        </div>
      )}

      {editingVisitor && (
        <div
          onClick={() => setEditingVisitor(null)}
          className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs"
        >
          <form
            onSubmit={handleSaveEdit}
            onClick={(e) => e.stopPropagation()}
            className="bg-white rounded-2xl border border-gray-200 shadow-2xl max-w-md w-full p-6 space-y-4"
          >
            <div className="flex items-center justify-between border-b border-gray-100 pb-3">
              <h2 className="text-sm font-bold text-gray-900">Edit Data Pengunjung</h2>
              <button
                type="button"
                onClick={() => setEditingVisitor(null)}
                className="p-1 text-gray-400 hover:text-gray-700 rounded-full cursor-pointer"
                aria-label="Tutup modal edit"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <div className="space-y-3 text-xs">
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Nama Lengkap *</label>
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={150}
                  value={editFullname}
                  onChange={(e) => setEditFullname(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A]"
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Instansi *</label>
                <input
                  type="text"
                  required
                  maxLength={150}
                  value={editInstitution}
                  onChange={(e) => setEditInstitution(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A]"
                />
              </div>
              <div>
                <label className="block font-semibold text-gray-700 mb-1">Keperluan *</label>
                <textarea
                  rows={2}
                  required
                  maxLength={1000}
                  value={editPurpose}
                  onChange={(e) => setEditPurpose(e.target.value)}
                  className="w-full border border-gray-300 rounded-xl px-3 py-2 focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A]"
                />
              </div>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setEditingVisitor(null)}
                className="px-4 py-2 text-xs font-semibold text-gray-700 bg-gray-100 hover:bg-gray-200 rounded-xl cursor-pointer"
              >
                Batal
              </button>
              <button
                type="submit"
                disabled={savingEdit}
                className="px-4 py-2 text-xs font-bold text-white bg-[#8A001A] hover:bg-[#700015] disabled:opacity-50 rounded-xl cursor-pointer"
              >
                {savingEdit ? 'Menyimpan...' : 'Simpan Perubahan'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
