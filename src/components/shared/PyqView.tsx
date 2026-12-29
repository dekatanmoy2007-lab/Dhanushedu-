import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  FileText,
  Upload,
  Download,
  Trash2,
  Eye,
  Plus,
  X,
  AlertCircle,
  Calendar,
  Loader2,
} from 'lucide-react';
import {
  apiFetch,
  apiJson,
  downloadAuthedFile,
  evictCachedPreviewUrl,
  fetchCachedAuthedBlobUrl,
  prefetchAuthedFile,
} from '../../lib/api.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type { PyqRecord } from '../../shared/types.ts';
import { PdfInlineViewer } from '../ui/PdfInlineViewer.tsx';

interface PyqViewProps {
  isTeacher: boolean;
  studentClassLevel?: string;
}

function formatBytes(bytes: number | null | undefined): string {
  if (!bytes) return '';
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(1)} KB`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
}

export const PyqView: React.FC<PyqViewProps> = ({ isTeacher, studentClassLevel }) => {
  const { classes, subjects } = useCatalog();
  const [pyqs, setPyqs] = useState<PyqRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [classFilter, setClassFilter] = useState('all');
  const [subjectFilter, setSubjectFilter] = useState('all');
  const [yearFilter, setYearFilter] = useState('all');

  const [uploadOpen, setUploadOpen] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [formClass, setFormClass] = useState('');
  const [formSubject, setFormSubject] = useState('');
  const [formYear, setFormYear] = useState(String(new Date().getFullYear() - 1));
  const [formTitle, setFormTitle] = useState('');
  const [formDesc, setFormDesc] = useState('');
  const [formFile, setFormFile] = useState<File | null>(null);

  const [previewItem, setPreviewItem] = useState<PyqRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);

  useEffect(() => {
    if (!formClass && classes.length > 0) setFormClass(classes[0]);
    if (!formSubject && subjects.length > 0) setFormSubject(subjects[0]);
  }, [classes, subjects, formClass, formSubject]);

  const loadPyqs = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const params = new URLSearchParams();
      if (isTeacher && classFilter !== 'all') params.set('classLevel', classFilter);
      if (subjectFilter !== 'all') params.set('subject', subjectFilter);
      if (yearFilter !== 'all') params.set('year', yearFilter);
      const data = await apiJson<{ pyqs: PyqRecord[] }>(`/api/pyq?${params.toString()}`);
      setPyqs(data.pyqs);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load PYQ papers.');
    } finally {
      setLoading(false);
    }
  }, [isTeacher, classFilter, subjectFilter, yearFilter]);

  useEffect(() => {
    void loadPyqs();
  }, [loadPyqs]);

  // Preview blob URLs are managed by the shared quick-open cache.

  const availableYears = useMemo(() => {
    const yrs = new Set(pyqs.map((p) => p.year).filter(Boolean));
    return Array.from(yrs).sort((a, b) => b.localeCompare(a));
  }, [pyqs]);

  const handleUpload = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!formFile) {
      setError('Please choose a PDF or image file.');
      return;
    }
    setUploading(true);
    setError(null);
    try {
      const fd = new FormData();
      fd.append('classLevel', formClass || classes[0] || 'Class 10');
      fd.append('subject', formSubject || subjects[0] || 'Mathematics');
      fd.append('year', formYear.trim());
      fd.append('title', formTitle.trim());
      fd.append('description', formDesc.trim());
      fd.append('file', formFile);

      const res = await apiFetch('/api/teacher/pyq', { method: 'POST', body: fd });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to upload PYQ paper.');

      setUploadOpen(false);
      setFormTitle('');
      setFormDesc('');
      setFormFile(null);
      await loadPyqs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to upload PYQ paper.');
    } finally {
      setUploading(false);
    }
  };

  const handleDelete = async (id: number) => {
    setError(null);
    try {
      await apiJson(`/api/teacher/pyq/${id}`, { method: 'DELETE' });
      evictCachedPreviewUrl(`/api/pyq/${id}/`);
      await loadPyqs();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to delete PYQ paper.');
    }
  };

  const openPreview = async (item: PyqRecord) => {
    setPreviewItem(item);
    setPreviewUrl(null);
    setLoadingPreview(true);
    try {
      const url = await fetchCachedAuthedBlobUrl(`/api/pyq/${item.id}/download?preview=1`);
      setPreviewUrl(url);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to preview file.');
      setPreviewItem(null);
    } finally {
      setLoadingPreview(false);
    }
  };

  const closePreview = () => {
    setPreviewUrl(null);
    setPreviewItem(null);
    setLoadingPreview(false);
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div>
          <h2 className="text-xl font-bold text-slate-900">Previous Year Questions (PYQ)</h2>
          <p className="text-sm text-slate-500 mt-1">
            {isTeacher
              ? 'Upload and organize board/final previous year question papers (PDF or image) for each class and subject.'
              : `Browse and download previous year question papers for ${studentClassLevel ?? 'your class'}.`}
          </p>
        </div>
        {isTeacher && (
          <button
            type="button"
            onClick={() => setUploadOpen(true)}
            className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-sm font-semibold shadow-sm transition cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Upload PYQ Paper
          </button>
        )}
      </div>

      {/* Filters */}
      <div className="bg-white rounded-2xl border border-slate-200 p-4 shadow-sm flex flex-wrap items-center gap-3">
        {isTeacher && (
          <select
            value={classFilter}
            onChange={(e) => setClassFilter(e.target.value)}
            className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
          >
            <option value="all">All Classes</option>
            {classes.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        )}
        <select
          value={subjectFilter}
          onChange={(e) => setSubjectFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All Subjects</option>
          {subjects.map((s) => (
            <option key={s} value={s}>{s}</option>
          ))}
        </select>
        <select
          value={yearFilter}
          onChange={(e) => setYearFilter(e.target.value)}
          className="px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-blue-500"
        >
          <option value="all">All Years</option>
          {availableYears.map((y) => (
            <option key={y} value={y}>{y}</option>
          ))}
        </select>
        <span className="text-xs font-medium text-slate-500 ml-auto">
          {pyqs.length} paper{pyqs.length === 1 ? '' : 's'}
        </span>
      </div>

      {error && (
        <div className="flex items-center gap-2 px-4 py-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {loading ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-10 text-center text-sm text-slate-400">
          Loading PYQ papers...
        </div>
      ) : pyqs.length === 0 ? (
        <div className="bg-white rounded-2xl border border-slate-200 p-12 text-center">
          <div className="w-12 h-12 rounded-2xl bg-indigo-50 text-indigo-600 flex items-center justify-center mx-auto mb-3">
            <FileText className="w-6 h-6" />
          </div>
          <h3 className="text-base font-bold text-slate-800">No PYQ papers uploaded yet</h3>
          <p className="text-sm text-slate-500 mt-1">
            {isTeacher ? 'Click "Upload PYQ Paper" to share previous year question papers.' : 'Check back later when your teacher uploads question papers.'}
          </p>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {pyqs.map((item) => (
            <div
              key={item.id}
              onMouseEnter={() => prefetchAuthedFile(`/api/pyq/${item.id}/download?preview=1`)}
              onTouchStart={() => prefetchAuthedFile(`/api/pyq/${item.id}/download?preview=1`)}
              className="bg-white rounded-2xl border border-slate-200 p-5 shadow-sm flex flex-col justify-between hover:border-blue-300 transition-colors"
            >
              <div>
                <div className="flex items-center justify-between gap-2 mb-2">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-lg bg-amber-50 text-amber-800 text-[11px] font-bold">
                      <Calendar className="w-3 h-3" /> {item.year || 'PYQ'}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-blue-50 text-blue-700 text-[11px] font-semibold">
                      {item.classLevel}
                    </span>
                    <span className="px-2 py-0.5 rounded-lg bg-indigo-50 text-indigo-700 text-[11px] font-semibold">
                      {item.subject}
                    </span>
                  </div>
                  {isTeacher && (
                    <button
                      type="button"
                      onClick={() => handleDelete(item.id)}
                      className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50 cursor-pointer"
                      title="Delete PYQ"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  )}
                </div>
                <button
                  type="button"
                  onClick={() => openPreview(item)}
                  className="text-left font-bold text-slate-900 hover:text-blue-700 text-sm leading-snug transition-colors cursor-pointer"
                >
                  {item.title}
                </button>
                {item.description && <p className="text-xs text-slate-500 mt-1 line-clamp-2">{item.description}</p>}
                {item.fileName && (
                  <button
                    type="button"
                    onClick={() => openPreview(item)}
                    className="text-left w-full text-[11px] text-slate-500 hover:text-blue-700 mt-2 truncate underline decoration-slate-300 underline-offset-2 cursor-pointer"
                  >
                    {item.fileName} {item.fileSize ? `(${formatBytes(item.fileSize)})` : ''}
                  </button>
                )}
              </div>

              <div className="mt-4 pt-3 border-t border-slate-100 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => openPreview(item)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 text-xs font-semibold transition cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5" />
                  Preview
                </button>
                <button
                  type="button"
                  onClick={() => downloadAuthedFile(`/api/pyq/${item.id}/download`, item.fileName || `PYQ-${item.year}.pdf`)}
                  className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold transition cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload Modal */}
      {uploadOpen && (
        <div className="fixed inset-0 z-50 bg-slate-900/50 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-lg max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-5 py-4 border-b border-slate-100">
              <h3 className="text-lg font-bold text-slate-900">Upload PYQ Question Paper</h3>
              <button
                type="button"
                onClick={() => setUploadOpen(false)}
                className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            <form onSubmit={handleUpload} className="p-5 space-y-4">
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Class *</label>
                  <select
                    value={formClass}
                    onChange={(e) => setFormClass(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {classes.map((c) => (
                      <option key={c} value={c}>{c}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Subject *</label>
                  <select
                    value={formSubject}
                    onChange={(e) => setFormSubject(e.target.value)}
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm bg-white"
                  >
                    {subjects.map((s) => (
                      <option key={s} value={s}>{s}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-semibold text-slate-700 mb-1">Exam Year *</label>
                  <input
                    required
                    type="text"
                    maxLength={4}
                    pattern="\d{4}"
                    value={formYear}
                    onChange={(e) => setFormYear(e.target.value.replace(/\D/g, '').slice(0, 4))}
                    placeholder="2024"
                    className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                  />
                </div>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Paper Title *</label>
                <input
                  required
                  type="text"
                  value={formTitle}
                  onChange={(e) => setFormTitle(e.target.value)}
                  placeholder="e.g., HSLC 2024 Mathematics Question Paper"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">Description (Optional)</label>
                <textarea
                  rows={2}
                  value={formDesc}
                  onChange={(e) => setFormDesc(e.target.value)}
                  placeholder="e.g., Final board exam paper with marks distribution"
                  className="w-full px-3 py-2 rounded-xl border border-slate-300 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-700 mb-1">PDF or Image File (max 100 MB) *</label>
                <label className="flex flex-col items-center justify-center gap-2 border-2 border-dashed border-slate-300 hover:border-blue-400 rounded-xl p-5 cursor-pointer bg-slate-50 transition">
                  <Upload className="w-6 h-6 text-slate-400" />
                  <span className="text-xs font-medium text-slate-600">
                    {formFile ? `${formFile.name} (${formatBytes(formFile.size)})` : 'Click to select PDF, PNG, JPG, or WEBP'}
                  </span>
                  <input
                    type="file"
                    accept="application/pdf,image/png,image/jpeg,image/webp"
                    onChange={(e) => setFormFile(e.target.files?.[0] ?? null)}
                    className="hidden"
                  />
                </label>
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setUploadOpen(false)}
                  className="px-4 py-2 rounded-xl border border-slate-300 text-sm font-semibold text-slate-700 hover:bg-slate-50 cursor-pointer"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading || !formFile}
                  className="px-5 py-2 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                >
                  {uploading ? 'Uploading...' : 'Upload PYQ'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Preview Modal */}
      {previewItem && (
        <div className="fixed inset-0 z-50 bg-slate-900/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl shadow-2xl w-full max-w-4xl h-[85vh] flex flex-col overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-slate-200">
              <div className="min-w-0">
                <h3 className="font-bold text-slate-900 truncate">{previewItem.title}</h3>
                <p className="text-xs text-slate-500">{previewItem.classLevel} · {previewItem.subject} · {previewItem.year}</p>
              </div>
              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => downloadAuthedFile(`/api/pyq/${previewItem.id}/download`, previewItem.fileName || `PYQ-${previewItem.year}.pdf`)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-700 text-white text-xs font-semibold cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  Download
                </button>
                <button
                  type="button"
                  onClick={closePreview}
                  className="p-1.5 rounded-lg text-slate-500 hover:bg-slate-100 cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>
            <div className="flex-1 bg-slate-100 overflow-auto flex items-center justify-center p-3">
              {loadingPreview || !previewUrl ? (
                <div className="flex flex-col items-center gap-2 text-xs text-slate-500">
                  <Loader2 className="w-6 h-6 animate-spin text-blue-600" />
                  Opening question paper...
                </div>
              ) : previewItem.fileMime?.startsWith('image/') ? (
                <img src={previewUrl} alt={previewItem.title} className="max-w-full max-h-full rounded-lg shadow" />
              ) : (
                <PdfInlineViewer src={previewUrl} title={previewItem.title} className="w-full h-full" />
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
