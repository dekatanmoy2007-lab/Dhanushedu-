import { relations } from 'drizzle-orm';
import {
  boolean,
  index,
  integer,
  pgTable,
  serial,
  text,
  timestamp,
  uniqueIndex,
} from 'drizzle-orm/pg-core';

export const teachers = pgTable('teachers', {
  id: serial('id').primaryKey(),
  uid: text('uid').notNull().unique(), // Firebase Auth UID
  email: text('email').notNull(),
  name: text('name').notNull(),
  phone: text('phone'),
  permanentTeacherId: text('permanent_teacher_id'), // Permanent Teacher Login ID (e.g. DTC-ADMIN-01)
  passwordHash: text('password_hash'), // Optional scrypt salt:hash for Teacher ID login
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const teacherSessions = pgTable(
  'teacher_sessions',
  {
    id: serial('id').primaryKey(),
    teacherId: integer('teacher_id')
      .notNull()
      .references(() => teachers.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('teacher_sessions_teacher_idx').on(table.teacherId)],
);

export const students = pgTable(
  'students',
  {
    id: serial('id').primaryKey(),
    studentCode: text('student_code').notNull().unique(), // e.g., DTC-9-001
    fullName: text('full_name').notNull(),
    fatherName: text('father_name').notNull(),
    phone: text('phone').notNull(),
    classLevel: text('class_level').notNull(), // 'Class 9' | 'Class 10'
    subjects: text('subjects').array().notNull(), // ['English', 'Mathematics', 'Science']
    joiningDate: text('joining_date').notNull(), // YYYY-MM-DD
    monthlyFee: integer('monthly_fee').notNull(), // INR
    username: text('username').notNull().unique(),
    passwordHash: text('password_hash').notNull(), // scrypt salt:hash
    active: boolean('active').notNull().default(true),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('students_class_level_idx').on(table.classLevel)],
);

export const studentSessions = pgTable(
  'student_sessions',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    tokenHash: text('token_hash').notNull().unique(),
    expiresAt: timestamp('expires_at').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('student_sessions_student_idx').on(table.studentId)],
);

export const attendance = pgTable(
  'attendance',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    classLevel: text('class_level').notNull(), // 'Class 9' | 'Class 10'
    subject: text('subject').notNull().default('All Subjects'), // 'English' | 'Mathematics' | 'Science' | 'All Subjects'
    date: text('date').notNull(), // YYYY-MM-DD (IST)
    status: text('status').notNull(), // 'Present' | 'Absent'
    markedBy: text('marked_by').notNull(), // 'student' | 'teacher'
    markedAt: timestamp('marked_at').defaultNow().notNull(),
    note: text('note'),
  },
  (table) => [
    uniqueIndex('attendance_student_date_subject_uidx').on(table.studentId, table.date, table.subject),
    index('attendance_class_date_subject_idx').on(table.classLevel, table.date, table.subject),
  ],
);

export const monthlyFeeBills = pgTable(
  'monthly_fee_bills',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    billingMonth: text('billing_month').notNull(), // YYYY-MM
    totalFee: integer('total_fee').notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('monthly_fee_bills_student_month_uidx').on(table.studentId, table.billingMonth)],
);

