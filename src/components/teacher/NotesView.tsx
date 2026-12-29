import React, { useEffect, useState } from 'react';
import {
  Plus,
  Search,
  Download,
  Pencil,
  Trash2,
  FileText,
  Image as ImageIcon,
  BookOpen,
  Eye,
  Upload,
  HardDrive,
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
import { formatDateShort, formatFileSize } from '../../lib/format.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type {
  ClassLevel,
  StudyNoteRecord,
  Subject,
} from '../../shared/types.ts';
import { ConfirmDialog, EmptyState, Modal } from '../ui/Modal.tsx';
import { PdfInlineViewer } from '../ui/PdfInlineViewer.tsx';

interface StorageUsageSummary {
  usedBytes: number;
  quotaBytes: number;
  remainingBytes: number;
  maxFileSizeBytes: number;
  percentUsed: number;
  fileCount: number;
}

export function NotesView({
  fixedClass,
  notify,
}: {
  fixedClass?: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes, subjects } = useCatalog();
  const [notes, setNotes] = useState<StudyNoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>(fixedClass ?? 'all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<StudyNoteRecord | null>(null);
  const [classLevel, setClassLevel] = useState<ClassLevel>(fixedClass ?? 'Class 9');
  const [subject, setSubject] = useState<Subject>('Mathematics');
  const [chapter, setChapter] = useState('');
  const [topic, setTopic] = useState('');
  const [description, setDescription] = useState('');
  const [contentText, setContentText] = useState('');
  const [isPublished, setIsPublished] = useState(true);
  const [file, setFile] = useState<File | null>(null);
  const [removeExistingFile, setRemoveExistingFile] = useState(false);
  const [saving, setSaving] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<StudyNoteRecord | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [viewNote, setViewNote] = useState<StudyNoteRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [storageUsage, setStorageUsage] = useState<StorageUsageSummary | null>(null);

  const effectiveClass = fixedClass ?? (classFilter === 'all' ? '' : classFilter);

  const loadStorageUsage = async () => {
    try {
      const res = await apiJson<{ storage: StorageUsageSummary }>('/api/teacher/storage');
      setStorageUsage(res.storage);
    } catch {
      // non-blocking meter
    }
  };

  const loadNotes = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      if (subjectFilter !== 'all') qs.set('subject', subjectFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiJson<{ notes: StudyNoteRecord[] }>(`/api/teacher/notes?${qs.toString()}`);
      setNotes(res.notes);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load study notes.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fixedClass) setClassFilter(fixedClass);
  }, [fixedClass]);

  useEffect(() => {
    loadStorageUsage();
  }, []);

  useEffect(() => {
    const t = window.setTimeout(() => loadNotes(), 150);
    return () => window.clearTimeout(t);
  }, [effectiveClass, subjectFilter, search]);

  // Preview blob URLs are managed by the shared quick-open cache.

  const openCreate = () => {
    setEditing(null);
    setClassLevel(fixedClass ?? (classes[0] ?? 'Class 9'));
    setSubject(subjects.includes('Mathematics') ? 'Mathematics' : (subjects[0] ?? 'Mathematics'));
    setChapter('');
    setTopic('');
    setDescription('');
    setContentText('');
    setIsPublished(true);
    setFile(null);
    setRemoveExistingFile(false);
    setFormOpen(true);
  };

  const openEdit = (note: StudyNoteRecord) => {
    setEditing(note);
    setClassLevel(note.classLevel);
    setSubject(note.subject);
    setChapter(note.chapter);
    setTopic(note.topic);
    setDescription(note.description ?? '');
    setContentText(note.contentText ?? '');
    setIsPublished(note.isPublished);
    setFile(null);
    setRemoveExistingFile(false);
    setFormOpen(true);
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const fd = new FormData();
      fd.append('classLevel', classLevel);
      fd.append('subject', subject);
      fd.append('chapter', chapter.trim());
      fd.append('topic', topic.trim());
      fd.append('description', description.trim());
      fd.append('contentText', contentText.trim());
      fd.append('isPublished', String(isPublished));
      if (removeExistingFile) fd.append('removeFile', 'true');
      if (file) fd.append('file', file);

      const url = editing ? `/api/teacher/notes/${editing.id}` : '/api/teacher/notes';
      const method = editing ? 'PUT' : 'POST';
      const res = await apiFetch(url, { method, body: fd });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error ?? 'Failed to save note.');

      if (editing) {
        evictCachedPreviewUrl(`/api/notes/${editing.id}/`);
      }
      notify('success', editing ? 'Study note updated.' : 'Study note uploaded and saved.');
      setFormOpen(false);
      await Promise.all([loadNotes(), loadStorageUsage()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save note.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiJson(`/api/teacher/notes/${deleteTarget.id}`, { method: 'DELETE' });
      evictCachedPreviewUrl(`/api/notes/${deleteTarget.id}/`);
      notify('success', 'Note deleted.');
      setDeleteTarget(null);
      await Promise.all([loadNotes(), loadStorageUsage()]);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete note.');
    } finally {
      setDeleting(false);
    }
  };

  const openPreview = async (note: StudyNoteRecord) => {
    setViewNote(note);
    setPreviewUrl(null);
    const canPreview =
      Boolean(note.fileName) &&
      (Boolean(note.fileMime?.startsWith('image/')) || note.fileMime === 'application/pdf');
    if (canPreview) {
      setLoadingPreview(true);
      try {
        const blobUrl = await fetchCachedAuthedBlobUrl(`/api/notes/${note.id}/file?preview=1`);
        setPreviewUrl(blobUrl);
      } catch {
        notify('error', 'Could not load preview. Try downloading the file.');
      } finally {
        setLoadingPreview(false);
      }
    } else {
      setLoadingPreview(false);
    }
  };

  const prefetchNoteFile = (note: StudyNoteRecord) => {
    const canPreview =
      Boolean(note.fileName) &&
      (Boolean(note.fileMime?.startsWith('image/')) || note.fileMime === 'application/pdf');
    if (canPreview) {
      prefetchAuthedFile(`/api/notes/${note.id}/file?preview=1`);
    }
  };

  const handleDownload = async (note: StudyNoteRecord) => {
    if (!note.fileName) return;
    try {
      await downloadAuthedFile(`/api/notes/${note.id}/file`, note.fileName);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Download failed.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Storage Capacity Bar */}
      {storageUsage && (
        <div className="bg-white border border-slate-200 rounded-xl px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-8 h-8 rounded-lg bg-blue-50 text-[#1D4ED8] flex items-center justify-center shrink-0">
              <HardDrive size={16} />
            </div>
            <div className="min-w-0">
              <p className="text-xs font-semibold text-slate-900">
                Library Storage:{' '}
                <span className="font-mono text-[#1D4ED8]">
                  {formatFileSize(storageUsage.usedBytes)} / 5 GB
                </span>{' '}
                used
              </p>
              <p className="text-[11px] text-slate-500">
                {storageUsage.fileCount} {storageUsage.fileCount === 1 ? 'file' : 'files'} across Notes, PYQs &amp; Exam Papers · Max 100 MB per PDF/image
              </p>
            </div>
          </div>
          <div className="flex items-center gap-2.5 sm:w-48 shrink-0">
            <div className="flex-1 h-2 rounded-full bg-slate-100 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  storageUsage.percentUsed >= 90
                    ? 'bg-red-500'
                    : storageUsage.percentUsed >= 75
                    ? 'bg-amber-500'
                    : 'bg-[#1D4ED8]'
                }`}
                style={{ width: `${Math.min(100, Math.max(storageUsage.usedBytes > 0 ? 1.5 : 0, storageUsage.percentUsed))}%` }}
              />
            </div>
            <span className="text-[11px] font-mono text-slate-600 tabular-nums w-10 text-right">
              {storageUsage.percentUsed < 0.1 && storageUsage.usedBytes > 0
                ? '<0.1%'
                : `${storageUsage.percentUsed.toFixed(1)}%`}
            </span>
          </div>
        </div>
      )}

      {/* Toolbar */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3 flex-1 min-w-0">
          {!fixedClass && (
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
              {(['all', ...classes] as const).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    classFilter === cls ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cls === 'all' ? 'All Classes' : cls}
                </button>
              ))}
            </div>
          )}

          <div className="inline-flex p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
            {(['all', ...subjects] as const).map((sub) => (
              <button
                key={sub}
                type="button"
                onClick={() => setSubjectFilter(sub)}
                className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                  subjectFilter === sub ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {sub === 'all' ? 'All Subjects' : sub}
              </button>
            ))}
          </div>

          <div className="relative flex-1 min-w-[180px] max-w-xs">
            <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search chapter or topic..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={openCreate}
          className="h-9 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 shrink-0 whitespace-nowrap"
        >
          <Plus size={15} />
          Upload Note
        </button>
      </div>

      {/* Notes Grid */}
      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-44 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <EmptyState
            icon={<BookOpen size={22} />}
            title="No study notes yet"
            description="Upload chapter-wise PDF notes, diagrams, or written summaries for Class 9 and Class 10 students."
            action={
              <button
                type="button"
                onClick={openCreate}
                className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
              >
                Upload First Note
              </button>
            }
          />
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-4">
          {notes.map((note) => (
            <div
              key={note.id}
              onMouseEnter={() => prefetchNoteFile(note)}
              onTouchStart={() => prefetchNoteFile(note)}
              className="bg-white border border-slate-200 rounded-xl p-5 flex flex-col justify-between gap-4 hover:border-blue-300 transition-colors"
            >
              <div>
                <p className="text-xs text-slate-500 flex items-center gap-1.5 flex-wrap">
                  <span className="font-medium text-[#1D4ED8]">{note.classLevel}</span>
                  <span>·</span>
                  <span>{note.subject}</span>
                  <span>·</span>
                  <span className={note.isPublished ? 'text-emerald-700' : 'text-amber-700'}>
                    {note.isPublished ? 'Published' : 'Draft'}
                  </span>
                </p>

                <button
                  type="button"
                  onClick={() => openPreview(note)}
                  className="text-left font-display font-semibold text-base text-slate-900 hover:text-[#1D4ED8] mt-2 leading-snug transition-colors cursor-pointer"
                >
                  {note.topic}
                </button>
                <p className="text-xs font-medium text-slate-600 mt-0.5">{note.chapter}</p>
                {note.description && (
                  <p className="text-xs text-slate-500 mt-2 line-clamp-2 leading-relaxed">
                    {note.description}
                  </p>
                )}

                {note.fileName && (
                  <button
                    type="button"
                    onClick={() => openPreview(note)}
                    className="mt-3 w-full text-left text-xs text-slate-600 hover:text-[#1D4ED8] flex items-center gap-1.5 truncate cursor-pointer"
                    title="Quick open file"
                  >
                    {note.fileMime?.startsWith('image/') ? (
                      <ImageIcon size={14} className="text-[#1D4ED8] shrink-0" />
                    ) : (
                      <FileText size={14} className="text-red-600 shrink-0" />
                    )}
                    <span className="truncate font-mono underline decoration-slate-300 underline-offset-2">{note.fileName}</span>
                    {note.fileSize ? (
                      <span className="text-slate-400 shrink-0">({formatFileSize(note.fileSize)})</span>
                    ) : null}
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 tabular-nums">
                  {formatDateShort(note.createdAt)}
                </span>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => openPreview(note)}
                    title="View note"
                    aria-label="View note"
                    className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50"
                  >
                    <Eye size={15} />
                  </button>
                  {note.fileName && (
                    <button
                      type="button"
                      onClick={() => handleDownload(note)}
                      title="Download file"
                      aria-label="Download file"
                      className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50"
                    >
                      <Download size={15} />
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => openEdit(note)}
                    title="Edit note"
                    aria-label="Edit note"
                    className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setDeleteTarget(note)}
                    title="Delete note"
                    aria-label="Delete note"
                    className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50"
                  >
                    <Trash2 size={15} />
                  </button>
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      {/* Upload / Edit Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editing ? 'Edit Study Note' : 'Upload Study Note'}
        subtitle="Attach a PDF or image (max 100 MB) and/or write chapter notes directly."
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value as ClassLevel)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                {classes.map((cls) => (
                  <option key={cls} value={cls}>
                    {cls}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Subject *</label>
              <select
                value={subject}
                onChange={(e) => setSubject(e.target.value as Subject)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                {subjects.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Chapter *</label>
              <input
                type="text"
                required
                value={chapter}
                onChange={(e) => setChapter(e.target.value)}
                placeholder="e.g. Chapter 8: Introduction to Trigonometry"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Topic *</label>
              <input
                type="text"
                required
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Trigonometric Ratios & Solved Examples"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Short Description</label>
            <input
              type="text"
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="Brief summary shown on note card"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Written Note Content (optional)</label>
            <textarea
              rows={4}
              value={contentText}
              onChange={(e) => setContentText(e.target.value)}
              placeholder="Key formulas, definitions, or instructions for students..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1.5">
              Upload PDF or Image Attachment (optional, max 100 MB)
            </label>
            <label className="flex items-center justify-center gap-2 p-4 border-2 border-dashed border-slate-300 hover:border-[#2563EB] rounded-lg cursor-pointer transition-colors text-sm text-slate-600">
              <Upload size={16} className="text-[#1D4ED8]" />
              <span>{file ? `${file.name} (${formatFileSize(file.size)})` : 'Click to choose PDF, PNG, JPG, or WEBP'}</span>
              <input
                type="file"
                accept=".pdf,image/png,image/jpeg,image/webp"
                className="hidden"
                onChange={(e) => {
                  const chosen = e.target.files?.[0] ?? null;
                  setFile(chosen);
                  if (chosen) setRemoveExistingFile(false);
                }}
              />
            </label>
            {editing?.fileName && !file && !removeExistingFile && (
              <div className="mt-2 flex items-center justify-between text-xs text-slate-600">
                <span>Current file: {editing.fileName}</span>
                <button
                  type="button"
                  onClick={() => setRemoveExistingFile(true)}
                  className="text-red-600 hover:underline"
                >
                  Remove attachment
                </button>
              </div>
            )}
          </div>

          <div className="flex items-center gap-2.5 pt-1">
            <input
              id="note-publish"
              type="checkbox"
              checked={isPublished}
              onChange={(e) => setIsPublished(e.target.checked)}
              className="w-4 h-4 accent-[#1D4ED8]"
            />
            <label htmlFor="note-publish" className="text-sm text-slate-700">
              Publish immediately to {classLevel} students (sends notification)
            </label>
          </div>

          <div className="pt-4 border-t border-slate-100 flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editing ? 'Save Changes' : 'Save Note'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Preview Note Modal */}
      <Modal
        open={Boolean(viewNote)}
        onClose={() => {
          setViewNote(null);
          setLoadingPreview(false);
          setPreviewUrl(null);
        }}
        title={viewNote?.topic ?? 'Study Note'}
        subtitle={viewNote ? `${viewNote.classLevel} · ${viewNote.subject} · ${viewNote.chapter}` : ''}
        maxWidth={viewNote?.fileMime === 'application/pdf' ? 'max-w-4xl' : 'max-w-2xl'}
      >
        {viewNote && (
          <div className="space-y-4">
            {viewNote.description && <p className="text-sm text-slate-600">{viewNote.description}</p>}
            {loadingPreview && (
              <div className="h-64 rounded-lg border border-slate-200 bg-slate-50 flex flex-col items-center justify-center gap-2 text-xs text-slate-500">
                <Loader2 size={20} className="animate-spin text-[#1D4ED8]" />
                Loading document preview...
              </div>
            )}
            {!loadingPreview && previewUrl && viewNote.fileMime?.startsWith('image/') && (
              <img
                src={previewUrl}
                alt={viewNote.topic}
                className="w-full rounded-lg border border-slate-200 max-h-[420px] object-contain bg-slate-50"
              />
            )}
            {!loadingPreview && previewUrl && viewNote.fileMime === 'application/pdf' && (
              <PdfInlineViewer
                src={previewUrl}
                title={viewNote.topic}
                className="w-full h-[65vh]"
              />
            )}
            {viewNote.contentText && (
              <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                {viewNote.contentText}
              </div>
            )}
            {viewNote.fileName && (
              <div className="flex items-center justify-between pt-3 border-t border-slate-200">
                <span className="text-xs font-mono text-slate-600 truncate">
                  {viewNote.fileName} ({formatFileSize(viewNote.fileSize)})
                </span>
                <button
                  type="button"
                  onClick={() => handleDownload(viewNote)}
                  className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5"
                >
                  <Download size={14} />
                  Download File
                </button>
              </div>
            )}
          </div>
        )}
      </Modal>

      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Study Note?"
        message={deleteTarget ? `Delete "${deleteTarget.topic}" (${deleteTarget.classLevel}) permanently?` : ''}
        confirmLabel="Delete Note"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />
    </div>
  );
}
