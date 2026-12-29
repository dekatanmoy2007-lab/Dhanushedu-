import React, { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react';

export type AppLanguage = 'en' | 'as' | 'hi';

const STORAGE_KEY = 'dtc_app_language';

function readStoredLanguage(): AppLanguage {
  try {
    const val = typeof window !== 'undefined' ? window.localStorage.getItem(STORAGE_KEY) : null;
    if (val === 'as' || val === 'hi') return val;
    return 'en';
  } catch {
    return 'en';
  }
}

export const TRANSLATIONS = {
  // Common
  'common.loadingCenter': {
    en: 'Loading Dhanush Tuition Center...',
    as: 'ধনুষ টিউচন চেণ্টাৰ লোড হৈ আছে...',
    hi: 'धनुष ट्यूशन सेंटर लोड हो रहा है...',
  },
  'common.signOut': { en: 'Sign Out', as: 'লগ আউট', hi: 'लॉग आउट' },
  'common.language': { en: 'Language', as: 'ভাষা', hi: 'भाषा' },
  'common.messageLanguage': { en: 'Message Language', as: 'বাৰ্তাৰ ভাষা', hi: 'संदेश भाषा' },
  'common.english': { en: 'English', as: 'English', hi: 'English' },
  'common.assamese': { en: 'অসমীয়া', as: 'অসমীয়া', hi: 'অসমীয়া' },
  'common.hindi': { en: 'हिन्दी', as: 'हिन्दी', hi: 'हिन्दी' },
  'common.searchStudent': {
    en: 'Search student name or ID...',
    as: 'ছাত্ৰৰ নাম বা আইডি বিচাৰক...',
    hi: 'छात्र का नाम या आईडी खोजें...',
  },
  'common.exportExcel': { en: 'Export Excel', as: 'এক্সেল ডাউনলোড', hi: 'एक्सेल डाउनलोड' },
  'common.done': { en: 'Done', as: 'সম্পন্ন', hi: 'पूर्ण' },
  'common.close': { en: 'Close', as: 'বন্ধ কৰক', hi: 'बंद करें' },
  'common.cancel': { en: 'Cancel', as: 'বাতিল কৰক', hi: 'रद्द करें' },
  'common.copy': { en: 'Copy', as: 'কপি কৰক', hi: 'कॉपी करें' },
  'common.copied': { en: 'Copied', as: "কপি হ'ল", hi: 'कॉपी हो गया' },
  'common.sendWhatsApp': { en: 'Send on WhatsApp', as: 'হোৱাটছএপত পঠিয়াওক', hi: 'व्हाट्सएप पर भेजें' },
  'common.sendSms': { en: 'Send Text SMS', as: 'এছএমএছ পঠিয়াওক', hi: 'एसएमएस भेजें' },
  'common.whatsApp': { en: 'WhatsApp', as: 'হোৱাটছএপ', hi: 'व्हाट्सएप' },
  'common.sms': { en: 'SMS', as: 'এছএমএছ', hi: 'एसएमएस' },
  'common.call': { en: 'Call', as: 'কল কৰক', hi: 'कॉल करें' },
  'common.present': { en: 'Present', as: 'উপস্থিত', hi: 'उपस्थित' },
  'common.absent': { en: 'Absent', as: 'অনুপস্থিত', hi: 'अनुपस्थित' },
  'common.notMarked': { en: 'Not marked', as: 'চিহ্নিত হোৱা নাই', hi: 'दर्ज नहीं' },
  'common.allClasses': { en: 'All Classes', as: 'সকলো শ্ৰেণী', hi: 'सभी कक्षाएं' },
  'common.allSubjects': { en: 'All Subjects', as: 'সকলো বিষয়', hi: 'सभी विषय' },
  'common.allBatches': { en: 'All Batches', as: 'সকলো বেচ', hi: 'सभी बैच' },
  'common.allTimings': { en: 'All Timings', as: 'সকলো সময়', hi: 'सभी समय' },
  'common.allStatus': { en: 'All Status', as: 'সকলো স্থিতি', hi: 'सभी स्थिति' },
  'common.open': { en: 'Open', as: 'খোলক', hi: 'खोलें' },
  'common.download': { en: 'Download', as: 'ডাউনলোড', hi: 'डाउनलोड' },
  'common.view': { en: 'View', as: 'চাওক', hi: 'देखें' },
  'common.clearFilters': { en: 'Clear Filters', as: 'ফিল্টাৰ মচক', hi: 'फ़िल्टर हटाएं' },
  'common.clearSearch': { en: 'Clear Search', as: 'সন্ধান মচক', hi: 'खोज साफ़ करें' },
  'common.saving': { en: 'Saving...', as: 'সংৰক্ষণ হৈ আছে...', hi: 'सेव हो रहा है...' },
  'common.sending': { en: 'Sending...', as: 'পঠিয়াই থকা হৈছে...', hi: 'भेजा जा रहा है...' },

  // Navigation & Titles (Teacher)
  'nav.dashboard': { en: 'Dashboard', as: "ডেশ্বব'ৰ্ড", hi: 'डैशबोर्ड' },
  'nav.allStudents': { en: 'All Students', as: 'সকলো ছাত্ৰ-ছাত্ৰী', hi: 'सभी छात्र' },
  'nav.attendance': { en: 'Attendance', as: 'উপস্থিতি', hi: 'उपस्थिति' },
  'nav.fees': { en: 'Fees & Cycles', as: 'মাচুল আৰু চক্ৰ', hi: 'फीस और चक्र' },
  'nav.notes': { en: 'Study Notes', as: 'অধ্যয়ন নোটছ', hi: 'अध्ययन नोट्स' },
  'nav.exams': { en: 'Exams & Quizzes', as: 'পৰীক্ষা আৰু কুইজ', hi: 'परीक्षा और क्विज़' },
  'nav.pyq': { en: 'PYQ Papers', as: 'পূৰ্ববৰ্তী প্ৰশ্নকাকত (PYQ)', hi: 'पिछले प्रश्नपत्र (PYQ)' },
  'nav.faculty': { en: 'Faculty Members', as: 'শিক্ষকমণ্ডলী', hi: 'शिक्षक मंडल' },
  'nav.catalog': { en: 'Classes & Subjects', as: 'শ্ৰেণী আৰু বিষয়', hi: 'कक्षा और विषय' },
  'nav.mediaLinks': { en: 'Media Links', as: 'মিডিয়া লিংক', hi: 'मीडिया लिंक' },
  'nav.reports': { en: 'Reports', as: 'প্ৰতিবেদন', hi: 'रिपोर्ट' },
  'nav.notifications': { en: 'Notifications', as: 'জাননী', hi: 'सूचनाएं' },
  'nav.security': { en: 'Security & App', as: 'সুৰক্ষা আৰু এপ', hi: 'सुरक्षा और ऐप' },

  'title.teacherDashboard': { en: 'Teacher Dashboard', as: "শিক্ষক ডেশ্বব'ৰ্ড", hi: 'शिक्षक डैशबोर्ड' },
  'title.students': { en: 'Student Management', as: 'ছাত্ৰ-ছাত্ৰী ব্যৱস্থাপনা', hi: 'छात्र प्रबंधन' },
  'title.attendance': { en: 'Attendance Management', as: 'উপস্থিতি ব্যৱস্থাপনা', hi: 'उपस्थिति प्रबंधन' },
  'title.fees': { en: 'Fees & 12-Day Cycle Ledger', as: 'মাচুল আৰু ১২ দিনীয়া চক্ৰ', hi: 'फीस और 12-दिन का चक्र' },
  'title.notes': { en: 'Study Notes Library', as: 'অধ্যয়ন নোটছ ভঁৰাল', hi: 'अध्ययन नोट्स लाइब्रेरी' },
  'title.exams': { en: 'Exams & Quizzes', as: 'পৰীক্ষা আৰু কুইজ', hi: 'परीक्षा और क्विज़' },
  'title.pyq': { en: 'Previous Year Questions (PYQ)', as: 'পূৰ্ববৰ্তী বৰ্ষৰ প্ৰশ্নকাকত (PYQ)', hi: 'पिछले वर्षों के प्रश्नपत्र (PYQ)' },
  'title.faculty': { en: 'Faculty Members Directory', as: 'শিক্ষকমণ্ডলী তালিকা', hi: 'शिक्षक सूची' },
  'title.catalog': { en: 'Classes & Subjects', as: 'শ্ৰেণী আৰু বিষয়সমূহ', hi: 'कक्षाएं और विषय' },
  'title.mediaLinks': { en: 'Teacher Media Links', as: 'শিক্ষকৰ মিডিয়া লিংকসমূহ', hi: 'शिक्षक मीडिया लिंक' },
  'title.reports': { en: 'Reports & Analytics', as: 'প্ৰতিবেদন আৰু বিশ্লেষণ', hi: 'रिपोर्ट और विश्लेषण' },
  'title.notifications': { en: 'Notifications & Announcements', as: 'জাননী আৰু ঘোষণা', hi: 'सूचनाएं और घोषणाएं' },
  'title.security': { en: 'Security & Android App', as: 'সুৰক্ষা আৰু এণ্ড্ৰইড এপ', hi: 'सुरक्षा और एंड्रॉइड ऐप' },

  // Navigation & Titles (Student)
  'snav.dashboard': { en: 'My Dashboard', as: "মোৰ ডেশ্বব'ৰ্ড", hi: 'मेरा डैशबोर्ड' },
  'snav.attendance': { en: 'My Attendance', as: 'মোৰ উপস্থিতি', hi: 'मेरी उपस्थिति' },
  'snav.notes': { en: 'Study Notes', as: 'অধ্যয়ন নোটছ', hi: 'अध्ययन नोट्स' },
  'snav.exams': { en: 'Exams & Quizzes', as: 'পৰীক্ষা আৰু কুইজ', hi: 'परीक्षा और क्विज़' },
  'snav.pyq': { en: 'PYQ Papers', as: 'প্ৰশ্নকাকত (PYQ)', hi: 'प्रश्नपत्र (PYQ)' },
  'snav.fees': { en: 'Fee Status', as: 'মাচুলৰ স্থিতি', hi: 'फीस स्थिति' },
  'snav.faculty': { en: 'Faculty', as: 'শিক্ষকমণ্ডলী', hi: 'शिक्षक' },
  'snav.notifications': { en: 'Notifications', as: 'জাননী', hi: 'सूचनाएं' },
  'snav.profile': { en: 'My Profile', as: "মোৰ প্ৰ'ফাইল", hi: 'मेरी प्रोफ़ाइल' },

  'stitle.dashboard': { en: 'Student Dashboard', as: "ছাত্ৰ-ছাত্ৰী ডেশ্বব'ৰ্ড", hi: 'छात्र डैशबोर्ड' },
  'stitle.attendance': { en: 'My Attendance', as: 'মোৰ উপস্থিতি', hi: 'मेरी उपस्थिति' },
  'stitle.fees': { en: 'My Fee Status (12-Day Cycle)', as: 'মোৰ মাচুলৰ স্থিতি (১২ দিনীয়া চক্ৰ)', hi: 'मेरी फीस स्थिति (12-दिन का चक्र)' },
  'stitle.faculty': { en: 'Faculty Members', as: 'শিক্ষকমণ্ডলী', hi: 'शिक्षक मंडल' },
  'stitle.notifications': { en: 'Notifications', as: 'জাননীসমূহ', hi: 'सूचनाएं' },
  'stitle.profile': { en: 'My Profile', as: "মোৰ প্ৰ'ফাইল", hi: 'मेरी प्रोफ़ाइल' },

  // Roles & Shell
  'role.teacherAdmin': { en: 'Teacher / Admin', as: 'শিক্ষক / এডমিন', hi: 'शिक्षक / एडमिन' },
  'role.student': { en: 'Student', as: 'ছাত্ৰ-ছাত্ৰী', hi: 'छात्र' },

  // Login Page
  'login.heroTitle': {
    en: 'Focused academic coaching for Class 1 to Class 10.',
    as: 'প্ৰথম শ্ৰেণীৰ পৰা দশম শ্ৰেণীলৈ নিখুঁত শৈক্ষিক পাঠদান।',
    hi: 'कक्षा 1 से कक्षा 10 तक उत्कृष्ट शैक्षणिक कोचिंग।',
  },
  'login.heroDesc': {
    en: 'Subject-wise attendance, 12-day tuition fee cycles, chapter-wise study notes, MCQ quizzes & full marks exams, and progress reports in one portal.',
    as: "বিষয়ভিত্তিক উপস্থিতি, ১২ দিনীয়া মাচুল চক্ৰ, অধ্যায়ভিত্তিক নোটছ, কুইজ আৰু পূৰ্ণ মানৰ পৰীক্ষা — সকলো একেটা প'ৰ্টেলত।",
    hi: 'विषयवार उपस्थिति, 12-दिन का फीस चक्र, अध्यायवार अध्ययन नोट्स, MCQ क्विज़ और पूर्ण अंक परीक्षाएं — सब एक ही पोर्टल में।',
  },
  'login.classesOffered': { en: 'Classes Offered', as: 'প্ৰদান কৰা শ্ৰেণীসমূহ', hi: 'उपलब्ध कक्षाएं' },
  'login.classesRange': {
    en: 'Class 1 to 10',
    as: 'প্ৰথম শ্ৰেণীৰ পৰা দশম শ্ৰেণীলৈ (১-১০)',
    hi: 'कक्षा 1 से 10 तक',
  },
  'login.class1to5': { en: 'Class 1 to 5', as: 'শ্ৰেণী ১ ৰ পৰা ৫', hi: 'कक्षा 1 से 5' },
  'login.class1to5Subjects': { en: 'All Subjects', as: 'সকলো বিষয়', hi: 'सभी विषय' },
  'login.class6to10': { en: 'Class 6 to 10', as: 'শ্ৰেণী ৬ ৰ পৰা ১০', hi: 'कक्षा 6 से 10' },
  'login.class6to10Subjects': {
    en: 'Mathematics · Science · English · Advanced Maths',
    as: 'গণিত · বিজ্ঞান · ইংৰাজী · উচ্চ গণিত',
    hi: 'गणित · विज्ञान · अंग्रेज़ी · उच्च गणित',
  },
  'login.contactDesk': { en: 'Contact Desk', as: 'যোগাযোগ নম্বৰ', hi: 'संपर्क नंबर' },
  'login.portalAccess': { en: 'Portal Access', as: "প'ৰ্টেল প্ৰৱেশ", hi: 'पोर्टल प्रवेश' },
  'login.heading': { en: 'Sign in to your account', as: 'আপোনাৰ একাউণ্টত ছাইন ইন কৰক', hi: 'अपने खाते में साइन इन करें' },
  'login.subheading': {
    en: 'Choose your role below to continue. You stay signed in until you log out.',
    as: 'আগবাঢ়িবলৈ তলত আপোনাৰ ভূমিকা বাছনি কৰক। লগ আউট নকৰালৈকে লগইন হৈ থাকিব।',
    hi: 'आगे बढ़ने के लिए अपनी भूमिका चुनें। लॉग आउट करने तक आप साइन इन रहेंगे।',
  },
  'login.studentPortal': { en: 'Student Portal', as: "ছাত্ৰ-ছাত্ৰী প'ৰ্টেল", hi: 'छात्र पोर्टल' },
  'login.teacherAdmin': { en: 'Teacher / Admin', as: 'শিক্ষক / এডমিন', hi: 'शिक्षक / एडमिन' },
  'login.studentUsername': { en: 'Student Username', as: 'ছাত্ৰৰ ইউজাৰনেম', hi: 'छात्र यूज़रनेम' },
  'login.password': { en: 'Password', as: 'পাছৱৰ্ড', hi: 'पासवर्ड' },
  'login.passwordPlaceholder': { en: 'Enter your password', as: 'আপোনাৰ পাছৱৰ্ড লিখক', hi: 'अपना पासवर्ड दर्ज करें' },
  'login.signInStudent': { en: 'Sign In as Student', as: 'ছাত্ৰ হিচাপে ছাইন ইন কৰক', hi: 'छात्र के रूप में साइन इन करें' },
  'login.signingIn': { en: 'Signing in...', as: 'ছাইন ইন হৈ আছে...', hi: 'साइन इन हो रहा है...' },
  'login.teacherRegisteredOnly': {
    en: 'Teacher-Registered Accounts Only:',
    as: 'কেৱল শিক্ষকে পঞ্জীয়ন কৰা একাউণ্ট:',
    hi: 'केवल शिक्षक द्वारा पंजीकृत खाते:',
  },
  'login.teacherRegisteredDesc': {
    en: 'New admissions are registered by the teacher. Your username and password will be sent to your WhatsApp/SMS number. Contact:',
    as: "নতুন নামভৰ্তি কেৱল শিক্ষকেহে কৰে। আপোনাৰ ইউজাৰনেম আৰু পাছৱৰ্ড হোৱাটছএপ/এছএমএছত পঠোৱা হ'ব। যোগাযোগ:",
    hi: 'नए प्रवेश शिक्षक द्वारा पंजीकृत किए जाते हैं। आपका यूज़रनेम और पासवर्ड व्हाट्सएप/एसएमएस पर भेजा जाएगा। संपर्क:',
  },
  'login.lockedTeacherTitle': {
    en: 'Permanently Locked Teacher Access:',
    as: 'স্থায়ীভাৱে সুৰক্ষিত শিক্ষক প্ৰৱেশ:',
    hi: 'स्थायी रूप से सुरक्षित शिक्षक प्रवेश:',
  },
  'login.lockedTeacherDesc': {
    en: "Only the center's single authorized Teacher account can sign in here. Students cannot access the Teacher Dashboard.",
    as: "কেৱল অনুমোদিত শিক্ষক একাউণ্টেহে ইয়াত প্ৰৱেশ কৰিব পাৰিব। ছাত্ৰ-ছাত্ৰীয়ে শিক্ষক ডেশ্বব'ৰ্ড খুলিব নোৱাৰে।",
    hi: 'केवल अधिकृत शिक्षक खाता ही यहां साइन इन कर सकता है। छात्र शिक्षक डैशबोर्ड नहीं खोल सकते।',
  },
  'login.continueGoogle': { en: 'Continue with Google', as: 'Google ৰে আগবাঢ়ক', hi: 'Google से आगे बढ़ें' },
  'login.connecting': { en: 'Connecting...', as: 'সংযোগ হৈ আছে...', hi: 'कनेक्ट हो रहा है...' },
  'login.orPermTeacherId': {
    en: 'Or sign in with Permanent Teacher ID',
    as: 'অথবা স্থায়ী শিক্ষক আইডিৰে ছাইন ইন কৰক',
    hi: 'या स्थायी शिक्षक आईडी से साइन इन करें',
  },
  'login.permTeacherId': { en: 'Permanent Teacher ID', as: 'স্থায়ী শিক্ষক আইডি', hi: 'स्थायी शिक्षक आईडी' },
  'login.enterPermTeacherId': { en: 'Enter permanent Teacher ID', as: 'স্থায়ী শিক্ষক আইডি লিখক', hi: 'स्थायी शिक्षक आईडी दर्ज करें' },
  'login.enterTeacherPwd': { en: 'Enter teacher password', as: 'শিক্ষক পাছৱৰ্ড লিখক', hi: 'शिक्षक पासवर्ड दर्ज करें' },
  'login.signInTeacherId': { en: 'Sign In with Teacher ID', as: 'শিক্ষক আইডিৰে ছাইন ইন কৰক', hi: 'शिक्षक आईडी से साइन इन करें' },
  'login.verifying': { en: 'Verifying...', as: 'পৰীক্ষা হৈ আছে...', hi: 'सत्यापित हो रहा है...' },
  'login.officialLinks': { en: 'Official Center Links', as: 'চৰকাৰী কেন্দ্ৰৰ লিংকসমূহ', hi: 'केंद्र के आधिकारिक लिंक' },

  // Attendance
  'att.dailyRegister': { en: 'Daily Register', as: 'দৈনিক হাজিৰা', hi: 'दैनिक रजिस्टर' },
  'att.monthlySummary': { en: 'Monthly Summary', as: 'মাহেকীয়া সাৰাংশ', hi: 'मासिक सारांश' },
  'att.subjectLabel': { en: 'Subject:', as: 'বিষয়:', hi: 'विषय:' },
  'att.batchLabel': { en: 'Batch:', as: 'বেচ:', hi: 'बैच:' },
  'att.timingLabel': { en: 'Timing:', as: 'সময়:', hi: 'समय:' },
  'att.groupBySchedule': {
    en: 'Group by Batch & Timing',
    as: 'বেচ আৰু সময় অনুসৰি ভাগ কৰক',
    hi: 'बैच और समय के अनुसार बांटें',
  },
  'att.markGroupPresent': {
    en: 'Mark Group Present',
    as: 'গোটটোক উপস্থিত চিহ্নিত কৰক',
    hi: 'समूह को उपस्थित करें',
  },
  'att.markAllPresent': {
    en: 'Mark All Present',
    as: 'সকলোকে উপস্থিত চিহ্নিত কৰক',
    hi: 'सभी को उपस्थित करें',
  },
  'att.markFilteredPresent': {
    en: 'Mark Filtered Present',
    as: 'বাছনি কৰাখিনিক উপস্থিত কৰক',
    hi: 'फ़िल्टर किए गए उपस्थित करें',
  },
  'att.unassigned': { en: 'Unassigned', as: 'নিৰ্ধাৰিত নহয়', hi: 'निर्धारित नहीं' },
  'att.noTiming': { en: 'No Timing', as: 'সময় নাই', hi: 'समय नहीं' },
  'att.studentId': { en: 'Student ID', as: 'ছাত্ৰ আইডি', hi: 'छात्र आईडी' },
  'att.studentName': { en: 'Student Name', as: 'ছাত্ৰৰ নাম', hi: 'छात्र का नाम' },
  'att.batchTiming': { en: 'Batch & Timing', as: 'বেচ আৰু সময়', hi: 'बैच और समय' },
  'att.class': { en: 'Class', as: 'শ্ৰেণী', hi: 'कक्षा' },
  'att.status': { en: 'Status', as: 'স্থিতি', hi: 'स्थिति' },
  'att.markedBy': { en: 'Marked By / Time', as: 'চিহ্নিতকৰ্তা / সময়', hi: 'दर्जकर्ता / समय' },
  'att.markAttendance': { en: 'Mark Attendance', as: 'উপস্থিতি চিহ্নিত কৰক', hi: 'उपस्थिति दर्ज करें' },
  'att.studentsLabel': { en: 'Students', as: 'ছাত্ৰ-ছাত্ৰী', hi: 'छात्र' },
  'att.viewLabel': { en: 'View', as: 'দৃশ্য', hi: 'दृश्य' },
  'att.yearlyReport': { en: 'Yearly Report', as: 'বাৰ্ষিক প্ৰতিবেদন', hi: 'वार्षिक रिपोर्ट' },
  'att.absentList': { en: 'Absent Students', as: 'অনুপস্থিত ছাত্ৰ', hi: 'अनुपस्थित छात्र' },
  'att.editHistory': { en: 'Edit History', as: 'সম্পাদনা ইতিহাস', hi: 'संपादन इतिहास' },
  'att.editAttendance': { en: 'Edit Attendance', as: 'উপস্থিতি সম্পাদনা', hi: 'उपस्थिति संपादित करें' },
  'att.deleteRecord': { en: 'Delete', as: 'মচক', hi: 'हटाएं' },
  'att.downloadPdf': { en: 'Download PDF', as: 'PDF ডাউনলোড', hi: 'PDF डाउनलोड' },
  'att.syncCloud': { en: 'Sync to Firestore', as: 'ক্লাউডত ছিংক কৰক', hi: 'क्लाउड में सिंक करें' },
  'att.backupCloud': { en: 'Backup to Cloud', as: 'ক্লাউড বেকআপ', hi: 'क्लाउड बैकअप' },
  'att.registeredStudents': { en: 'Registered', as: 'পঞ্জীয়নভুক্ত', hi: 'पंजीकृत' },
  'att.reasonPlaceholder': { en: 'Reason for edit (optional)', as: 'সলনিৰ কাৰণ (ঐচ্ছিক)', hi: 'बदलाव का कारण (वैकल्पिक)' },
  'att.admissionDate': { en: 'Admission Date', as: 'নামভৰ্তিৰ তাৰিখ', hi: 'प्रवेश तिथि' },
  'att.totalClasses': { en: 'Total Classes', as: 'মুঠ ক্লাছ', hi: 'कुल कक्षाएं' },

  // Fees & Cycles
  'fees.subjectRates': { en: 'Subject Rates', as: 'বিষয়ৰ মাচুল', hi: 'विषय शुल्क' },
  'fees.allStudentsTab': { en: 'All Students', as: 'সকলো ছাত্ৰ', hi: 'सभी छात्र' },
  'fees.completedCyclesTab': {
    en: 'Completed 12-Day Cycles',
    as: 'সম্পূৰ্ণ হোৱা ১২ দিনীয়া চক্ৰ',
    hi: 'पूर्ण 12-दिन के चक्र',
  },
  'fees.totalExpected': { en: 'Total Expected', as: 'মুঠ পাবলগীয়া', hi: 'कुल अपेक्षित' },
  'fees.totalCollected': { en: 'Total Collected', as: 'মুঠ সংগৃহীত', hi: 'कुल संग्रह' },
  'fees.pendingFees': { en: 'Pending Fees', as: 'বাকী থকা মাচুল', hi: 'बकाया फीस' },
  'fees.collectionRate': { en: 'Collection Rate', as: 'সংগ্ৰহৰ হাৰ', hi: 'संग्रह दर' },
  'fees.whatsAppReminder': { en: 'WhatsApp Reminder', as: 'হোৱাটছএপ সোঁৱৰণী', hi: 'व्हाट्सएप रिमाइंडर' },
  'fees.smsReminder': { en: 'SMS Reminder', as: 'এছএমএছ সোঁৱৰণী', hi: 'एसएमएस रिमाइंडर' },
  'fees.cycleNote': {
    en: '1 Cycle = 12 Present days. Unpaid cycles automatically carry forward to the next cycle.',
    as: '১ চক্ৰ = ১২ দিন উপস্থিতি। অপৰিশোধিত চক্ৰ স্বয়ংক্ৰিয়ভাৱে পৰৱৰ্তী চক্ৰলৈ যোগ হয়।',
    hi: '1 चक्र = 12 उपस्थिति दिन। बकाया चक्र अपने आप अगले चक्र में जुड़ जाते हैं।',
  },

  // Notifications
  'notif.newAnnouncement': { en: 'New Announcement', as: 'নতুন ঘোষণা', hi: 'नई घोषणा' },
  'notif.markAllRead': { en: 'Mark All Read', as: 'সকলো পঢ়া বুলি চিহ্নিত কৰক', hi: 'सभी पढ़ा हुआ चिह्नित करें' },
  'notif.shareTitle': {
    en: 'Send Announcement to WhatsApp / SMS',
    as: 'হোৱাটছএপ / এছএমএছত ঘোষণা পঠিয়াওক',
    hi: 'व्हाट्सएप / एसएमएस पर घोषणा भेजें',
  },
  'notif.messagePreview': { en: 'Message Preview', as: 'বাৰ্তাৰ পূৰ্বদৰ্শন', hi: 'संदेश पूर्वावलोकन' },
  'notif.allCaughtUp': { en: 'All caught up', as: 'সকলো পঢ়া হৈছে', hi: 'सब पढ़ लिया गया है' },

  // Student Dashboard
  'sd.welcomeBack': { en: 'Welcome back', as: 'পুনৰ স্বাগতম', hi: 'पुनः स्वागत है' },
  'sd.subjects': { en: 'Subjects', as: 'বিষয়সমূহ', hi: 'विषय' },
  'sd.attendanceRate': { en: 'Attendance Rate', as: 'উপস্থিতিৰ হাৰ', hi: 'उपस्थिति दर' },
  'sd.feeCycle': { en: '12-Day Fee Cycle', as: '১২ দিনীয়া মাচুল চক্ৰ', hi: '12-दिन का फीस चक्र' },
  'sd.feeStatus': { en: 'Fee Status', as: 'মাচুলৰ স্থিতি', hi: 'फीस स्थिति' },
  'sd.clear': { en: 'Clear', as: 'পৰিশোধিত', hi: 'चुकता' },
  'sd.due': { en: 'Due', as: 'বাকী আছে', hi: 'बकाया' },
  'sd.examsQuizzes': { en: 'Exams & Quizzes', as: 'পৰীক্ষা আৰু কুইজ', hi: 'परीक्षा और क्विज़' },
  'sd.todayNotMarked': { en: 'Today: Not Marked Yet', as: 'আজি: এতিয়াও চিহ্নিত হোৱা নাই', hi: 'आज: अभी दर्ज नहीं हुआ' },
  'sd.markedByTeacherOnly': { en: 'Marked by teacher only', as: 'কেৱল শিক্ষকে চিহ্নিত কৰে', hi: 'केवल शिक्षक द्वारा दर्ज' },
  'sd.availableNotes': { en: 'Available Study Notes', as: 'উপলব্ধ অধ্যয়ন নোটছ', hi: 'उपलब्ध अध्ययन नोट्स' },
  'sd.viewAll': { en: 'View All', as: 'সকলো চাওক', hi: 'सभी देखें' },
  'sd.openExams': { en: 'Open Exams', as: 'পৰীক্ষা খোলক', hi: 'परीक्षा खोलें' },
  'sd.connectTeacher': { en: 'Connect With Teacher', as: 'শিক্ষকৰ সৈতে যোগাযোগ কৰক', hi: 'शिक्षक से जुड़ें' },

  // Teacher Dashboard
  'td.totalStudents': { en: 'Total Students', as: 'মুঠ ছাত্ৰ-ছাত্ৰী', hi: 'कुल छात्र' },
  'td.presentToday': { en: 'Present Today', as: 'আজি উপস্থিত', hi: 'आज उपस्थित' },
  'td.absentToday': { en: 'Absent Today', as: 'আজি অনুপস্থিত', hi: 'आज अनुपस्थित' },
  'td.todaysAttendance': { en: "Today's Attendance", as: 'আজিৰ উপস্থিতি', hi: 'आज की उपस्थिति' },
  'td.feeCollection': { en: 'Fee Collection', as: 'মাচুল সংগ্ৰহ', hi: 'फीस संग्रह' },
  'td.pendingFees': { en: 'Pending Fees', as: 'বাকী থকা মাচুল', hi: 'बकाया फीस' },
  'td.recentActivity': { en: 'Recent Activities', as: 'শেহতীয়া কাৰ্যকলাপ', hi: 'हाल की गतिविधियां' },
  'td.addStudent': { en: 'Add Student', as: 'ছাত্ৰ যোগ কৰক', hi: 'छात्र जोड़ें' },
  'td.subjectWiseStudents': { en: 'Subject-Wise Total Students', as: 'বিষয়ভিত্তিক মুঠ ছাত্ৰ', hi: 'विषयवार कुल छात्र' },
} as const;

export type TranslationKey = keyof typeof TRANSLATIONS;

interface LanguageContextValue {
  lang: AppLanguage;
  setLang: (lang: AppLanguage) => void;
  t: (key: TranslationKey) => string;
}

const LanguageContext = createContext<LanguageContextValue | null>(null);

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [lang, setLangState] = useState<AppLanguage>(readStoredLanguage);

  const setLang = useCallback((next: AppLanguage) => {
    setLangState(next);
    try {
      window.localStorage.setItem(STORAGE_KEY, next);
    } catch {
      // ignore storage errors
    }
  }, []);

  useEffect(() => {
    if (typeof document !== 'undefined') {
      document.documentElement.lang = lang;
    }
  }, [lang]);

  const t = useCallback(
    (key: TranslationKey): string => {
      const entry = TRANSLATIONS[key];
      if (!entry) return key;
      return entry[lang] ?? entry.en;
    },
    [lang],
  );

  const value = useMemo(() => ({ lang, setLang, t }), [lang, setLang, t]);
  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageContextValue {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    return {
      lang: 'en',
      setLang: () => {},
      t: (key: TranslationKey) => TRANSLATIONS[key]?.en ?? key,
    };
  }
  return ctx;
}
