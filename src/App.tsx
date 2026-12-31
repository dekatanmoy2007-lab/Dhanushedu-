import { useCallback, useEffect, useRef, useState } from 'react';
import { onAuthStateChanged } from 'firebase/auth';
import {
  LayoutDashboard,
  Users,
  CalendarCheck,
  IndianRupee,
  BookOpen,
  FileBarChart,
  Bell,
  GraduationCap,
  User,
  ClipboardList,
  Link2,
  ShieldCheck,
  UserCheck,
  FileText,
  Layers,
} from 'lucide-react';
import { auth, signInTeacherWithGoogle, signOutFirebase } from './lib/firebase.ts';
import {
  apiJson,
  getStudentSessionToken,
  getTeacherSessionToken,
  setStudentSessionToken,
  setTeacherSessionToken,
} from './lib/api.ts';
import { useCatalog } from './hooks/useCatalog.ts';
import { useLanguage } from './lib/i18n.tsx';
import type { AuthState, StudentProfile, TeacherProfile } from './shared/types.ts';
import { LoginPage } from './components/LoginPage.tsx';
import { PublicWebsite } from './components/PublicWebsite.tsx';
import { AppShell, type NavItem } from './components/AppShell.tsx';
import { ToastContainer, BrandLogo, type ToastItem } from './components/ui/Modal.tsx';
import { OfflineIndicator } from './components/OfflineIndicator.tsx';
import { NotificationsView } from './components/NotificationsView.tsx';

// Teacher modules
import { TeacherDashboard } from './components/teacher/TeacherDashboard.tsx';
import { StudentsView } from './components/teacher/StudentsView.tsx';
import { ClassDashboardView } from './components/teacher/ClassDashboardView.tsx';
import { AttendanceView } from './components/teacher/AttendanceView.tsx';
import { FeesView } from './components/teacher/FeesView.tsx';
import { NotesView } from './components/teacher/NotesView.tsx';
import { ExamsView } from './components/teacher/ExamsView.tsx';
import { MediaLinksView } from './components/teacher/MediaLinksView.tsx';
import { ReportsView } from './components/teacher/ReportsView.tsx';
import { TeacherSecurityView } from './components/teacher/TeacherSecurityView.tsx';
import { CatalogManagerView } from './components/teacher/CatalogManagerView.tsx';

// Shared modules
import { FacultyView } from './components/shared/FacultyView.tsx';
import { PyqView } from './components/shared/PyqView.tsx';

// Student modules
import { StudentDashboard } from './components/student/StudentDashboard.tsx';
import { StudentAttendanceView } from './components/student/StudentAttendanceView.tsx';
import { StudentFeesView } from './components/student/StudentFeesView.tsx';
import { StudentNotesView } from './components/student/StudentNotesView.tsx';
import { StudentExamsView } from './components/student/StudentExamsView.tsx';
import { StudentProfileView } from './components/student/StudentProfileView.tsx';

function classTabId(className: string): string {
  return `class:${className}`;
}

