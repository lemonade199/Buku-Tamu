'use client';

import React, { useEffect, useRef, useState } from 'react';
import api from '@/lib/api';
import { useAutoDismiss } from '@/hooks/useAutoDismiss';

interface Placeholder {
  name: string;
  description: string;
}

interface CatalogItem {
  key: string;
  label: string;
  default_subject: string;
  default_body: string;
  placeholders: Placeholder[];
}

type Template = { subject: string; body: string };
type Templates = Record<string, Template>;

// Contoh data untuk pratinjau; email sungguhan memakai data asli.
const SAMPLE_VALUES: Record<string, string> = {
  nama: 'Rina Wulandari',
  username: 'rina',
  email: 'rina@seamolec.org',
  password: 'Sementara123',
  peran: 'Resepsionis',
  instansi: 'SEAMOLEC',
  periode: 'November 2026',
  kunjungan_bulan_ini: '42',
  total_kunjungan: '318',
  total_kartu: '20',
  kartu_dipakai: '3',
  kartu_tersedia: '17',
  waktu_laporan: '30-11-2026 16:00',
};

function renderSample(text: string) {
  return text.replace(/\{(\w+)\}/g, (m, key: string) => SAMPLE_VALUES[key] ?? m);
}

export default function EmailTemplateEditor() {
  const [catalog, setCatalog] = useState<CatalogItem[]>([]);
  const [templates, setTemplates] = useState<Templates>({});
  const [saved, setSaved] = useState<Templates>({});
  const [activeKey, setActiveKey] = useState('');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ type: 'success' | 'error'; text: string } | null>(null);
  useAutoDismiss(message, () => setMessage(null));

  const subjectRef = useRef<HTMLInputElement>(null);
  const bodyRef = useRef<HTMLTextAreaElement>(null);
  const lastFocused = useRef<'subject' | 'body'>('body');

  useEffect(() => {
    api
      .get('/settings')
      .then((res) => {
        const d = res.data?.data;
        const items: CatalogItem[] = d?.email_template_catalog || [];
        setCatalog(items);
        setTemplates(d?.email_templates || {});
        setSaved(d?.email_templates || {});
        if (items.length) setActiveKey(items[0].key);
      })
      .catch(() => setMessage({ type: 'error', text: 'Template email belum bisa dimuat. Coba muat ulang halaman.' }))
      .finally(() => setLoading(false));
  }, []);

  const current = templates[activeKey];
  const currentDef = catalog.find((c) => c.key === activeKey);
  const isChanged = (key: string) =>
    !!templates[key] &&
    (templates[key].subject !== saved[key]?.subject || templates[key].body !== saved[key]?.body);
  const changedKeys = catalog.map((c) => c.key).filter(isChanged);
  const isDefault =
    !!current && !!currentDef && current.subject === currentDef.default_subject && current.body === currentDef.default_body;

  const update = (field: keyof Template, value: string) =>
    setTemplates((prev) => ({ ...prev, [activeKey]: { ...prev[activeKey], [field]: value } }));

  // Sisipkan penanda di posisi kursor pada kolom yang terakhir disentuh.
  const insertPlaceholder = (name: string) => {
    const field = lastFocused.current;
    const el = field === 'subject' ? subjectRef.current : bodyRef.current;
    const token = `{${name}}`;
    const value = current?.[field] ?? '';
    const start = el?.selectionStart ?? value.length;
    const end = el?.selectionEnd ?? value.length;
    update(field, value.slice(0, start) + token + value.slice(end));
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(start + token.length, start + token.length);
    });
  };

  const resetToDefault = () => {
    if (!currentDef) return;
    setTemplates((prev) => ({
      ...prev,
      [activeKey]: { subject: currentDef.default_subject, body: currentDef.default_body },
    }));
  };

  const handleSave = async () => {
    const empty = changedKeys.find((k) => !templates[k].subject.trim() || !templates[k].body.trim());
    if (empty) {
      const label = catalog.find((c) => c.key === empty)?.label || empty;
      setActiveKey(empty);
      setMessage({ type: 'error', text: `Judul dan isi email "${label}" wajib diisi.` });
      return;
    }
    setSaving(true);
    try {
      const payload = Object.fromEntries(changedKeys.map((k) => [k, templates[k]]));
      const res = await api.put('/settings', { email_templates: payload });
      const fresh: Templates = res.data?.data?.email_templates || templates;
      setTemplates(fresh);
      setSaved(fresh);
      setMessage({ type: 'success', text: 'Isi email berhasil disimpan.' });
    } catch (err: any) {
      setMessage({ type: 'error', text: err.response?.data?.message || 'Gagal menyimpan isi email.' });
    } finally {
      setSaving(false);
    }
  };

  return (
    <section aria-labelledby="email-template-title" className="mt-8 pt-6 border-t border-gray-200">
      <h3 id="email-template-title" className="text-[#3B0A11] text-lg font-semibold">
        Isi email
      </h3>
      <p className="mt-1 text-xs text-gray-600 max-w-2xl">
        Atur judul dan isi email yang dikirim aplikasi. Penanda seperti <code className="font-mono">{'{nama}'}</code> otomatis
        diganti dengan data asli saat email dikirim.
      </p>

      {loading ? (
        <p className="mt-4 text-xs text-gray-500">Memuat template email...</p>
      ) : catalog.length === 0 ? (
        <p className="mt-4 text-xs text-gray-500">Template email belum tersedia di server ini.</p>
      ) : (
        <>
          <div role="tablist" aria-label="Jenis email" className="mt-4 inline-flex flex-wrap gap-1 p-1 rounded-xl bg-[#FAF7F0] border border-[#E8DCCB]">
            {catalog.map((c) => (
              <button
                key={c.key}
                type="button"
                role="tab"
                aria-selected={activeKey === c.key}
                onClick={() => setActiveKey(c.key)}
                className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A] ${
                  activeKey === c.key ? 'bg-[#8A001A] text-white' : 'text-gray-700 hover:bg-white'
                }`}
              >
                {c.label}
                {isChanged(c.key) && <span className="ml-1.5" aria-label="belum disimpan">•</span>}
              </button>
            ))}
          </div>

          {current && currentDef && (
            <div className="mt-4 space-y-4 max-w-3xl">
              <div>
                <label htmlFor="email-subject" className="block text-xs font-bold text-[#4A000E] mb-1.5">
                  Judul email
                </label>
                <input
                  id="email-subject"
                  ref={subjectRef}
                  type="text"
                  maxLength={200}
                  value={current.subject}
                  onFocus={() => (lastFocused.current = 'subject')}
                  onChange={(e) => update('subject', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-400 text-sm text-gray-900 bg-white focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A]"
                />
              </div>

              <div>
                <label htmlFor="email-body" className="block text-xs font-bold text-[#4A000E] mb-1.5">
                  Isi email
                </label>
                <textarea
                  id="email-body"
                  ref={bodyRef}
                  rows={12}
                  maxLength={5000}
                  value={current.body}
                  onFocus={() => (lastFocused.current = 'body')}
                  onChange={(e) => update('body', e.target.value)}
                  className="w-full px-3.5 py-2 rounded-lg border border-gray-400 text-sm text-gray-900 bg-white leading-relaxed focus:outline-none focus:ring-2 focus:ring-[#8A001A]/30 focus:border-[#8A001A]"
                />
              </div>

              <div>
                <p className="text-xs font-bold text-[#4A000E] mb-1.5">Sisipkan data</p>
                <div className="flex flex-wrap gap-1.5">
                  {currentDef.placeholders.map((p) => (
                    <button
                      key={p.name}
                      type="button"
                      onClick={() => insertPlaceholder(p.name)}
                      title={p.description}
                      className="px-2.5 py-1 rounded-full border border-[#D5CEC5] bg-white text-[11px] font-mono text-gray-800 hover:bg-[#FAF2EA] active:bg-[#F3E6D8] cursor-pointer focus:outline-none focus-visible:ring-2 focus-visible:ring-[#8A001A]"
                    >
                      {`{${p.name}}`}
                    </button>
                  ))}
                </div>
                <p className="mt-1 text-[11px] text-gray-500">
                  Klik untuk menyisipkan di posisi kursor. Arahkan kursor ke tombol untuk melihat artinya.
                </p>
              </div>

              <details className="rounded-xl border border-[#E8DCCB] bg-[#FAF7F0] p-4">
                <summary className="text-xs font-semibold text-gray-800 cursor-pointer">Lihat contoh hasil</summary>
                <div className="mt-3 text-xs text-gray-800 space-y-2">
                  <p>
                    <span className="font-semibold">Judul:</span> {renderSample(current.subject)}
                  </p>
                  <pre className="whitespace-pre-wrap font-sans leading-relaxed">{renderSample(current.body)}</pre>
                </div>
              </details>

              <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
                <button
                  type="button"
                  onClick={resetToDefault}
                  disabled={isDefault}
                  className="text-xs font-semibold text-[#8A001A] px-3 py-1.5 rounded-full hover:bg-[#8A001A]/10 disabled:text-gray-400 disabled:hover:bg-transparent disabled:cursor-default cursor-pointer"
                >
                  Kembalikan ke bawaan
                </button>
                <div className="flex items-center gap-3">
                  {message && (
                    <span
                      role="status"
                      className={`text-xs font-medium ${message.type === 'success' ? 'text-emerald-700' : 'text-red-700'}`}
                    >
                      {message.text}
                    </span>
                  )}
                  <button
                    type="button"
                    onClick={handleSave}
                    disabled={saving || changedKeys.length === 0}
                    title={changedKeys.length === 0 ? 'Belum ada perubahan' : undefined}
                    className="bg-[#8A001A] hover:bg-[#68001a] text-white px-6 py-2 rounded-xl font-semibold text-sm shadow-md transition disabled:opacity-50 disabled:hover:bg-[#8A001A] disabled:cursor-not-allowed cursor-pointer"
                  >
                    {saving ? 'Menyimpan...' : 'Simpan isi email'}
                  </button>
                </div>
              </div>
            </div>
          )}
        </>
      )}
    </section>
  );
}
