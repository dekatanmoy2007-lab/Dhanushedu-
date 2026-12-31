import React, { useEffect, useState } from 'react';
import {
  Eye,
  EyeOff,
  MapPin,
  Phone,
  BookOpen,
  ShieldCheck,
  ArrowRight,
  GraduationCap,
  ExternalLink,
  KeyRound,
  UserCheck,
  UserRound,
  ArrowLeft,
} from 'lucide-react';
import { CENTER_INFO, type MediaLinkRecord } from '../shared/types.ts';
import { BrandLogo } from './ui/Modal.tsx';
import { PlatformIcon, isSafeHttpUrl } from './teacher/MediaLinksView.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';
import { LanguageToggle } from './ui/LanguageSwitcher.tsx';
import { ThemeToggle } from './ui/ThemeToggle.tsx';
import { useLanguage } from '../lib/i18n.tsx';

interface LoginPageProps {
  onStudentLogin: (username: string, password: string) => Promise<void>;
  onTeacherGoogleLogin: () => Promise<void>;
  onTeacherIdLogin: (teacherId: string, password: string) => Promise<void>;
  authError: string | null;
  clearAuthError: () => void;
  defaultRoleTab?: 'student' | 'teacher';
  onBackToWebsite?: () => void;
}

export function LoginPage({
  onStudentLogin,
  onTeacherGoogleLogin,
  onTeacherIdLogin,
  authError,
  clearAuthError,
  defaultRoleTab = 'student',
  onBackToWebsite,
}: LoginPageProps) {
  const { t } = useLanguage();
  const [roleTab, setRoleTab] = useState<'student' | 'teacher'>(defaultRoleTab);

  useEffect(() => {
    setRoleTab(defaultRoleTab);
  }, [defaultRoleTab]);

  // Student login state
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  // Teacher permanent ID login state
  const [idLoginEnabled, setIdLoginEnabled] = useState(false);
  const [teacherId, setTeacherId] = useState('');
  const [teacherPassword, setTeacherPassword] = useState('');
  const [showTeacherPwd, setShowTeacherPwd] = useState(false);

  const [submitting, setSubmitting] = useState(false);
  const [heroImgFailed, setHeroImgFailed] = useState(false);
  const [mediaLinks, setMediaLinks] = useState<MediaLinkRecord[]>([]);

  useEffect(() => {
    fetch('/api/media-links')
      .then((r) => (r.ok ? r.json() : { links: [] }))
      .then((d: { links?: MediaLinkRecord[] }) => {
        setMediaLinks((d.links ?? []).filter((m) => isSafeHttpUrl(m.url)));
      })
      .catch(() => {});

    fetch('/api/auth/teacher-id-status')
      .then((r) => (r.ok ? r.json() : { idLoginEnabled: false }))
      .then((d: { idLoginEnabled?: boolean }) => {
        setIdLoginEnabled(Boolean(d.idLoginEnabled));
      })
      .catch(() => {});
  }, []);

  const handleStudentSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!username.trim() || !password) return;
    setSubmitting(true);
    try {
      await onStudentLogin(username.trim(), password);
    } finally {
      setSubmitting(false);
    }
  };

  const handleTeacherClick = async () => {
    setSubmitting(true);
    try {
      await onTeacherGoogleLogin();
    } finally {
      setSubmitting(false);
    }
  };

  const handleTeacherIdSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!teacherId.trim() || !teacherPassword) return;
    setSubmitting(true);
    try {
      await onTeacherIdLogin(teacherId.trim(), teacherPassword);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-[#091026] flex flex-col transition-colors duration-200">
      <div className="flex-1 grid grid-cols-1 lg:grid-cols-12 items-stretch min-h-screen">
        {/* Left Branded Gradient Hero Panel */}
        <div className="relative lg:col-span-7 bg-[#101B3D] text-white flex flex-col justify-between overflow-hidden min-h-[340px] lg:min-h-screen">
          {!heroImgFailed ? (
            <img
              src="/src/assets/images/login_campus_hero_1798106974363.jpg"
              alt="Students studying at Dhanush Tuition Center classroom"
              referrerPolicy="no-referrer"
              onError={() => setHeroImgFailed(true)}
              className="absolute inset-0 w-full h-full object-cover opacity-35 mix-blend-luminosity"
            />
          ) : null}

          {/* Rich brand gradient overlay */}
          <div
            aria-hidden="true"
            className="absolute inset-0 bg-gradient-to-br from-[#101B3D]/95 via-[#1746A2]/88 to-[#7545D6]/85"
          />

          {/* Soft ambient glow orbs */}
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -left-24 w-80 h-80 rounded-full bg-[#36BDF8]/25 blur-3xl animate-float-slow"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -bottom-24 right-0 w-96 h-96 rounded-full bg-[#FFC83D]/20 blur-3xl animate-float-slow"
          />

          {/* Top Identity Bar */}
          <div className="relative z-10 p-6 sm:p-10 flex items-center justify-between gap-4">
            <div className="flex items-center gap-3.5 min-w-0 animate-fade-up">
              <div className="p-1 rounded-2xl bg-white shadow-lg shadow-black/20 shrink-0">
                <BrandLogo size={44} />
              </div>
              <div className="min-w-0">
                <p className="font-display font-bold text-base sm:text-lg tracking-tight text-white leading-tight truncate">
                  {CENTER_INFO.name}
                </p>
                <p className="text-xs text-[#36BDF8] mt-0.5 flex items-center gap-1.5 font-medium">
                  <MapPin size={12} />
                  {CENTER_INFO.location}
                </p>
              </div>
            </div>
            <div className="shrink-0 flex items-center gap-2">
              {onBackToWebsite && (
                <button
                  type="button"
                  onClick={onBackToWebsite}
                  className="h-9 px-3 rounded-xl bg-white/15 hover:bg-white/25 border border-white/20 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <ArrowLeft size={14} />
                  Website
                </button>
              )}
              <div className="hidden sm:flex items-center gap-2">
                <LanguageToggle compact />
                <ThemeToggle className="border-white/20 bg-white/10 text-[#FFC83D] hover:bg-white/20" />
                <PWAInstallButton compact />
              </div>
            </div>
          </div>

          {/* Center-bottom Academic Statement */}
          <div className="relative z-10 p-6 sm:p-10 lg:p-12 max-w-2xl animate-fade-up-delay">
            <p className="text-xs font-semibold text-[#FFC83D] tracking-wide mb-2">
              Welcome to Dhanush Tuition Center
            </p>
            <h1
              className="font-display font-extrabold text-3xl sm:text-4xl lg:text-[44px] leading-[1.12] tracking-tight text-white"
              style={{ textWrap: 'balance' }}
            >
              {t('login.heroTitle')}
            </h1>
            <p className="text-blue-100/90 text-sm sm:text-base mt-4 leading-relaxed max-w-xl">
              {t('login.heroDesc')}
            </p>

            {/* Classes Offered Surface */}
            <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
                <p className="text-[#36BDF8] text-xs font-semibold flex items-center gap-1.5">
                  <GraduationCap size={14} />
                  {t('login.classesOffered')}
                </p>
                <p className="font-display font-bold text-white mt-1 text-base">
                  {t('login.classesRange')}
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
                <p className="text-[#FFC83D] text-xs font-semibold flex items-center gap-1.5">
                  <Phone size={14} />
                  {t('login.contactDesk')}
                </p>
                <p className="font-mono text-white font-semibold mt-1 text-sm tabular-nums">
                  {CENTER_INFO.phones[0]} · {CENTER_INFO.phones[1]}
                </p>
              </div>
              <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
                <p className="text-blue-200 text-xs font-medium flex items-center gap-1.5">
                  <BookOpen size={13} className="text-[#36BDF8]" />
                  {t('login.class1to5')}
                </p>
                <p className="font-semibold text-white mt-1">{t('login.class1to5Subjects')}</p>
              </div>
              <div className="rounded-2xl bg-white/10 backdrop-blur-sm border border-white/15 p-4">
                <p className="text-blue-200 text-xs font-medium flex items-center gap-1.5">
                  <BookOpen size={13} className="text-[#FFC83D]" />
                  {t('login.class6to10')}
                </p>
                <p className="font-semibold text-white mt-1 leading-snug">
                  {t('login.class6to10Subjects')}
                </p>
              </div>
            </div>
          </div>
        </div>

        {/* Right Sign-In Column */}
        <div className="lg:col-span-5 flex flex-col justify-center bg-white dark:bg-[#0D1633] px-5 py-8 sm:px-10 lg:px-14 border-l border-slate-200 dark:border-[#243563] transition-colors duration-200">
          <div className="w-full max-w-md mx-auto animate-fade-up">
            {/* Mobile utilities */}
            <div className="mb-5 flex items-center justify-between gap-2 sm:hidden">
              <LanguageToggle compact />
              <div className="flex items-center gap-2">
                <ThemeToggle />
                <PWAInstallButton compact />
              </div>
            </div>

            {/* Heading */}
            <div className="mb-6">
              <p className="text-xs font-semibold text-[#7545D6] dark:text-[#36BDF8] mb-1">
                {t('login.portalAccess')}
              </p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#101B3D] dark:text-white tracking-tight">
                {t('login.heading')}
              </h2>
              <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
                {t('login.subheading')}
              </p>
            </div>

            {/* Distinct Admin vs Student Segmented Cards */}
            <div className="grid grid-cols-2 gap-2.5 mb-6" role="tablist">
              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'student'}
                onClick={() => {
                  setRoleTab('student');
                  clearAuthError();
                }}
                className={`p-3 rounded-2xl border text-left transition-all duration-200 cursor-pointer flex items-center gap-2.5 ${
                  roleTab === 'student'
                    ? 'bg-gradient-to-br from-[#1746A2] to-[#36BDF8] text-white border-transparent shadow-lg shadow-[#1746A2]/25'
                    : 'bg-slate-50 dark:bg-[#16244F] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#243563] hover:border-[#1746A2]/50'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    roleTab === 'student' ? 'bg-white/20 text-white' : 'bg-[#1746A2]/10 text-[#1746A2] dark:text-[#36BDF8]'
                  }`}
                >
                  <UserRound size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight truncate">{t('login.studentPortal')}</p>
                  <p className={`text-[10px] truncate mt-0.5 ${roleTab === 'student' ? 'text-blue-100' : 'text-slate-500 dark:text-slate-400'}`}>
                    Notes &amp; Exams
                  </p>
                </div>
              </button>

              <button
                type="button"
                role="tab"
                aria-selected={roleTab === 'teacher'}
                onClick={() => {
                  setRoleTab('teacher');
                  clearAuthError();
                }}
                className={`p-3 rounded-2xl border text-left transition-all duration-200 cursor-pointer flex items-center gap-2.5 ${
                  roleTab === 'teacher'
                    ? 'bg-gradient-to-br from-[#101B3D] via-[#482BA5] to-[#7545D6] text-white border-transparent shadow-lg shadow-[#7545D6]/25'
                    : 'bg-slate-50 dark:bg-[#16244F] text-slate-700 dark:text-slate-200 border-slate-200 dark:border-[#243563] hover:border-[#7545D6]/50'
                }`}
              >
                <div
                  className={`w-9 h-9 rounded-xl flex items-center justify-center shrink-0 ${
                    roleTab === 'teacher' ? 'bg-white/20 text-[#FFC83D]' : 'bg-[#7545D6]/10 text-[#7545D6] dark:text-[#C4B5FD]'
                  }`}
                >
                  <ShieldCheck size={18} />
                </div>
                <div className="min-w-0">
                  <p className="text-xs font-bold leading-tight truncate">{t('login.teacherAdmin')}</p>
                  <p className={`text-[10px] truncate mt-0.5 ${roleTab === 'teacher' ? 'text-purple-100' : 'text-slate-500 dark:text-slate-400'}`}>
                    Full Control
                  </p>
                </div>
              </button>
            </div>

            {authError && (
              <div className="mb-4 px-4 py-3 rounded-xl border border-red-200 dark:border-red-800 bg-red-50 dark:bg-red-950/50 text-sm text-red-700 dark:text-red-200 leading-snug animate-scale-in">
                {authError}
              </div>
            )}

            {roleTab === 'student' ? (
              <form onSubmit={handleStudentSubmit} className="space-y-4 animate-fade-up" key="student-form">
                <div>
                  <label htmlFor="student-username" className="block text-sm font-semibold text-[#101B3D] dark:text-slate-200 mb-1.5">
                    {t('login.studentUsername')}
                  </label>
                  <input
                    id="student-username"
                    type="text"
                    required
                    autoComplete="username"
                    placeholder="e.g. aarav.924"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full h-12 px-4 rounded-xl border border-slate-300 dark:border-[#293D70] bg-slate-50/50 dark:bg-[#101B3D] text-[#101B3D] dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#36BDF8]/40 focus:border-[#1746A2] transition-all"
                  />
                </div>

                <div>
                  <label htmlFor="student-password" className="block text-sm font-semibold text-[#101B3D] dark:text-slate-200 mb-1.5">
                    {t('login.password')}
                  </label>
                  <div className="relative">
                    <input
                      id="student-password"
                      type={showPassword ? 'text' : 'password'}
                      required
                      autoComplete="current-password"
                      placeholder={t('login.passwordPlaceholder')}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className="w-full h-12 pl-4 pr-12 rounded-xl border border-slate-300 dark:border-[#293D70] bg-slate-50/50 dark:bg-[#101B3D] text-[#101B3D] dark:text-white text-sm focus:outline-none focus:ring-2 focus:ring-[#36BDF8]/40 focus:border-[#1746A2] transition-all"
                    />
                    <button
                      type="button"
                      onClick={() => setShowPassword((v) => !v)}
                      aria-label={showPassword ? 'Hide password' : 'Show password'}
                      className="absolute right-2.5 top-1/2 -translate-y-1/2 w-9 h-9 inline-flex items-center justify-center rounded-lg text-slate-400 hover:text-[#1746A2] dark:hover:text-[#36BDF8]"
                    >
                      {showPassword ? <EyeOff size={17} /> : <Eye size={17} />}
                    </button>
                  </div>
                </div>

                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full h-12 bg-gradient-to-r from-[#1746A2] to-[#36BDF8] hover:from-[#133986] hover:to-[#0EA5E9] text-white font-bold text-sm rounded-xl transition-all duration-200 shadow-lg shadow-[#1746A2]/25 hover:shadow-xl active:scale-[0.99] flex items-center justify-center gap-2 disabled:opacity-60 mt-2 cursor-pointer"
                >
                  {submitting ? t('login.signingIn') : t('login.signInStudent')}
                  {!submitting && <ArrowRight size={16} />}
                </button>

                <div className="rounded-2xl bg-[#EEF4FF] dark:bg-[#16244F] border border-[#1746A2]/15 dark:border-[#293D70] p-4 text-xs text-slate-700 dark:text-slate-300 flex items-start gap-2.5">
                  <UserCheck size={16} className="text-[#1746A2] dark:text-[#36BDF8] shrink-0 mt-0.5" />
                  <p className="leading-relaxed">
                    <strong className="text-[#101B3D] dark:text-white">{t('login.teacherRegisteredOnly')}</strong> {t('login.teacherRegisteredDesc')}{' '}
                    <span className="font-mono font-semibold text-[#1746A2] dark:text-[#FFC83D]">{CENTER_INFO.phones[0]}</span>.
                  </p>
                </div>
              </form>
            ) : (
              <div className="space-y-4 animate-fade-up" key="teacher-form">
                <div className="p-4 rounded-2xl bg-[#F5F1FE] dark:bg-[#1E1A47] border border-[#7545D6]/20 dark:border-[#7545D6]/40 text-xs text-slate-700 dark:text-slate-200 leading-relaxed">
                  <div className="flex items-start gap-2.5">
                    <ShieldCheck size={18} className="text-[#7545D6] dark:text-[#FFC83D] shrink-0 mt-0.5" />
                    <p>
                      <strong className="text-[#101B3D] dark:text-white">{t('login.lockedTeacherTitle')}</strong> {t('login.lockedTeacherDesc')}
                    </p>
                  </div>
                </div>

                <button
                  type="button"
                  onClick={handleTeacherClick}
                  disabled={submitting}
                  className="w-full h-12 bg-white dark:bg-[#16244F] hover:bg-slate-50 dark:hover:bg-[#1E3168] text-[#101B3D] dark:text-white border border-slate-300 dark:border-[#2F437A] font-semibold text-sm rounded-xl transition-all flex items-center justify-center gap-3 shadow-sm hover:shadow-md active:scale-[0.99] disabled:opacity-60 cursor-pointer"
                >
                  <svg className="w-4 h-4" viewBox="0 0 24 24" aria-hidden="true">
                    <path
                      fill="#4285F4"
                      d="M23.745 12.27c0-.7-.06-1.4-.19-2.07H12v4.51h6.6c-.29 1.52-1.14 2.82-2.4 3.68v3.05h3.88c2.27-2.09 3.665-5.17 3.665-9.17z"
                    />
                    <path
                      fill="#34A853"
                      d="M12 24c3.24 0 5.95-1.08 7.93-2.91l-3.88-3.05c-1.08.72-2.45 1.16-4.05 1.16-3.12 0-5.77-2.11-6.72-4.96H1.29v3.14C3.26 21.3 7.31 24 12 24z"
                    />
                    <path
                      fill="#FBBC05"
                      d="M5.28 14.24c-.24-.72-.38-1.49-.38-2.24s.14-1.52.38-2.24V6.62H1.29C.47 8.24 0 10.06 0 12s.47 3.76 1.29 5.38l3.99-3.14z"
                    />
                    <path
                      fill="#EA4335"
                      d="M12 4.75c1.77 0 3.35.61 4.6 1.8l3.42-3.42C17.95 1.19 15.24 0 12 0 7.31 0 3.26 2.7 1.29 6.62l3.99 3.14c.95-2.85 3.6-4.96 6.72-4.96z"
                    />
                  </svg>
                  {submitting ? t('login.connecting') : t('login.continueGoogle')}
                </button>

                {idLoginEnabled ? (
                  <form onSubmit={handleTeacherIdSubmit} className="pt-4 border-t border-slate-200 dark:border-[#243563] space-y-3">
                    <p className="text-xs font-semibold text-[#101B3D] dark:text-slate-200 flex items-center gap-1.5">
                      <KeyRound size={14} className="text-[#7545D6] dark:text-[#FFC83D]" />
                      {t('login.orPermTeacherId')}
                    </p>
                    <div>
                      <label htmlFor="teacher-perm-id" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {t('login.permTeacherId')}
                      </label>
                      <input
                        id="teacher-perm-id"
                        type="text"
                        required
                        autoComplete="username"
                        placeholder={t('login.enterPermTeacherId')}
                        value={teacherId}
                        onChange={(e) => setTeacherId(e.target.value)}
                        className="w-full h-11 px-3.5 rounded-xl border border-slate-300 dark:border-[#293D70] bg-slate-50/50 dark:bg-[#101B3D] font-mono text-sm focus:outline-none focus:ring-2 focus:ring-[#7545D6]/35 focus:border-[#7545D6]"
                      />
                    </div>
                    <div>
                      <label htmlFor="teacher-perm-pwd" className="block text-xs font-medium text-slate-600 dark:text-slate-300 mb-1">
                        {t('login.password')}
                      </label>
                      <div className="relative">
                        <input
                          id="teacher-perm-pwd"
                          type={showTeacherPwd ? 'text' : 'password'}
                          required
                          autoComplete="current-password"
                          placeholder={t('login.enterTeacherPwd')}
                          value={teacherPassword}
                          onChange={(e) => setTeacherPassword(e.target.value)}
                          className="w-full h-11 pl-3.5 pr-10 rounded-xl border border-slate-300 dark:border-[#293D70] bg-slate-50/50 dark:bg-[#101B3D] text-sm focus:outline-none focus:ring-2 focus:ring-[#7545D6]/35 focus:border-[#7545D6]"
                        />
                        <button
                          type="button"
                          onClick={() => setShowTeacherPwd((v) => !v)}
                          aria-label={showTeacherPwd ? 'Hide password' : 'Show password'}
                          className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1.5 text-slate-400 hover:text-[#7545D6]"
                        >
                          {showTeacherPwd ? <EyeOff size={15} /> : <Eye size={15} />}
                        </button>
                      </div>
                    </div>
                    <button
                      type="submit"
                      disabled={submitting}
                      className="w-full h-11 bg-gradient-to-r from-[#101B3D] via-[#482BA5] to-[#7545D6] hover:opacity-95 text-white font-bold text-sm rounded-xl transition-all shadow-lg shadow-[#7545D6]/25 disabled:opacity-60 cursor-pointer"
                    >
                      {submitting ? t('login.verifying') : t('login.signInTeacherId')}
                    </button>
                  </form>
                ) : (
                  <p className="text-xs text-slate-500 dark:text-slate-400 leading-relaxed pt-3 border-t border-slate-200 dark:border-[#243563]">
                    Sign in once with the authorized faculty Google account, then open <strong>Security &amp; App</strong> inside the dashboard to set a password for your Permanent Teacher ID login.
                  </p>
                )}
              </div>
            )}

            {mediaLinks.length > 0 && (
              <div className="mt-6 pt-5 border-t border-slate-200 dark:border-[#243563]">
                <p className="text-xs font-semibold text-slate-500 dark:text-slate-400 mb-2.5">
                  {t('login.officialLinks')}
                </p>
                <div className="flex flex-wrap gap-2">
                  {mediaLinks.map((link) => (
                    <a
                      key={link.id}
                      href={link.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-slate-200 dark:border-[#243563] bg-slate-50 dark:bg-[#16244F] hover:bg-[#EEF4FF] dark:hover:bg-[#1E3168] hover:border-[#1746A2]/40 text-xs font-medium text-slate-700 dark:text-slate-200 transition-colors"
                    >
                      <PlatformIcon platform={link.platform} size={14} />
                      <span>{link.title}</span>
                      <ExternalLink size={11} className="text-slate-400" />
                    </a>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
