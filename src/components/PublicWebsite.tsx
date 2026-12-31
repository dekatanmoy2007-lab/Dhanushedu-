import { useEffect, useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  CalendarCheck,
  CheckCircle2,
  ClipboardList,
  FileBarChart,
  GraduationCap,
  MapPin,
  MessageCircle,
  Phone,
  ShieldCheck,
  Sparkles,
  Trophy,
  Wallet,
  ExternalLink,
  HelpCircle,
} from 'lucide-react';
import { CENTER_INFO, type MediaLinkRecord } from '../shared/types.ts';
import { BrandLogo } from './ui/Modal.tsx';
import { ThemeToggle } from './ui/ThemeToggle.tsx';
import { PlatformIcon, isSafeHttpUrl } from './teacher/MediaLinksView.tsx';
import { PWAInstallButton } from './PWAInstallButton.tsx';

interface PublicWebsiteProps {
  onOpenLogin: (defaultRole?: 'student' | 'teacher') => void;
}

const FEATURES = [
  {
    icon: CalendarCheck,
    title: 'Smart Subject-Wise Attendance',
    desc: 'Separate Class 9 & Class 10 tracking with real-time presence records, admission-based calculations, and monthly/yearly PDF reports.',
    accent: 'from-[#1746A2] to-[#36BDF8]',
  },
  {
    icon: BookOpen,
    title: 'Study Notes & PYQ Papers',
    desc: 'Downloadable chapter-wise PDF notes, revision sheets, and previous year question papers (PYQ) organized by class and subject.',
    accent: 'from-[#7545D6] to-[#36BDF8]',
  },
  {
    icon: ClipboardList,
    title: 'Online Exams & AI Quiz Practice',
    desc: 'Timed MCQ quizzes, full-marks class tests, instant auto-grading, and teacher-reviewed written papers right on your phone.',
    accent: 'from-[#0F766E] to-[#36BDF8]',
  },
  {
    icon: FileBarChart,
    title: 'Smart Progress Report Cards',
    desc: 'Monthly downloadable PDF report cards combining attendance %, exam marks, grades, class rank, and personalized teacher remarks.',
    accent: 'from-[#5B21B6] to-[#7545D6]',
  },
  {
    icon: Trophy,
    title: 'Exam Leaderboard & Rankings',
    desc: 'Healthy competition with clear class rankings showing toppers, percentages, and exact mark gaps across tests and quizzes.',
    accent: 'from-[#D97706] to-[#FFC83D]',
  },
  {
    icon: Wallet,
    title: 'Transparent 12-Day Fee Receipts',
    desc: 'Fair 12 present-day billing cycle calculated automatically from each student’s admission date with instant official PDF receipts.',
    accent: 'from-[#101B3D] to-[#1746A2]',
  },
];

const FAQS = [
  {
    q: 'Which classes and subjects are taught at Dhanush Tuition Center?',
    a: 'Dhanush Tuition Center provides focused coaching for Class 2 to Class 10, with dedicated digital portals and intensive board exam preparation for Class 9 and Class 10 in English, Mathematics, and Science.',
  },
  {
    q: 'How can students access study notes, online exams, and attendance?',
    a: 'Every enrolled student receives a private username and password. Simply tap Student Login on this website or open the DhanushEdu Android app to check notes, PYQ papers, attendance, exam marks, and fee status.',
  },
  {
    q: 'How does the 12-day fee cycle work?',
    a: 'Instead of charging for missed days, fees are calculated per 12 Present days starting from each student’s admission date. Parents receive clear payment records and downloadable PDF receipts.',
  },
  {
    q: 'Where is Dhanush Tuition Center located and how do I enroll?',
    a: `We are located at ${CENTER_INFO.location}. Call or WhatsApp ${CENTER_INFO.phones.join(' / ')} for admission details, batch timings, and seat availability.`,
  },
];

