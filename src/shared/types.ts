export type UserRole = 'teacher' | 'student';
export type ClassLevel = string;
export type Subject = string;
export type AttendanceSubject = Subject | 'All Subjects';
export type AttendanceStatus = 'Present' | 'Absent';
export type PaymentStatus = 'Paid' | 'Partial' | 'Pending';
export type CycleStatus = 'Paid' | 'Partial' | 'Unpaid' | 'In Progress' | 'Fee Not Set';
export type PaymentMethod = 'Cash' | 'UPI' | 'Bank Transfer';
export type NotificationCategory = 'note' | 'attendance' | 'fee' | 'announcement' | 'exam';
export type ExamType = 'MCQ Quiz' | 'Full Marks Exam' | 'Class Test';
export type QuestionType = 'mcq' | 'descriptive';
export type MediaPlatform = 'YouTube' | 'WhatsApp' | 'Instagram' | 'Facebook' | 'Telegram' | 'Website' | 'Other';

export const FEE_CYCLE_DAYS = 12;

export const CENTER_INFO = {
  name: 'DHANUSH TUITION CENTER',
  shortName: 'Dhanush Tuition',
  location: 'Aulachowka, Assam, India',
  classes: ['Class 9', 'Class 10'] as ClassLevel[],
  subjects: ['English', 'Mathematics', 'Science'] as Subject[],
  phones: ['7635933992', '9181915636'],
  feeCycleDays: FEE_CYCLE_DAYS,
};

export interface TeacherProfile {
  id: number;
  email: string;
  name: string;
  phone?: string | null;
  permanentTeacherId?: string | null;
  hasPasswordLogin?: boolean;
  role: 'teacher';
}

export interface StudentProfile {
  id: number;
  studentCode: string;
  fullName: string;
  fatherName: string;
  phone: string;
  classLevel: ClassLevel;
  subjects: Subject[];
  joiningDate: string;
  monthlyFee: number; // Total fee per 12 Present days (sum of subjectFees when configured)
  subjectFees?: Record<Subject, number>;
  username: string;
  active: boolean;
  batchName?: string | null;
  classDays?: string | null;
  classTime?: string | null;
  createdAt?: string;
}

export interface StudentScheduleInfo {
  batchName: string | null;
  classDays: string | null;
  classTime: string | null;
}

export interface FacultyMemberRecord {
  id: number;
  name: string;
  subject: string;
  qualification: string;
  experience: string;
  phone: string;
  timing: string;
  bio: string;
  createdAt: string;
}

export interface PyqRecord {
  id: number;
  classLevel: ClassLevel;
  subject: Subject;
  year: string;
  title: string;
  description?: string | null;
  fileName?: string | null;
  fileMime?: string | null;
  fileSize?: number | null;
  isPublished: boolean;
  createdAt: string;
}

export interface AuthState {
  role: UserRole;
  teacher?: TeacherProfile;
  student?: StudentProfile;
}

export interface AttendanceRecord {
  id: number;
  studentId: number;
  studentCode?: string;
  studentName?: string;
  fatherName?: string;
  classLevel: ClassLevel;
  subject: AttendanceSubject;
  date: string;
  status: AttendanceStatus;
  markedBy: 'student' | 'teacher';
  markedAt: string;
  note?: string | null;
}

export interface SubjectAttendanceStat {
  subject: Subject;
  monthPresent: number;
  monthAbsent: number;
  overallPresent: number;
  overallAbsent: number;
  attendancePercent: number;
}

