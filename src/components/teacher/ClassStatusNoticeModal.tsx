import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  CalendarOff,
  CheckCircle2,
  Copy,
  Check,
  Loader2,
  MessageCircle,
  MessageSquare,
  Send,
  RotateCcw,
} from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { formatDateShort, getTodayISTClient } from '../../lib/format.ts';
import {
  buildClassStatusNoticeMessage,
  buildSmsUrl,
  buildWhatsAppUrl,
  type ClassStatusNoticeType,
  type MessageLanguage,
} from '../../lib/messaging.ts';
import { getWeekdayInfo } from '../../shared/schedule.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import { useLanguage } from '../../lib/i18n.tsx';
import { Modal } from '../ui/Modal.tsx';
import { DatePickerInput } from '../ui/DatePickerInput.tsx';
import { LanguageToggle } from '../ui/LanguageSwitcher.tsx';

interface RecipientItem {
  studentId: number;
  studentCode: string;
  fullName: string;
  fatherName: string;
  phone: string;
  classLevel: string;
  batchName: string | null;
  classDays: string | null;
  classTime: string | null;
}

const REASON_PRESETS: Record<ClassStatusNoticeType, string[]> = {
  cancelled: [
    'Heavy rain & weather conditions',
    'Teacher is unavailable today',
    'Urgent maintenance at the center',
  ],
  no_class: [
    'Revision / self-study day — no regular class',
    'Special exam preparation break',
    'No class scheduled today',
  ],
  holiday: [
    'Festival Holiday',
    'Public / National Holiday',
    'School Exam Break',
  ],
};

