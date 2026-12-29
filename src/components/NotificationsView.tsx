import React, { useEffect, useState } from 'react';
import {
  Bell,
  CheckCheck,
  Send,
  Trash2,
  BookOpen,
  CalendarCheck,
  IndianRupee,
  Megaphone,
  ClipboardList,
  MessageCircle,
  MessageSquare,
} from 'lucide-react';
import { apiJson } from '../lib/api.ts';
import { formatRelativeTime } from '../lib/format.ts';
import { useCatalog } from '../hooks/useCatalog.ts';
import {
  buildAnnouncementShareMessage,
  buildSmsUrl,
  buildWhatsAppUrl,
} from '../lib/messaging.ts';
import type {
  NotificationCategory,
  NotificationRecord,
  StudentProfile,
  UserRole,
} from '../shared/types.ts';
import { EmptyState, Modal } from './ui/Modal.tsx';
import { LanguageToggle } from './ui/LanguageSwitcher.tsx';
import { useLanguage, type AppLanguage } from '../lib/i18n.tsx';

function classToRecipientKey(className: string): string {
  return className.trim().toLowerCase().replace(/[^a-z0-9]+/g, '_').replace(/^_+|_+$/g, '');
}

function categoryMeta(cat: NotificationCategory) {
  switch (cat) {
    case 'note':
      return { label: 'Study Note', icon: <BookOpen size={15} className="text-[#1D4ED8]" /> };
    case 'attendance':
      return { label: 'Attendance', icon: <CalendarCheck size={15} className="text-emerald-600" /> };
    case 'fee':
      return { label: 'Fee Update', icon: <IndianRupee size={15} className="text-amber-600" /> };
    case 'exam':
      return { label: 'Exam', icon: <ClipboardList size={15} className="text-indigo-600" /> };
    default:
      return { label: 'Announcement', icon: <Megaphone size={15} className="text-[#1E3A8A]" /> };
  }
}

