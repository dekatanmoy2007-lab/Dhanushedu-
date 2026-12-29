import { useState } from 'react';
import { Users, CalendarCheck, IndianRupee, BookOpen, FileBarChart, ClipboardList } from 'lucide-react';
import { useCatalog } from '../../hooks/useCatalog.ts';
import type { ClassLevel } from '../../shared/types.ts';
import { StudentsView } from './StudentsView.tsx';
import { AttendanceView } from './AttendanceView.tsx';
import { FeesView } from './FeesView.tsx';
import { NotesView } from './NotesView.tsx';
import { ExamsView } from './ExamsView.tsx';
import { ReportsView } from './ReportsView.tsx';

interface ClassDashboardViewProps {
  classLevel: ClassLevel;
  notify: (type: 'success' | 'error', msg: string) => void;
}

type SubTab = 'students' | 'attendance' | 'fees' | 'notes' | 'exams' | 'reports';

export function ClassDashboardView({ classLevel, notify }: ClassDashboardViewProps) {
  const { subjects } = useCatalog();
  const [tab, setTab] = useState<SubTab>('students');

  const tabs: Array<{ id: SubTab; label: string; icon: React.ReactNode }> = [
    { id: 'students', label: 'Students', icon: <Users size={15} /> },
    { id: 'attendance', label: 'Attendance', icon: <CalendarCheck size={15} /> },
    { id: 'fees', label: 'Fees', icon: <IndianRupee size={15} /> },
    { id: 'notes', label: 'Study Notes', icon: <BookOpen size={15} /> },
    { id: 'exams', label: 'Exams & Quizzes', icon: <ClipboardList size={15} /> },
    { id: 'reports', label: 'Reports', icon: <FileBarChart size={15} /> },
  ];

  return (
    <div className="space-y-5">
      <div className="bg-white border border-slate-200 rounded-xl px-5 py-4 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <h2 className="font-display text-lg font-bold text-slate-900">{classLevel} Section</h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Dedicated workspace for {classLevel} · {subjects.join(' · ')}
          </p>
        </div>

        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-lg overflow-x-auto">
          {tabs.map((t) => (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap shrink-0 ${
                tab === t.id
                  ? 'bg-white text-[#1E3A8A] shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {t.icon}
              {t.label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'students' && <StudentsView fixedClass={classLevel} notify={notify} />}
      {tab === 'attendance' && <AttendanceView fixedClass={classLevel} notify={notify} />}
      {tab === 'fees' && <FeesView fixedClass={classLevel} notify={notify} />}
      {tab === 'notes' && <NotesView fixedClass={classLevel} notify={notify} />}
      {tab === 'exams' && <ExamsView fixedClass={classLevel} notify={notify} />}
      {tab === 'reports' && <ReportsView fixedClass={classLevel} notify={notify} />}
    </div>
  );
}
