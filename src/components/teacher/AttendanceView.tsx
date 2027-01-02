import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  CalendarCheck,
  CheckCheck,
  Clock,
  Cloud,
  CloudUpload,
  Download,
  FileDown,
  History,
  Layers,
  Pencil,
  RefreshCw,
  Search,
  Trash2,
  UserX,
  Users,
  X,
} from 'lucide-react';
import { apiJson, downloadAuthedFile } from '../../lib/api.ts';
import { auth } from '../../lib/firebase.ts';
import {
  backupAttendanceSnapshotToStorage,
  deleteAttendanceFromFirestore,
  isFirebaseTeacherSignedIn,
  listAttendanceBackups,
  subscribeToAttendanceDate,
  syncAttendanceBatchToFirestore,
  syncAttendanceHistoryToFirestore,
  syncAttendanceRecordToFirestore,
} from '../../lib/firestore-attendance.ts';
import {
  formatDateShort,
  formatMonthName,
  formatTimeIST,
  getCurrentMonthISTClient,
  getTodayISTClient,
} from '../../lib/format.ts';
import { exportReportAsPdf } from '../../lib/pdf.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import { useLanguage } from '../../lib/i18n.tsx';
import { getWeekdayInfo, isStudentScheduledOnDate } from '../../shared/schedule.ts';
import type {
  AbsentStudentEntry,
  AttendanceBackupMetadata,
  AttendanceDashboardSummary,
  AttendanceEditAction,
  AttendanceEditHistoryRecord,
  AttendanceStatus,
  AttendanceSubject,
  ClassLevel,
  Subject,
  YearlyAttendanceRow,
} from '../../shared/types.ts';
import { ConfirmDialog, EmptyState, Modal } from '../ui/Modal.tsx';
import { DatePickerInput } from '../ui/DatePickerInput.tsx';

interface DailyItem {
  studentId: number;
  studentCode: string;
  fullName: string;
  fatherName: string;
  classLevel: ClassLevel;
  subject?: AttendanceSubject;
  subjects?: Subject[];
  batchName?: string | null;
  classDays?: string | null;
  classTime?: string | null;
  joiningDate?: string;
  isScheduledOnDate?: boolean;
  hasJoinedByDate?: boolean;
  record: {
    id: number;
    subject?: AttendanceSubject;
    status: AttendanceStatus;
    markedBy: 'student' | 'teacher';
    markedAt: string;
    note?: string | null;
  } | null;
}

interface MonthlySummaryRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  classLevel: ClassLevel;
  joiningDate?: string;
  batchName?: string | null;
  classDays?: string | null;
  classTime?: string | null;
  presentDays: number;
  absentDays: number;
  totalMarked: number;
  totalClasses?: number;
  attendancePercent: number;
  overallPresentDays?: number;
  completedCycles?: number;
  currentCycleDays?: number;
  cycleDueNow?: boolean;
  subjects?: Subject[];
  subjectBreakdown?: Record<Subject, { present: number; absent: number }>;
}

type AttendanceTabMode = 'daily' | 'monthly' | 'yearly' | 'absent' | 'history';

const UNASSIGNED_FILTER = '__unassigned__';
const MONTH_SHORT_LABELS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function matchesFilterValue(value: string | null | undefined, filter: string): boolean {
  if (filter === 'all') return true;
  const trimmed = (value ?? '').trim();
  if (filter === UNASSIGNED_FILTER) return trimmed.length === 0;
  return trimmed === filter;
}

function getBatchLabel(batchName: string | null | undefined): string {
  const trimmed = (batchName ?? '').trim();
  return trimmed || 'Unassigned Batch';
}

function getTimingLabel(classTime: string | null | undefined): string {
  const trimmed = (classTime ?? '').trim();
  return trimmed || 'No Timing Set';
}

