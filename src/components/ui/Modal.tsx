import React, { useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { X, AlertCircle, CheckCircle2, GraduationCap } from 'lucide-react';

export function BrandLogo({ size = 36 }: { size?: number }) {
  const [imgFailed, setImgFailed] = useState(false);

  if (imgFailed) {
    return (
      <div
        className="flex items-center justify-center rounded-xl bg-gradient-to-br from-[#1746A2] to-[#7545D6] text-white shrink-0 shadow-sm"
        style={{ width: size, height: size }}
      >
        <GraduationCap size={Math.round(size * 0.58)} />
      </div>
    );
  }

  return (
    <img
      src="/src/assets/images/tuition_crest_emblem_1798106973467.jpg"
      alt="Dhanush Tuition Center Emblem"
      referrerPolicy="no-referrer"
      onError={() => setImgFailed(true)}
      className="rounded-xl object-contain bg-white shrink-0"
      style={{ width: size, height: size }}
    />
  );
}

export function Modal({
  open,
  onClose,
  title,
  subtitle,
  children,
  maxWidth = 'max-w-xl',
}: {
  open: boolean;
  onClose: () => void;
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  maxWidth?: string;
}) {
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    window.addEventListener('keydown', onKey);
    return () => {
      document.body.style.overflow = prevOverflow;
      window.removeEventListener('keydown', onKey);
    };
  }, [open, onClose]);

  if (!open || typeof document === 'undefined') return null;

  return createPortal(
    <div
      className="fixed inset-0 z-[70] flex items-center justify-center bg-[#101B3D]/60 backdrop-blur-[3px] p-3 sm:p-4"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className={`w-full ${maxWidth} max-h-[90dvh] flex flex-col bg-white dark:bg-[#101B3D] rounded-2xl border border-slate-200 dark:border-[#243563] shadow-2xl animate-scale-in`}
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-4 px-5 sm:px-6 py-4 border-b border-slate-200 dark:border-[#243563] shrink-0">
          <div className="min-w-0">
            <h3 className="text-base sm:text-lg font-bold text-[#101B3D] dark:text-white truncate">{title}</h3>
            {subtitle && <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1.5 rounded-xl text-slate-400 hover:text-[#101B3D] dark:hover:text-white hover:bg-slate-100 dark:hover:bg-[#192958] transition-colors shrink-0 cursor-pointer"
          >
            <X size={18} />
          </button>
        </div>
        <div className="px-5 sm:px-6 py-5 overflow-y-auto flex-1">{children}</div>
      </div>
    </div>,
    document.body,
  );
}

export function ConfirmDialog({
  open,
  title,
  message,
  confirmLabel = 'Confirm',
  danger = false,
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  message: string;
  confirmLabel?: string;
  danger?: boolean;
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  return (
    <Modal open={open} onClose={onCancel} title={title} maxWidth="max-w-md">
      <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{message}</p>
      <div className="mt-6 flex items-center justify-end gap-3">
        <button
          type="button"
          onClick={onCancel}
          disabled={loading}
          className="px-4 py-2 text-sm font-medium text-slate-700 dark:text-slate-200 bg-white dark:bg-[#16244F] border border-slate-300 dark:border-[#243563] rounded-xl hover:bg-slate-50 dark:hover:bg-[#1D2E60] transition-colors whitespace-nowrap"
        >
          Cancel
        </button>
        <button
          type="button"
          onClick={onConfirm}
          disabled={loading}
          className={`px-4 py-2 text-sm font-semibold text-white rounded-xl transition-all whitespace-nowrap disabled:opacity-60 ${
            danger ? 'bg-red-600 hover:bg-red-700' : 'bg-brand-button shadow-sm'
          }`}
        >
          {loading ? 'Processing...' : confirmLabel}
        </button>
      </div>
    </Modal>
  );
}

export interface ToastItem {
  id: number;
  type: 'success' | 'error';
  message: string;
}

export function ToastContainer({ toasts, onDismiss }: { toasts: ToastItem[]; onDismiss: (id: number) => void }) {
  if (toasts.length === 0) return null;
  return (
    <div className="fixed bottom-20 lg:bottom-5 right-4 z-[80] flex flex-col gap-2 max-w-sm w-full pointer-events-none px-4 sm:px-0">
      {toasts.map((t) => (
        <div
          key={t.id}
          className={`pointer-events-auto flex items-start gap-2.5 px-4 py-3 rounded-2xl border shadow-xl text-sm animate-fade-up ${
            t.type === 'success'
              ? 'bg-white dark:bg-[#101B3D] border-emerald-200 dark:border-emerald-700/60 text-slate-800 dark:text-slate-100'
              : 'bg-white dark:bg-[#101B3D] border-red-200 dark:border-red-700/60 text-slate-800 dark:text-slate-100'
          }`}
        >
          {t.type === 'success' ? (
            <CheckCircle2 size={18} className="text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5" />
          ) : (
            <AlertCircle size={18} className="text-red-600 dark:text-red-400 shrink-0 mt-0.5" />
          )}
          <span className="flex-1 leading-snug">{t.message}</span>
          <button
            type="button"
            onClick={() => onDismiss(t.id)}
            aria-label="Dismiss message"
            className="text-slate-400 hover:text-slate-700 dark:hover:text-white shrink-0"
          >
            <X size={15} />
          </button>
        </div>
      ))}
    </div>
  );
}

export function EmptyState({
  icon,
  title,
  description,
  action,
}: {
  icon: React.ReactNode;
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center text-center py-12 px-6 border border-dashed border-slate-200 dark:border-[#243563] rounded-2xl bg-slate-50/60 dark:bg-[#0D1633]/60">
      <div className="w-12 h-12 rounded-2xl bg-gradient-to-br from-[#1746A2]/15 to-[#7545D6]/15 text-[#1746A2] dark:text-[#36BDF8] flex items-center justify-center mb-3">
        {icon}
      </div>
      <h4 className="text-base font-bold text-[#101B3D] dark:text-white">{title}</h4>
      <p className="text-sm text-slate-500 dark:text-slate-400 max-w-sm mt-1 leading-relaxed">{description}</p>
      {action && <div className="mt-4">{action}</div>}
    </div>
  );
}