export function ClassStatusNoticeModal({
  open,
  onClose,
  notify,
}: {
  open: boolean;
  onClose: () => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes } = useCatalog();
  const { lang } = useLanguage();

  const [noticeType, setNoticeType] = useState<ClassStatusNoticeType>('cancelled');
  const [date, setDate] = useState(getTodayISTClient());
  const [endDate, setEndDate] = useState('');
  const [classLevel, setClassLevel] = useState<string>('all');
  const [timeSlot, setTimeSlot] = useState<string>('all');
  const [scheduledOnly, setScheduledOnly] = useState<boolean>(true);
  const [reason, setReason] = useState('');
  const [msgLang, setMsgLang] = useState<MessageLanguage>(lang);
  const [sendInApp, setSendInApp] = useState(true);

  const [timings, setTimings] = useState<string[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [recipients, setRecipients] = useState<RecipientItem[] | null>(null);
  const [sentIds, setSentIds] = useState<Set<number>>(new Set());
  const [copiedId, setCopiedId] = useState<number | 'all' | null>(null);

  useEffect(() => {
    if (!open) return;
    setMsgLang(lang);
    setFormError(null);
    apiJson<{ timings: string[] }>('/api/teacher/notices/timings')
      .then((res) => setTimings(res.timings ?? []))
      .catch(() => {});
  }, [open, lang]);

  const weekday = getWeekdayInfo(date);
  const dateFormatted = formatDateShort(date);
  const endDateFormatted = endDate && endDate > date ? formatDateShort(endDate) : null;
  const effectiveTimeSlot = noticeType === 'holiday' ? 'all' : timeSlot;

  const buildMsg = (studentName?: string, studentTime?: string | null) =>
    buildClassStatusNoticeMessage({
      studentName,
      noticeType,
      dateFormatted,
      endDateFormatted,
      classLevel,
      classTime: studentTime ?? (effectiveTimeSlot !== 'all' ? effectiveTimeSlot : null),
      reason,
      language: msgLang,
    });

  const handlePrepare = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    setFormError(null);
    try {
      const res = await apiJson<{
        title: string;
        message: string;
        recipientCount: number;
        recipients: RecipientItem[];
      }>('/api/teacher/notices/class-status', {
        method: 'POST',
        body: JSON.stringify({
          noticeType,
          date,
          endDate: noticeType === 'holiday' && endDate && endDate > date ? endDate : null,
          classLevel,
          timeSlot: effectiveTimeSlot,
          scheduledOnly,
          reason: reason.trim(),
          sendInAppNotification: sendInApp,
        }),
      });
      setRecipients(res.recipients);
      setSentIds(new Set());
      notify(
        'success',
        res.recipientCount > 0
          ? `Notice published${sendInApp ? ' to student portal' : ''}! Ready to send WhatsApp to ${res.recipientCount} student(s).`
          : 'No active students matched this schedule filter.',
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to create notice.';
      setFormError(msg);
      notify('error', msg);
    } finally {
      setSubmitting(false);
    }
  };

  const markSent = (studentId: number) => {
    setSentIds((prev) => {
      const next = new Set(prev);
      next.add(studentId);
      return next;
    });
  };

  const copyMessage = async (text: string, id: number | 'all') => {
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement('textarea');
        ta.value = text;
        ta.style.position = 'fixed';
        ta.style.opacity = '0';
        document.body.appendChild(ta);
        ta.focus();
        ta.select();
        document.execCommand('copy');
        ta.remove();
      }
      setCopiedId(id);
      window.setTimeout(() => setCopiedId(null), 1800);
    } catch {
      notify('error', 'Could not copy message.');
    }
  };

  const resetForm = () => {
    setRecipients(null);
    setSentIds(new Set());
  };

  return (
    <Modal
      open={open}
      onClose={onClose}
      title="Class Cancel / Holiday Notice (WhatsApp)"
      subtitle="Notify scheduled students in-app and directly on their WhatsApp number"
      maxWidth="max-w-3xl"
    >
      {recipients === null ? (
        <form onSubmit={handlePrepare} className="space-y-4">
          <div className="p-4 rounded-xl bg-gradient-to-r from-[#DC2626] via-[#D97706] to-[#FFC83D] text-white flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-white/20 flex items-center justify-center shrink-0">
              <CalendarOff size={20} />
            </div>
            <div className="min-w-0">
              <p className="font-display font-bold text-sm">Instant Class Off &amp; Holiday Alert</p>
              <p className="text-xs text-white/90">
                Select class, time slot, and date — sends portal alert + generates 1-tap WhatsApp messages for parents.
              </p>
            </div>
          </div>

          {/* Notice Type Pills */}
          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
              Notice Type
            </label>
            <div className="grid grid-cols-3 gap-2">
              {(
                [
                  { id: 'cancelled', label: 'Class Cancelled' },
                  { id: 'no_class', label: 'No Class Today' },
                  { id: 'holiday', label: 'Holiday' },
                ] as const
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => {
                    setNoticeType(opt.id);
                    setReason('');
                  }}
                  className={`py-2.5 px-2 rounded-xl border text-xs font-bold transition-all ${
                    noticeType === opt.id
                      ? 'bg-[#1746A2] text-white border-[#1746A2] shadow-sm'
                      : 'bg-white dark:bg-[#101B3D] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#243563] hover:border-blue-300'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Date {weekday ? `(${weekday.full})` : ''} *
              </label>
              <DatePickerInput
                required
                value={date}
                onChange={setDate}
                ariaLabel="Notice Date (DD/MM/YY)"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm font-mono text-slate-900 dark:text-white"
              />
            </div>

            {noticeType === 'holiday' ? (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  End Date (Optional, for multi-day)
                </label>
                <DatePickerInput
                  min={date}
                  value={endDate}
                  onChange={setEndDate}
                  placeholder="DD/MM/YY"
                  ariaLabel="End Date (DD/MM/YY)"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm font-mono text-slate-900 dark:text-white"
                />
              </div>
            ) : (
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                  Class Time Slot
                </label>
                <select
                  value={timeSlot}
                  onChange={(e) => setTimeSlot(e.target.value)}
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
                >
                  <option value="all">All Time Slots</option>
                  {timings.map((t) => (
                    <option key={t} value={t}>{t}</option>
                  ))}
                </select>
              </div>
            )}

            <div>
              <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
                Target Class
              </label>
              <select
                value={classLevel}
                onChange={(e) => setClassLevel(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
              >
                <option value="all">All Classes</option>
                {classes.map((c) => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>

            <div className="flex flex-col justify-end pb-1 gap-1.5">
              <span className="text-xs font-semibold text-slate-700 dark:text-slate-300">WhatsApp Language</span>
              <LanguageToggle value={msgLang} onChange={setMsgLang} compact />
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={scheduledOnly}
                onChange={(e) => setScheduledOnly(e.target.checked)}
                className="w-4 h-4 accent-[#1746A2] rounded"
              />
              Only students scheduled on {weekday?.short ?? 'this day'}
            </label>
            <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-200 cursor-pointer">
              <input
                type="checkbox"
                checked={sendInApp}
                onChange={(e) => setSendInApp(e.target.checked)}
                className="w-4 h-4 accent-[#1746A2] rounded"
              />
              Also send Student Portal in-app notification
            </label>
          </div>

          <div>
            <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1">
              Reason / Custom Message
            </label>
            <textarea
              rows={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. Heavy rain, Teacher unavailable, Festival holiday..."
              className="w-full p-3 rounded-xl border border-slate-300 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-sm text-slate-900 dark:text-white"
            />
            <div className="flex flex-wrap gap-1.5 mt-1.5">
              {REASON_PRESETS[noticeType].map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setReason(p)}
                  className="text-[11px] px-2.5 py-1 rounded-lg bg-slate-100 dark:bg-[#16244F] hover:bg-blue-50 dark:hover:bg-[#1D2D59] text-slate-700 dark:text-slate-200 border border-slate-200 dark:border-[#243563]"
                >
                  {p}
                </button>
              ))}
            </div>
          </div>

          {/* Live Preview */}
          <div className="rounded-xl border border-emerald-200 dark:border-emerald-800/50 bg-emerald-50/70 dark:bg-emerald-950/20 p-3.5">
            <p className="text-[11px] font-bold text-emerald-800 dark:text-emerald-300 uppercase tracking-wide mb-1">
              WhatsApp Message Preview
            </p>
            <pre className="whitespace-pre-wrap font-sans text-xs text-slate-800 dark:text-slate-200 leading-relaxed">
              {buildMsg()}
            </pre>
          </div>

          {formError && (
            <div className="p-3 rounded-xl border border-red-200 dark:border-red-800/60 bg-red-50 dark:bg-red-950/30 text-red-700 dark:text-red-300 text-xs flex items-start gap-2">
              <AlertCircle size={15} className="shrink-0 mt-0.5" />
              <span>{formError}</span>
            </div>
          )}

          <div className="pt-2 flex items-center justify-end gap-2.5 border-t border-slate-200 dark:border-[#243563]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-4 text-sm font-medium text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-[#16244F] rounded-lg cursor-pointer"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="h-10 px-5 text-sm font-bold text-white bg-gradient-to-r from-[#16A34A] to-[#15803D] hover:opacity-95 rounded-lg inline-flex items-center gap-2 shadow-sm disabled:opacity-60 cursor-pointer"
            >
              {submitting ? <Loader2 size={16} className="animate-spin" /> : <Send size={15} />}
              Publish &amp; Open WhatsApp List
            </button>
          </div>
        </form>
      ) : (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-emerald-50 dark:bg-emerald-950/30 border border-emerald-200 dark:border-emerald-800/50 flex flex-wrap items-center justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <CheckCircle2 size={19} className="text-emerald-600 shrink-0 mt-0.5" />
              <div>
                <p className="font-display font-bold text-sm text-[#101B3D] dark:text-white">
                  {recipients.length} Student{recipients.length === 1 ? '' : 's'} Ready to Notify
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300">
                  Sent on WhatsApp: <strong className="font-mono">{sentIds.size}/{recipients.length}</strong>
                  {' · '}Tap WhatsApp beside each student to send directly.
                </p>
              </div>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => copyMessage(buildMsg(), 'all')}
                className="h-8 px-3 rounded-lg bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                {copiedId === 'all' ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                Copy Group Msg
              </button>
              <button
                type="button"
                onClick={resetForm}
                className="h-8 px-3 rounded-lg bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1.5"
              >
                <RotateCcw size={13} /> New
              </button>
            </div>
          </div>

          {recipients.length === 0 ? (
            <div className="py-10 text-center text-sm text-slate-500">
              No students match the selected class / day / time slot. Try unchecking “Only students scheduled on {weekday?.short}”.
            </div>
          ) : (
            <div className="max-h-[50vh] overflow-y-auto divide-y divide-slate-100 dark:divide-[#1D2D59] rounded-xl border border-slate-200 dark:border-[#243563]">
              {recipients.map((r) => {
                const msg = buildMsg(r.fullName, r.classTime);
                const isSent = sentIds.has(r.studentId);
                return (
                  <div
                    key={r.studentId}
                    className={`p-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 ${
                      isSent ? 'bg-emerald-50/40 dark:bg-emerald-950/15' : 'bg-white dark:bg-[#101B3D]'
                    }`}
                  >
                    <div className="min-w-0">
                      <p className="font-semibold text-sm text-[#101B3D] dark:text-white flex items-center gap-2 truncate">
                        {r.fullName}
                        {isSent && (
                          <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-900/50 dark:text-emerald-300">
                            SENT ✓
                          </span>
                        )}
                      </p>
                      <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                        {r.classLevel}
                        {r.classTime ? ` · ${r.classTime}` : ''}
                        {r.classDays ? ` · ${r.classDays}` : ''}
                        {' · '}{r.phone}
                      </p>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <a
                        href={buildWhatsAppUrl(r.phone, msg)}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => markSent(r.studentId)}
                        className="h-8 px-3 rounded-lg bg-[#16A34A] hover:bg-[#15803D] text-white text-xs font-bold inline-flex items-center gap-1.5"
                      >
                        <MessageCircle size={13} />
                        WhatsApp
                      </a>
                      <a
                        href={buildSmsUrl(r.phone, msg)}
                        onClick={() => markSent(r.studentId)}
                        className="h-8 px-2.5 rounded-lg bg-slate-100 dark:bg-[#16244F] hover:bg-slate-200 text-slate-700 dark:text-slate-200 text-xs font-semibold inline-flex items-center gap-1"
                      >
                        <MessageSquare size={12} />
                        SMS
                      </a>
                      <button
                        type="button"
                        onClick={() => copyMessage(msg, r.studentId)}
                        title="Copy message"
                        className="h-8 w-8 rounded-lg border border-slate-200 dark:border-[#243563] text-slate-500 hover:bg-slate-100 dark:hover:bg-[#16244F] flex items-center justify-center"
                      >
                        {copiedId === r.studentId ? <Check size={13} className="text-emerald-600" /> : <Copy size={13} />}
                      </button>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          <div className="pt-2 flex justify-end border-t border-slate-200 dark:border-[#243563]">
            <button
              type="button"
              onClick={onClose}
              className="h-10 px-5 text-sm font-semibold text-white bg-[#1746A2] hover:bg-[#1E40AF] rounded-lg"
            >
              Done
            </button>
          </div>
        </div>
      )}
    </Modal>
  );
}