export default function App() {
  const { classes } = useCatalog();
  const { t } = useLanguage();
  const [authState, setAuthState] = useState<AuthState | null>(null);
  const [checkingAuth, setCheckingAuth] = useState(true);
  const [authError, setAuthError] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState('dashboard');
  const [pendingNoteId, setPendingNoteId] = useState<number | null>(null);
  const [unreadNotifications, setUnreadNotifications] = useState(0);
  const [showLogin, setShowLogin] = useState(false);
  const [loginRolePreset, setLoginRolePreset] = useState<'student' | 'teacher'>('student');

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastIdRef = useRef(1);

  const notify = useCallback((type: 'success' | 'error', message: string) => {
    const id = toastIdRef.current++;
    setToasts((prev) => [...prev.slice(-3), { id, type, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const fetchUnreadCount = useCallback(async () => {
    try {
      const res = await apiJson<{ notifications: Array<{ isRead: boolean }> }>('/api/notifications');
      setUnreadNotifications(res.notifications.filter((n) => !n.isRead).length);
    } catch {
      // silent
    }
  }, []);

  // Restore persistent session (Teacher ID token, Student token, or Firebase Google Teacher)
  useEffect(() => {
    let active = true;

    const restoreStoredSession = async () => {
      const storedTeacher = getTeacherSessionToken();
      const storedStudent = getStudentSessionToken();
      if (!storedTeacher && !storedStudent) return false;

      try {
        const me = await apiJson<AuthState>('/api/auth/me');
        if (!active) return true;
        if ((me.role === 'teacher' && me.teacher) || (me.role === 'student' && me.student)) {
          setAuthState(me);
          setAuthError(null);
          fetchUnreadCount();
          return true;
        }
      } catch {
        // Clear invalid/revoked token so user returns cleanly to login screen
        if (storedTeacher) setTeacherSessionToken(null);
        if (storedStudent) setStudentSessionToken(null);
      }
      return false;
    };

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!active) return;
      const restored = await restoreStoredSession();
      if (restored) {
        if (active) setCheckingAuth(false);
        return;
      }

      if (user) {
        try {
          const me = await apiJson<AuthState>('/api/auth/me');
          if (!active) return;
          if (me.role === 'teacher' && me.teacher) {
            setStudentSessionToken(null);
            setAuthState(me);
            setAuthError(null);
            fetchUnreadCount();
          }
        } catch (err) {
          if (!active) return;
          setAuthError(err instanceof Error ? err.message : 'Unable to verify teacher account.');
          await signOutFirebase().catch(() => {});
          setAuthState(null);
        }
      }
      if (active) setCheckingAuth(false);
    });

    return () => {
      active = false;
      unsub();
    };
  }, [fetchUnreadCount]);

  const handleTeacherGoogleLogin = async () => {
    setAuthError(null);
    setStudentSessionToken(null);
    setTeacherSessionToken(null);
    try {
      await signInTeacherWithGoogle();
      const me = await apiJson<AuthState>('/api/auth/me');
      setAuthState(me);
      setActiveTab('dashboard');
      fetchUnreadCount();
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Google sign-in was cancelled or failed.';
      if (!msg.includes('popup-closed-by-user')) {
        setAuthError(msg);
      }
      await signOutFirebase().catch(() => {});
      setAuthState(null);
    }
  };

  const handleTeacherIdLogin = async (teacherId: string, password: string) => {
    setAuthError(null);
    setStudentSessionToken(null);
    await signOutFirebase().catch(() => {});
    try {
      const res = await apiJson<{ token: string; teacher: TeacherProfile }>('/api/auth/teacher-login', {
        method: 'POST',
        body: JSON.stringify({ teacherId, password }),
      });
      setTeacherSessionToken(res.token);
      setAuthState({ role: 'teacher', teacher: res.teacher });
      setActiveTab('dashboard');
      fetchUnreadCount();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid permanent Teacher ID or password.');
    }
  };

  const handleStudentLogin = async (username: string, password: string) => {
    setAuthError(null);
    setTeacherSessionToken(null);
    await signOutFirebase().catch(() => {});
    try {
      const res = await apiJson<{ token: string; student: StudentProfile }>('/api/auth/student-login', {
        method: 'POST',
        body: JSON.stringify({ username, password }),
      });
      setStudentSessionToken(res.token);
      setAuthState({ role: 'student', student: res.student });
      setActiveTab('dashboard');
      fetchUnreadCount();
    } catch (err) {
      setAuthError(err instanceof Error ? err.message : 'Invalid username or password.');
    }
  };

  const handleLogout = async () => {
    try {
      await apiJson('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    setStudentSessionToken(null);
    setTeacherSessionToken(null);
    await signOutFirebase().catch(() => {});
    setAuthState(null);
    setAuthError(null);
    setUnreadNotifications(0);
    setActiveTab('dashboard');
  };

  const handleNavigate = useCallback((tab: string) => {
    if (tab === 'class-9') setActiveTab(classTabId('Class 9'));
    else if (tab === 'class-10') setActiveTab(classTabId('Class 10'));
    else setActiveTab(tab);
  }, []);

  if (checkingAuth) {
    return (
      <div className="min-h-screen bg-brand-hero flex items-center justify-center p-6">
        <div className="text-center space-y-5 animate-scale-in">
          <div className="mx-auto w-20 h-20 rounded-2xl bg-white p-2 shadow-2xl shadow-black/25 animate-float-slow flex items-center justify-center">
            <BrandLogo size={64} />
          </div>
          <div>
            <h1 className="font-display text-xl sm:text-2xl font-bold text-white tracking-tight">
              DHANUSH TUITION CENTER
            </h1>
            <p className="text-xs sm:text-sm text-[#36BDF8] mt-1 font-medium">
              {t('common.loadingCenter')}
            </p>
          </div>
          <div className="w-44 h-1.5 rounded-full bg-white/20 overflow-hidden mx-auto">
            <div className="h-full w-1/2 rounded-full bg-gradient-to-r from-[#36BDF8] via-[#FFC83D] to-[#36BDF8] animate-bar-progress" />
          </div>
        </div>
      </div>
    );
  }

  if (!authState) {
    if (!showLogin) {
      return (
        <>
          <PublicWebsite
            onOpenLogin={(role = 'student') => {
              setAuthError(null);
              setLoginRolePreset(role);
              setShowLogin(true);
              window.scrollTo({ top: 0, behavior: 'smooth' });
            }}
          />
          <OfflineIndicator />
          <ToastContainer toasts={toasts} onDismiss={dismissToast} />
        </>
      );
    }

    return (
      <>
        <LoginPage
          defaultRoleTab={loginRolePreset}
          onBackToWebsite={() => {
            setAuthError(null);
            setShowLogin(false);
            window.scrollTo({ top: 0, behavior: 'smooth' });
          }}
          onStudentLogin={handleStudentLogin}
          onTeacherGoogleLogin={handleTeacherGoogleLogin}
          onTeacherIdLogin={handleTeacherIdLogin}
          authError={authError}
          clearAuthError={() => setAuthError(null)}
        />
        <OfflineIndicator />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // TEACHER / ADMIN PORTAL
  if (authState.role === 'teacher' && authState.teacher) {
    const dynamicClassNav: NavItem[] = classes.map((cls) => ({
      id: classTabId(cls),
      label: cls,
      icon: <GraduationCap size={18} />,
    }));

    const teacherNav: NavItem[] = [
      { id: 'dashboard', label: t('nav.dashboard'), icon: <LayoutDashboard size={18} /> },
      { id: 'students', label: t('nav.allStudents'), icon: <Users size={18} /> },
      ...dynamicClassNav,
      { id: 'attendance', label: t('nav.attendance'), icon: <CalendarCheck size={18} /> },
      { id: 'fees', label: t('nav.fees'), icon: <IndianRupee size={18} /> },
      { id: 'notes', label: t('nav.notes'), icon: <BookOpen size={18} /> },
      { id: 'exams', label: t('nav.exams'), icon: <ClipboardList size={18} /> },
      { id: 'pyq', label: t('nav.pyq'), icon: <FileText size={18} /> },
      { id: 'faculty', label: t('nav.faculty'), icon: <UserCheck size={18} /> },
      { id: 'catalog', label: t('nav.catalog'), icon: <Layers size={18} /> },
      { id: 'media-links', label: t('nav.mediaLinks'), icon: <Link2 size={18} /> },
      { id: 'reports', label: t('nav.reports'), icon: <FileBarChart size={18} /> },
      {
        id: 'notifications',
        label: t('nav.notifications'),
        icon: <Bell size={18} />,
        badge: unreadNotifications,
      },
      { id: 'security', label: t('nav.security'), icon: <ShieldCheck size={18} /> },
    ];

    const selectedClass = activeTab.startsWith('class:') ? activeTab.slice(6) : null;

    const titleMap: Record<string, string> = {
      dashboard: t('title.teacherDashboard'),
      students: t('title.students'),
      attendance: t('title.attendance'),
      fees: t('title.fees'),
      notes: t('title.notes'),
      exams: t('title.exams'),
      pyq: t('title.pyq'),
      faculty: t('title.faculty'),
      catalog: t('title.catalog'),
      'media-links': t('title.mediaLinks'),
      reports: t('title.reports'),
      notifications: t('title.notifications'),
      security: t('title.security'),
    };

    const pageTitle = selectedClass ? `${selectedClass} ${t('nav.dashboard')}` : (titleMap[activeTab] ?? t('nav.dashboard'));

    const teacherBottomNav: NavItem[] = [
      { id: 'dashboard', label: t('nav.dashboard'), shortLabel: 'Home', icon: <LayoutDashboard size={19} /> },
      { id: 'students', label: t('nav.allStudents'), shortLabel: 'Students', icon: <Users size={19} /> },
      { id: 'attendance', label: t('nav.attendance'), shortLabel: 'Attend', icon: <CalendarCheck size={19} /> },
      { id: 'fees', label: t('nav.fees'), shortLabel: 'Fees', icon: <IndianRupee size={19} /> },
      { id: 'exams', label: t('nav.exams'), shortLabel: 'Exams', icon: <ClipboardList size={19} /> },
    ];

    return (
      <>
        <AppShell
          roleLabel={t('role.teacherAdmin')}
          userName={authState.teacher.name}
          userSubtext={authState.teacher.permanentTeacherId ?? authState.teacher.email}
          navItems={teacherNav}
          bottomNavItems={teacherBottomNav}
          activeTab={activeTab}
          onSelectTab={handleNavigate}
          unreadNotifications={unreadNotifications}
          onOpenNotifications={() => setActiveTab('notifications')}
          onOpenProfile={() => setActiveTab('security')}
          onLogout={handleLogout}
          pageTitle={pageTitle}
          pageBreadcrumb={`Dhanush Tuition Center / ${t('role.teacherAdmin')} / ${pageTitle}`}
        >
          {activeTab === 'dashboard' && (
            <TeacherDashboard
              userName={authState.teacher.name}
              unreadNotifications={unreadNotifications}
              onNavigate={handleNavigate}
              notify={notify}
            />
          )}
          {activeTab === 'students' && <StudentsView notify={notify} />}
          {selectedClass && (
            <ClassDashboardView key={selectedClass} classLevel={selectedClass} notify={notify} />
          )}
          {activeTab === 'attendance' && <AttendanceView notify={notify} />}
          {activeTab === 'fees' && <FeesView notify={notify} />}
          {activeTab === 'notes' && <NotesView notify={notify} />}
          {activeTab === 'exams' && <ExamsView notify={notify} />}
          {activeTab === 'pyq' && <PyqView isTeacher={true} />}
          {activeTab === 'faculty' && <FacultyView isTeacher={true} />}
          {activeTab === 'catalog' && <CatalogManagerView />}
          {activeTab === 'media-links' && <MediaLinksView notify={notify} />}
          {activeTab === 'reports' && <ReportsView notify={notify} />}
          {activeTab === 'notifications' && (
            <NotificationsView role="teacher" onUnreadChange={setUnreadNotifications} notify={notify} />
          )}
          {activeTab === 'security' && (
            <TeacherSecurityView
              teacher={authState.teacher}
              onUpdated={(updated) => setAuthState({ role: 'teacher', teacher: updated })}
              notify={notify}
            />
          )}
        </AppShell>
        <OfflineIndicator />
        <ToastContainer toasts={toasts} onDismiss={dismissToast} />
      </>
    );
  }

  // STUDENT PORTAL (strictly scoped to student features)
  const student = authState.student!;
  const studentNav: NavItem[] = [
    { id: 'dashboard', label: t('snav.dashboard'), icon: <LayoutDashboard size={18} /> },
    { id: 'attendance', label: t('snav.attendance'), icon: <CalendarCheck size={18} /> },
    { id: 'notes', label: t('snav.notes'), icon: <BookOpen size={18} /> },
    { id: 'exams', label: t('snav.exams'), icon: <ClipboardList size={18} /> },
    { id: 'pyq', label: t('snav.pyq'), icon: <FileText size={18} /> },
    { id: 'fees', label: t('snav.fees'), icon: <IndianRupee size={18} /> },
    { id: 'faculty', label: t('snav.faculty'), icon: <UserCheck size={18} /> },
    {
      id: 'notifications',
      label: t('snav.notifications'),
      icon: <Bell size={18} />,
      badge: unreadNotifications,
    },
    { id: 'profile', label: t('snav.profile'), icon: <User size={18} /> },
  ];

  const studentTitleMap: Record<string, string> = {
    dashboard: t('stitle.dashboard'),
    attendance: t('stitle.attendance'),
    notes: `${student.classLevel} ${t('snav.notes')}`,
    exams: `${student.classLevel} ${t('snav.exams')}`,
    pyq: `${student.classLevel} ${t('snav.pyq')}`,
    fees: t('stitle.fees'),
    faculty: t('stitle.faculty'),
    notifications: t('stitle.notifications'),
    profile: t('stitle.profile'),
  };

  const studentBottomNav: NavItem[] = [
    { id: 'dashboard', label: t('snav.dashboard'), shortLabel: 'Home', icon: <LayoutDashboard size={19} /> },
    { id: 'attendance', label: t('snav.attendance'), shortLabel: 'Attend', icon: <CalendarCheck size={19} /> },
    { id: 'notes', label: t('snav.notes'), shortLabel: 'Notes', icon: <BookOpen size={19} /> },
    { id: 'exams', label: t('snav.exams'), shortLabel: 'Exams', icon: <ClipboardList size={19} /> },
    { id: 'profile', label: t('snav.profile'), shortLabel: 'Profile', icon: <User size={19} /> },
  ];

  return (
    <>
      <AppShell
        roleLabel={`${student.classLevel} ${t('role.student')}`}
        userName={student.fullName}
        userSubtext={student.studentCode}
        navItems={studentNav}
        bottomNavItems={studentBottomNav}
        activeTab={activeTab}
        onSelectTab={setActiveTab}
        unreadNotifications={unreadNotifications}
        onOpenNotifications={() => setActiveTab('notifications')}
        onOpenProfile={() => setActiveTab('profile')}
        onLogout={handleLogout}
        pageTitle={studentTitleMap[activeTab] ?? t('stitle.dashboard')}
        pageBreadcrumb={`Dhanush Tuition Center / ${student.classLevel} / ${studentTitleMap[activeTab] ?? ''}`}
      >
        {activeTab === 'dashboard' && (
          <StudentDashboard
            unreadNotifications={unreadNotifications}
            onNavigate={setActiveTab}
            onOpenNote={(noteId) => {
              setPendingNoteId(noteId);
              setActiveTab('notes');
            }}
            onUnreadChange={setUnreadNotifications}
            notify={notify}
          />
        )}
        {activeTab === 'attendance' && <StudentAttendanceView notify={notify} />}
        {activeTab === 'notes' && (
          <StudentNotesView
            classLevel={student.classLevel}
            studentName={student.fullName}
            studentCode={student.studentCode}
            studentPhone={student.phone}
            initialOpenNoteId={pendingNoteId}
            onClearInitialNoteId={() => setPendingNoteId(null)}
            notify={notify}
          />
        )}
        {activeTab === 'exams' && <StudentExamsView classLevel={student.classLevel} notify={notify} />}
        {activeTab === 'pyq' && <PyqView isTeacher={false} studentClassLevel={student.classLevel} />}
        {activeTab === 'fees' && <StudentFeesView notify={notify} />}
        {activeTab === 'faculty' && <FacultyView isTeacher={false} />}
        {activeTab === 'notifications' && (
          <NotificationsView role="student" onUnreadChange={setUnreadNotifications} notify={notify} />
        )}
        {activeTab === 'profile' && <StudentProfileView student={student} />}
      </AppShell>
      <OfflineIndicator />
      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </>
  );
}