export const feePayments = pgTable(
  'fee_payments',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    classLevel: text('class_level').notNull(),
    billingMonth: text('billing_month').notNull(), // YYYY-MM
    amount: integer('amount').notNull(),
    paymentDate: text('payment_date').notNull(), // YYYY-MM-DD
    paymentMethod: text('payment_method').notNull().default('Cash'), // 'Cash' | 'UPI' | 'Bank Transfer'
    receiptNo: text('receipt_no').notNull().unique(),
    remarks: text('remarks'),
    recordedByTeacherId: integer('recorded_by_teacher_id').references(() => teachers.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [
    index('fee_payments_student_month_idx').on(table.studentId, table.billingMonth),
    index('fee_payments_month_idx').on(table.billingMonth),
  ],
);

export const studyNotes = pgTable(
  'study_notes',
  {
    id: serial('id').primaryKey(),
    classLevel: text('class_level').notNull(), // 'Class 9' | 'Class 10'
    subject: text('subject').notNull(), // 'English' | 'Mathematics' | 'Science'
    chapter: text('chapter').notNull(),
    topic: text('topic').notNull(),
    description: text('description'),
    contentText: text('content_text'),
    fileName: text('file_name'),
    fileMime: text('file_mime'),
    fileSize: integer('file_size'),
    fileDataBase64: text('file_data_base64'),
    isPublished: boolean('is_published').notNull().default(true),
    uploadedByTeacherId: integer('uploaded_by_teacher_id').references(() => teachers.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('study_notes_class_subject_idx').on(table.classLevel, table.subject)],
);

export const notifications = pgTable(
  'notifications',
  {
    id: serial('id').primaryKey(),
    recipientType: text('recipient_type').notNull(), // 'all' | 'class_9' | 'class_10' | 'student' | 'teacher'
    studentId: integer('student_id').references(() => students.id, { onDelete: 'cascade' }),
    category: text('category').notNull(), // 'note' | 'attendance' | 'fee' | 'announcement'
    title: text('title').notNull(),
    message: text('message').notNull(),
    createdAt: timestamp('created_at').defaultNow().notNull(),
  },
  (table) => [index('notifications_recipient_idx').on(table.recipientType, table.studentId)],
);

export const notificationReads = pgTable(
  'notification_reads',
  {
    id: serial('id').primaryKey(),
    notificationId: integer('notification_id')
      .notNull()
      .references(() => notifications.id, { onDelete: 'cascade' }),
    readerKey: text('reader_key').notNull(), // 'teacher:<id>' | 'student:<id>'
    readAt: timestamp('read_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('notification_reads_uidx').on(table.notificationId, table.readerKey)],
);

export const activityLogs = pgTable('activity_logs', {
  id: serial('id').primaryKey(),
  actorRole: text('actor_role').notNull(), // 'teacher' | 'student'
  actorName: text('actor_name').notNull(),
  action: text('action').notNull(),
  details: text('details').notNull(),
  classLevel: text('class_level'),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

export const feeCycleNotices = pgTable(
  'fee_cycle_notices',
  {
    id: serial('id').primaryKey(),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    cycleNumber: integer('cycle_number').notNull(), // 1 = 12 days, 2 = 24 days, ...
    presentCount: integer('present_count').notNull(),
    notifiedAt: timestamp('notified_at').defaultNow().notNull(),
  },
  (table) => [uniqueIndex('fee_cycle_notices_student_cycle_uidx').on(table.studentId, table.cycleNumber)],
);

export const exams = pgTable(
  'exams',
  {
    id: serial('id').primaryKey(),
    classLevel: text('class_level').notNull(), // 'Class 9' | 'Class 10'
    subject: text('subject').notNull(), // 'English' | 'Mathematics' | 'Science'
    examType: text('exam_type').notNull(), // 'MCQ Quiz' | 'Full Marks Exam' | 'Class Test'
    title: text('title').notNull(),
    instructions: text('instructions'),
    durationMinutes: integer('duration_minutes').notNull().default(30),
    totalMarks: integer('total_marks').notNull().default(0),
    passingMarks: integer('passing_marks').notNull().default(0),
    isPublished: boolean('is_published').notNull().default(true),
    resultsPublished: boolean('results_published').notNull().default(true),
    createdByTeacherId: integer('created_by_teacher_id').references(() => teachers.id, {
      onDelete: 'set null',
    }),
    createdAt: timestamp('created_at').defaultNow().notNull(),
    updatedAt: timestamp('updated_at').defaultNow().notNull(),
  },
  (table) => [index('exams_class_subject_idx').on(table.classLevel, table.subject)],
);

export const examQuestions = pgTable(
  'exam_questions',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    questionOrder: integer('question_order').notNull().default(0),
    questionType: text('question_type').notNull(), // 'mcq' | 'descriptive'
    questionText: text('question_text').notNull(),
    options: text('options').array(), // 4 options for MCQ
    correctOptionIndex: integer('correct_option_index'), // 0..3 for MCQ
    marks: integer('marks').notNull().default(1),
  },
  (table) => [index('exam_questions_exam_idx').on(table.examId)],
);

export const examSubmissions = pgTable(
  'exam_submissions',
  {
    id: serial('id').primaryKey(),
    examId: integer('exam_id')
      .notNull()
      .references(() => exams.id, { onDelete: 'cascade' }),
    studentId: integer('student_id')
      .notNull()
      .references(() => students.id, { onDelete: 'cascade' }),
    answersJson: text('answers_json').notNull(),
    mcqScore: integer('mcq_score').notNull().default(0),
    manualScore: integer('manual_score').notNull().default(0),
    totalScore: integer('total_score').notNull().default(0),
    questionMarksJson: text('question_marks_json'),
    gradingStatus: text('grading_status').notNull().default('graded'), // 'graded' | 'pending_review'
    teacherFeedback: text('teacher_feedback'),
    submittedAt: timestamp('submitted_at').defaultNow().notNull(),
  },
  (table) => [
    uniqueIndex('exam_submissions_exam_student_uidx').on(table.examId, table.studentId),
    index('exam_submissions_student_idx').on(table.studentId),
  ],
);

export const mediaLinks = pgTable('media_links', {
  id: serial('id').primaryKey(),
  platform: text('platform').notNull(), // 'YouTube' | 'WhatsApp' | 'Instagram' | 'Facebook' | 'Telegram' | 'Website' | 'Other'
  title: text('title').notNull(),
  url: text('url').notNull(),
  description: text('description'),
  sortOrder: integer('sort_order').notNull().default(0),
  createdAt: timestamp('created_at').defaultNow().notNull(),
});

// Relations
export const studentsRelations = relations(students, ({ many }) => ({
  attendance: many(attendance),
  payments: many(feePayments),
  bills: many(monthlyFeeBills),
  sessions: many(studentSessions),
  submissions: many(examSubmissions),
  feeCycleNotices: many(feeCycleNotices),
}));

export const attendanceRelations = relations(attendance, ({ one }) => ({
  student: one(students, {
    fields: [attendance.studentId],
    references: [students.id],
  }),
}));

export const feePaymentsRelations = relations(feePayments, ({ one }) => ({
  student: one(students, {
    fields: [feePayments.studentId],
    references: [students.id],
  }),
}));

export const examsRelations = relations(exams, ({ many }) => ({
  questions: many(examQuestions),
  submissions: many(examSubmissions),
}));

export const examQuestionsRelations = relations(examQuestions, ({ one }) => ({
  exam: one(exams, {
    fields: [examQuestions.examId],
    references: [exams.id],
  }),
}));

export const examSubmissionsRelations = relations(examSubmissions, ({ one }) => ({
  exam: one(exams, {
    fields: [examSubmissions.examId],
    references: [exams.id],
  }),
  student: one(students, {
    fields: [examSubmissions.studentId],
    references: [students.id],
  }),
}));
