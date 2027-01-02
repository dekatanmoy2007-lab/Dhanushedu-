import React, { useEffect, useState } from 'react';
import {
  UserPlus,
  Search,
  Pencil,
  Trash2,
  KeyRound,
  Copy,
  Check,
  Users,
  MessageCircle,
  MessageSquare,
  Download,
  Clock,
  FileText,
  Eye,
} from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { formatDateShort, formatINR, formatSubjectFeesBreakdown, getTodayISTClient } from '../../lib/format.ts';
import { buildCredentialsMessage, buildSmsUrl, buildWhatsAppUrl } from '../../lib/messaging.ts';
import { downloadFeeReceiptPDF } from '../../lib/pdf.ts';
import { useCatalog } from '../../hooks/useCatalog.ts';
import { useLanguage, type AppLanguage } from '../../lib/i18n.tsx';
import type {
  ClassLevel,
  FeeReceiptData,
  PaymentMethod,
  StudentProfile,
  Subject,
} from '../../shared/types.ts';
import { ConfirmDialog, EmptyState, Modal } from '../ui/Modal.tsx';
import { DatePickerInput } from '../ui/DatePickerInput.tsx';
import { LanguageToggle } from '../ui/LanguageSwitcher.tsx';
import { ProgressReportModal } from './ProgressReportModal.tsx';
import { StudentFullDetailsModal } from './StudentFullDetailsModal.tsx';

interface StudentsViewProps {
  fixedClass?: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}

interface FormState {
  fullName: string;
  fatherName: string;
  phone: string;
  classLevel: ClassLevel;
  subjects: Subject[];
  joiningDate: string;
  monthlyFee: string;
  subjectFees: Record<string, string>;
  studentCode: string;
  username: string;
  password: string;
  active: boolean;
  batchName: string;
  classDays: string;
  classTime: string;
  initialPaymentAmount: string;
  initialPaymentMethod: PaymentMethod;
  initialPaymentDate: string;
  initialPaymentRemarks: string;
}

const emptyForm = (
  defaultClass: ClassLevel = 'Class 9',
  defaultSubjects: Subject[] = ['English', 'Mathematics', 'Science'],
  defaultRates: Record<string, number> = {},
): FormState => {
  const chosen = defaultSubjects.slice(0, 3);
  const subjectFees: Record<string, string> = {};
  let sum = 0;
  for (const s of chosen) {
    const rate = defaultRates[s];
    if (typeof rate === 'number' && rate > 0) {
      subjectFees[s] = String(rate);
      sum += rate;
    } else {
      subjectFees[s] = '';
    }
  }
  return {
    fullName: '',
    fatherName: '',
    phone: '',
    classLevel: defaultClass,
    subjects: chosen,
    joiningDate: getTodayISTClient(),
    monthlyFee: sum > 0 ? String(sum) : '',
    subjectFees,
    studentCode: '',
    username: '',
    password: '',
    active: true,
    batchName: '',
    classDays: '',
    classTime: '',
    initialPaymentAmount: sum > 0 ? String(sum) : '',
    initialPaymentMethod: 'Cash',
    initialPaymentDate: getTodayISTClient(),
    initialPaymentRemarks: 'Compulsory 1st Cycle Fee',
  };
};

