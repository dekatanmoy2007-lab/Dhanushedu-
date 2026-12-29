import { useEffect, useState } from 'react';
import { ExternalLink, MapPin, Phone, User } from 'lucide-react';
import { formatDateShort, formatINR, formatSubjectFeesBreakdown } from '../../lib/format.ts';
import { CENTER_INFO, type MediaLinkRecord, type StudentProfile } from '../../shared/types.ts';
import { PlatformIcon, isSafeHttpUrl } from '../teacher/MediaLinksView.tsx';

export function StudentProfileView({ student }: { student: StudentProfile }) {
  const [mediaLinks, setMediaLinks] = useState<MediaLinkRecord[]>([]);

  useEffect(() => {
    fetch('/api/media-links')
      .then((r) => (r.ok ? r.json() : { links: [] }))
      .then((d: { links?: MediaLinkRecord[] }) => {
        setMediaLinks((d.links ?? []).filter((m) => isSafeHttpUrl(m.url)));
      })
      .catch(() => {});
  }, []);

  const fields = [
    { label: 'Full Name', value: student.fullName },
    { label: 'Student ID', value: student.studentCode, mono: true },
    { label: "Father's Name", value: student.fatherName },
    { label: 'Class', value: student.classLevel },
    { label: 'Enrolled Subjects', value: student.subjects.join(' · ') },
    { label: 'Batch', value: student.batchName || 'Assigned by teacher' },
    { label: 'Class Days', value: student.classDays || 'As per batch schedule' },
    { label: 'Class Timing', value: student.classTime || 'As per batch schedule' },
    { label: 'Phone Number', value: student.phone, mono: true },
    { label: 'Joining Date', value: formatDateShort(student.joiningDate) },
    {
      label: 'Fee per 12 Present Days',
      value:
        student.monthlyFee > 0
          ? student.subjectFees && Object.keys(student.subjectFees).length > 0
            ? `${formatINR(student.monthlyFee)} (${formatSubjectFeesBreakdown(student.subjectFees, student.subjects, { separator: ' + ' })})`
            : formatINR(student.monthlyFee)
          : 'Not Set',
      mono: student.monthlyFee > 0,
    },
    { label: 'Login Username', value: student.username, mono: true },
  ];

  return (
    <div className="max-w-3xl space-y-6">
      <div className="bg-white border border-slate-200 rounded-xl p-6">
        <div className="flex items-center gap-4 pb-5 border-b border-slate-200">
          <div className="w-14 h-14 rounded-full bg-[#1E3A8A] text-white flex items-center justify-center shrink-0">
            <User size={24} />
          </div>
          <div>
            <h2 className="font-display text-xl font-bold text-slate-900">{student.fullName}</h2>
            <p className="text-sm text-slate-500">
              {student.classLevel} · <span className="font-mono">{student.studentCode}</span>
            </p>
          </div>
        </div>

        <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-8 gap-y-5 pt-5">
          {fields.map((f) => (
            <div key={f.label}>
              <dt className="text-xs text-slate-500">{f.label}</dt>
              <dd className={`text-sm font-medium text-slate-900 mt-0.5 ${f.mono ? 'font-mono tabular-nums' : ''}`}>
                {f.value}
              </dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2 text-sm text-slate-600">
        <h3 className="font-display text-base font-semibold text-slate-900">{CENTER_INFO.name}</h3>
        <p className="flex items-center gap-2">
          <MapPin size={15} className="text-[#1D4ED8]" />
          {CENTER_INFO.location}
        </p>
        <p className="flex items-center gap-2 font-mono tabular-nums">
          <Phone size={15} className="text-[#1D4ED8]" />
          {CENTER_INFO.phones.join(' · ')}
        </p>
        <p className="text-xs text-slate-500 pt-2">
          To update your contact number, subjects, or password, please contact the tuition teacher directly.
        </p>

        {mediaLinks.length > 0 && (
          <div className="pt-4 mt-4 border-t border-slate-100">
            <p className="text-xs font-medium text-slate-500 mb-2.5">Official Teacher Links</p>
            <div className="flex flex-wrap gap-2">
              {mediaLinks.map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-2 px-3 py-1.5 rounded-lg border border-slate-200 bg-slate-50 hover:bg-blue-50 hover:border-blue-300 text-xs font-medium text-slate-800 transition-colors"
                >
                  <PlatformIcon platform={link.platform} size={14} />
                  <span>{link.title}</span>
                  <ExternalLink size={12} className="text-slate-400" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