export function PublicWebsite({ onOpenLogin }: PublicWebsiteProps) {
  const [classes, setClasses] = useState<string[]>(CENTER_INFO.classes);
  const [subjects, setSubjects] = useState<string[]>(CENTER_INFO.subjects);
  const [mediaLinks, setMediaLinks] = useState<MediaLinkRecord[]>([]);

  useEffect(() => {
    fetch('/api/catalog')
      .then((r) => (r.ok ? r.json() : null))
      .then((d: { classes?: string[]; subjects?: string[] } | null) => {
        if (d?.classes?.length) setClasses(d.classes);
        if (d?.subjects?.length) setSubjects(d.subjects);
      })
      .catch(() => {});

    fetch('/api/media-links')
      .then((r) => (r.ok ? r.json() : { links: [] }))
      .then((d: { links?: MediaLinkRecord[] }) => {
        if (Array.isArray(d.links)) setMediaLinks(d.links.filter((l) => isSafeHttpUrl(l.url)));
      })
      .catch(() => {});
  }, []);

  const primaryPhone = CENTER_INFO.phones[0];
  const secondaryPhone = CENTER_INFO.phones[1];

  return (
    <div className="min-h-screen bg-[#F4F7FC] dark:bg-[#091026] text-[#101B3D] dark:text-slate-100">
      {/* Top Navbar */}
      <header className="sticky top-0 z-40 bg-white/90 dark:bg-[#101B3D]/90 backdrop-blur-md border-b border-slate-200/80 dark:border-[#243563]">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between gap-3">
          <a href="#top" className="flex items-center gap-2.5 min-w-0">
            <div className="p-0.5 rounded-xl bg-white shadow-sm shrink-0">
              <BrandLogo size={38} />
            </div>
            <div className="min-w-0">
              <span className="block font-display font-extrabold text-sm sm:text-base tracking-tight text-[#101B3D] dark:text-white truncate">
                Dhanush Tuition Center
              </span>
              <span className="block text-[10px] sm:text-[11px] font-semibold text-[#1746A2] dark:text-[#36BDF8] truncate">
                DhanushEdu · Aulachowka, Assam
              </span>
            </div>
          </a>

          <nav aria-label="Primary" className="hidden md:flex items-center gap-6 text-sm font-medium text-slate-600 dark:text-slate-300">
            <a href="#courses" className="hover:text-[#1746A2] dark:hover:text-[#36BDF8] transition-colors">Courses</a>
            <a href="#features" className="hover:text-[#1746A2] dark:hover:text-[#36BDF8] transition-colors">Features</a>
            <a href="#faq" className="hover:text-[#1746A2] dark:hover:text-[#36BDF8] transition-colors">FAQ</a>
            <a href="#contact" className="hover:text-[#1746A2] dark:hover:text-[#36BDF8] transition-colors">Contact</a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeToggle />
            <button
              type="button"
              onClick={() => onOpenLogin('student')}
              className="h-9 sm:h-10 px-3.5 sm:px-4 rounded-xl bg-gradient-to-r from-[#1746A2] to-[#7545D6] hover:opacity-95 text-white text-xs sm:text-sm font-semibold inline-flex items-center gap-1.5 shadow-sm whitespace-nowrap"
            >
              Portal Login
              <ArrowRight size={15} />
            </button>
          </div>
        </div>
      </header>

      <main id="top">
        {/* Hero Section */}
        <section className="relative overflow-hidden bg-brand-hero text-white">
          <div
            aria-hidden="true"
            className="pointer-events-none absolute -top-24 -right-24 w-96 h-96 rounded-full bg-[#36BDF8]/25 blur-3xl"
          />
          <div
            aria-hidden="true"
            className="pointer-events-none absolute bottom-0 left-10 w-80 h-60 rounded-full bg-[#FFC83D]/20 blur-3xl"
          />

          <div className="relative z-10 max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-14 sm:py-20 lg:py-24 grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-6 space-y-6">
              <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full bg-white/15 backdrop-blur-sm border border-white/20 text-xs font-semibold text-[#FFC83D]">
                <Sparkles size={14} />
                Best Coaching for Class 2 to 10 · Assam
              </div>

              <h1 className="font-display text-3xl sm:text-5xl font-extrabold tracking-tight leading-[1.12]">
                Dhanush Tuition Center
                <span className="block text-[#FFC83D] mt-1">Smart Learning. Better Results.</span>
              </h1>

              <p className="text-sm sm:text-base text-blue-100 leading-relaxed max-w-xl">
                Official website and digital student portal of <strong>Dhanush Tuition Center (DhanushEdu)</strong> in{' '}
                {CENTER_INFO.location}. Access chapter-wise study notes, online MCQ exams, PYQ papers, smart attendance,
                progress report cards, and transparent fee receipts.
              </p>

              <div className="flex flex-wrap items-center gap-3 pt-1">
                <button
                  type="button"
                  onClick={() => onOpenLogin('student')}
                  className="h-12 px-6 rounded-xl bg-[#FFC83D] hover:bg-[#fbbf24] text-[#101B3D] text-sm font-extrabold inline-flex items-center gap-2 shadow-lg shadow-amber-500/20 transition-colors"
                >
                  <GraduationCap size={18} />
                  Student Login
                </button>
                <button
                  type="button"
                  onClick={() => onOpenLogin('teacher')}
                  className="h-12 px-5 rounded-xl bg-white/15 hover:bg-white/25 border border-white/25 text-white text-sm font-semibold inline-flex items-center gap-2 transition-colors"
                >
                  <ShieldCheck size={17} />
                  Teacher / Admin
                </button>
                <PWAInstallButton />
              </div>

              <div className="pt-3 flex flex-wrap items-center gap-x-6 gap-y-2 text-xs text-blue-100">
                <span className="inline-flex items-center gap-1.5">
                  <MapPin size={14} className="text-[#36BDF8]" />
                  {CENTER_INFO.location}
                </span>
                <a href={`tel:${primaryPhone}`} className="inline-flex items-center gap-1.5 hover:text-[#FFC83D]">
                  <Phone size={14} className="text-[#FFC83D]" />
                  {primaryPhone} / {secondaryPhone}
                </a>
              </div>
            </div>

            <div className="lg:col-span-6">
              <div className="relative rounded-3xl overflow-hidden border-2 border-white/20 shadow-2xl shadow-[#101B3D]/40 bg-[#101B3D]">
                <img
                  src="/images/tuition-hero.jpg"
                  alt="Students studying at Dhanush Tuition Center classroom"
                  className="w-full h-[280px] sm:h-[360px] lg:h-[400px] object-cover"
                />
                <div className="absolute inset-x-0 bottom-0 p-4 sm:p-5 bg-gradient-to-t from-[#101B3D]/95 via-[#101B3D]/55 to-transparent">
                  <p className="font-display font-bold text-sm sm:text-base text-white">
                    Focused Coaching for Strong Concepts &amp; Board Exam Success
                  </p>
                  <p className="text-xs text-blue-100 mt-0.5">
                    Small batches · Personal attention · Regular MCQ &amp; written tests
                  </p>
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* Key Highlights Strip */}
        <section className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 -mt-8 relative z-20">
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-3 sm:gap-4">
            {[
              { label: 'Coaching Scope', value: 'Class 2 – 10', sub: 'Focused Class 9 & 10' },
              { label: 'Core Subjects', value: subjects.slice(0, 3).join(' · '), sub: 'Concept-first teaching' },
              { label: 'Fee System', value: '12 Present Days', sub: 'Fair admission-based cycle' },
              { label: 'Digital Portal', value: '24/7 Access', sub: 'Notes, Exams & PYQ PDFs' },
            ].map((item) => (
              <div
                key={item.label}
                className="bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] rounded-2xl p-4 sm:p-5 shadow-md"
              >
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[#1746A2] dark:text-[#36BDF8]">
                  {item.label}
                </p>
                <p className="font-display font-extrabold text-base sm:text-lg text-[#101B3D] dark:text-white mt-1 truncate">
                  {item.value}
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">{item.sub}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Courses & Subjects Section */}
        <section id="courses" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20">
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-10 items-center">
            <div className="lg:col-span-5 order-2 lg:order-1">
              <div className="rounded-3xl overflow-hidden border border-slate-200 dark:border-[#243563] shadow-xl bg-white dark:bg-[#101B3D]">
                <img
                  src="/images/smart-study.jpg"
                  alt="Mathematics and Science study desk with progress tracking"
                  className="w-full h-[260px] sm:h-[340px] object-cover"
                />
              </div>
            </div>

            <div className="lg:col-span-7 order-1 lg:order-2 space-y-5">
              <p className="text-xs font-bold uppercase tracking-wider text-[#7545D6] dark:text-[#36BDF8]">
                Academic Programs
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101B3D] dark:text-white leading-tight">
                Structured Coaching for Every Student
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 leading-relaxed">
                From building foundational skills in primary &amp; middle classes to mastering board exams in Class 9 and
                Class 10, every batch combines clear classroom explanations with digital notes, practice quizzes, and
                regular progress tracking.
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-2">
                {classes.map((cls) => (
                  <div
                    key={cls}
                    className="p-4 rounded-2xl bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] flex items-start gap-3"
                  >
                    <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#1746A2] to-[#36BDF8] text-white flex items-center justify-center shrink-0">
                      <GraduationCap size={20} />
                    </div>
                    <div>
                      <h3 className="font-display font-bold text-sm text-[#101B3D] dark:text-white">{cls} Coaching</h3>
                      <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                        {subjects.join(', ')} · Notes, Tests &amp; PYQ
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              <div className="flex flex-wrap gap-2 pt-2">
                {subjects.map((subj) => (
                  <span
                    key={subj}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-50 dark:bg-[#16244F] border border-blue-200 dark:border-[#243563] text-xs font-semibold text-[#1746A2] dark:text-[#36BDF8]"
                  >
                    <CheckCircle2 size={13} />
                    {subj}
                  </span>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Smart Portal Features Section */}
        <section id="features" className="bg-white dark:bg-[#101B3D]/60 border-y border-slate-200 dark:border-[#243563] py-16 sm:py-20">
          <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 space-y-10">
            <div className="max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-[#1746A2] dark:text-[#36BDF8]">
                DhanushEdu Digital Platform
              </p>
              <h2 className="font-display text-2xl sm:text-4xl font-extrabold text-[#101B3D] dark:text-white mt-1">
                Everything Students &amp; Parents Need in One Place
              </h2>
              <p className="text-sm sm:text-base text-slate-600 dark:text-slate-300 mt-2">
                Our smart tuition management system keeps teachers, students, and parents connected with real-time
                attendance, marks, notes, and receipts.
              </p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
              {FEATURES.map(({ icon: Icon, title, desc, accent }) => (
                <article
                  key={title}
                  className="rounded-2xl p-6 bg-[#F4F7FC] dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] hover:border-[#1746A2]/40 transition-all space-y-3"
                >
                  <div className={`w-11 h-11 rounded-xl bg-gradient-to-br ${accent} text-white flex items-center justify-center shadow-sm`}>
                    <Icon size={21} />
                  </div>
                  <h3 className="font-display font-bold text-base text-[#101B3D] dark:text-white">{title}</h3>
                  <p className="text-sm text-slate-600 dark:text-slate-300 leading-relaxed">{desc}</p>
                </article>
              ))}
            </div>
          </div>
        </section>

        {/* FAQ Section (SEO Rich) */}
        <section id="faq" className="max-w-4xl mx-auto px-4 sm:px-6 lg:px-8 py-16 sm:py-20 space-y-8">
          <div className="text-center">
            <p className="text-xs font-bold uppercase tracking-wider text-[#7545D6] dark:text-[#36BDF8]">
              Frequently Asked Questions
            </p>
            <h2 className="font-display text-2xl sm:text-3xl font-extrabold text-[#101B3D] dark:text-white mt-1">
              Admission &amp; Portal Information
            </h2>
          </div>

          <div className="space-y-3">
            {FAQS.map((item) => (
              <div
                key={item.q}
                className="rounded-2xl p-5 bg-white dark:bg-[#101B3D] border border-slate-200 dark:border-[#243563] space-y-2"
              >
                <h3 className="font-display font-bold text-sm sm:text-base text-[#101B3D] dark:text-white flex items-start gap-2.5">
                  <HelpCircle size={18} className="text-[#1746A2] dark:text-[#36BDF8] mt-0.5 shrink-0" />
                  <span>{item.q}</span>
                </h3>
                <p className="text-sm text-slate-600 dark:text-slate-300 pl-7 leading-relaxed">{item.a}</p>
              </div>
            ))}
          </div>
        </section>

        {/* Contact & CTA Banner */}
        <section id="contact" className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 pb-16">
          <div className="rounded-3xl p-7 sm:p-10 bg-gradient-to-r from-[#101B3D] via-[#1746A2] to-[#7545D6] text-white flex flex-col lg:flex-row lg:items-center justify-between gap-6 shadow-xl">
            <div className="space-y-2 max-w-2xl">
              <p className="text-xs font-bold uppercase tracking-wider text-[#FFC83D]">Admissions Open</p>
              <h2 className="font-display text-2xl sm:text-3xl font-extrabold">
                Join Dhanush Tuition Center Today
              </h2>
              <p className="text-sm text-blue-100">
                Visit us at {CENTER_INFO.location} or reach out directly on phone / WhatsApp for Class 2 to 10 batch
                timings and fee details.
              </p>
              <div className="flex flex-wrap items-center gap-4 pt-2 text-xs sm:text-sm font-mono">
                <a href={`tel:${primaryPhone}`} className="inline-flex items-center gap-1.5 hover:text-[#FFC83D]">
                  <Phone size={15} className="text-[#FFC83D]" /> {primaryPhone}
                </a>
                <a href={`tel:${secondaryPhone}`} className="inline-flex items-center gap-1.5 hover:text-[#FFC83D]">
                  <Phone size={15} className="text-[#FFC83D]" /> {secondaryPhone}
                </a>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <a
                href={`https://wa.me/91${primaryPhone}?text=${encodeURIComponent('Hello, I want admission details for Dhanush Tuition Center.')}`}
                target="_blank"
                rel="noreferrer"
                className="h-12 px-5 rounded-xl bg-emerald-500 hover:bg-emerald-600 text-white text-sm font-bold inline-flex items-center gap-2 shadow-md"
              >
                <MessageCircle size={18} />
                WhatsApp Us
              </a>
              <button
                type="button"
                onClick={() => onOpenLogin('student')}
                className="h-12 px-6 rounded-xl bg-[#FFC83D] hover:bg-[#fbbf24] text-[#101B3D] text-sm font-extrabold inline-flex items-center gap-2 shadow-md"
              >
                Open Student Portal
                <ArrowRight size={16} />
              </button>
            </div>
          </div>
        </section>
      </main>

      {/* Footer */}
      <footer className="bg-[#101B3D] text-blue-100 border-t border-white/10">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 flex flex-col sm:flex-row items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="p-0.5 rounded-lg bg-white shrink-0">
              <BrandLogo size={32} />
            </div>
            <div>
              <p className="font-display font-bold text-sm text-white">DHANUSH TUITION CENTER</p>
              <p className="text-xs text-blue-200">{CENTER_INFO.location} · DhanushEdu</p>
            </div>
          </div>

          {mediaLinks.length > 0 && (
            <div className="flex flex-wrap items-center justify-center gap-2">
              {mediaLinks.slice(0, 5).map((link) => (
                <a
                  key={link.id}
                  href={link.url}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3 py-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-xs font-medium text-white inline-flex items-center gap-1.5"
                >
                  <PlatformIcon platform={link.platform} size={13} />
                  {link.title}
                  <ExternalLink size={11} className="opacity-70" />
                </a>
              ))}
            </div>
          )}

          <p className="text-xs text-blue-300">
            © {new Date().getFullYear()} Dhanush Tuition Center. All rights reserved.
          </p>
        </div>
      </footer>
    </div>
  );
}
