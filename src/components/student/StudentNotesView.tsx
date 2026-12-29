import { useEffect, useMemo, useState } from 'react';
import {
  Search,
  Download,
  FileText,
  Image as ImageIcon,
  BookOpen,
  Eye,
  ShieldAlert,
  Loader2,
} from 'lucide-react';
import { apiJson, downloadAuthedFile, fetchCachedAuthedBlobUrl, prefetchAuthedFile } from '../../lib/api.ts';
import { formatDateShort, formatFileSize } from '../../lib/format.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type { StudyNoteRecord, Subject } from '../../shared/types.ts';
import { EmptyState, Modal } from '../ui/Modal.tsx';
import { PdfInlineViewer } from '../ui/PdfInlineViewer.tsx';

export function StudentNotesView({
  classLevel,
  studentName,
  studentCode,
  studentPhone,
  initialOpenNoteId,
  onClearInitialNoteId,
  notify,
}: {
  classLevel: string;
  studentName?: string;
  studentCode?: string;
  studentPhone?: string;
  initialOpenNoteId?: number | null;
  onClearInitialNoteId?: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { subjects } = useCatalog();
  const [notes, setNotes] = useState<StudyNoteRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [search, setSearch] = useState('');
  const [viewNote, setViewNote] = useState<StudyNoteRecord | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [loadingPreview, setLoadingPreview] = useState(false);
  const [isBlurred, setIsBlurred] = useState(false);

  const watermarkText = useMemo(() => {
    const parts = [studentName || 'Dhanush Student', studentCode, studentPhone].filter(Boolean);
    return parts.join(' · ');
  }, [studentName, studentCode, studentPhone]);

  useEffect(() => {
    const t = window.setTimeout(async () => {
      setLoading(true);
      try {
        const qs = new URLSearchParams();
        if (subjectFilter !== 'all') qs.set('subject', subjectFilter);
        if (search.trim()) qs.set('search', search.trim());
        const res = await apiJson<{ notes: StudyNoteRecord[] }>(`/api/student/notes?${qs.toString()}`);
        setNotes(res.notes);
      } catch (err) {
        notify('error', err instanceof Error ? err.message : 'Failed to load study notes.');
      } finally {
        setLoading(false);
      }
    }, 150);
    return () => window.clearTimeout(t);
  }, [subjectFilter, search]);

  // Preview blob URLs are managed by the shared quick-open cache.
  useEffect(() => {
    if (!initialOpenNoteId || notes.length === 0) return;
    const match = notes.find((n) => n.id === initialOpenNoteId);
    if (match) {
      onClearInitialNoteId?.();
      void openNote(match);
    }
  }, [initialOpenNoteId, notes]);

  // Deter screenshots, printing, saving, and screen-capture switching while viewing notes
  useEffect(() => {
    if (!viewNote) {
      setIsBlurred(false);
      return;
    }

    const handleKeyDown = (e: KeyboardEvent) => {
      const key = e.key.toLowerCase();
      const ctrlOrMeta = e.ctrlKey || e.metaKey;
      const isPrintScreen = e.key === 'PrintScreen' || e.keyCode === 44;
      const isBlockedCombo =
        (ctrlOrMeta && ['p', 's', 'u', 'c'].includes(key)) ||
        (ctrlOrMeta && e.shiftKey && ['i', 'j', 'c', 's'].includes(key));

      if (isPrintScreen || isBlockedCombo) {
        e.preventDefault();
        e.stopPropagation();
        if (isPrintScreen) {
          setIsBlurred(true);
          try {
            navigator.clipboard?.writeText('').catch(() => {});
          } catch {
            // ignore
          }
          window.setTimeout(() => setIsBlurred(false), 1800);
        }
        notify('error', 'Screenshots, copying, and printing are disabled for Study Notes.');
      }
    };

    const handleBlur = () => {
      window.setTimeout(() => {
        if (document.activeElement?.tagName === 'IFRAME') return;
        setIsBlurred(true);
      }, 0);
    };
    const handleFocus = () => setIsBlurred(false);
    const handleVisibility = () => setIsBlurred(document.hidden);

    window.addEventListener('keydown', handleKeyDown, true);
    window.addEventListener('blur', handleBlur);
    window.addEventListener('focus', handleFocus);
    document.addEventListener('visibilitychange', handleVisibility);

    return () => {
      window.removeEventListener('keydown', handleKeyDown, true);
      window.removeEventListener('blur', handleBlur);
      window.removeEventListener('focus', handleFocus);
      document.removeEventListener('visibilitychange', handleVisibility);
    };
  }, [viewNote]);

  const openNote = async (note: StudyNoteRecord) => {
    setViewNote(note);
    setPreviewUrl(null);
    const canPreview =
      Boolean(note.fileName) &&
      (Boolean(note.fileMime?.startsWith('image/')) || note.fileMime === 'application/pdf');
    if (canPreview) {
      setLoadingPreview(true);
      try {
        const url = await fetchCachedAuthedBlobUrl(`/api/notes/${note.id}/file?preview=1`);
        setPreviewUrl(url);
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
    <div
      className="space-y-5 select-none print:hidden"
      onContextMenu={(e) => e.preventDefault()}
      onCopy={(e) => e.preventDefault()}
      onCut={(e) => e.preventDefault()}
      onDragStart={(e) => e.preventDefault()}
    >
      <div className="rounded-lg bg-amber-50 border border-amber-200 px-3.5 py-2.5 flex items-center gap-2 text-xs text-amber-800">
        <ShieldAlert size={15} className="shrink-0 text-amber-600" />
        <span>
          <strong>Protected Notes:</strong> Screenshots, copying, and printing are restricted inside Study Notes. Your student ID is watermarked on opened notes.
        </span>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="inline-flex p-1 bg-slate-200/70 rounded-lg self-start overflow-x-auto max-w-full">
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

        <div className="relative max-w-xs w-full">
          <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
          <input
            type="text"
            placeholder="Search chapter or topic..."
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            className="w-full h-9 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-xs select-text"
          />
        </div>
      </div>

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="h-40 rounded-xl bg-white border border-slate-200 animate-pulse" />
          ))}
        </div>
      ) : notes.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <EmptyState
            icon={<BookOpen size={22} />}
            title={`No ${classLevel} notes published yet`}
            description="Published PDFs and chapter notes from your teacher will appear here automatically."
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
                <p className="text-xs text-slate-500">
                  <span className="font-medium text-[#1D4ED8]">{note.subject}</span> · {note.chapter}
                </p>
                <button
                  type="button"
                  onClick={() => openNote(note)}
                  className="text-left font-display font-semibold text-base text-slate-900 hover:text-[#1D4ED8] mt-1.5 leading-snug transition-colors cursor-pointer"
                >
                  {note.topic}
                </button>
                {note.description && (
                  <p className="text-xs text-slate-500 mt-2 line-clamp-2">{note.description}</p>
                )}
                {note.fileName && (
                  <button
                    type="button"
                    onClick={() => openNote(note)}
                    className="mt-3 w-full text-left text-xs text-slate-600 hover:text-[#1D4ED8] flex items-center gap-1.5 truncate cursor-pointer"
                    title="Quick open file"
                  >
                    {note.fileMime?.startsWith('image/') ? (
                      <ImageIcon size={14} className="text-[#1D4ED8] shrink-0" />
                    ) : (
                      <FileText size={14} className="text-red-600 shrink-0" />
                    )}
                    <span className="truncate font-mono underline decoration-slate-300 underline-offset-2">{note.fileName}</span>
                  </button>
                )}
              </div>

              <div className="pt-3 border-t border-slate-100 flex items-center justify-between gap-2">
                <span className="text-[11px] text-slate-400 tabular-nums">{formatDateShort(note.createdAt)}</span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => openNote(note)}
                    className="px-2.5 py-1.5 text-xs font-medium text-slate-700 bg-slate-100 hover:bg-slate-200 rounded-md inline-flex items-center gap-1"
                  >
                    <Eye size={13} />
                    View
                  </button>
                  {note.fileName && (
                    <button
                      type="button"
                      onClick={() => handleDownload(note)}
                      className="px-2.5 py-1.5 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-md inline-flex items-center gap-1"
                    >
                      <Download size={13} />
                      Download
                    </button>
                  )}
                </div>
              </div>
            </div>
          ))}
        </div>
      )}

      <Modal
        open={Boolean(viewNote)}
        onClose={() => {
          setViewNote(null);
          setIsBlurred(false);
          setLoadingPreview(false);
          setPreviewUrl(null);
        }}
        title={viewNote?.topic ?? 'Study Note'}
        subtitle={viewNote ? `${viewNote.classLevel} · ${viewNote.subject} · ${viewNote.chapter}` : ''}
        maxWidth={viewNote?.fileMime === 'application/pdf' ? 'max-w-4xl' : 'max-w-2xl'}
      >
        {viewNote && (
          <>
            <div className="hidden print:block p-8 text-center text-sm font-semibold text-red-700">
              Printing study notes is disabled. Please view inside Dhanush Tuition Center portal.
            </div>
            <div
              className="relative overflow-hidden space-y-4 select-none print:hidden"
              onContextMenu={(e) => e.preventDefault()}
              onCopy={(e) => e.preventDefault()}
              onCut={(e) => e.preventDefault()}
              onDragStart={(e) => e.preventDefault()}
            >
              {/* Watermark overlay */}
              <div
                aria-hidden="true"
                className="pointer-events-none select-none absolute inset-0 z-10 overflow-hidden grid grid-cols-2 gap-y-12 gap-x-6 place-items-center -rotate-18 opacity-[0.14]"
              >
                {Array.from({ length: 12 }).map((_, i) => (
                  <span
                    key={i}
                    className="font-mono text-[11px] font-bold tracking-wider text-slate-900 whitespace-nowrap"
                  >
                    {watermarkText}
                  </span>
                ))}
              </div>

              {/* Content area (blurred when window loses focus or PrintScreen pressed) */}
              <div
                className={`relative z-0 space-y-4 transition-all duration-150 ${
                  isBlurred ? 'blur-lg opacity-25' : ''
                }`}
              >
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
                    draggable={false}
                    className="w-full rounded-lg border border-slate-200 max-h-[420px] object-contain bg-slate-50 pointer-events-none"
                  />
                )}
                {!loadingPreview && previewUrl && viewNote.fileMime === 'application/pdf' && (
                  <PdfInlineViewer
                    src={previewUrl}
                    title={viewNote.topic}
                    className="w-full h-[65vh]"
                    protectedView
                  />
                )}
                {viewNote.contentText && (
                  <div className="p-4 rounded-lg bg-slate-50 border border-slate-200 text-sm text-slate-800 whitespace-pre-wrap leading-relaxed">
                    {viewNote.contentText}
                  </div>
                )}
              </div>

              {isBlurred && (
                <div className="absolute inset-0 z-20 flex items-center justify-center bg-white/60 backdrop-blur-xs rounded-lg">
                  <div className="px-4 py-2.5 rounded-lg bg-slate-900 text-white text-xs font-medium flex items-center gap-2">
                    <ShieldAlert size={14} />
                    Content hidden while inactive or capturing screen
                  </div>
                </div>
              )}

              {viewNote.fileName && (
                <div className="relative z-20 flex items-center justify-between pt-3 border-t border-slate-200">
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
          </>
        )}
      </Modal>
    </div>
  );
}