export function StudentsView({ fixedClass, notify }: StudentsViewProps) {
  const { classes, subjects: catalogSubjects } = useCatalog();
  const { lang, t } = useLanguage();
  const [msgLang, setMsgLang] = useState<AppLanguage>(lang);
  const [students, setStudents] = useState<StudentProfile[]>([]);
  const [loading, setLoading] = useState(true);
  const [classFilter, setClassFilter] = useState<'all' | ClassLevel>(fixedClass ?? 'all');
  const [subjectFilter, setSubjectFilter] = useState<'all' | Subject>('all');
  const [counts, setCounts] = useState<{
    total: number;
    class9: number;
    class10: number;
    bySubject: Record<Subject, number>;
  } | null>(null);
  const [search, setSearch] = useState('');

  const [formOpen, setFormOpen] = useState(false);
  const [editingStudent, setEditingStudent] = useState<StudentProfile | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm(fixedClass ?? 'Class 9'));
  const [defaultSubjectFees, setDefaultSubjectFees] = useState<Record<string, number>>({});
  const [saving, setSaving] = useState(false);
  const [reportTarget, setReportTarget] = useState<StudentProfile | null>(null);
  const [detailStudentId, setDetailStudentId] = useState<number | null>(null);

  const [credentialsModal, setCredentialsModal] = useState<{
    fullName: string;
    studentCode: string;
    classLevel: string;
    subjects: string[];
    phone: string;
    username: string;
    password: string;
    batchName?: string | null;
    classDays?: string | null;
    classTime?: string | null;
    monthlyFee?: number;
    subjectFees?: Record<string, number>;
    receipt?: FeeReceiptData | null;
  } | null>(null);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    setMsgLang(lang);
  }, [lang, credentialsModal]);

  const [deleteTarget, setDeleteTarget] = useState<StudentProfile | null>(null);
  const [deleting, setDeleting] = useState(false);

  const [resetTarget, setResetTarget] = useState<StudentProfile | null>(null);
  const [customResetPwd, setCustomResetPwd] = useState('');
  const [resetting, setResetting] = useState(false);

  const effectiveClass = fixedClass ?? (classFilter === 'all' ? '' : classFilter);

  const loadStudents = async () => {
    setLoading(true);
    try {
      const qs = new URLSearchParams();
      if (effectiveClass) qs.set('classLevel', effectiveClass);
      if (subjectFilter !== 'all') qs.set('subject', subjectFilter);
      if (search.trim()) qs.set('search', search.trim());
      const res = await apiJson<{
        students: StudentProfile[];
        counts?: {
          total: number;
          class9: number;
          class10: number;
          bySubject: Record<Subject, number>;
        };
      }>(`/api/teacher/students?${qs.toString()}`);
      setStudents(res.students);
      if (res.counts) setCounts(res.counts);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to load students.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (fixedClass) setClassFilter(fixedClass);
  }, [fixedClass]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      loadStudents();
    }, 150);
    return () => window.clearTimeout(timer);
  }, [effectiveClass, subjectFilter, search]);

  useEffect(() => {
    apiJson<{ subjectFees: Record<string, number> }>('/api/teacher/fees/subject-defaults')
      .then((res) => setDefaultSubjectFees(res.subjectFees ?? {}))
      .catch(() => {});
  }, []);

  const calcTotalFromSubjectFees = (subjects: Subject[], feesMap: Record<string, string>) => {
    let sum = 0;
    for (const s of subjects) {
      const n = Number(feesMap[s] || 0);
      if (Number.isFinite(n) && n > 0) sum += Math.round(n);
    }
    return sum;
  };

  const openAddModal = () => {
    setEditingStudent(null);
    setForm(emptyForm(fixedClass ?? classes[0] ?? 'Class 9', catalogSubjects, defaultSubjectFees));
    setFormOpen(true);
  };

  const openEditModal = (stu: StudentProfile) => {
    setEditingStudent(stu);
    const subjectFees: Record<string, string> = {};
    for (const sub of stu.subjects) {
      if (stu.subjectFees && Object.prototype.hasOwnProperty.call(stu.subjectFees, sub)) {
        subjectFees[sub] = String(stu.subjectFees[sub] ?? 0);
      } else {
        subjectFees[sub] = '';
      }
    }
    setForm({
      fullName: stu.fullName,
      fatherName: stu.fatherName,
      phone: stu.phone,
      classLevel: stu.classLevel,
      subjects: stu.subjects,
      joiningDate: stu.joiningDate,
      monthlyFee: String(stu.monthlyFee),
      subjectFees,
      studentCode: stu.studentCode,
      username: stu.username,
      password: '',
      active: stu.active,
      batchName: stu.batchName ?? '',
      classDays: stu.classDays ?? '',
      classTime: stu.classTime ?? '',
      initialPaymentAmount: '',
      initialPaymentMethod: 'Cash',
      initialPaymentDate: getTodayISTClient(),
      initialPaymentRemarks: '',
    });
    setFormOpen(true);
  };

  const toggleSubject = (sub: Subject) => {
    setForm((prev) => {
      const exists = prev.subjects.includes(sub);
      if (exists && prev.subjects.length === 1) return prev;
      const nextSubjects = exists ? prev.subjects.filter((s) => s !== sub) : [...prev.subjects, sub];
      const nextFees = { ...prev.subjectFees };
      if (!exists && !nextFees[sub] && typeof defaultSubjectFees[sub] === 'number' && defaultSubjectFees[sub] > 0) {
        nextFees[sub] = String(defaultSubjectFees[sub]);
      }
      const prevSum = calcTotalFromSubjectFees(prev.subjects, prev.subjectFees);
      const nextSum = calcTotalFromSubjectFees(nextSubjects, nextFees);
      const hasAnyPerSubject = nextSubjects.some((s) => nextFees[s] !== undefined && nextFees[s] !== '');
      return {
        ...prev,
        subjects: nextSubjects,
        subjectFees: nextFees,
        monthlyFee: hasAnyPerSubject ? String(nextSum) : prev.monthlyFee,
        initialPaymentAmount:
          !editingStudent && hasAnyPerSubject && (!prev.initialPaymentAmount || Number(prev.initialPaymentAmount) === prevSum)
            ? nextSum > 0
              ? String(nextSum)
              : ''
            : prev.initialPaymentAmount,
      };
    });
  };

  const updateSubjectFee = (sub: Subject, value: string) => {
    setForm((prev) => {
      const prevSum = calcTotalFromSubjectFees(prev.subjects, prev.subjectFees);
      const nextFees = { ...prev.subjectFees, [sub]: value };
      const nextSum = calcTotalFromSubjectFees(prev.subjects, nextFees);
      return {
        ...prev,
        subjectFees: nextFees,
        monthlyFee: String(nextSum),
        initialPaymentAmount:
          !editingStudent && (!prev.initialPaymentAmount || Number(prev.initialPaymentAmount) === prevSum || prev.initialPaymentAmount === prev.monthlyFee)
            ? nextSum > 0
              ? String(nextSum)
              : ''
            : prev.initialPaymentAmount,
      };
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const subjectFeesPayload: Record<string, number> = {};
      let hasPerSubjectEntry = false;
      for (const s of form.subjects) {
        const raw = form.subjectFees[s];
        if (raw !== undefined && raw.trim() !== '') {
          hasPerSubjectEntry = true;
          subjectFeesPayload[s] = Math.max(0, Math.round(Number(raw) || 0));
        }
      }
      const feeNum = hasPerSubjectEntry
        ? Object.values(subjectFeesPayload).reduce((a, b) => a + b, 0)
        : Number(form.monthlyFee || 0);

      if (editingStudent) {
        await apiJson(`/api/teacher/students/${editingStudent.id}`, {
          method: 'PUT',
          body: JSON.stringify({
            fullName: form.fullName,
            fatherName: form.fatherName,
            phone: form.phone,
            classLevel: form.classLevel,
            subjects: form.subjects,
            joiningDate: form.joiningDate,
            monthlyFee: feeNum,
            ...(hasPerSubjectEntry ? { subjectFees: subjectFeesPayload } : {}),
            username: form.username,
            active: form.active,
            batchName: form.batchName.trim() || null,
            classDays: form.classDays.trim() || null,
            classTime: form.classTime.trim() || null,
          }),
        });
        notify('success', `Updated ${form.fullName}.`);
        setFormOpen(false);
      } else {
        const initPayNum = Number(form.initialPaymentAmount || 0);
        if (feeNum > 0 && initPayNum <= 0) {
          notify('error', '1st cycle payment is compulsory at registration. Please enter the amount received.');
          setSaving(false);
          return;
        }
        const res = await apiJson<{
          student: StudentProfile;
          generatedCredentials: { username: string; password: string };
          receipt?: FeeReceiptData | null;
        }>('/api/teacher/students', {
          method: 'POST',
          body: JSON.stringify({
            fullName: form.fullName,
            fatherName: form.fatherName,
            phone: form.phone,
            classLevel: form.classLevel,
            subjects: form.subjects,
            joiningDate: form.joiningDate,
            monthlyFee: feeNum,
            ...(hasPerSubjectEntry ? { subjectFees: subjectFeesPayload } : {}),
            studentCode: form.studentCode.trim() || undefined,
            username: form.username.trim() || undefined,
            password: form.password.trim() || undefined,
            batchName: form.batchName.trim() || null,
            classDays: form.classDays.trim() || null,
            classTime: form.classTime.trim() || null,
            initialPaymentAmount: initPayNum,
            initialPaymentMethod: form.initialPaymentMethod,
            initialPaymentDate: form.initialPaymentDate,
            initialPaymentRemarks: form.initialPaymentRemarks.trim() || undefined,
          }),
        });
        setFormOpen(false);
        setCredentialsModal({
          fullName: res.student.fullName,
          studentCode: res.student.studentCode,
          classLevel: res.student.classLevel,
          subjects: res.student.subjects,
          phone: res.student.phone,
          username: res.generatedCredentials.username,
          password: res.generatedCredentials.password,
          batchName: res.student.batchName,
          classDays: res.student.classDays,
          classTime: res.student.classTime,
          monthlyFee: res.student.monthlyFee,
          subjectFees: res.student.subjectFees,
          receipt: res.receipt ?? null,
        });
        notify('success', `Registered ${res.student.fullName} (${res.student.studentCode}). Ready to share via WhatsApp/SMS.`);
      }
      await loadStudents();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Unable to save student.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async () => {
    if (!deleteTarget) return;
    setDeleting(true);
    try {
      await apiJson(`/api/teacher/students/${deleteTarget.id}`, { method: 'DELETE' });
      notify('success', `Removed ${deleteTarget.fullName}.`);
      setDeleteTarget(null);
      await loadStudents();
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to delete student.');
    } finally {
      setDeleting(false);
    }
  };

  const handleResetPassword = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!resetTarget) return;
    setResetting(true);
    try {
      const res = await apiJson<{ username: string; password: string }>(
        `/api/teacher/students/${resetTarget.id}/reset-password`,
        {
          method: 'POST',
          body: JSON.stringify({ password: customResetPwd.trim() || undefined }),
        },
      );
      setCredentialsModal({
        fullName: resetTarget.fullName,
        studentCode: resetTarget.studentCode,
        classLevel: resetTarget.classLevel,
        subjects: resetTarget.subjects,
        phone: resetTarget.phone,
        username: res.username,
        password: res.password,
        batchName: resetTarget.batchName,
        classDays: resetTarget.classDays,
        classTime: resetTarget.classTime,
      });
      setResetTarget(null);
      setCustomResetPwd('');
      notify('success', `Password reset for ${resetTarget.fullName}.`);
    } catch (err) {
      notify('error', err instanceof Error ? err.message : 'Failed to reset password.');
    } finally {
      setResetting(false);
    }
  };

  const credentialsText = credentialsModal
    ? buildCredentialsMessage({
        studentName: credentialsModal.fullName,
        studentCode: credentialsModal.studentCode,
        classLevel: credentialsModal.classLevel,
        subjects: credentialsModal.subjects,
        username: credentialsModal.username,
        password: credentialsModal.password,
        batchName: credentialsModal.batchName,
        classDays: credentialsModal.classDays,
        classTime: credentialsModal.classTime,
        monthlyFee: credentialsModal.monthlyFee,
        subjectFees: credentialsModal.subjectFees,
        initialPaid: credentialsModal.receipt?.amountPaid,
        receiptNo: credentialsModal.receipt?.receiptNo,
        language: msgLang,
      })
    : '';

  const copyCreds = async () => {
    if (!credentialsModal) return;
    try {
      await navigator.clipboard.writeText(credentialsText);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      notify('error', 'Could not copy to clipboard.');
    }
  };

  return (
    <div className="space-y-5">
      {/* Toolbar */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-3 flex-1 min-w-0">
          {!fixedClass && (
            <div className="inline-flex items-center p-1 bg-slate-200/70 rounded-lg shrink-0 self-start flex-wrap">
              {(['all', ...classes]).map((cls) => (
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

          <div className="relative flex-1 max-w-sm">
            <Search size={16} className="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
            <input
              type="text"
              placeholder="Search name, ID, phone, username..."
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-10 pl-9 pr-3 rounded-lg border border-slate-300 bg-white text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
            />
          </div>
        </div>

        <button
          type="button"
          onClick={openAddModal}
          className="h-10 px-4 bg-[#1D4ED8] hover:bg-[#1E40AF] text-white text-sm font-medium rounded-lg transition-colors inline-flex items-center justify-center gap-2 shrink-0 whitespace-nowrap"
        >
          <UserPlus size={16} />
          Add Student
        </button>
      </div>

      {/* Total & Subject-Wise Student Counts */}
      {counts && (
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => setSubjectFilter('all')}
            className={`text-left rounded-xl p-4 border transition-colors ${
              subjectFilter === 'all'
                ? 'bg-blue-50/60 border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                : 'bg-white border-slate-200 hover:border-blue-300'
            }`}
          >
            <p className="text-xs font-medium text-slate-600">
              {effectiveClass ? `${effectiveClass} Total` : 'Total Students'}
            </p>
            <p className="font-mono text-2xl font-bold text-[#1E3A8A] tabular-nums mt-1">
              {counts.total}
            </p>
            {!fixedClass && (
              <p className="text-[11px] font-mono text-slate-500 mt-0.5 tabular-nums">
                C9: {counts.class9} · C10: {counts.class10}
              </p>
            )}
          </button>

          {catalogSubjects.map((subj) => (
            <button
              key={subj}
              type="button"
              onClick={() => setSubjectFilter((prev) => (prev === subj ? 'all' : subj))}
              className={`text-left rounded-xl p-4 border transition-colors ${
                subjectFilter === subj
                  ? 'bg-blue-50/60 border-[#1D4ED8] ring-1 ring-[#1D4ED8]/20'
                  : 'bg-white border-slate-200 hover:border-blue-300'
              }`}
            >
              <p className="text-xs font-medium text-slate-600">{subj} Students</p>
              <p className="font-mono text-2xl font-bold text-slate-900 tabular-nums mt-1">
                {counts.bySubject[subj] ?? 0}
              </p>
              <p className="text-[11px] text-slate-500 mt-0.5">
                {subjectFilter === subj ? 'Showing enrolled' : 'Click to filter'}
              </p>
            </button>
          ))}
        </div>
      )}

      {/* Table */}
      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        {loading ? (
          <div className="p-8 space-y-3">
            {Array.from({ length: 4 }).map((_, i) => (
              <div key={i} className="h-11 rounded bg-slate-100 animate-pulse" />
            ))}
          </div>
        ) : students.length === 0 ? (
          <div className="p-6">
            <EmptyState
              icon={<Users size={22} />}
              title="No students found"
              description={
                search
                  ? 'Try adjusting your search query or class filter.'
                  : `Register your first ${fixedClass ?? 'Class 9 or Class 10'} student to generate login credentials.`
              }
              action={
                !search ? (
                  <button
                    type="button"
                    onClick={openAddModal}
                    className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
                  >
                    Add First Student
                  </button>
                ) : undefined
              }
            />
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
                  <th className="py-3 px-4 whitespace-nowrap">Student ID</th>
                  <th className="py-3 px-4 whitespace-nowrap">Student & Father</th>
                  {!fixedClass && <th className="py-3 px-4 whitespace-nowrap">Class</th>}
                  <th className="py-3 px-4 whitespace-nowrap">Subjects</th>
                  <th className="py-3 px-4 whitespace-nowrap">Batch &amp; Timing</th>
                  <th className="py-3 px-4 whitespace-nowrap">Phone</th>
                  <th className="py-3 px-4 whitespace-nowrap">Username</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Fee (12 Days)</th>
                  <th className="py-3 px-4 whitespace-nowrap">Joined</th>
                  <th className="py-3 px-4 whitespace-nowrap text-right">Actions</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100 text-sm">
                {students.map((stu) => (
                  <tr
                    key={stu.id}
                    onClick={() => setDetailStudentId(stu.id)}
                    className="hover:bg-blue-50/50 transition-colors cursor-pointer"
                  >
                    <td className="py-3 px-4 font-mono text-xs font-medium text-[#1E3A8A] tabular-nums whitespace-nowrap">
                      {stu.studentCode}
                    </td>
                    <td className="py-3 px-4">
                      <p className="font-semibold text-[#1746A2] hover:underline whitespace-nowrap">
                        {stu.fullName}
                        {!stu.active && <span className="ml-2 text-xs font-normal text-slate-400">(Inactive)</span>}
                      </p>
                      <p className="text-xs text-slate-500 whitespace-nowrap">S/O or D/O {stu.fatherName}</p>
                    </td>
                    {!fixedClass && (
                      <td className="py-3 px-4 text-slate-700 whitespace-nowrap">{stu.classLevel}</td>
                    )}
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {stu.subjects.join(' · ')}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-600 whitespace-nowrap">
                      {stu.batchName || stu.classDays || stu.classTime ? (
                        <div>
                          {stu.batchName && <p className="font-semibold text-slate-800">{stu.batchName}</p>}
                          <p className="text-[11px] text-slate-500 flex items-center gap-1">
                            <Clock size={11} className="text-slate-400" />
                            {[stu.classDays, stu.classTime].filter(Boolean).join(' · ') || '—'}
                          </p>
                        </div>
                      ) : (
                        <span className="text-slate-400">Not assigned</span>
                      )}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                      {stu.phone}
                    </td>
                    <td className="py-3 px-4 font-mono text-xs text-slate-700 whitespace-nowrap">
                      {stu.username}
                    </td>
                    <td className="py-3 px-4 font-mono text-sm font-medium text-slate-900 text-right tabular-nums whitespace-nowrap">
                      {stu.monthlyFee > 0 ? (
                        <div>
                          <p>{formatINR(stu.monthlyFee)}</p>
                          {stu.subjectFees && Object.keys(stu.subjectFees).length > 0 && (
                            <p className="font-sans text-[10px] font-normal text-slate-500">
                              {formatSubjectFeesBreakdown(stu.subjectFees, stu.subjects, { separator: ' · ' })}
                            </p>
                          )}
                        </div>
                      ) : (
                        <span className="font-sans text-xs font-semibold text-amber-700">Not Set</span>
                      )}
                    </td>
                    <td className="py-3 px-4 text-xs text-slate-500 whitespace-nowrap tabular-nums">
                      {formatDateShort(stu.joiningDate)}
                    </td>
                    <td
                      className="py-3 px-4 text-right whitespace-nowrap"
                      onClick={(e) => e.stopPropagation()}
                    >
                      <div className="inline-flex items-center gap-1">
                        <button
                          type="button"
                          onClick={() => setDetailStudentId(stu.id)}
                          title="View Full Student Details"
                          aria-label="View Full Details"
                          className="p-1.5 rounded-md text-[#1746A2] hover:text-white hover:bg-[#1746A2] transition-colors"
                        >
                          <Eye size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setReportTarget(stu)}
                          title="Smart Progress Report Card (PDF)"
                          aria-label="Progress Report Card"
                          className="p-1.5 rounded-md text-[#7545D6] hover:text-white hover:bg-[#7545D6] transition-colors"
                        >
                          <FileText size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setResetTarget(stu);
                            setCustomResetPwd('');
                          }}
                          title="Reset Login Password"
                          aria-label="Reset Password"
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 transition-colors"
                        >
                          <KeyRound size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => openEditModal(stu)}
                          title="Edit Student"
                          aria-label="Edit Student"
                          className="p-1.5 rounded-md text-slate-500 hover:text-[#1D4ED8] hover:bg-blue-50 transition-colors"
                        >
                          <Pencil size={15} />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(stu)}
                          title="Delete Student"
                          aria-label="Delete Student"
                          className="p-1.5 rounded-md text-slate-500 hover:text-red-600 hover:bg-red-50 transition-colors"
                        >
                          <Trash2 size={15} />
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Add / Edit Student Modal */}
      <Modal
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={editingStudent ? 'Edit Student Details' : 'Register New Student'}
        subtitle={
          editingStudent
            ? `Updating ${editingStudent.studentCode}`
            : 'Leave Student ID, Username, or Password blank to auto-generate credentials.'
        }
        maxWidth="max-w-2xl"
      >
        <form onSubmit={handleSave} className="space-y-4">
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Full Name *</label>
              <input
                type="text"
                required
                value={form.fullName}
                onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                placeholder="e.g. Rohan Das"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Father's Name *</label>
              <input
                type="text"
                required
                value={form.fatherName}
                onChange={(e) => setForm({ ...form, fatherName: e.target.value })}
                placeholder="e.g. Dipak Das"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Phone Number *</label>
              <input
                type="tel"
                required
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
                placeholder="e.g. 9876543210"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Class *</label>
              <select
                value={form.classLevel}
                onChange={(e) => setForm({ ...form, classLevel: e.target.value as ClassLevel })}
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              >
                {classes.map((cls) => (
                  <option key={cls} value={cls}>{cls}</option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Joining Date *</label>
              <DatePickerInput
                required
                value={form.joiningDate}
                onChange={(val) => setForm({ ...form, joiningDate: val })}
                ariaLabel="Joining Date (DD/MM/YY)"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 bg-white text-sm font-mono text-slate-900"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Total Fee / 12 Present Days (₹)</label>
              <div className="h-10 px-3 rounded-lg border border-blue-200 bg-blue-50/60 flex items-center justify-between">
                <span className="text-xs text-blue-900">
                  {form.subjects.length} subject{form.subjects.length === 1 ? '' : 's'}
                </span>
                <span className="font-mono text-sm font-bold text-[#1E3A8A] tabular-nums">
                  {formatINR(
                    form.subjects.some((s) => (form.subjectFees[s] ?? '').trim() !== '')
                      ? calcTotalFromSubjectFees(form.subjects, form.subjectFees)
                      : Number(form.monthlyFee || 0),
                  )}
                </span>
              </div>
              <p className="text-[11px] text-slate-500 mt-1">Auto-summed from each subject fee below.</p>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-2">Assigned Subjects *</label>
            <div className="flex flex-wrap gap-2">
              {catalogSubjects.map((sub) => {
                const selected = form.subjects.includes(sub);
                return (
                  <button
                    key={sub}
                    type="button"
                    onClick={() => toggleSubject(sub)}
                    className={`px-3.5 py-2 text-xs font-medium rounded-lg border transition-colors ${
                      selected
                        ? 'bg-[#EFF6FF] border-[#1D4ED8] text-[#1D4ED8]'
                        : 'bg-white border-slate-300 text-slate-600 hover:bg-slate-50'
                    }`}
                  >
                    {sub}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Per-Subject Fee Structure */}
          <div className="p-4 rounded-xl bg-blue-50/50 border border-blue-200/80 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <p className="text-xs font-bold text-[#1E3A8A]">Per-Subject Fees (per 12 Present Days)</p>
                <p className="text-[11px] text-slate-600">
                  Enter the fee for each selected subject (e.g., 2 subjects → enter fee for both subjects).
                </p>
              </div>
              <span className="font-mono text-xs font-bold text-[#1E3A8A] whitespace-nowrap">
                Total: {formatINR(
                  form.subjects.some((s) => (form.subjectFees[s] ?? '').trim() !== '')
                    ? calcTotalFromSubjectFees(form.subjects, form.subjectFees)
                    : Number(form.monthlyFee || 0),
                )}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              {form.subjects.map((sub) => (
                <div key={sub} className="flex items-center gap-2 bg-white border border-blue-200 rounded-lg px-3 py-2">
                  <span className="text-xs font-semibold text-slate-800 flex-1 truncate">{sub}</span>
                  <span className="text-xs text-slate-400">₹</span>
                  <input
                    type="number"
                    min="0"
                    max="100000"
                    placeholder="e.g. 500"
                    value={form.subjectFees[sub] ?? ''}
                    onChange={(e) => updateSubjectFee(sub, e.target.value)}
                    className="w-24 h-8 px-2 rounded border border-slate-300 text-xs font-mono text-right focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                  />
                </div>
              ))}
            </div>
          </div>

          {/* Batch & Class Schedule (Teacher Controlled) */}
          <div className="pt-3 border-t border-slate-200 space-y-3">
            <p className="text-xs font-bold text-slate-800">Batch &amp; Class Schedule (Teacher Choice)</p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Batch Name</label>
                <input
                  type="text"
                  value={form.batchName}
                  onChange={(e) => setForm({ ...form, batchName: e.target.value })}
                  placeholder="e.g. Morning Batch A"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class Days</label>
                <input
                  type="text"
                  value={form.classDays}
                  onChange={(e) => setForm({ ...form, classDays: e.target.value })}
                  placeholder="e.g. Mon, Wed, Fri"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Class Timing</label>
                <input
                  type="text"
                  value={form.classTime}
                  onChange={(e) => setForm({ ...form, classTime: e.target.value })}
                  placeholder="e.g. 4:00 PM - 5:30 PM"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25"
                />
              </div>
            </div>
          </div>

          {/* Compulsory 1st Cycle Fee Payment at Registration */}
          {!editingStudent && (
            <div className="p-4 rounded-xl bg-emerald-50/70 border border-emerald-200 space-y-3">
              <div>
                <p className="text-xs font-bold text-emerald-900">1st Cycle Fee Payment (Compulsory at Registration)</p>
                <p className="text-[11px] text-emerald-800 mt-0.5">
                  Cycle #1 payment is collected during admission and generates an instant PDF receipt. Next cycles can be paid in advance or after 12 Present days.
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-emerald-900 mb-1">Amount Paid (₹) *</label>
                  <input
                    type="number"
                    min="0"
                    max="200000"
                    required={Number(form.monthlyFee || 0) > 0}
                    value={form.initialPaymentAmount}
                    onChange={(e) => setForm({ ...form, initialPaymentAmount: e.target.value })}
                    placeholder="Enter 1st cycle paid"
                    className="w-full h-10 px-3 rounded-lg border border-emerald-300 bg-white text-sm font-mono focus:outline-none focus:ring-2 focus:ring-emerald-500/30"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-900 mb-1">Payment Method *</label>
                  <select
                    value={form.initialPaymentMethod}
                    onChange={(e) => setForm({ ...form, initialPaymentMethod: e.target.value as PaymentMethod })}
                    className="w-full h-10 px-3 rounded-lg border border-emerald-300 bg-white text-sm"
                  >
                    <option value="Cash">Cash</option>
                    <option value="UPI">UPI</option>
                    <option value="Bank Transfer">Bank Transfer</option>
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-medium text-emerald-900 mb-1">Payment Date *</label>
                  <DatePickerInput
                    required
                    value={form.initialPaymentDate}
                    onChange={(val) => setForm({ ...form, initialPaymentDate: val })}
                    ariaLabel="Payment Date (DD/MM/YY)"
                    className="w-full h-10 px-3 rounded-lg border border-emerald-300 bg-white text-sm font-mono text-slate-900"
                  />
                </div>
              </div>
            </div>
          )}

          <div className="pt-3 border-t border-slate-200 grid grid-cols-1 sm:grid-cols-2 gap-4">
            {!editingStudent && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Student ID (optional)</label>
                <input
                  type="text"
                  value={form.studentCode}
                  onChange={(e) => setForm({ ...form, studentCode: e.target.value })}
                  placeholder="Auto (e.g. DTC-9-001)"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>
            )}

            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">
                Login Username {editingStudent ? '*' : '(optional)'}
              </label>
              <input
                type="text"
                required={Boolean(editingStudent)}
                value={form.username}
                onChange={(e) => setForm({ ...form, username: e.target.value })}
                placeholder="Auto-generated if blank"
                className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
              />
            </div>

            {!editingStudent && (
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Login Password (optional)</label>
                <input
                  type="text"
                  minLength={6}
                  value={form.password}
                  onChange={(e) => setForm({ ...form, password: e.target.value })}
                  placeholder="Auto-generated if blank"
                  className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
                />
              </div>
            )}

            {editingStudent && (
              <div className="flex items-center gap-2.5 pt-5">
                <input
                  id="stu-active-toggle"
                  type="checkbox"
                  checked={form.active}
                  onChange={(e) => setForm({ ...form, active: e.target.checked })}
                  className="w-4 h-4 accent-[#1D4ED8]"
                />
                <label htmlFor="stu-active-toggle" className="text-sm text-slate-700">
                  Account Active (student can sign in)
                </label>
              </div>
            )}
          </div>

          <div className="pt-4 flex items-center justify-end gap-3 border-t border-slate-100">
            <button
              type="button"
              onClick={() => setFormOpen(false)}
              className="px-4 py-2 text-sm font-medium text-slate-700 bg-white border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="px-5 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {saving ? 'Saving...' : editingStudent ? 'Save Changes' : 'Register Student'}
            </button>
          </div>
        </form>
      </Modal>

      {/* One-time Credentials Display & WhatsApp/SMS Share Modal */}
      <Modal
        open={Boolean(credentialsModal)}
        onClose={() => setCredentialsModal(null)}
        title="Student Registered — Share Login Details"
        subtitle="Send username & password directly to the student's WhatsApp or SMS number. The password is shown only once."
        maxWidth="max-w-md"
      >
        {credentialsModal && (
          <div className="space-y-4">
            <div className="rounded-xl border border-blue-200 bg-blue-50/60 p-4 space-y-2 text-sm">
              <div className="flex justify-between">
                <span className="text-slate-600">Student Name</span>
                <span className="font-semibold text-slate-900">{credentialsModal.fullName}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Student ID</span>
                <span className="font-mono font-semibold text-[#1E3A8A]">{credentialsModal.studentCode}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Phone</span>
                <span className="font-mono text-slate-800">{credentialsModal.phone}</span>
              </div>
              {(credentialsModal.batchName || credentialsModal.classTime) && (
                <div className="flex justify-between">
                  <span className="text-slate-600">Schedule</span>
                  <span className="text-xs font-medium text-slate-800 text-right">
                    {[credentialsModal.batchName, credentialsModal.classDays, credentialsModal.classTime].filter(Boolean).join(' · ')}
                  </span>
                </div>
              )}
              <div className="flex justify-between pt-2 border-t border-blue-200/70">
                <span className="text-slate-600">Username</span>
                <span className="font-mono font-semibold text-slate-900">{credentialsModal.username}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-600">Password</span>
                <span className="font-mono font-semibold text-slate-900">{credentialsModal.password}</span>
              </div>
              {credentialsModal.receipt && (
                <div className="flex justify-between pt-2 border-t border-emerald-200/70 text-xs">
                  <span className="text-emerald-700 font-medium">1st Cycle Paid</span>
                  <span className="font-mono font-bold text-emerald-700">
                    {formatINR(credentialsModal.receipt.amountPaid)} ({credentialsModal.receipt.receiptNo})
                  </span>
                </div>
              )}
            </div>

            {/* Message Language Selector & Live Preview */}
            <div className="space-y-2">
              <LanguageToggle
                value={msgLang}
                onChange={setMsgLang}
                label={t('common.messageLanguage')}
              />
              <div className="p-2.5 rounded-lg bg-slate-50 border border-slate-200 text-[11px] text-slate-700 whitespace-pre-wrap max-h-32 overflow-y-auto leading-relaxed">
                {credentialsText}
              </div>
            </div>

            {/* WhatsApp & SMS One-Click Share */}
            <div className="grid grid-cols-2 gap-2.5">
              <a
                href={buildWhatsAppUrl(credentialsModal.phone, credentialsText)}
                target="_blank"
                rel="noopener noreferrer"
                className="px-3 py-2.5 text-xs font-semibold text-white bg-emerald-600 hover:bg-emerald-700 rounded-xl inline-flex items-center justify-center gap-1.5 transition"
              >
                <MessageCircle size={15} />
                {t('common.sendWhatsApp')}
              </a>
              <a
                href={buildSmsUrl(credentialsModal.phone, credentialsText)}
                className="px-3 py-2.5 text-xs font-semibold text-white bg-indigo-600 hover:bg-indigo-700 rounded-xl inline-flex items-center justify-center gap-1.5 transition"
              >
                <MessageSquare size={15} />
                {t('common.sendSms')}
              </a>
            </div>

            <div className="flex items-center justify-between gap-2 pt-1">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={copyCreds}
                  className="px-3 py-2 text-xs font-medium text-[#1D4ED8] bg-blue-50 hover:bg-blue-100 rounded-lg inline-flex items-center gap-1.5"
                >
                  {copied ? <Check size={14} /> : <Copy size={14} />}
                  {copied ? t('common.copied') : t('common.copy')}
                </button>
                {credentialsModal.receipt && (
                  <button
                    type="button"
                    onClick={() => downloadFeeReceiptPDF(credentialsModal.receipt!)}
                    className="px-3 py-2 text-xs font-medium text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg inline-flex items-center gap-1.5"
                  >
                    <Download size={14} />
                    Receipt PDF
                  </button>
                )}
              </div>
              <button
                type="button"
                onClick={() => setCredentialsModal(null)}
                className="px-4 py-2 text-xs font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg"
              >
                Done
              </button>
            </div>
          </div>
        )}
      </Modal>

      {/* Reset Password Modal */}
      <Modal
        open={Boolean(resetTarget)}
        onClose={() => setResetTarget(null)}
        title="Reset Student Password"
        subtitle={resetTarget ? `${resetTarget.fullName} (${resetTarget.username})` : ''}
        maxWidth="max-w-md"
      >
        <form onSubmit={handleResetPassword} className="space-y-4">
          <p className="text-sm text-slate-600">
            Enter a new password (min 6 characters) or leave blank to generate a strong random password automatically. Existing student sessions will be signed out.
          </p>
          <input
            type="text"
            minLength={6}
            value={customResetPwd}
            onChange={(e) => setCustomResetPwd(e.target.value)}
            placeholder="Leave blank to auto-generate"
            className="w-full h-10 px-3 rounded-lg border border-slate-300 text-sm font-mono focus:outline-none focus:ring-2 focus:ring-[#2563EB]/25 focus:border-[#2563EB]"
          />
          <div className="flex justify-end gap-3">
            <button
              type="button"
              onClick={() => setResetTarget(null)}
              className="px-4 py-2 text-sm font-medium text-slate-700 border border-slate-300 rounded-lg hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={resetting}
              className="px-4 py-2 text-sm font-medium text-white bg-[#1D4ED8] hover:bg-[#1E40AF] rounded-lg disabled:opacity-60"
            >
              {resetting ? 'Resetting...' : 'Reset Password'}
            </button>
          </div>
        </form>
      </Modal>

      {/* Delete Confirm */}
      <ConfirmDialog
        open={Boolean(deleteTarget)}
        title="Delete Student Account?"
        message={
          deleteTarget
            ? `Are you sure you want to permanently delete ${deleteTarget.fullName} (${deleteTarget.studentCode})? Their attendance and fee payment history will also be removed.`
            : ''
        }
        confirmLabel="Delete Student"
        danger
        loading={deleting}
        onConfirm={handleDelete}
        onCancel={() => setDeleteTarget(null)}
      />

      {/* Smart Progress Report Card PDF Modal */}
      <ProgressReportModal
        open={Boolean(reportTarget)}
        onClose={() => setReportTarget(null)}
        studentId={reportTarget?.id ?? null}
        studentName={reportTarget?.fullName}
        notify={notify}
      />

      {/* Student Full 360 Details Modal */}
      <StudentFullDetailsModal
        open={Boolean(detailStudentId)}
        onClose={() => setDetailStudentId(null)}
        studentId={detailStudentId}
        notify={notify}
        onEditStudent={(stu) => {
          setDetailStudentId(null);
          openEditModal(stu);
        }}
        onOpenReportCard={(stu) => {
          setDetailStudentId(null);
          setReportTarget(stu);
        }}
      />
    </div>
  );
}