export function AttendanceView({
  fixedClass,
  notify,
}: {
  fixedClass?: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}) {
  const { classes, subjects } = useCatalog();
  const { t } = useLanguage();
  const dailySubjectOptions: AttendanceSubject[] = [...subjects, 'All Subjects'];

  const [mode, setMode] = useState<AttendanceTabMode>('daily');
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>(fixedClass ?? 'all');
  const [dailySubject, setDailySubject] = useState<AttendanceSubject>('Mathematics');
  const [monthlySubject, setMonthlySubject] = useState<'all' | AttendanceSubject>('all');
  const [batchFilter, setBatchFilter] = useState<string>('all');
  const [timingFilter, setTimingFilter] = useState<string>('all');
  const [search, setSearch] = useState('');
  const [groupBySchedule, setGroupBySchedule] = useState<boolean>(true);
  const [scheduledOnly, setScheduledOnly] = useState<boolean>(true);
  const [date, setDate] = useState(getTodayISTClient());
  const [month, setMonth] = useState(getCurrentMonthISTClient());
  const [year, setYear] = useState(getTodayISTClient().slice(0, 4));
  const [absentScope, setAbsentScope] = useState<'date' | 'month'>('month');
  const [historyActionFilter, setHistoryActionFilter] = useState<'all' | AttendanceEditAction>('all');

  const [dashboard, setDashboard] = useState<AttendanceDashboardSummary | null>(null);
  const [dailyItems, setDailyItems] = useState<DailyItem[]>([]);
  const [monthlyRows, setMonthlyRows] = useState<MonthlySummaryRow[]>([]);
  const [yearlyRows, setYearlyRows] = useState<YearlyAttendanceRow[]>([]);
  const [yearlyMonths, setYearlyMonths] = useState<string[]>([]);
  const [absentEntries, setAbsentEntries] = useState<AbsentStudentEntry[]>([]);
  const [historyRows, setHistoryRows] = useState<AttendanceEditHistoryRecord[]>([]);
  const [batches, setBatches] = useState<string[]>([]);
  const [timings, setTimings] = useState<string[]>([]);
  const [enrollmentCounts, setEnrollmentCounts] = useState<Record<string, number> | null>(null);

  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<number | string | null>(null);

  // Edit / Delete / Cloud Backup modals
  const [editTarget, setEditTarget] = useState<DailyItem | null>(null);
  const [editStatus, setEditStatus] = useState<AttendanceStatus>('Present');
  const [editNote, setEditNote] = useState('');
  const [editReason, setEditReason] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const [deleteTarget, setDeleteTarget] = useState<DailyItem | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [cloudModalOpen, setCloudModalOpen] = useState(false);
  const [cloudSyncing, setCloudSyncing] = useState(false);
  const [backingUp, setBackingUp] = useState(false);
  const [backups, setBackups] = useState<AttendanceBackupMetadata[]>([]);
  const [cloudLiveCount, setCloudLiveCount] = useState<number | null>(null);
  const [cloudStatusMsg, setCloudStatusMsg] = useState<string | null>(null);

  const effectiveClass = fixedClass ?? (classFilter === 'all' ? '' : classFilter);
  const teacherFirebaseReady = isFirebaseTeacherSignedIn();
  const teacherName = auth.currentUser?.displayName || 'Teacher';

  const loadDashboard = useCallback(async () => {
    try {
      const res = await apiJson<AttendanceDashboardSummary>(
        `/api/teacher/attendance/dashboard?date=${encodeURIComponent(date)}`,
      );
      setDashboard(res);
    } catch {
      // Non-fatal dashboard summary
    }
  }, [date]);

  const loadDaily = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ date, subject: dailySubject });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      const res = await apiJson<{
        date: string;
        subject: AttendanceSubject;
        weekday?: { short: string; full: string; index: number } | null;
        enrollmentCounts?: Record<string, number>;
        batches?: string[];
        timings?: string[];
        items: DailyItem[];
      }>(`/api/teacher/attendance?${qs.toString()}`);
      setDailyItems(res.items);
      setBatches(res.batches ?? []);
      setTimings(res.timings ?? []);
      if (res.enrollmentCounts) setEnrollmentCounts(res.enrollmentCounts);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load daily attendance.');
    } finally {
      setLoading(false);
    }
  }, [date, dailySubject, effectiveClass, notify]);

  const loadMonthly = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ month, subject: monthlySubject });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      const res = await apiJson<{
        month: string;
        enrollmentCounts?: Record<string, number>;
        batches?: string[];
        timings?: string[];
        summaries: MonthlySummaryRow[];
      }>(`/api/teacher/attendance/monthly?${qs.toString()}`);
      setMonthlyRows(res.summaries);
      setBatches(res.batches ?? []);
      setTimings(res.timings ?? []);
      if (res.enrollmentCounts) setEnrollmentCounts(res.enrollmentCounts);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load monthly attendance.');
    } finally {
      setLoading(false);
    }
  }, [month, monthlySubject, effectiveClass, notify]);

  const loadYearly = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ year });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      if (monthlySubject !== 'all') qs.set('subject', monthlySubject);
      const res = await apiJson<{ year: string; months: string[]; rows: YearlyAttendanceRow[] }>(
        `/api/teacher/attendance/yearly?${qs.toString()}`,
      );
      setYearlyRows(res.rows);
      setYearlyMonths(res.months);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load yearly attendance report.');
    } finally {
      setLoading(false);
    }
  }, [year, effectiveClass, monthlySubject, notify]);

  const loadAbsent = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (absentScope === 'date') qs.set('date', date);
      else qs.set('month', month);
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      if (monthlySubject !== 'all') qs.set('subject', monthlySubject);
      const res = await apiJson<{ entries: AbsentStudentEntry[] }>(
        `/api/teacher/attendance/absent?${qs.toString()}`,
      );
      setAbsentEntries(res.entries);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load absent students list.');
    } finally {
      setLoading(false);
    }
  }, [absentScope, date, month, effectiveClass, monthlySubject, notify]);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams({ limit: '150' });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      if (monthlySubject !== 'all') qs.set('subject', monthlySubject);
      if (historyActionFilter !== 'all') qs.set('action', historyActionFilter);
      const res = await apiJson<{ history: AttendanceEditHistoryRecord[] }>(
        `/api/teacher/attendance/history?${qs.toString()}`,
      );
      setHistoryRows(res.history);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load attendance edit history.');
    } finally {
      setLoading(false);
    }
  }, [effectiveClass, monthlySubject, historyActionFilter, notify]);

  useEffect(() => {
    if (fixedClass) setClassFilter(fixedClass);
  }, [fixedClass]);

  useEffect(() => {
    loadDashboard();
  }, [loadDashboard]);

  useEffect(() => {
    if (mode === 'daily') loadDaily();
    else if (mode === 'monthly') loadMonthly();
    else if (mode === 'yearly') loadYearly();
    else if (mode === 'absent') loadAbsent();
    else loadHistory();
  }, [mode, loadDaily, loadMonthly, loadYearly, loadAbsent, loadHistory]);

  // Real-time Firestore listener when Teacher is signed in via Google Auth
  useEffect(() => {
    if (!teacherFirebaseReady) {
      setCloudLiveCount(null);
      return;
    }
    const unsub = subscribeToAttendanceDate(
      date,
      (docs) => {
        setCloudLiveCount(docs.length);
        setCloudStatusMsg(null);
      },
      (errMsg) => setCloudStatusMsg(errMsg),
    );
    return () => {
      if (unsub) unsub();
    };
  }, [date, teacherFirebaseReady]);

  const selectedWeekday = useMemo(() => getWeekdayInfo(date), [date]);

  const dailySchedulePool = useMemo(
    () =>
      dailyItems.filter((item) => {
        const scheduled =
          item.isScheduledOnDate ?? isStudentScheduledOnDate(item.classDays, date);
        const joined = item.hasJoinedByDate ?? true;
        // Keep already-marked records visible so teachers can edit/review them
        return (scheduled && joined) || Boolean(item.record);
      }),
    [dailyItems, date],
  );

  const hiddenByScheduleCount = Math.max(0, dailyItems.length - dailySchedulePool.length);
  const effectiveDailyItems = scheduledOnly ? dailySchedulePool : dailyItems;

  const activeSourceList = mode === 'daily' ? effectiveDailyItems : monthlyRows;

  const batchCounts = useMemo(() => {
    const map = new Map<string, number>();
    let unassigned = 0;
    for (const row of activeSourceList) {
      const b = (row.batchName ?? '').trim();
      if (!b) unassigned += 1;
      else map.set(b, (map.get(b) ?? 0) + 1);
    }
    return { map, unassigned };
  }, [activeSourceList]);

  const timingCounts = useMemo(() => {
    const map = new Map<string, number>();
    let unassigned = 0;
    for (const row of activeSourceList) {
      const tm = (row.classTime ?? '').trim();
      if (!tm) unassigned += 1;
      else map.set(tm, (map.get(tm) ?? 0) + 1);
    }
    return { map, unassigned };
  }, [activeSourceList]);

  const availableBatches = useMemo(() => {
    const merged = new Set<string>([...batches, ...batchCounts.map.keys()]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
  }, [batches, batchCounts]);

  const availableTimings = useMemo(() => {
    const merged = new Set<string>([...timings, ...timingCounts.map.keys()]);
    return Array.from(merged).sort((a, b) => a.localeCompare(b));
  }, [timings, timingCounts]);

  useEffect(() => {
    if (
      batchFilter !== 'all' &&
      batchFilter !== UNASSIGNED_FILTER &&
      !availableBatches.includes(batchFilter)
    ) {
      setBatchFilter('all');
    }
  }, [batchFilter, availableBatches]);

  useEffect(() => {
    if (
      timingFilter !== 'all' &&
      timingFilter !== UNASSIGNED_FILTER &&
      !availableTimings.includes(timingFilter)
    ) {
      setTimingFilter('all');
    }
  }, [timingFilter, availableTimings]);

  const normalizedSearch = search.trim().toLowerCase();

  const filteredDailyItems = useMemo(
    () =>
      effectiveDailyItems.filter((item) => {
        if (
          !matchesFilterValue(item.batchName, batchFilter) ||
          !matchesFilterValue(item.classTime, timingFilter)
        ) {
          return false;
        }
        if (!normalizedSearch) return true;
        return (
          item.fullName.toLowerCase().includes(normalizedSearch) ||
          item.studentCode.toLowerCase().includes(normalizedSearch) ||
          (item.fatherName ?? '').toLowerCase().includes(normalizedSearch)
        );
      }),
    [effectiveDailyItems, batchFilter, timingFilter, normalizedSearch],
  );

  const filteredMonthlyRows = useMemo(
    () =>
      monthlyRows.filter((row) => {
        if (
          !matchesFilterValue(row.batchName, batchFilter) ||
          !matchesFilterValue(row.classTime, timingFilter)
        ) {
          return false;
        }
        if (!normalizedSearch) return true;
        return (
          row.fullName.toLowerCase().includes(normalizedSearch) ||
          row.studentCode.toLowerCase().includes(normalizedSearch)
        );
      }),
    [monthlyRows, batchFilter, timingFilter, normalizedSearch],
  );

  const filteredYearlyRows = useMemo(
    () =>
      yearlyRows.filter((row) => {
        if (!normalizedSearch) return true;
        return (
          row.fullName.toLowerCase().includes(normalizedSearch) ||
          row.studentCode.toLowerCase().includes(normalizedSearch) ||
          row.subjects.some((s) => s.toLowerCase().includes(normalizedSearch))
        );
      }),
    [yearlyRows, normalizedSearch],
  );

  const filteredAbsentEntries = useMemo(
    () =>
      absentEntries.filter((entry) => {
        if (!normalizedSearch) return true;
        return (
          entry.fullName.toLowerCase().includes(normalizedSearch) ||
          entry.studentCode.toLowerCase().includes(normalizedSearch) ||
          entry.fatherName.toLowerCase().includes(normalizedSearch) ||
          entry.subject.toLowerCase().includes(normalizedSearch) ||
          entry.phone.toLowerCase().includes(normalizedSearch)
        );
      }),
    [absentEntries, normalizedSearch],
  );

  const filteredHistoryRows = useMemo(
    () =>
      historyRows.filter((row) => {
        if (!normalizedSearch) return true;
        return (
          row.studentName.toLowerCase().includes(normalizedSearch) ||
          row.studentCode.toLowerCase().includes(normalizedSearch) ||
          row.subject.toLowerCase().includes(normalizedSearch) ||
          (row.reason ?? '').toLowerCase().includes(normalizedSearch) ||
          row.editedByName.toLowerCase().includes(normalizedSearch)
        );
      }),
    [historyRows, normalizedSearch],
  );

  const dailyGroups = useMemo(() => {
    const map = new Map<
      string,
      {
        key: string;
        batchLabel: string;
        timingLabel: string;
        hasBatch: boolean;
        hasTiming: boolean;
        items: DailyItem[];
      }
    >();

    for (const item of filteredDailyItems) {
      const hasBatch = Boolean((item.batchName ?? '').trim());
      const hasTiming = Boolean((item.classTime ?? '').trim());
      const batchLabel = getBatchLabel(item.batchName);
      const timingLabel = getTimingLabel(item.classTime);
      const key = `${batchLabel}|||${timingLabel}`;
      let group = map.get(key);
      if (!group) {
        group = { key, batchLabel, timingLabel, hasBatch, hasTiming, items: [] };
        map.set(key, group);
      }
      group.items.push(item);
    }

    return Array.from(map.values()).sort((a, b) => {
      if (a.hasBatch !== b.hasBatch) return a.hasBatch ? -1 : 1;
      const batchCmp = a.batchLabel.localeCompare(b.batchLabel);
      if (batchCmp !== 0) return batchCmp;
      if (a.hasTiming !== b.hasTiming) return a.hasTiming ? -1 : 1;
      return a.timingLabel.localeCompare(b.timingLabel);
    });
  }, [filteredDailyItems]);

  const markSingle = async (item: DailyItem, status: AttendanceStatus) => {
    // Prevent accidental duplicate overwrite when already marked with same status
    if (item.record && item.record.status === status) {
      notify('error', `${item.fullName} is already marked ${status} for ${dailySubject} on ${formatDateShort(date)}. Use Edit to add a note or change status.`);
      return;
    }

    // If record already exists with a different status, open Edit modal so edit reason & history are captured clearly
    if (item.record && item.record.id > 0) {
      setEditTarget(item);
      setEditStatus(status);
      setEditNote(item.record.note ?? '');
      setEditReason('');
      return;
    }

    setBusyId(item.studentId);
    try {
      const resp = await apiJson<{
        action: 'marked' | 'edited';
        record: { id: number; status: AttendanceStatus; markedBy: 'teacher'; markedAt: string; note?: string | null };
      }>('/api/teacher/attendance', {
        method: 'POST',
        body: JSON.stringify({
          studentId: item.studentId,
          date,
          subject: dailySubject,
          status,
          preventDuplicate: true,
        }),
      });
      setDailyItems((prev) =>
        prev.map((row) =>
          row.studentId === item.studentId
            ? { ...row, subject: dailySubject, record: { ...resp.record, subject: dailySubject } }
            : row,
        ),
      );
      loadDashboard();

      // Mirror to Firebase Firestore if teacher signed in with Google Auth
      if (teacherFirebaseReady) {
        syncAttendanceRecordToFirestore({
          studentId: item.studentId,
          studentCode: item.studentCode,
          studentName: item.fullName,
          classLevel: item.classLevel,
          subject: dailySubject,
          date,
          status,
          note: resp.record.note ?? null,
          markedByName: teacherName,
        }).catch(() => {});
        syncAttendanceHistoryToFirestore({
          studentId: item.studentId,
          studentCode: item.studentCode,
          studentName: item.fullName,
          classLevel: item.classLevel,
          subject: dailySubject,
          date,
          action: 'marked',
          previousStatus: null,
          newStatus: status,
          reason: '',
          editedByName: teacherName,
        }).catch(() => {});
      }

      notify('success', `Marked ${status} for ${item.fullName} (${dailySubject}, ${formatDateShort(date)}).`);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Failed to mark attendance.';
      notify('error', msg);
      if (msg.toLowerCase().includes('already marked')) {
        loadDaily();
      }
    } finally {
      setBusyId(null);
    }
  };

  const openEditModal = (item: DailyItem) => {
    if (!item.record) return;
    setEditTarget(item);
    setEditStatus(item.record.status);
    setEditNote(item.record.note ?? '');
    setEditReason('');
  };

  const handleSaveEdit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editTarget?.record) return;
    setSavingEdit(true);
    try {
      const prevStatus = editTarget.record.status;
      const resp = await apiJson<{
        record: { id: number; status: AttendanceStatus; markedBy: 'teacher'; markedAt: string; note?: string | null };
      }>(`/api/teacher/attendance/${editTarget.record.id}`, {
        method: 'PUT',
        body: JSON.stringify({
          status: editStatus,
          note: editNote.trim() || null,
          reason: editReason.trim() || undefined,
        }),
      });
      setDailyItems((prev) =>
        prev.map((row) =>
          row.studentId === editTarget.studentId
            ? { ...row, record: { ...resp.record, subject: dailySubject } }
            : row,
        ),
      );
      loadDashboard();

      if (teacherFirebaseReady) {
        syncAttendanceRecordToFirestore({
          studentId: editTarget.studentId,
          studentCode: editTarget.studentCode,
          studentName: editTarget.fullName,
          classLevel: editTarget.classLevel,
          subject: dailySubject,
          date,
          status: editStatus,
          note: editNote.trim() || null,
          markedByName: teacherName,
        }).catch(() => {});
        syncAttendanceHistoryToFirestore({
          studentId: editTarget.studentId,
          studentCode: editTarget.studentCode,
          studentName: editTarget.fullName,
          classLevel: editTarget.classLevel,
          subject: dailySubject,
          date,
          action: 'edited',
          previousStatus: prevStatus,
          newStatus: editStatus,
          reason: editReason.trim() || 'Edited by teacher',
          editedByName: teacherName,
        }).catch(() => {});
      }

      notify('success', `Updated ${editTarget.fullName} from ${prevStatus} to ${editStatus} (saved to edit history).`);
      setEditTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to edit attendance.');
    } finally {
      setSavingEdit(false);
    }
  };

  const handleConfirmDelete = async () => {
    if (!deleteTarget?.record) return;
    setDeleting(true);
    try {
      await apiJson(`/api/teacher/attendance/${deleteTarget.record.id}`, {
        method: 'DELETE',
      });
      const deleted = deleteTarget;
      setDailyItems((prev) =>
        prev.map((row) => (row.studentId === deleted.studentId ? { ...row, record: null } : row)),
      );
      loadDashboard();

      if (teacherFirebaseReady) {
        deleteAttendanceFromFirestore(date, deleted.studentId, dailySubject).catch(() => {});
        syncAttendanceHistoryToFirestore({
          studentId: deleted.studentId,
          studentCode: deleted.studentCode,
          studentName: deleted.fullName,
          classLevel: deleted.classLevel,
          subject: dailySubject,
          date,
          action: 'deleted',
          previousStatus: deleted.record?.status ?? null,
          newStatus: null,
          reason: 'Deleted by teacher',
          editedByName: teacherName,
        }).catch(() => {});
      }

      notify('success', `Deleted attendance record for ${deleted.fullName} (${dailySubject}, ${formatDateShort(date)}).`);
      setDeleteTarget(null);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete attendance.');
    } finally {
      setDeleting(false);
    }
  };

  const markBulkPresent = async (itemsToMark: DailyItem[], scopeLabel: string, busyKey: string) => {
    const unmarked = itemsToMark.filter((i) => !i.record);
    const targetItems = unmarked.length > 0 ? unmarked : itemsToMark;
    if (targetItems.length === 0) return;

    setBusyId(busyKey);
    try {
      const res = await apiJson<{
        ok: boolean;
        count: number;
        records?: Array<{
          studentId: number;
          studentCode: string;
          studentName: string;
          classLevel: string;
          subject: string;
          date: string;
          status: AttendanceStatus;
          note?: string | null;
        }>;
      }>('/api/teacher/attendance/bulk', {
        method: 'POST',
        body: JSON.stringify({
          date,
          subject: dailySubject,
          entries: targetItems.map((item) => ({ studentId: item.studentId, status: 'Present' })),
        }),
      });
      await Promise.all([loadDaily(), loadDashboard()]);

      if (teacherFirebaseReady && res.records && res.records.length > 0) {
        syncAttendanceBatchToFirestore(
          res.records.map((r) => ({
            ...r,
            markedByName: teacherName,
          })),
        ).catch(() => {});
      }

      notify(
        'success',
        `Marked ${res.count} student${res.count === 1 ? '' : 's'} Present in ${scopeLabel} (${dailySubject}, ${formatDateShort(date)}).`,
      );
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to save bulk attendance.');
    } finally {
      setBusyId(null);
    }
  };

  const handleSyncToFirestore = async () => {
    if (!teacherFirebaseReady) {
      notify('error', 'Sign in with Teacher Google account to enable live Firestore sync.');
      return;
    }
    setCloudSyncing(true);
    try {
      const toSync = filteredDailyItems
        .filter((item) => item.record)
        .map((item) => ({
          studentId: item.studentId,
          studentCode: item.studentCode,
          studentName: item.fullName,
          classLevel: item.classLevel,
          subject: dailySubject,
          date,
          status: item.record!.status,
          note: item.record!.note ?? null,
          markedByName: teacherName,
        }));
      const count = await syncAttendanceBatchToFirestore(toSync);
      notify('success', `Synced ${count} attendance record${count === 1 ? '' : 's'} to Firebase Firestore.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Firestore sync failed.');
    } finally {
      setCloudSyncing(false);
    }
  };

  const openCloudModal = async () => {
    setCloudModalOpen(true);
    if (!teacherFirebaseReady) return;
    try {
      const list = await listAttendanceBackups();
      setBackups(list);
    } catch (err) {
      let msg = 'Could not load cloud backups.';
      if (err instanceof Error) {
        try {
          const parsed = JSON.parse(err.message) as { error?: string };
          if (parsed.error) msg = `Could not load cloud backups: ${parsed.error}`;
        } catch {
          msg = err.message;
        }
      }
      notify('error', msg);
    }
  };

  const handleBackupToStorage = async () => {
    if (!teacherFirebaseReady) {
      notify('error', 'Sign in with Teacher Google account to create Firebase Cloud Storage backups.');
      return;
    }
    setBackingUp(true);
    try {
      let label = `daily-${date}`;
      let payload: unknown = dailyItems;
      let recordCount = dailyItems.filter((i) => i.record).length;

      if (mode === 'monthly') {
        label = `monthly-${month}`;
        payload = monthlyRows;
        recordCount = monthlyRows.length;
      } else if (mode === 'yearly') {
        label = `yearly-${year}`;
        payload = yearlyRows;
        recordCount = yearlyRows.length;
      } else if (mode === 'absent') {
        label = `absent-${absentScope === 'date' ? date : month}`;
        payload = absentEntries;
        recordCount = absentEntries.length;
      } else if (mode === 'history') {
        label = `edit-history-${date}`;
        payload = historyRows;
        recordCount = historyRows.length;
      }

      const bk = await backupAttendanceSnapshotToStorage({
        label,
        classLevel: effectiveClass || 'All Classes',
        recordCount,
        payload,
        createdByName: teacherName,
      });
      setBackups((prev) => [bk, ...prev]);
      notify('success', `Backup saved to Cloud Storage (${bk.fileName}).`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Cloud Storage backup failed.');
    } finally {
      setBackingUp(false);
    }
  };

  const handleExportPdf = () => {
    try {
      const classLabel = effectiveClass || 'All Classes';
      if (mode === 'daily') {
        exportReportAsPdf({
          title: `Daily Attendance Register — ${dailySubject}`,
          subtitle: `${classLabel} · Date: ${formatDateShort(date)}`,
          headers: ['Student ID', 'Student Name', 'Class', 'Batch / Timing', 'Status', 'Marked By', 'Note'],
          rows: filteredDailyItems.map((i) => [
            i.studentCode,
            i.fullName,
            i.classLevel,
            [i.batchName, i.classTime].filter(Boolean).join(' · ') || '—',
            i.record?.status ?? 'Not Marked',
            i.record ? (i.record.markedBy === 'student' ? 'Student' : 'Teacher') : '—',
            i.record?.note ?? '—',
          ]),
          summaryLine: `Total: ${filteredDailyItems.length} | Present: ${presentCount} | Absent: ${absentCount} | Unmarked: ${unmarkedCount}`,
          fileName: `attendance-daily-${date}-${dailySubject.toLowerCase().replace(/\s+/g, '-')}.pdf`,
        });
      } else if (mode === 'monthly') {
        exportReportAsPdf({
          title: `Monthly Attendance Report — ${formatMonthName(month)}`,
          subtitle: `${classLabel} · Subject: ${monthlySubject === 'all' ? 'All Subjects' : monthlySubject} (From Admission Date)`,
          headers: ['Student ID', 'Student Name', 'Class', 'Admission Date', 'Present', 'Absent', 'Total Classes', 'Attendance %'],
          rows: filteredMonthlyRows.map((r) => [
            r.studentCode,
            r.fullName,
            r.classLevel,
            r.joiningDate ? formatDateShort(r.joiningDate) : '—',
            r.presentDays,
            r.absentDays,
            r.totalClasses ?? r.totalMarked,
            `${r.attendancePercent}%`,
          ]),
          summaryLine: `Total Students: ${filteredMonthlyRows.length} | Month: ${formatMonthName(month)}`,
          fileName: `attendance-monthly-${month}.pdf`,
        });
      } else if (mode === 'yearly') {
        const avg =
          filteredYearlyRows.length > 0
            ? Math.round(filteredYearlyRows.reduce((s, r) => s + r.attendancePercent, 0) / filteredYearlyRows.length)
            : 0;
        exportReportAsPdf({
          title: `Yearly Attendance Report (${year})`,
          subtitle: `${classLabel} · Calculated from Admission Date & Enrolled Subjects`,
          headers: ['Student ID', 'Student Name', 'Class', 'Admission Date', 'Subjects', 'Present', 'Absent', 'Total Classes', '%'],
          rows: filteredYearlyRows.map((r) => [
            r.studentCode,
            r.fullName,
            r.classLevel,
            formatDateShort(r.joiningDate),
            r.subjects.join(', '),
            r.presentDays,
            r.absentDays,
            r.totalClasses,
            `${r.attendancePercent}%`,
          ]),
          summaryLine: `Total Students: ${filteredYearlyRows.length} | Average Attendance: ${avg}% | Year: ${year}`,
          fileName: `attendance-yearly-${year}.pdf`,
        });
      } else if (mode === 'absent') {
        exportReportAsPdf({
          title: 'Absent Students List',
          subtitle: `${classLabel} · ${absentScope === 'date' ? `Date: ${formatDateShort(date)}` : formatMonthName(month)}`,
          headers: ['Date', 'Student ID', 'Student Name', "Father's Name", 'Class', 'Subject', 'Phone', 'Note'],
          rows: filteredAbsentEntries.map((a) => [
            formatDateShort(a.date),
            a.studentCode,
            a.fullName,
            a.fatherName,
            a.classLevel,
            a.subject,
            a.phone,
            a.note ?? '—',
          ]),
          summaryLine: `Total Absent Entries: ${filteredAbsentEntries.length}`,
          fileName: `absent-students-${absentScope === 'date' ? date : month}.pdf`,
        });
      } else {
        exportReportAsPdf({
          title: 'Attendance Edit History (Audit Log)',
          subtitle: `${classLabel} · Action Filter: ${historyActionFilter}`,
          headers: ['Date & Time', 'Action', 'Student', 'Class', 'Subject', 'Att. Date', 'Change', 'Reason', 'Edited By'],
          rows: filteredHistoryRows.map((h) => [
            `${formatDateShort(h.editedAt.slice(0, 10))} ${formatTimeIST(h.editedAt)}`,
            h.action.toUpperCase(),
            `${h.studentName} (${h.studentCode})`,
            h.classLevel,
            h.subject,
            h.date,
            `${h.previousStatus ?? '—'} → ${h.newStatus ?? 'Deleted'}`,
            h.reason ?? '—',
            h.editedByName,
          ]),
          summaryLine: `Total Audit Entries: ${filteredHistoryRows.length}`,
          fileName: `attendance-edit-history-${date}.pdf`,
        });
      }
      notify('success', 'PDF report downloaded.');
    } catch {
      notify('error', 'Failed to generate PDF report.');
    }
  };

  const exportExcel = async () => {
    try {
      const reportType =
        mode === 'daily'
          ? 'daily-attendance'
          : mode === 'yearly'
            ? 'yearly-attendance'
            : mode === 'absent'
              ? 'absent-students'
              : 'monthly-attendance';
      const qs = new URLSearchParams({ type: reportType, date, month, year });
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      const period = reportType === 'daily-attendance' ? date : reportType === 'yearly-attendance' ? year : month;
      await downloadAuthedFile(
        `/api/teacher/reports/export/excel?${qs.toString()}`,
        `dhanush-${reportType}-${period}.xlsx`,
      );
      notify('success', 'Excel report downloaded.');
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Export failed.');
    }
  };

  const presentCount = filteredDailyItems.filter((i) => i.record?.status === 'Present').length;
  const absentCount = filteredDailyItems.filter((i) => i.record?.status === 'Absent').length;
  const unmarkedCount = filteredDailyItems.length - presentCount - absentCount;
  const isFilteredBySchedule = batchFilter !== 'all' || timingFilter !== 'all' || normalizedSearch.length > 0;

  const yearOptions = useMemo(() => {
    const cur = Number(getTodayISTClient().slice(0, 4));
    return [String(cur - 2), String(cur - 1), String(cur), String(cur + 1)];
  }, []);

  const renderDailyRow = (item: DailyItem, showScheduleColumn = false) => {
    const status = item.record?.status;
    const isBusy = busyId === item.studentId || busyId === 'bulk';
    const enrolledSubjects = item.subjects && item.subjects.length > 0 ? item.subjects.join(', ') : null;
    const scheduleParts = [item.classDays?.trim()].filter(Boolean);
    return (
      <tr key={item.studentId} className="hover:bg-slate-50/70 transition-colors">
        <td className="py-3 px-4 font-mono text-xs text-[#1E3A8A] tabular-nums whitespace-nowrap">
          {item.studentCode}
        </td>
        <td className="py-3 px-4">
          <p className="font-medium text-slate-900 whitespace-nowrap">{item.fullName}</p>
          <p className="text-xs text-slate-500 whitespace-nowrap">
            {item.fatherName}
            {enrolledSubjects ? <span className="text-slate-400"> · {enrolledSubjects}</span> : null}
          </p>
          {scheduleParts.length > 0 && (
            <p className="text-[11px] text-[#1D4ED8] mt-0.5 whitespace-nowrap">
              {scheduleParts.join(' · ')}
            </p>
          )}
          {item.record?.note && (
            <p className="text-[11px] text-amber-700 mt-0.5 whitespace-nowrap">Note: {item.record.note}</p>
          )}
        </td>
        {showScheduleColumn && (
          <td className="py-3 px-4 text-xs whitespace-nowrap">
            <p className="font-medium text-slate-800">{getBatchLabel(item.batchName)}</p>
            <p className="text-slate-500">{getTimingLabel(item.classTime)}</p>
          </td>
        )}
        {!fixedClass && (
          <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{item.classLevel}</td>
        )}
        <td className="py-3 px-4 whitespace-nowrap">
          {status === 'Present' ? (
            <span className="text-xs font-semibold text-emerald-700">{t('common.present')}</span>
          ) : status === 'Absent' ? (
            <span className="text-xs font-semibold text-red-700">{t('common.absent')}</span>
          ) : (
            <span className="text-xs text-slate-400">{t('common.notMarked')}</span>
          )}
        </td>
        <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">
          {item.record ? (
            <span>
              {item.record.markedBy === 'student' ? 'Student self' : 'Teacher'} ·{' '}
              <span className="font-mono tabular-nums">{formatTimeIST(item.record.markedAt)}</span>
            </span>
          ) : (
            '—'
          )}
        </td>
        <td className="py-3 px-4 text-right whitespace-nowrap">
          <div className="inline-flex items-center gap-1.5">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => markSingle(item, 'Present')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                status === 'Present'
                  ? 'bg-emerald-600 border-emerald-600 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-emerald-500 hover:text-emerald-700'
              }`}
            >
              {t('common.present')}
            </button>
            <button
              type="button"
              disabled={isBusy}
              onClick={() => markSingle(item, 'Absent')}
              className={`px-2.5 py-1.5 text-xs font-medium rounded-md border transition-colors ${
                status === 'Absent'
                  ? 'bg-red-600 border-red-600 text-white'
                  : 'bg-white border-slate-300 text-slate-700 hover:border-red-500 hover:text-red-700'
              }`}
            >
              {t('common.absent')}
            </button>
            {item.record && item.record.id > 0 && (
              <>
                <button
                  type="button"
                  title={t('att.editAttendance')}
                  onClick={() => openEditModal(item)}
                  className="p-1.5 text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 border border-slate-200 rounded-md transition-colors"
                >
                  <Pencil size={13} />
                </button>
                <button
                  type="button"
                  title={t('att.deleteRecord')}
                  onClick={() => setDeleteTarget(item)}
                  className="p-1.5 text-slate-500 hover:text-red-600 hover:bg-red-50 border border-slate-200 rounded-md transition-colors"
                >
                  <Trash2 size={13} />
                </button>
              </>
            )}
          </div>
        </td>
      </tr>
    );
  };

  const renderDailyMobileCard = (item: DailyItem) => {
    const status = item.record?.status;
    const isBusy = busyId === item.studentId || busyId === 'bulk';
    const enrolledSubjects = item.subjects && item.subjects.length > 0 ? item.subjects.join(', ') : null;
    const initials =
      item.fullName
        .split(' ')
        .filter(Boolean)
        .slice(0, 2)
        .map((p) => p[0]?.toUpperCase())
        .join('') || 'ST';
    const avatarGrad =
      status === 'Present'
        ? 'from-emerald-500 to-teal-500'
        : status === 'Absent'
          ? 'from-rose-500 to-red-600'
          : 'from-[#1746A2] to-[#7545D6]';

    return (
      <div
        key={`m-${item.studentId}`}
        className="p-4 space-y-3 bg-white dark:bg-[#101B3D]"
      >
        <div className="flex items-start gap-3">
          <div
            className={`w-11 h-11 rounded-2xl bg-gradient-to-br ${avatarGrad} text-white text-sm font-bold flex items-center justify-center shrink-0 shadow-sm`}
          >
            {initials}
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex items-start justify-between gap-2">
              <div className="min-w-0">
                <p className="font-display font-bold text-sm text-[#101B3D] dark:text-white truncate">
                  {item.fullName}
                </p>
                <p className="text-[11px] font-mono text-[#1746A2] dark:text-[#36BDF8] tabular-nums">
                  {item.studentCode}
                  {!fixedClass ? ` · ${item.classLevel}` : ''}
                </p>
              </div>
              <span
                className={`text-[11px] font-bold shrink-0 ${
                  status === 'Present'
                    ? 'text-emerald-600 dark:text-emerald-400'
                    : status === 'Absent'
                      ? 'text-red-600 dark:text-red-400'
                      : 'text-slate-400'
                }`}
              >
                {status === 'Present'
                  ? t('common.present')
                  : status === 'Absent'
                    ? t('common.absent')
                    : t('common.notMarked')}
              </span>
            </div>
            <p className="text-xs text-slate-500 dark:text-slate-400 mt-1 truncate">
              {item.fatherName}
              {enrolledSubjects ? ` · ${enrolledSubjects}` : ''}
            </p>
            <p className="text-[11px] text-[#1746A2] dark:text-[#36BDF8] mt-0.5 truncate">
              {getBatchLabel(item.batchName)} · {getTimingLabel(item.classTime)}
              {item.classDays?.trim() ? ` · ${item.classDays.trim()}` : ''}
            </p>
            {item.record && (
              <p className="text-[11px] text-slate-400 mt-0.5 font-mono tabular-nums">
                {item.record.markedBy === 'student' ? 'Student self' : 'Teacher'} · {formatTimeIST(item.record.markedAt)}
              </p>
            )}
            {item.record?.note && (
              <p className="text-[11px] text-amber-600 dark:text-[#FFC83D] mt-0.5">
                Note: {item.record.note}
              </p>
            )}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            disabled={isBusy}
            onClick={() => markSingle(item, 'Present')}
            className={`flex-1 min-h-[42px] px-3 text-xs font-bold rounded-xl border transition-all ${
              status === 'Present'
                ? 'bg-emerald-600 border-emerald-600 text-white shadow-sm'
                : 'bg-slate-50 dark:bg-[#16244F] border-slate-200 dark:border-[#243563] text-slate-700 dark:text-slate-200 hover:border-emerald-500'
            }`}
          >
            {t('common.present')}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => markSingle(item, 'Absent')}
            className={`flex-1 min-h-[42px] px-3 text-xs font-bold rounded-xl border transition-all ${
              status === 'Absent'
                ? 'bg-red-600 border-red-600 text-white shadow-sm'
                : 'bg-slate-50 dark:bg-[#16244F] border-slate-200 dark:border-[#243563] text-slate-700 dark:text-slate-200 hover:border-red-500'
            }`}
          >
            {t('common.absent')}
          </button>
          {item.record && item.record.id > 0 && (
            <>
              <button
                type="button"
                title={t('att.editAttendance')}
                aria-label={t('att.editAttendance')}
                onClick={() => openEditModal(item)}
                className="w-[42px] h-[42px] inline-flex items-center justify-center text-[#1746A2] dark:text-[#36BDF8] bg-slate-50 dark:bg-[#16244F] border border-slate-200 dark:border-[#243563] rounded-xl shrink-0"
              >
                <Pencil size={15} />
              </button>
              <button
                type="button"
                title={t('att.deleteRecord')}
                aria-label={t('att.deleteRecord')}
                onClick={() => setDeleteTarget(item)}
                className="w-[42px] h-[42px] inline-flex items-center justify-center text-red-600 dark:text-red-400 bg-slate-50 dark:bg-[#16244F] border border-slate-200 dark:border-[#243563] rounded-xl shrink-0"
              >
                <Trash2 size={15} />
              </button>
            </>
          )}
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* Smart Attendance Dashboard: Separate Class 9 & Class 10 + Overall Summary */}
      {dashboard && !fixedClass && (
        <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-4 gap-3.5">
          {dashboard.classes.slice(0, 3).map((cls, idx) => {
            const isSelected = classFilter === cls.classLevel;
            const accents = [
              'from-[#1746A2] to-[#36BDF8]',
              'from-[#7545D6] to-[#A855F7]',
              'from-[#059669] to-[#36BDF8]',
            ];
            return (
              <button
                key={cls.classLevel}
                type="button"
                onClick={() => setClassFilter((prev) => (prev === cls.classLevel ? 'all' : cls.classLevel))}
                className={`text-left bg-white dark:bg-[#101B3D] rounded-2xl p-4 border shadow-sm transition-all cursor-pointer ${
                  isSelected
                    ? 'border-[#1746A2] dark:border-[#36BDF8] ring-2 ring-[#36BDF8]/30'
                    : 'border-slate-200 dark:border-[#243563] hover:border-[#1746A2]/50'
                }`}
              >
                <div className={`w-10 h-1.5 rounded-full bg-gradient-to-r ${accents[idx % accents.length]} mb-2.5`} />
                <div className="flex items-center justify-between gap-2">
                  <p className="font-display font-bold text-sm text-[#101B3D] dark:text-white">{cls.classLevel}</p>
                  <span className="font-mono text-xs font-bold text-[#1746A2] dark:text-[#36BDF8] tabular-nums">
                    {cls.attendanceRate}%
                  </span>
                </div>
                <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-1">
                  {t('att.registeredStudents')}: <strong className="font-mono text-[#101B3D] dark:text-white">{cls.registeredStudents}</strong>
                </p>
                <div className="mt-2.5 flex items-center gap-3 text-xs font-mono tabular-nums">
                  <span className="text-emerald-600 dark:text-emerald-400 font-bold">{cls.presentToday}P</span>
                  <span className="text-red-600 dark:text-red-400 font-bold">{cls.absentToday}A</span>
                  <span className="text-slate-400">{cls.unmarkedToday} left</span>
                </div>
              </button>
            );
          })}

          <div className="bg-brand-hero text-white rounded-2xl p-4 flex flex-col justify-between gap-2 shadow-lg shadow-[#1746A2]/25">
            <div className="flex items-center justify-between gap-2">
              <p className="font-display font-bold text-sm">Today&apos;s Summary ({formatDateShort(dashboard.date)})</p>
              <span className="font-mono text-xs font-bold text-[#FFC83D] tabular-nums">
                {dashboard.attendanceRate}%
              </span>
            </div>
            <div className="flex items-center gap-3 text-xs font-mono tabular-nums">
              <span className="text-emerald-200 font-bold">{dashboard.presentToday} Present</span>
              <span className="text-red-200 font-bold">{dashboard.absentToday} Absent</span>
              <span className="text-[#36BDF8]">{dashboard.unmarkedToday} Pending</span>
            </div>
            <div className="flex items-center justify-between gap-2 pt-2 border-t border-white/15">
              <span className="text-[11px] text-blue-100 inline-flex items-center gap-1">
                <Cloud size={12} />
                {teacherFirebaseReady
                  ? `Cloud Live${cloudLiveCount !== null ? ` · ${cloudLiveCount}` : ''}`
                  : 'Local DB Active'}
              </span>
              <button
                type="button"
                onClick={openCloudModal}
                className="text-[11px] font-semibold underline underline-offset-2 text-[#FFC83D] hover:text-white cursor-pointer"
              >
                Cloud Sync &amp; Backups
              </button>
            </div>
          </div>
        </div>
      )}

      {cloudStatusMsg && (
        <div className="text-xs text-amber-800 dark:text-[#FFC83D] bg-amber-50 dark:bg-amber-950/40 border border-amber-200 dark:border-amber-700/50 rounded-xl px-3.5 py-2.5">
          Cloud sync note: {cloudStatusMsg}
        </div>
      )}

      {/* Navigation Tabs + Date/Month/Year + Export Actions */}
      <div className="flex flex-col xl:flex-row xl:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex p-1 bg-slate-200/70 dark:bg-[#16244F] rounded-xl overflow-x-auto max-w-full">
            {(
              [
                { id: 'daily', label: t('att.dailyRegister') },
                { id: 'monthly', label: t('att.monthlySummary') },
                { id: 'yearly', label: t('att.yearlyReport') },
                { id: 'absent', label: t('att.absentList') },
                { id: 'history', label: t('att.editHistory') },
              ] as const
            ).map((tab) => (
              <button
                key={tab.id}
                type="button"
                onClick={() => setMode(tab.id)}
                className={`px-3 py-1.5 text-xs font-semibold rounded-lg transition-all whitespace-nowrap cursor-pointer ${
                  mode === tab.id
                    ? 'bg-gradient-to-r from-[#1746A2] to-[#7545D6] text-white shadow-sm'
                    : 'text-slate-600 dark:text-slate-300 hover:text-[#101B3D] dark:hover:text-white'
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {!fixedClass && (
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg overflow-x-auto max-w-full">
              {(['all', ...classes] as const).map((cls) => (
                <button
                  key={cls}
                  type="button"
                  onClick={() => setClassFilter(cls)}
                  className={`px-2.5 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    classFilter === cls ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {cls === 'all' ? t('common.allClasses') : cls}
                </button>
              ))}
            </div>
          )}

          {mode === 'daily' && (
            <DatePickerInput
              value={date}
              onChange={setDate}
              ariaLabel="Attendance Date (DD/MM/YY)"
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800 min-w-[132px]"
            />
          )}
          {mode === 'monthly' && (
            <input
              type="month"
              value={month}
              onChange={(e) => setMonth(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          )}
          {mode === 'yearly' && (
            <select
              value={year}
              onChange={(e) => setYear(e.target.value)}
              className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
            >
              {yearOptions.map((y) => (
                <option key={y} value={y}>
                  {y}
                </option>
              ))}
            </select>
          )}
          {mode === 'absent' && (
            <div className="flex items-center gap-2">
              <div className="inline-flex p-0.5 bg-slate-200/70 rounded-lg">
                <button
                  type="button"
                  onClick={() => setAbsentScope('date')}
                  className={`px-2.5 py-1 text-xs rounded-md ${absentScope === 'date' ? 'bg-white text-[#1E3A8A] font-medium' : 'text-slate-600'}`}
                >
                  Day
                </button>
                <button
                  type="button"
                  onClick={() => setAbsentScope('month')}
                  className={`px-2.5 py-1 text-xs rounded-md ${absentScope === 'month' ? 'bg-white text-[#1E3A8A] font-medium' : 'text-slate-600'}`}
                >
                  Month
                </button>
              </div>
              {absentScope === 'date' ? (
                <DatePickerInput
                  value={date}
                  onChange={setDate}
                  ariaLabel="Absent Filter Date (DD/MM/YY)"
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800 min-w-[132px]"
                />
              ) : (
                <input
                  type="month"
                  value={month}
                  onChange={(e) => setMonth(e.target.value)}
                  className="h-9 px-3 rounded-lg border border-slate-300 bg-white text-xs font-mono text-slate-800"
                />
              )}
            </div>
          )}
          {mode === 'history' && (
            <div className="inline-flex p-1 bg-slate-200/70 rounded-lg">
              {(['all', 'marked', 'edited', 'deleted'] as const).map((act) => (
                <button
                  key={act}
                  type="button"
                  onClick={() => setHistoryActionFilter(act)}
                  className={`px-2.5 py-1 text-xs font-medium rounded-md capitalize ${
                    historyActionFilter === act ? 'bg-white text-[#1E3A8A] shadow-xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {act}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 flex-wrap">
          {mode === 'daily' && filteredDailyItems.length > 0 && (
            <button
              type="button"
              disabled={busyId === 'bulk'}
              onClick={() =>
                markBulkPresent(
                  filteredDailyItems,
                  isFilteredBySchedule ? 'filtered view' : 'all visible students',
                  'bulk',
                )
              }
              className="h-9 px-3 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 whitespace-nowrap"
            >
              <CheckCheck size={14} />
              {busyId === 'bulk'
                ? t('common.saving')
                : isFilteredBySchedule
                  ? `${t('att.markFilteredPresent')} (${filteredDailyItems.filter((i) => !i.record).length || filteredDailyItems.length})`
                  : `${t('att.markAllPresent')} (${filteredDailyItems.filter((i) => !i.record).length || filteredDailyItems.length})`}
            </button>
          )}
          <div className="relative min-w-[180px] flex-1 sm:flex-none sm:w-52">
            <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={t('common.searchStudent')}
              className="w-full h-9 pl-8 pr-8 rounded-lg border border-slate-300 bg-white text-xs text-slate-900 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
            {search && (
              <button
                type="button"
                onClick={() => setSearch('')}
                aria-label={t('common.clearSearch')}
                className="absolute right-2 top-1/2 -translate-y-1/2 p-0.5 rounded text-slate-400 hover:text-slate-700 cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>
          <button
            type="button"
            onClick={handleExportPdf}
            className="h-9 px-3 text-xs font-medium text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <FileDown size={14} />
            {t('att.downloadPdf')}
          </button>
          {mode !== 'history' && (
            <button
              type="button"
              onClick={exportExcel}
              className="h-9 px-3 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Download size={14} />
              Excel
            </button>
          )}
          <button
            type="button"
            onClick={openCloudModal}
            title={t('att.backupCloud')}
            className="h-9 px-2.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-lg inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <CloudUpload size={14} className={teacherFirebaseReady ? 'text-emerald-600' : 'text-slate-400'} />
            <span className="hidden sm:inline">Cloud</span>
          </button>
        </div>
      </div>

      {/* Subject-Wise, Batch-Wise & Timing-Wise Filter Panel */}
      <div className="bg-white border border-slate-200 rounded-xl p-3.5 space-y-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="text-xs font-semibold text-slate-600 w-16 shrink-0">{t('att.subjectLabel')}</span>
          {mode === 'daily' ? (
            <div className="inline-flex p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {dailySubjectOptions.map((subj) => {
                const cnt = enrollmentCounts
                  ? subj === 'All Subjects'
                    ? enrollmentCounts.all ?? null
                    : enrollmentCounts[subj] ?? null
                  : null;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setDailySubject(subj)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      dailySubject === subj
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {subj}
                    {cnt !== null ? <span className="ml-1 font-mono opacity-75">({cnt})</span> : null}
                  </button>
                );
              })}
            </div>
          ) : (
            <div className="inline-flex p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
              {(['all', ...dailySubjectOptions] as const).map((subj) => {
                const cnt = enrollmentCounts
                  ? subj === 'all' || subj === 'All Subjects'
                    ? enrollmentCounts.all ?? null
                    : enrollmentCounts[subj] ?? null
                  : null;
                return (
                  <button
                    key={subj}
                    type="button"
                    onClick={() => setMonthlySubject(subj)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      monthlySubject === subj
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {subj === 'all' ? 'All Subjects' : subj}
                    {cnt !== null && subj !== 'All Subjects' && mode === 'monthly' ? (
                      <span className="ml-1 font-mono opacity-75">({cnt})</span>
                    ) : null}
                  </button>
                );
              })}
            </div>
          )}
        </div>

        {(mode === 'daily' || mode === 'monthly') && (
          <>
            <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
              <span className="text-xs font-semibold text-slate-600 w-16 shrink-0 inline-flex items-center gap-1">
                <Layers size={12} className="text-[#1D4ED8]" />
                {t('att.batchLabel')}
              </span>
              <div className="inline-flex p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                <button
                  type="button"
                  onClick={() => setBatchFilter('all')}
                  className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                    batchFilter === 'all'
                      ? 'bg-white text-[#1E3A8A] shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {t('common.allBatches')}
                  <span className="ml-1 font-mono opacity-75">({activeSourceList.length})</span>
                </button>
                {availableBatches.map((batch) => (
                  <button
                    key={batch}
                    type="button"
                    onClick={() => setBatchFilter(batch)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      batchFilter === batch
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {batch}
                    <span className="ml-1 font-mono opacity-75">({batchCounts.map.get(batch) ?? 0})</span>
                  </button>
                ))}
                {batchCounts.unassigned > 0 && (
                  <button
                    type="button"
                    onClick={() => setBatchFilter(UNASSIGNED_FILTER)}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      batchFilter === UNASSIGNED_FILTER
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('att.unassigned')}
                    <span className="ml-1 font-mono opacity-75">({batchCounts.unassigned})</span>
                  </button>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-slate-100">
              <div className="flex flex-wrap items-center gap-2 min-w-0">
                <span className="text-xs font-semibold text-slate-600 w-16 shrink-0 inline-flex items-center gap-1">
                  <Clock size={12} className="text-[#1D4ED8]" />
                  {t('att.timingLabel')}
                </span>
                <div className="inline-flex p-1 bg-slate-100 rounded-lg overflow-x-auto max-w-full">
                  <button
                    type="button"
                    onClick={() => setTimingFilter('all')}
                    className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                      timingFilter === 'all'
                        ? 'bg-white text-[#1E3A8A] shadow-xs'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {t('common.allTimings')}
                    <span className="ml-1 font-mono opacity-75">({activeSourceList.length})</span>
                  </button>
                  {availableTimings.map((time) => (
                    <button
                      key={time}
                      type="button"
                      onClick={() => setTimingFilter(time)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        timingFilter === time
                          ? 'bg-white text-[#1E3A8A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {time}
                      <span className="ml-1 font-mono opacity-75">({timingCounts.map.get(time) ?? 0})</span>
                    </button>
                  ))}
                  {timingCounts.unassigned > 0 && (
                    <button
                      type="button"
                      onClick={() => setTimingFilter(UNASSIGNED_FILTER)}
                      className={`px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap ${
                        timingFilter === UNASSIGNED_FILTER
                          ? 'bg-white text-[#1E3A8A] shadow-xs'
                          : 'text-slate-600 hover:text-slate-900'
                      }`}
                    >
                      {t('att.noTiming')}
                      <span className="ml-1 font-mono opacity-75">({timingCounts.unassigned})</span>
                    </button>
                  )}
                </div>
              </div>

              {mode === 'daily' && (
                <div className="flex flex-wrap items-center gap-3 shrink-0">
                  {selectedWeekday && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-[#1746A2]/8 text-[#1746A2] border border-[#1746A2]/15 text-[11px] font-semibold">
                      {selectedWeekday.full} · {dailySchedulePool.length} scheduled
                      {scheduledOnly && hiddenByScheduleCount > 0 && (
                        <span className="text-slate-500 font-medium">
                          · {hiddenByScheduleCount} off-day hidden
                        </span>
                      )}
                    </span>
                  )}
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0 select-none">
                    <input
                      type="checkbox"
                      checked={scheduledOnly}
                      onChange={(e) => setScheduledOnly(e.target.checked)}
                      className="w-4 h-4 accent-[#1D4ED8] rounded"
                    />
                    Scheduled Only
                  </label>
                  <label className="inline-flex items-center gap-2 text-xs font-medium text-slate-700 cursor-pointer shrink-0 select-none">
                    <input
                      type="checkbox"
                      checked={groupBySchedule}
                      onChange={(e) => setGroupBySchedule(e.target.checked)}
                      className="w-4 h-4 accent-[#1D4ED8] rounded"
                    />
                    {t('att.groupBySchedule')}
                  </label>
                </div>
              )}
            </div>
          </>
        )}
      </div>

      {/* Inline Daily Summary Bar */}
      {mode === 'daily' && !loading && filteredDailyItems.length > 0 && (
        <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 bg-white border border-slate-200 rounded-xl p-4 text-sm">
          <div>
            <p className="text-xs text-slate-500">{t('att.viewLabel')}</p>
            <p className="font-display font-semibold text-sm text-[#1E3A8A] truncate">{dailySubject}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('att.studentsLabel')}</p>
            <p className="font-mono font-semibold text-lg text-slate-900 tabular-nums">{filteredDailyItems.length}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('common.present')}</p>
            <p className="font-mono font-semibold text-lg text-emerald-700 tabular-nums">{presentCount}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('common.absent')}</p>
            <p className="font-mono font-semibold text-lg text-red-700 tabular-nums">{absentCount}</p>
          </div>
          <div>
            <p className="text-xs text-slate-500">{t('common.notMarked')}</p>
            <p className="font-mono font-semibold text-lg text-slate-500 tabular-nums">{unmarkedCount}</p>
          </div>
        </div>
      )}

      {/* Main Content */}
      {loading ? (
        <div className="bg-white border border-slate-200 rounded-xl p-8 space-y-3">
          {Array.from({ length: 5 }).map((_, i) => (
            <div key={i} className="h-11 rounded bg-slate-100 animate-pulse" />
          ))}
        </div>
      ) : mode === 'daily' ? (
        filteredDailyItems.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <EmptyState
              icon={<Users size={22} />}
              title={
                dailyItems.length === 0
                  ? 'No active students enrolled'
                  : normalizedSearch
                    ? `No student found for "${search.trim()}"`
                    : 'No students match this batch & timing'
              }
              description={
                dailyItems.length === 0
                  ? 'Add students enrolled in this class and subject to begin marking attendance.'
                  : 'Try clearing the search box or switching Batch / Timing filters back to All.'
              }
              action={
                isFilteredBySchedule ? (
                  <button
                    type="button"
                    onClick={() => {
                      setSearch('');
                      setBatchFilter('all');
                      setTimingFilter('all');
                    }}
                    className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                  >
                    {t('common.clearFilters')}
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : groupBySchedule ? (
          <div className="space-y-4">
            {dailyGroups.map((group) => {
              const gPresent = group.items.filter((i) => i.record?.status === 'Present').length;
              const gAbsent = group.items.filter((i) => i.record?.status === 'Absent').length;
              const gUnmarked = group.items.length - gPresent - gAbsent;
              const groupBusy = busyId === group.key || busyId === 'bulk';
              return (
                <section key={group.key} className="bg-white border border-slate-200 rounded-xl overflow-hidden">
                  <div className="px-4 py-3 bg-slate-50/90 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                    <div className="flex flex-wrap items-center gap-x-3 gap-y-1 min-w-0">
                      <div className="flex items-center gap-1.5 font-display font-semibold text-sm text-[#1E3A8A]">
                        <Layers size={14} className="text-[#1D4ED8] shrink-0" />
                        <span>{group.batchLabel}</span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-xs font-medium text-slate-600">
                        <Clock size={12} className="text-slate-400" />
                        {group.timingLabel}
                      </span>
                      <span className="text-xs font-mono text-slate-500 tabular-nums">
                        {group.items.length} student{group.items.length === 1 ? '' : 's'} ·{' '}
                        <span className="text-emerald-700 font-semibold">{gPresent}P</span> /{' '}
                        <span className="text-red-700 font-semibold">{gAbsent}A</span> /{' '}
                        <span>{gUnmarked} unmarked</span>
                      </span>
                    </div>
                    <button
                      type="button"
                      disabled={groupBusy}
                      onClick={() =>
                        markBulkPresent(group.items, `${group.batchLabel} (${group.timingLabel})`, group.key)
                      }
                      className="h-8 px-3 text-xs font-medium text-white bg-emerald-600 hover:bg-emerald-700 rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-60 whitespace-nowrap shrink-0"
                    >
                      <CheckCheck size={13} />
                      {busyId === group.key ? t('common.saving') : t('att.markGroupPresent')}
                    </button>
                  </div>
                  <div className="md:hidden divide-y divide-slate-100 dark:divide-[#1D2D59]">
                    {group.items.map((item) => renderDailyMobileCard(item))}
                  </div>
                  <div className="hidden md:block overflow-x-auto">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="border-b border-slate-100 dark:border-[#243563] bg-white dark:bg-[#101B3D] text-xs font-medium text-slate-500 dark:text-slate-400">
                          <th className="py-2.5 px-4 whitespace-nowrap">{t('att.studentId')}</th>
                          <th className="py-2.5 px-4 whitespace-nowrap">{t('att.studentName')}</th>
                          {!fixedClass && <th className="py-2.5 px-4 whitespace-nowrap">{t('att.class')}</th>}
                          <th className="py-2.5 px-4 whitespace-nowrap">{t('att.status')}</th>
                          <th className="py-2.5 px-4 whitespace-nowrap">{t('att.markedBy')}</th>
                          <th className="py-2.5 px-4 whitespace-nowrap text-right">{t('att.markAttendance')}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59] text-sm">
                        {group.items.map((item) => renderDailyRow(item, false))}
                      </tbody>
                    </table>
                  </div>
                </section>
              );
            })}
          </div>
        ) : (
          <div className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl overflow-hidden shadow-sm">
            <div className="md:hidden divide-y divide-slate-100 dark:divide-[#1D2D59]">
              {filteredDailyItems.map((item) => renderDailyMobileCard(item))}
            </div>
            <div className="hidden md:block overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 dark:border-[#243563] bg-slate-50/80 dark:bg-[#16244F] text-xs font-medium text-slate-600 dark:text-slate-300">
                    <th className="py-3 px-4 whitespace-nowrap">{t('att.studentId')}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{t('att.studentName')}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{t('att.batchTiming')}</th>
                    {!fixedClass && <th className="py-3 px-4 whitespace-nowrap">{t('att.class')}</th>}
                    <th className="py-3 px-4 whitespace-nowrap">{t('att.status')}</th>
                    <th className="py-3 px-4 whitespace-nowrap">{t('att.markedBy')}</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">{t('att.markAttendance')}</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 dark:divide-[#1D2D59] text-sm">
                  {filteredDailyItems.map((item) => renderDailyRow(item, true))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : mode === 'monthly' ? (
        filteredMonthlyRows.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <EmptyState
              icon={<CalendarCheck size={22} />}
              title="No attendance records for this month"
              description={`Once daily attendance is recorded in ${formatMonthName(month)}, summary counts from each student's admission date will appear here.`}
            />
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Student ID</th>
                    <th className="py-3 px-4 whitespace-nowrap">Student Name</th>
                    {!fixedClass && <th className="py-3 px-4 whitespace-nowrap">Class</th>}
                    <th className="py-3 px-4 whitespace-nowrap">{t('att.admissionDate')}</th>
                    {monthlySubject === 'all' &&
                      subjects.map((subj) => (
                        <th key={subj} className="py-3 px-4 whitespace-nowrap text-right">
                          {subj}
                        </th>
                      ))}
                    <th className="py-3 px-4 whitespace-nowrap text-right">Present</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">Absent</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">{t('att.totalClasses')}</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">%</th>
                    <th className="py-3 px-4 whitespace-nowrap text-right">12-Day Cycle</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredMonthlyRows.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/70 transition-colors">
                      <td className="py-3 px-4 font-mono text-xs text-[#1E3A8A] tabular-nums whitespace-nowrap">
                        {row.studentCode}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{row.fullName}</p>
                        {(row.batchName || row.classTime) && (
                          <p className="text-[11px] text-slate-500">
                            {[row.batchName?.trim(), row.classTime?.trim()].filter(Boolean).join(' · ')}
                          </p>
                        )}
                      </td>
                      {!fixedClass && <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{row.classLevel}</td>}
                      <td className="py-3 px-4 font-mono text-xs text-slate-500 whitespace-nowrap">
                        {row.joiningDate ? formatDateShort(row.joiningDate) : '—'}
                      </td>
                      {monthlySubject === 'all' &&
                        subjects.map((subj) => {
                          const enrolled = !row.subjects || row.subjects.includes(subj);
                          return (
                            <td key={subj} className="py-3 px-4 font-mono text-xs text-right text-slate-700 tabular-nums whitespace-nowrap">
                              {enrolled ? (
                                <>
                                  {row.subjectBreakdown?.[subj]?.present ?? 0}P / {row.subjectBreakdown?.[subj]?.absent ?? 0}A
                                </>
                              ) : (
                                <span className="text-slate-300">—</span>
                              )}
                            </td>
                          );
                        })}
                      <td className="py-3 px-4 font-mono text-right text-emerald-700 font-medium tabular-nums whitespace-nowrap">
                        {row.presentDays}
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-red-700 tabular-nums whitespace-nowrap">
                        {row.absentDays}
                      </td>
                      <td className="py-3 px-4 font-mono text-right text-slate-700 tabular-nums whitespace-nowrap">
                        {row.totalClasses ?? row.totalMarked}
                      </td>
                      <td className="py-3 px-4 font-mono text-right font-semibold tabular-nums whitespace-nowrap">
                        <span className={row.attendancePercent >= 75 ? 'text-[#1E3A8A]' : 'text-amber-700'}>
                          {row.attendancePercent}%
                        </span>
                      </td>
                      <td className="py-3 px-4 text-right whitespace-nowrap">
                        <span className="font-mono text-xs font-medium text-slate-700 tabular-nums">
                          {row.currentCycleDays ?? 0} / 12
                        </span>
                        {(row.completedCycles ?? 0) > 0 && (
                          <span className="block text-[11px] text-amber-700 font-medium">
                            Cycle #{row.completedCycles} {row.cycleDueNow ? 'complete' : 'done'}
                          </span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : mode === 'yearly' ? (
        filteredYearlyRows.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <EmptyState
              icon={<CalendarCheck size={22} />}
              title={`No yearly records for ${year}`}
              description="Attendance totals are automatically computed from each student's admission date and enrolled subjects."
            />
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-slate-50/60 text-xs text-slate-600">
              Yearly Attendance Report ({year}) · Calculated strictly from each student&apos;s admission date and enrolled subjects.
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                    <th className="py-3 px-3 whitespace-nowrap">Student</th>
                    {!fixedClass && <th className="py-3 px-3 whitespace-nowrap">Class</th>}
                    <th className="py-3 px-3 whitespace-nowrap">{t('att.admissionDate')}</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">Present</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">Absent</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">Total</th>
                    <th className="py-3 px-3 whitespace-nowrap text-right">%</th>
                    {MONTH_SHORT_LABELS.map((mLabel) => (
                      <th key={mLabel} className="py-3 px-2 whitespace-nowrap text-center text-[11px]">
                        {mLabel}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-xs">
                  {filteredYearlyRows.map((row) => (
                    <tr key={row.studentId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-3 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{row.fullName}</p>
                        <p className="font-mono text-[11px] text-[#1E3A8A]">{row.studentCode}</p>
                      </td>
                      {!fixedClass && <td className="py-3 px-3 whitespace-nowrap text-slate-700">{row.classLevel}</td>}
                      <td className="py-3 px-3 whitespace-nowrap font-mono text-slate-500">
                        {formatDateShort(row.joiningDate)}
                      </td>
                      <td className="py-3 px-3 text-right font-mono font-semibold text-emerald-700 tabular-nums">
                        {row.presentDays}
                      </td>
                      <td className="py-3 px-3 text-right font-mono text-red-700 tabular-nums">{row.absentDays}</td>
                      <td className="py-3 px-3 text-right font-mono text-slate-800 tabular-nums">{row.totalClasses}</td>
                      <td className="py-3 px-3 text-right font-mono font-bold tabular-nums">
                        <span className={row.attendancePercent >= 75 ? 'text-[#1E3A8A]' : 'text-amber-700'}>
                          {row.attendancePercent}%
                        </span>
                      </td>
                      {yearlyMonths.map((mKey) => {
                        const cell = row.monthly[mKey] ?? { present: 0, absent: 0 };
                        const hasAny = cell.present + cell.absent > 0;
                        return (
                          <td key={mKey} className="py-3 px-2 text-center font-mono text-[11px] tabular-nums whitespace-nowrap">
                            {hasAny ? (
                              <span>
                                <span className="text-emerald-700">{cell.present}</span>
                                <span className="text-slate-300">/</span>
                                <span className="text-red-600">{cell.absent}</span>
                              </span>
                            ) : (
                              <span className="text-slate-300">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : mode === 'absent' ? (
        filteredAbsentEntries.length === 0 ? (
          <div className="bg-white border border-slate-200 rounded-xl p-6">
            <EmptyState
              icon={<UserX size={22} />}
              title="No absent students recorded"
              description={`Great attendance! No absent records found for ${absentScope === 'date' ? date : formatMonthName(month)}.`}
            />
          </div>
        ) : (
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-200 bg-red-50/50 flex items-center justify-between gap-2">
              <p className="text-xs font-medium text-red-900">
                Absent Students List ({absentScope === 'date' ? formatDateShort(date) : formatMonthName(month)}) —{' '}
                <strong className="font-mono">{filteredAbsentEntries.length}</strong> record(s)
              </p>
              <button
                type="button"
                onClick={handleExportPdf}
                className="text-xs font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
              >
                <FileDown size={13} />
                Download Absent List PDF
              </button>
            </div>
            <div className="overflow-x-auto">
              <table className="w-full text-left border-collapse">
                <thead>
                  <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                    <th className="py-3 px-4 whitespace-nowrap">Date</th>
                    <th className="py-3 px-4 whitespace-nowrap">Student</th>
                    {!fixedClass && <th className="py-3 px-4 whitespace-nowrap">Class</th>}
                    <th className="py-3 px-4 whitespace-nowrap">Subject</th>
                    <th className="py-3 px-4 whitespace-nowrap">Parent Phone</th>
                    <th className="py-3 px-4 whitespace-nowrap">Batch / Timing</th>
                    <th className="py-3 px-4 whitespace-nowrap">Note</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100 text-sm">
                  {filteredAbsentEntries.map((entry) => (
                    <tr key={entry.attendanceId} className="hover:bg-slate-50/70">
                      <td className="py-3 px-4 font-mono text-xs text-slate-800 whitespace-nowrap">
                        {formatDateShort(entry.date)}
                      </td>
                      <td className="py-3 px-4 whitespace-nowrap">
                        <p className="font-medium text-slate-900">{entry.fullName}</p>
                        <p className="text-xs text-slate-500">
                          <span className="font-mono text-[#1E3A8A]">{entry.studentCode}</span> · {entry.fatherName}
                        </p>
                      </td>
                      {!fixedClass && <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{entry.classLevel}</td>}
                      <td className="py-3 px-4 text-xs font-medium text-red-700 whitespace-nowrap">{entry.subject}</td>
                      <td className="py-3 px-4 font-mono text-xs whitespace-nowrap">
                        <a href={`tel:${entry.phone}`} className="text-[#1D4ED8] hover:underline">
                          {entry.phone}
                        </a>
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                        {[entry.batchName, entry.classTime].filter(Boolean).join(' · ') || '—'}
                      </td>
                      <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap">{entry.note ?? '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )
      ) : filteredHistoryRows.length === 0 ? (
        <div className="bg-white border border-slate-200 rounded-xl p-6">
          <EmptyState
            icon={<History size={22} />}
            title="No attendance edit history yet"
            description="Every mark, edit, and delete action performed by the teacher is automatically logged here with timestamps."
          />
        </div>
      ) : (
        <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Time (IST)</th>
                  <th className="py-3 px-4 whitespace-nowrap">Action</th>
                  <th className="py-3 px-4 whitespace-nowrap">Student</th>
                  {!fixedClass && <th className="py-3 px-4 whitespace-nowrap">Class</th>}
                  <th className="py-3 px-4 whitespace-nowrap">Subject &amp; Date</th>
                  <th className="py-3 px-4 whitespace-nowrap">Change</th>
                  <th className="py-3 px-4 whitespace-nowrap">Reason</th>
                  <th className="py-3 px-4 whitespace-nowrap">By</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-xs">
                {filteredHistoryRows.map((h) => (
                  <tr key={h.id} className="hover:bg-slate-50/70">
                    <td className="py-3 px-4 font-mono text-slate-600 whitespace-nowrap">
                      {formatDateShort(h.editedAt.slice(0, 10))} · {formatTimeIST(h.editedAt)}
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <span
                        className={`inline-block px-2 py-0.5 rounded-md font-semibold capitalize ${
                          h.action === 'deleted'
                            ? 'bg-red-50 text-red-700 border border-red-200'
                            : h.action === 'edited'
                              ? 'bg-amber-50 text-amber-800 border border-amber-200'
                              : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                        }`}
                      >
                        {h.action}
                      </span>
                    </td>
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-900">{h.studentName}</p>
                      <p className="font-mono text-[11px] text-[#1E3A8A]">{h.studentCode}</p>
                    </td>
                    {!fixedClass && <td className="py-3 px-4 whitespace-nowrap text-slate-700">{h.classLevel}</td>}
                    <td className="py-3 px-4 whitespace-nowrap">
                      <p className="font-medium text-slate-800">{h.subject}</p>
                      <p className="font-mono text-[11px] text-slate-500">{formatDateShort(h.date)}</p>
                    </td>
                    <td className="py-3 px-4 font-mono whitespace-nowrap">
                      {h.previousStatus ?? '—'} → <strong className="text-slate-900">{h.newStatus ?? 'Deleted'}</strong>
                    </td>
                    <td className="py-3 px-4 text-slate-600 max-w-[200px] truncate" title={h.reason ?? ''}>
                      {h.reason ?? '—'}
                    </td>
                    <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{h.editedByName}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {/* Edit Attendance Modal (Records History) */}
      <Modal
        open={Boolean(editTarget)}
        onClose={() => setEditTarget(null)}
        title={t('att.editAttendance')}
        subtitle={
          editTarget ? `${editTarget.fullName} (${editTarget.studentCode}) · ${dailySubject} · ${formatDateShort(date)}` : undefined
        }
        maxWidth="max-w-md"
      >
        <form onSubmit={handleSaveEdit} className="space-y-4">
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1.5">Attendance Status</label>
            <div className="grid grid-cols-2 gap-2.5">
              {(['Present', 'Absent'] as const).map((st) => (
                <button
                  key={st}
                  type="button"
                  onClick={() => setEditStatus(st)}
                  className={`py-2.5 rounded-lg text-sm font-semibold border transition-colors ${
                    editStatus === st
                      ? st === 'Present'
                        ? 'bg-emerald-600 border-emerald-600 text-white'
                        : 'bg-red-600 border-red-600 text-white'
                      : 'bg-white border-slate-300 text-slate-700 hover:bg-slate-50'
                  }`}
                >
                  {st}
                </button>
              ))}
            </div>
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Remark / Note (optional)</label>
            <input
              type="text"
              value={editNote}
              maxLength={200}
              onChange={(e) => setEditNote(e.target.value)}
              placeholder="e.g., Came late, medical leave"
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
          <div>
            <label className="block text-xs font-semibold text-slate-700 mb-1">Edit Reason (saved in audit history)</label>
            <input
              type="text"
              value={editReason}
              maxLength={240}
              onChange={(e) => setEditReason(e.target.value)}
              placeholder={t('att.reasonPlaceholder')}
              className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
          <div className="flex justify-end gap-2.5 pt-2">
            <button
              type="button"
              onClick={() => setEditTarget(null)}
              className="px-4 py-2 text-xs font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              {t('common.cancel')}
            </button>
            <button
              type="submit"
              disabled={savingEdit}
              className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {savingEdit ? t('common.saving') : 'Save Change'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirmation */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Attendance Record"
        message={
          deleteTarget
            ? `Delete ${deleteTarget.fullName}'s ${dailySubject} attendance (${deleteTarget.record?.status}) for ${formatDateShort(date)}? This deletion will be recorded in the Edit History log.`
            : ''
        }
        confirmLabel={t('att.deleteRecord')}
        danger
        loading={deleting}
        onConfirm={handleConfirmDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Firebase Cloud Sync & Backup Modal */}
      <Modal
        open={cloudModalOpen}
        onClose={() => setCloudModalOpen(false)}
        title="Firebase Cloud Sync & Backups"
        subtitle="Real-time Firestore sync and Cloud Storage JSON snapshots for Teacher accounts"
        maxWidth="max-w-lg"
      >
        <div className="space-y-4">
          {!teacherFirebaseReady ? (
            <div className="p-4 rounded-xl bg-amber-50 border border-amber-200 text-xs text-amber-900 leading-relaxed">
              You are currently signed in with your permanent Teacher ID. Live attendance, reports, edit history, and PDF exports are all working normally in the center database. To also sync records to <strong>Firebase Firestore</strong> and save snapshots to <strong>Cloud Storage</strong>, sign in using <strong>Continue with Google</strong> on the login screen.
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <button
                  type="button"
                  disabled={cloudSyncing}
                  onClick={handleSyncToFirestore}
                  className="h-10 px-4 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <RefreshCw size={14} className={cloudSyncing ? 'animate-spin' : ''} />
                  {cloudSyncing ? 'Syncing...' : t('att.syncCloud')}
                </button>
                <button
                  type="button"
                  disabled={backingUp}
                  onClick={handleBackupToStorage}
                  className="h-10 px-4 text-xs font-medium text-[#1E3A8A] bg-blue-50 border border-blue-200 hover:bg-blue-100 rounded-lg inline-flex items-center justify-center gap-2 disabled:opacity-60"
                >
                  <CloudUpload size={14} />
                  {backingUp ? 'Uploading...' : t('att.backupCloud')}
                </button>
              </div>
              <p className="text-[11px] text-slate-500">
                Real-time Firestore listener is active for <strong>{formatDateShort(date)}</strong>
                {cloudLiveCount !== null ? ` (${cloudLiveCount} synced document${cloudLiveCount === 1 ? '' : 's'})` : ''}.
              </p>

              <div className="border-t border-slate-200 pt-3">
                <h4 className="text-xs font-semibold text-slate-800 mb-2">Recent Cloud Storage Backups</h4>
                {backups.length === 0 ? (
                  <p className="text-xs text-slate-500 py-4 text-center border border-dashed border-slate-200 rounded-lg">
                    No Cloud Storage backups yet. Click &ldquo;{t('att.backupCloud')}&rdquo; above to create your first snapshot.
                  </p>
                ) : (
                  <div className="space-y-2 max-h-56 overflow-y-auto">
                    {backups.map((bk) => (
                      <div
                        key={bk.id}
                        className="flex items-center justify-between gap-3 p-2.5 rounded-lg border border-slate-200 bg-slate-50/60"
                      >
                        <div className="min-w-0">
                          <p className="text-xs font-medium text-slate-900 truncate">{bk.label}</p>
                          <p className="text-[11px] text-slate-500 font-mono">
                            {bk.recordCount} rows · {bk.classLevel}
                            {bk.createdAt ? ` · ${formatDateShort(bk.createdAt.slice(0, 10))}` : ''}
                          </p>
                        </div>
                        <a
                          href={bk.downloadUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 text-xs font-medium text-[#1D4ED8] hover:underline inline-flex items-center gap-1"
                        >
                          <Download size={13} />
                          JSON
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </Modal>
    </div>
  );
}