export function NotificationsView({
  role,
  onUnreadChange,
  notify,
}: {
  role: UserRole;
  onUnreadChange: (count: number) => void;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes } = useCatalog();
  const { lang, t } = useLanguage();
  const [msgLang, setMsgLang] = useState<AppLanguage>(lang);
  const [items, setItems] = useState<NotificationRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [announceOpen, setAnnounceOpen] = useState(false);
  const [students, setStudents] = useState<StudentProfile[]>([]);

  const [recipientType, setRecipientType] = useState<string>('all');
  const [studentId, setStudentId] = useState('');
  const [title, setTitle] = useState('');
  const [message, setMessage] = useState('');
  const [sending, setSending] = useState(false);

  const [shareModal, setShareModal] = useState<{
    title: string;
    message: string;
    recipients: StudentProfile[];
  } | null>(null);

  useEffect(() => {
    setMsgLang(lang);
  }, [lang, shareModal]);

  const load = async () => {
    setLoading(true);
    try {
      const res = await apiJson<{ notifications: NotificationRecord[] }>('/api/notifications');
      setItems(res.notifications);
      onUnreadChange(res.notifications.filter((n) => !n.isRead).length);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load notifications.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    load();
    if (role === 'teacher') {
      apiJson<{ students: StudentProfile[] }>('/api/teacher/students')
        .then((r) => setStudents(r.students))
        .catch(() => {});
    }
  }, [role]);

  const markRead = async (id: number) => {
    try {
      await apiJson(`/api/notifications/${id}/read`, { method: 'POST' });
      setItems((prev) => {
        const next = prev.map((n) => (n.id === id ? { ...n, isRead: true } : n));
        onUnreadChange(next.filter((n) => !n.isRead).length);
        return next;
      });
    } catch {
      // ignore
    }
  };

  const markAllRead = async () => {
    try {
      await apiJson('/api/notifications/read-all', { method: 'POST' });
      setItems((prev) => prev.map((n) => ({ ...n, isRead: true })));
      onUnreadChange(0);
      notify('success', 'All notifications marked as read.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to update notifications.');
    }
  };

  const sendAnnouncement = async (e: React.FormEvent) => {
    e.preventDefault();
    setSending(true);
    try {
      const sentTitle = title.trim();
      const sentMessage = message.trim();
      await apiJson('/api/notifications/announcement', {
        method: 'POST',
        body: JSON.stringify({
          recipientType,
          studentId: recipientType === 'student' ? Number(studentId) : undefined,
          title: sentTitle,
          message: sentMessage,
        }),
      });
      notify('success', 'Announcement sent in app. Share via WhatsApp / SMS below.');

      // Resolve recipient students for one-click WhatsApp/SMS delivery
      let allStudents = students;
      if (allStudents.length === 0) {
        try {
          const sr = await apiJson<{ students: StudentProfile[] }>('/api/teacher/students');
          allStudents = sr.students;
          setStudents(sr.students);
        } catch {
          // ignore
        }
      }
      const matched =
        recipientType === 'all'
          ? allStudents
          : recipientType === 'student'
            ? allStudents.filter((s) => s.id === Number(studentId))
            : allStudents.filter((s) => classToRecipientKey(s.classLevel) === recipientType);

      setTitle('');
      setMessage('');
      setAnnounceOpen(false);
      setShareModal({
        title: sentTitle,
        message: sentMessage,
        recipients: matched,
      });
      await load();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to send announcement.');
    } finally {
      setSending(false);
    }
  };

  const deleteNotification = async (id: number) => {
    try {
      await apiJson(`/api/teacher/notifications/${id}`, { method: 'DELETE' });
      setItems((prev) => {
        const next = prev.filter((n) => n.id !== id);
        onUnreadChange(next.filter((n) => !n.isRead).length);
        return next;
      });
      notify('success', 'Notification removed.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete notification.');
    }
  };

  const unreadCount = items.filter((n) => !n.isRead).length;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-slate-500">
          {unreadCount > 0 ? `${unreadCount} unread updates` : t('notif.allCaughtUp')}
        </p>

        <div className="flex items-center gap-2.5">
          {unreadCount > 0 && (
            <button
              type="button"
              onClick={markAllRead}
              className="h-9 px-3.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50 inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <CheckCheck size={14} />
              {t('notif.markAllRead')}
            </button>
          )}
          {role === 'teacher' && (
            <button
              type="button"
              onClick={() => setAnnounceOpen(true)}
              className="h-9 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Send size={14} />
              {t('notif.newAnnouncement')}
            </button>
          )}
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 3 }).map((_, i) => (
              <div key={i} className="h-14 rounded bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : items.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Bell size={22} />}
              title="No notifications yet"
              description="Updates for uploaded notes, attendance confirmations, fee payments, and announcements appear here."
            />
          </div>
        ) : (
          <div className="divide-y divide-slate-100">
            {items.map((n) => {
              const meta = categoryMeta(n.category);
              const matchedClass = classes.find((cls) => classToRecipientKey(cls) === n.recipientType);
              const targetLabel =
                n.recipientType === 'all'
                  ? 'All Students'
                  : matchedClass
                    ? matchedClass
                    : n.recipientType === 'teacher'
                      ? 'Teacher Alert'
                      : 'Personal';

              return (
                <div
                  key={n.id}
                  onClick={() => !n.isRead && markRead(n.id)}
                  className={`px-5 py-4 flex items-start justify-between gap-4 transition-colors ${
                    n.isRead ? 'bg-white' : 'bg-blue-50/45 cursor-pointer hover:bg-blue-50/70'
                  }`}
                >
                  <div className="flex items-start gap-3 min-w-0">
                    <div className="w-8 h-8 rounded-lg bg-slate-100 flex items-center justify-center shrink-0 mt-0.5">
                      {meta.icon}
                    </div>
                    <div className="min-w-0">
                      <p className="text-xs text-slate-500">
                        {meta.label} · {targetLabel}
                        {!n.isRead && <span className="ml-2 font-semibold text-[#1D4ED8]">Unread</span>}
                      </p>
                      <h4 className="text-sm font-semibold text-slate-900 mt-0.5">{n.title}</h4>
                      <p className="text-sm text-slate-600 mt-0.5 leading-relaxed">{n.message}</p>
                    </div>
                  </div>

                  <div className="flex flex-col items-end gap-2 shrink-0">
                    <span className="text-[11px] font-mono text-slate-400 tabular-nums whitespace-nowrap">
                      {formatRelativeTime(n.createdAt)}
                    </span>
                    {role === 'teacher' && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteNotification(n.id);
                        }}
                        title="Delete notification"
                        aria-label="Delete notification"
                        className="p-1 text-slate-400 hover:text-red-600 rounded"
                      >
                        <Trash2 size={14} />
                      </button>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>

      {/* Send Announcement Modal (Teacher Only) */}
      <Modal
        open={announceOpen}
        onClose={() => setAnnounceOpen(false)}
        title="Send Announcement"
        subtitle="Broadcast to all students, any class, or one student — with WhatsApp & SMS share options."
        maxWidth="max-w-md"
      >
        <form onSubmit={sendAnnouncement} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Send To *</label>
            <select
              value={recipientType}
              onChange={(e) => setRecipientType(e.target.value)}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
            >
              <option value="all">All Students</option>
              {classes.map((cls) => (
                <option key={cls} value={classToRecipientKey(cls)}>
                  {cls} Only
                </option>
              ))}
              <option value="student">Individual Student</option>
            </select>
          </div>

          {recipientType === 'student' && (
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Select Student *</label>
              <select
                required
                value={studentId}
                onChange={(e) => setStudentId(e.target.value)}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white"
              >
                <option value="">Choose a student...</option>
                {students.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.fullName} ({s.classLevel} · {s.studentCode})
                  </option>
                ))}
              </select>
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Title *</label>
            <input
              type="text"
              required
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder="e.g. Unit Test Schedule Update"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Message *</label>
            <textarea
              rows={4}
              required
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              placeholder="Write the announcement details..."
              className="w-full p-3 rounded-lg border border-slate-300 text-sm"
            />
          </div>

          <div className="flex justify-end gap-3 pt-2">
            <button
              type="button"
              onClick={() => setAnnounceOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={sending}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {sending ? 'Sending...' : 'Send Notice'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Share Announcement via WhatsApp / SMS */}
      <Modal
        open={Boolean(shareModal)}
        onClose={() => setShareModal(null)}
        title={t('notif.shareTitle')}
        subtitle={shareModal ? `"${shareModal.title}" saved in app. Tap below to send to student phone numbers.` : ''}
        maxWidth="max-w-lg"
      >
        {shareModal && (
          <div className="space-y-4">
            <div className="space-y-2">
              <LanguageToggle
                value={msgLang}
                onChange={setMsgLang}
                label={t('common.messageLanguage')}
              />
              <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 text-xs text-slate-700 whitespace-pre-wrap leading-relaxed">
                <p className="text-[10px] font-semibold uppercase tracking-wide text-slate-400 mb-1">
                  {t('notif.messagePreview')}
                </p>
                {buildAnnouncementShareMessage({
                  title: shareModal.title,
                  message: shareModal.message,
                  language: msgLang,
                })}
              </div>
            </div>

            {shareModal.recipients.length === 0 ? (
              <p className="text-sm text-slate-500 text-center py-4">
                No matching students found with phone numbers.
              </p>
            ) : (
              <div className="max-h-72 overflow-y-auto divide-y divide-slate-100 border border-slate-200 rounded-lg">
                {shareModal.recipients.map((s) => {
                  const text = buildAnnouncementShareMessage({
                    studentName: s.fullName,
                    title: shareModal.title,
                    message: shareModal.message,
                    language: msgLang,
                  });
                  return (
                    <div key={s.id} className="px-3.5 py-2.5 flex items-center justify-between gap-3">
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-slate-900 truncate">{s.fullName}</p>
                        <p className="text-[11px] font-mono text-slate-500">
                          {s.classLevel} · {s.phone || 'No phone'}
                        </p>
                      </div>
                      <div className="flex items-center gap-1.5 shrink-0">
                        <a
                          href={buildWhatsAppUrl(s.phone, text)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="px-2.5 py-1.5 rounded-md bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-medium inline-flex items-center gap-1"
                        >
                          <MessageCircle size={13} />
                          {t('common.whatsApp')}
                        </a>
                        <a
                          href={buildSmsUrl(s.phone, text)}
                          className="px-2.5 py-1.5 rounded-md bg-slate-700 hover:bg-slate-800 text-white text-xs font-medium inline-flex items-center gap-1"
                        >
                          <MessageSquare size={13} />
                          {t('common.sms')}
                        </a>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => setShareModal(null)}
                className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
              >
                {t('common.done')}
              </button>
            </div>
          </div>
        )}
      </Modal>
    </div>
  );
}
