import React, { useState } from 'react';
import { BookOpen, GraduationCap, Plus, Trash2, CheckCircle2, AlertCircle, Lock } from 'lucide-react';
import { apiJson } from '../../lib/api.ts';
import { CENTER_INFO } from '../../shared/types.ts';
import { emitCatalogUpdated, useCatalog } from '../../hooks/useCatalog.ts';

export const CatalogManagerView: React.FC = () => {
  const { classes, subjects, loading, reload } = useCatalog();
  const [newClassName, setNewClassName] = useState('');
  const [newSubjectName, setNewSubjectName] = useState('');
  const [savingClass, setSavingClass] = useState(false);
  const [savingSubject, setSavingSubject] = useState(false);
  const [message, setMessage] = useState<{ type: 'ok' | 'err'; text: string } | null>(null);

  const isDefaultClass = (name: string) =>
    CENTER_INFO.classes.some((c) => c.toLowerCase() === name.toLowerCase());
  const isDefaultSubject = (name: string) =>
    CENTER_INFO.subjects.some((s) => s.toLowerCase() === name.toLowerCase());

  const handleAddClass = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newClassName.trim();
    if (!trimmed) return;
    setSavingClass(true);
    setMessage(null);
    try {
      await apiJson('/api/teacher/catalog/classes', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setNewClassName('');
      await reload();
      emitCatalogUpdated();
      setMessage({ type: 'ok', text: `Class "${trimmed}" added. It is now available across Students, Attendance, Notes, Exams, and PYQ Papers.` });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add class.' });
    } finally {
      setSavingClass(false);
    }
  };

  const handleDeleteClass = async (name: string) => {
    setMessage(null);
    try {
      await apiJson(`/api/teacher/catalog/classes/${encodeURIComponent(name)}`, {
        method: 'DELETE',
      });
      await reload();
      emitCatalogUpdated();
      setMessage({ type: 'ok', text: `Class "${name}" removed.` });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete class.' });
    }
  };

  const handleAddSubject = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSubjectName.trim();
    if (!trimmed) return;
    setSavingSubject(true);
    setMessage(null);
    try {
      await apiJson('/api/teacher/catalog/subjects', {
        method: 'POST',
        body: JSON.stringify({ name: trimmed }),
      });
      setNewSubjectName('');
      await reload();
      emitCatalogUpdated();
      setMessage({ type: 'ok', text: `Subject "${trimmed}" added. Teachers can now enroll students, mark attendance, and upload notes/exams for it.` });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Failed to add subject.' });
    } finally {
      setSavingSubject(false);
    }
  };

  const handleDeleteSubject = async (name: string) => {
    setMessage(null);
    try {
      await apiJson(`/api/teacher/catalog/subjects/${encodeURIComponent(name)}`, {
        method: 'DELETE',
      });
      await reload();
      emitCatalogUpdated();
      setMessage({ type: 'ok', text: `Subject "${name}" removed.` });
    } catch (err) {
      setMessage({ type: 'err', text: err instanceof Error ? err.message : 'Could not delete subject.' });
    }
  };

  return (
    <div className="space-y-6">
      <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
        <h2 className="text-xl font-bold text-slate-900">Classes & Subjects Manager</h2>
        <p className="text-sm text-slate-500 mt-1">
          Add any class (e.g., Class 8, Class 11, Class 12) or subject (e.g., Physics, Chemistry, Social Science, Assamese). Changes update automatically everywhere in the app.
        </p>

        {message && (
          <div
            className={`mt-4 flex items-start gap-2.5 px-4 py-3 rounded-xl text-sm border ${
              message.type === 'ok'
                ? 'bg-emerald-50 border-emerald-200 text-emerald-800'
                : 'bg-red-50 border-red-200 text-red-800'
            }`}
          >
            {message.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            ) : (
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            )}
            <span>{message.text}</span>
          </div>
        )}
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Classes Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-9 h-9 rounded-xl bg-blue-50 text-blue-700 flex items-center justify-center">
              <GraduationCap className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Classes ({classes.length})</h3>
              <p className="text-xs text-slate-500">Default classes are protected from deletion</p>
            </div>
          </div>

          <form onSubmit={handleAddClass} className="flex gap-2 mb-5">
            <input
              type="text"
              value={newClassName}
              onChange={(e) => setNewClassName(e.target.value)}
              placeholder="e.g., Class 8, Class 11 Science"
              maxLength={50}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={savingClass || !newClassName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Class
            </button>
          </form>

          {loading ? (
            <div className="text-sm text-slate-400 py-4">Loading classes...</div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {classes.map((cls) => {
                const locked = isDefaultClass(cls);
                return (
                  <div key={cls} className="flex items-center justify-between px-4 py-3 bg-white hover:bg-slate-50">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-sm text-slate-800">{cls}</span>
                      {locked && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                          <Lock className="w-3 h-3" /> Default
                        </span>
                      )}
                    </div>
                    {!locked && (
                      <button
                        type="button"
                        onClick={() => handleDeleteClass(cls)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 px-2.5 py-1 rounded-lg hover:bg-red-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>

        {/* Subjects Card */}
        <div className="bg-white rounded-2xl border border-slate-200 p-5 sm:p-6 shadow-sm">
          <div className="flex items-center gap-2.5 mb-4">
            <div className="w-9 h-9 rounded-xl bg-indigo-50 text-indigo-700 flex items-center justify-center">
              <BookOpen className="w-5 h-5" />
            </div>
            <div>
              <h3 className="text-base font-bold text-slate-900">Subjects ({subjects.length})</h3>
              <p className="text-xs text-slate-500">Available for admissions, attendance, notes, exams & PYQ</p>
            </div>
          </div>

          <form onSubmit={handleAddSubject} className="flex gap-2 mb-5">
            <input
              type="text"
              value={newSubjectName}
              onChange={(e) => setNewSubjectName(e.target.value)}
              placeholder="e.g., Physics, Hindi, Social Science"
              maxLength={50}
              className="flex-1 px-3.5 py-2.5 rounded-xl border border-slate-300 text-sm focus:outline-none focus:ring-2 focus:ring-blue-500"
            />
            <button
              type="submit"
              disabled={savingSubject || !newSubjectName.trim()}
              className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white text-sm font-semibold transition cursor-pointer"
            >
              <Plus className="w-4 h-4" />
              Add Subject
            </button>
          </form>

          {loading ? (
            <div className="text-sm text-slate-400 py-4">Loading subjects...</div>
          ) : (
            <div className="divide-y divide-slate-100 border border-slate-200 rounded-xl overflow-hidden">
              {subjects.map((subj) => {
                const locked = isDefaultSubject(subj);
                return (
                  <div key={subj} className="flex items-center justify-between px-4 py-3 bg-white hover:bg-slate-50">
                    <div className="flex items-center gap-2.5">
                      <span className="font-semibold text-sm text-slate-800">{subj}</span>
                      {locked && (
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium px-2 py-0.5 rounded-full bg-slate-100 text-slate-500">
                          <Lock className="w-3 h-3" /> Default
                        </span>
                      )}
                    </div>
                    {!locked && (
                      <button
                        type="button"
                        onClick={() => handleDeleteSubject(subj)}
                        className="inline-flex items-center gap-1 text-xs font-medium text-red-600 hover:text-red-700 px-2.5 py-1 rounded-lg hover:bg-red-50 transition cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        Remove
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