export interface StudentAttendanceSummary {
  studentId: number;
  studentCode: string;
  fullName: string;
  classLevel: ClassLevel;
  joiningDate?: string;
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

export type AttendanceEditAction = 'marked' | 'edited' | 'deleted';

export interface AttendanceEditHistoryRecord {
  id: number;
  attendanceId: number | null;
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: ClassLevel;
  subject: AttendanceSubject;
  date: string;
  action: AttendanceEditAction;
  previousStatus: AttendanceStatus | null;
  newStatus: AttendanceStatus | null;
  previousNote: string | null;
  newNote: string | null;
  reason: string | null;
  editedByName: string;
  editedAt: string;
}

export interface AttendanceDashboardClassSummary {
  classLevel: ClassLevel;
  registeredStudents: number;
  presentToday: number;
  absentToday: number;
  unmarkedToday: number;
  presentEntries: number;
  absentEntries: number;
  attendanceRate: number;
}

export interface AttendanceDashboardSummary {
  date: string;
  totalRegistered: number;
  presentToday: number;
  absentToday: number;
  unmarkedToday: number;
  presentEntries: number;
  absentEntries: number;
  attendanceRate: number;
  classes: AttendanceDashboardClassSummary[];
}

export interface YearlyAttendanceRow {
  studentId: number;
  studentCode: string;
  fullName: string;
  classLevel: ClassLevel;
  joiningDate: string;
  subjects: Subject[];
  batchName?: string | null;
  classTime?: string | null;
  totalClasses: number;
  presentDays: number;
  absentDays: number;
  attendancePercent: number;
  monthly: Record<string, { present: number; absent: number }>;
  subjectBreakdown: Record<Subject, { present: number; absent: number; total: number; percent: number }>;
}

export interface AbsentStudentEntry {
  attendanceId: number;
  studentId: number;
  studentCode: string;
  fullName: string;
  fatherName: string;
  phone: string;
  classLevel: ClassLevel;
  subject: AttendanceSubject;
  date: string;
  note: string | null;
  markedAt: string;
  batchName: string | null;
  classTime: string | null;
}

export interface AttendanceBackupMetadata {
  id: string;
  fileName: string;
  storagePath: string;
  downloadUrl: string;
  label: string;
  classLevel: string;
  recordCount: number;
  createdByUid: string;
  createdByName: string;
  createdAt: string;
}

export interface FeePaymentRecord {
  id: number;
  studentId: number;
  studentCode?: string;
  studentName?: string;
  classLevel: ClassLevel;
  billingMonth: string;
  amount: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  receiptNo: string;
  remarks?: string | null;
  createdAt: string;
}

export interface StudentFeeSummary {
  studentId: number;
  studentCode: string;
  fullName: string;
  fatherName: string;
  phone: string;
  classLevel: ClassLevel;
  joiningDate?: string;
  subjects?: Subject[];
  subjectFees?: Record<Subject, number>;
  billingMonth: string;
  feePerCycle: number;
  totalFee: number;
  amountPaid: number;
  remainingBalance: number;
  status: PaymentStatus;
  lastPaymentDate: string | null;
  payments: FeePaymentRecord[];
  // 12-day attendance cycle info (from student admission / joiningDate)
  totalPresentDays: number;
  completedCycles: number;
  currentCycleDays: number;
  daysToNextFee: number;
  cycleDueBalance: number;
  totalPaidAllTime: number;
  unpaidCycleCount?: number;
  readyForNextCycle?: boolean;
  nextCycleStartDate?: string | null;
  advanceCredit?: number;
  cycles?: FeeCycleEntry[];
  allPayments?: FeePaymentRecord[];
}

export interface FeeCycleEntry {
  cycleNumber: number;
  startDate: string | null;
  endDate: string | null;
  presentDays: number;
  isCompleted: boolean;
  cycleFee: number;
  previousCarryForward: number;
  totalPayable: number;
  allocatedPaid: number;
  carriedForwardToNext: number;
  status: CycleStatus;
}

export interface CenterCatalog {
  classes: string[];
  subjects: string[];
  customClasses: string[];
  customSubjects: string[];
}

export interface FeeReceiptData {
  receiptNo: string;
  paymentId: number;
  paymentDate: string;
  paymentMethod: PaymentMethod;
  billingMonth: string;
  amountPaid: number;
  remarks?: string | null;
  recordedAt: string;
  student: {
    id: number;
    studentCode: string;
    fullName: string;
    fatherName: string;
    phone: string;
    classLevel: ClassLevel;
    subjects: Subject[];
    subjectFees?: Record<Subject, number>;
    joiningDate: string;
    feePerCycle: number;
  };
  billing: {
    totalFee: number;
    monthAmountPaid: number;
    remainingBalance: number;
    status: PaymentStatus;
    totalPresentDaysSinceAdmission: number;
    completedCycles: number;
    currentCycleDays: number;
    cycleDueBalance: number;
  };
}

export interface StudyNoteRecord {
  id: number;
  classLevel: ClassLevel;
  subject: Subject;
  chapter: string;
  topic: string;
  description?: string | null;
  contentText?: string | null;
  fileName?: string | null;
  fileMime?: string | null;
  fileSize?: number | null;
  isPublished: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ExamQuestionRecord {
  id?: number;
  questionOrder: number;
  questionType: QuestionType;
  questionText: string;
  options?: string[];
  correctOptionIndex?: number | null;
  marks: number;
}

export interface ExamRecord {
  id: number;
  classLevel: ClassLevel;
  subject: Subject;
  examType: ExamType;
  title: string;
  instructions?: string | null;
  durationMinutes: number;
  totalMarks: number;
  passingMarks: number;
  isPublished: boolean;
  resultsPublished: boolean;
  questionCount?: number;
  submissionCount?: number;
  paperNoteId?: number | null;
  paperFileName?: string | null;
  paperFileMime?: string | null;
  paperFileSize?: number | null;
  questions?: ExamQuestionRecord[];
  mySubmission?: ExamSubmissionRecord | null;
  createdAt: string;
  updatedAt: string;
}

export interface ExamAnswerItem {
  questionId: number;
  selectedOptionIndex?: number | null;
  answerText?: string | null;
}

export interface ExamSubmissionRecord {
  id: number;
  examId: number;
  studentId: number;
  studentCode?: string;
  studentName?: string;
  classLevel?: ClassLevel;
  answers: ExamAnswerItem[];
  questionMarks: Record<string, number>;
  mcqScore: number;
  manualScore: number;
  totalScore: number;
  gradingStatus: 'graded' | 'pending_review';
  teacherFeedback?: string | null;
  submittedAt: string;
}

export interface MediaLinkRecord {
  id: number;
  platform: MediaPlatform;
  title: string;
  url: string;
  description?: string | null;
  sortOrder: number;
  createdAt: string;
}

export interface NotificationRecord {
  id: number;
  recipientType: string;
  studentId?: number | null;
  category: NotificationCategory;
  title: string;
  message: string;
  isRead: boolean;
  createdAt: string;
}

export interface ActivityLogRecord {
  id: number;
  actorRole: 'teacher' | 'student';
  actorName: string;
  action: string;
  details: string;
  classLevel?: string | null;
  createdAt: string;
}

export interface TeacherDashboardData {
  today: string;
  currentMonth: string;
  totalStudents: number;
  class9Students: number;
  class10Students: number;
  todayAttendance: {
    present: number;
    absent: number;
    unmarked: number;
    total: number;
    rate: number;
  };
  monthlyFees: {
    totalExpected: number;
    totalCollected: number;
    pendingFees: number;
    paidCount: number;
    partialCount: number;
    pendingCount: number;
    dueCycleStudents: number;
  };
  classBreakdown: {
    class9: { students: number; presentToday: number; absentToday: number; collected: number; pending: number; notes: number; exams: number };
    class10: { students: number; presentToday: number; absentToday: number; collected: number; pending: number; notes: number; exams: number };
  };
  subjectCounts?: Record<Subject, { total: number; class9: number; class10: number; presentToday: number }>;
  monthlyTrend: Array<{ month: string; label: string; collected: number; expected: number }>;
  attendanceTrend: Array<{ date: string; label: string; present: number; absent: number }>;
  recentActivities: ActivityLogRecord[];
}

export interface StudentDashboardData {
  today: string;
  currentMonth: string;
  student: StudentProfile;
  todayAttendance: AttendanceRecord | null;
  todayAttendanceRecords?: AttendanceRecord[];
  subjectAttendance?: SubjectAttendanceStat[];
  attendanceSummary: {
    monthPresent: number;
    monthAbsent: number;
    overallPresent: number;
    overallAbsent: number;
    attendancePercent: number;
    completedCycles: number;
    currentCycleDays: number;
    daysToNextFee: number;
  };
  feeStatus: StudentFeeSummary;
  availableNotesCount: number;
  availableExamsCount: number;
  recentNotes: StudyNoteRecord[];
  recentExams: ExamRecord[];
  mediaLinks: MediaLinkRecord[];
  unreadNotifications: number;
}

export interface AppApkInfo {
  configured: boolean;
  url: string | null;
  versionLabel: string | null;
  notes: string | null;
  updatedAt: string | null;
}

export interface AiQuizGenerateRequest {
  classLevel: ClassLevel;
  subject: Subject;
  topic: string;
  examType: ExamType;
  difficulty: 'Easy' | 'Medium' | 'Hard';
  questionCount: number;
  language: 'English' | 'Assamese' | 'Hindi';
  includeDescriptive?: boolean;
}

export interface AiQuizGeneratedResult {
  title: string;
  instructions: string;
  durationMinutes: number;
  passingMarks: number;
  questions: ExamQuestionRecord[];
}

export interface ProgressReportExamItem {
  examId: number;
  title: string;
  subject: Subject;
  examType: ExamType;
  date: string;
  totalMarks: number;
  passingMarks: number;
  scoredMarks: number;
  percentage: number;
  grade: string;
  gradingStatus: 'graded' | 'pending_review';
  rank?: number | null;
  totalParticipants?: number | null;
  teacherFeedback?: string | null;
}

export interface ProgressReportCardData {
  month: string;
  generatedAt: string;
  student: {
    id: number;
    studentCode: string;
    fullName: string;
    fatherName: string;
    phone: string;
    classLevel: ClassLevel;
    subjects: Subject[];
    joiningDate: string;
    batchName?: string | null;
    classTime?: string | null;
  };
  attendance: {
    presentDays: number;
    absentDays: number;
    totalClasses: number;
    attendancePercent: number;
    overallPresentDays: number;
    subjectBreakdown: Array<{
      subject: Subject;
      present: number;
      absent: number;
      total: number;
      percent: number;
    }>;
  };
  exams: ProgressReportExamItem[];
  examSummary: {
    totalExamsTaken: number;
    totalMarksPossible: number;
    totalMarksScored: number;
    averagePercent: number;
    overallGrade: string;
    classRank?: number | null;
    classTotalStudents?: number | null;
  };
  defaultRemarks: string;
  teacherRemarks?: string;
}

export interface ExamLeaderboardEntry {
  rank: number;
  studentId: number;
  studentCode: string;
  studentName: string;
  classLevel: ClassLevel;
  examsCount: number;
  totalScore: number;
  maxMarks: number;
  percentage: number;
  gradingStatus?: 'graded' | 'pending_review';
  submittedAt?: string | null;
  pointsAheadOfNext: number;
  nextStudentName: string | null;
  pointsBehindLeader: number;
  aheadOfCount: number;
  isCurrentStudent?: boolean;
}

export interface ExamLeaderboardResponse {
  scope: 'exam' | 'overall';
  title: string;
  classLevel: string;
  subject?: string;
  maxMarks?: number;
  examId?: number;
  totalParticipants: number;
  entries: ExamLeaderboardEntry[];
}

export interface StudentFullProfileData {
  student: StudentProfile;
  attendance: {
    overallPresent: number;
    overallAbsent: number;
    overallTotal: number;
    overallPercent: number;
    currentMonth: string;
    monthPresent: number;
    monthAbsent: number;
    monthTotal: number;
    monthPercent: number;
    monthlyTrend: Array<{
      month: string;
      label: string;
      present: number;
      absent: number;
      percent: number;
    }>;
    subjectBreakdown: Array<{
      subject: Subject;
      present: number;
      absent: number;
      total: number;
      percent: number;
    }>;
    recentHistory: AttendanceRecord[];
  };
  fees: StudentFeeSummary | null;
  exams: {
    totalTaken: number;
    totalMarksPossible: number;
    totalMarksScored: number;
    averagePercent: number;
    overallGrade: string;
    classRank: number | null;
    classTotalStudents: number | null;
    items: ProgressReportExamItem[];
  };
}


