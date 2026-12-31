import { CENTER_INFO } from '../shared/types.ts';

export type MessageLanguage = 'en' | 'as' | 'hi';

export function normalizeIndianPhone(rawPhone: string | null | undefined): string {
  const digits = String(rawPhone ?? '').replace(/\D/g, '');
  if (!digits) return '';
  if (digits.length === 10) return `91${digits}`;
  if (digits.length === 11 && digits.startsWith('0')) return `91${digits.slice(1)}`;
  return digits;
}

export function buildWhatsAppUrl(phone: string | null | undefined, message: string): string {
  const normalized = normalizeIndianPhone(phone);
  const encoded = encodeURIComponent(message);
  if (!normalized) return `https://wa.me/?text=${encoded}`;
  return `https://wa.me/${normalized}?text=${encoded}`;
}

export function buildSmsUrl(phone: string | null | undefined, message: string): string {
  const digits = String(phone ?? '').replace(/[^\d+]/g, '');
  const encoded = encodeURIComponent(message);
  if (!digits) return `sms:?body=${encoded}`;
  return `sms:${digits}?body=${encoded}`;
}

export function buildCredentialsMessage(params: {
  studentName: string;
  studentCode: string;
  classLevel: string;
  subjects: string[];
  username: string;
  password: string;
  batchName?: string | null;
  classDays?: string | null;
  classTime?: string | null;
  monthlyFee?: number;
  subjectFees?: Record<string, number>;
  initialPaid?: number;
  receiptNo?: string | null;
  language?: MessageLanguage;
}): string {
  const lang = params.language ?? 'en';
  const scheduleParts = [params.batchName, params.classDays, params.classTime].filter(Boolean);
  const feeBreakdown = params.subjectFees
    ? params.subjects
        .filter((s) => Object.prototype.hasOwnProperty.call(params.subjectFees!, s))
        .map((s) => `${s}: Rs. ${Number(params.subjectFees![s] || 0).toLocaleString('en-IN')}`)
        .join(', ')
    : '';

  if (lang === 'as') {
    const lines = [
      `ধনুষ টিউচন চেণ্টাৰলৈ স্বাগতম!`,
      ``,
      `ছাত্ৰ-ছাত্ৰী: ${params.studentName} (${params.studentCode})`,
      `শ্ৰেণী: ${params.classLevel}`,
      `বিষয়সমূহ: ${params.subjects.join(', ')}`,
    ];
    if (feeBreakdown) {
      lines.push(`প্ৰতি বিষয়ৰ মাচুল (১২ দিন): ${feeBreakdown}`);
    }
    if (scheduleParts.length > 0) {
      lines.push(`বেচ আৰু সময়: ${scheduleParts.join(' | ')}`);
    }
    lines.push(
      ``,
      `ছাত্ৰ-ছাত্ৰী প'ৰ্টেলৰ লগইন বিৱৰণ:`,
      `ইউজাৰনেম: ${params.username}`,
      `পাছৱৰ্ড: ${params.password}`,
    );
    if (params.initialPaid && params.initialPaid > 0) {
      lines.push(
        ``,
        `প্ৰথম চক্ৰৰ নামভৰ্তি মাচুল পৰিশোধ: Rs. ${params.initialPaid.toLocaleString('en-IN')}${params.receiptNo ? ` (ৰচিদ: ${params.receiptNo})` : ''}`,
      );
    } else if (params.monthlyFee && params.monthlyFee > 0) {
      lines.push(``, `১২ দিন উপস্থিতিৰ মুঠ মাচুল: Rs. ${params.monthlyFee.toLocaleString('en-IN')}`);
    }
    lines.push(``, `অনুগ্ৰহ কৰি এই লগইন বিৱৰণ সুৰক্ষিতভাৱে ৰাখক। - ${CENTER_INFO.shortName}`);
    return lines.join('\n');
  }

  if (lang === 'hi') {
    const lines = [
      `धनुष ट्यूशन सेंटर में आपका स्वागत है!`,
      ``,
      `छात्र/छात्रा: ${params.studentName} (${params.studentCode})`,
      `कक्षा: ${params.classLevel}`,
      `विषय: ${params.subjects.join(', ')}`,
    ];
    if (feeBreakdown) {
      lines.push(`प्रति विषय शुल्क (12 दिन): ${feeBreakdown}`);
    }
    if (scheduleParts.length > 0) {
      lines.push(`बैच और समय: ${scheduleParts.join(' | ')}`);
    }
    lines.push(
      ``,
      `छात्र पोर्टल लॉगिन विवरण:`,
      `यूज़रनेम: ${params.username}`,
      `पासवर्ड: ${params.password}`,
    );
    if (params.initialPaid && params.initialPaid > 0) {
      lines.push(
        ``,
        `प्रथम चक्र प्रवेश शुल्क जमा: Rs. ${params.initialPaid.toLocaleString('en-IN')}${params.receiptNo ? ` (रसीद: ${params.receiptNo})` : ''}`,
      );
    } else if (params.monthlyFee && params.monthlyFee > 0) {
      lines.push(``, `12 उपस्थिति दिनों का कुल शुल्क: Rs. ${params.monthlyFee.toLocaleString('en-IN')}`);
    }
    lines.push(``, `कृपया यह लॉगिन विवरण सुरक्षित रखें। - ${CENTER_INFO.shortName}`);
    return lines.join('\n');
  }

  const lines = [
    `Welcome to ${CENTER_INFO.name}!`,
    ``,
    `Student: ${params.studentName} (${params.studentCode})`,
    `Class: ${params.classLevel}`,
    `Subjects: ${params.subjects.join(', ')}`,
  ];
  if (feeBreakdown) {
    lines.push(`Per-Subject Fee (12d): ${feeBreakdown}`);
  }
  if (scheduleParts.length > 0) {
    lines.push(`Batch & Timing: ${scheduleParts.join(' | ')}`);
  }
  lines.push(
    ``,
    `Student Portal Login Details:`,
    `Username: ${params.username}`,
    `Password: ${params.password}`,
  );
  if (params.initialPaid && params.initialPaid > 0) {
    lines.push(``, `1st Cycle Registration Fee Paid: Rs. ${params.initialPaid.toLocaleString('en-IN')}${params.receiptNo ? ` (Receipt: ${params.receiptNo})` : ''}`);
  } else if (params.monthlyFee && params.monthlyFee > 0) {
    lines.push(``, `Total Fee per 12 Present Days: Rs. ${params.monthlyFee.toLocaleString('en-IN')}`);
  }
  lines.push(``, `Please keep these login details safe. - ${CENTER_INFO.shortName}`);
  return lines.join('\n');
}

export function buildCycleReminderMessage(params: {
  studentName: string;
  classLevel: string;
  completedCycles: number;
  currentCycleDays: number;
  cycleDueBalance: number;
  unpaidCycleCount?: number;
  feePerCycle: number;
  subjects?: string[];
  subjectFees?: Record<string, number>;
  language?: MessageLanguage;
}): string {
  const lang = params.language ?? 'en';
  const breakdown =
    params.subjectFees && params.subjects && params.subjects.length > 0
      ? params.subjects
          .filter((s) => Object.prototype.hasOwnProperty.call(params.subjectFees!, s))
          .map((s) => `${s}: Rs. ${Number(params.subjectFees![s] || 0).toLocaleString('en-IN')}`)
          .join(', ')
      : '';

  if (lang === 'as') {
    const lines = [
      `নমস্কাৰ ${params.studentName} (${params.classLevel}),`,
      ``,
      `মাচুলৰ সোঁৱৰণী (${CENTER_INFO.name}):`,
      `আপুনি ১২ দিন উপস্থিতিৰ ${params.completedCycles}টা চক্ৰ সম্পূৰ্ণ কৰিছে (বৰ্তমান পৰৱৰ্তী চক্ৰ: ${params.currentCycleDays}/১২ দিন)।`,
    ];
    if (breakdown) {
      lines.push(`প্ৰতি বিষয়ৰ মাচুল: ${breakdown}`);
    }
    if (params.unpaidCycleCount && params.unpaidCycleCount > 0) {
      lines.push(`বাকী থকা অ-পৰিশোধিত চক্ৰ: ${params.unpaidCycleCount}`);
    }
    if (params.cycleDueBalance > 0) {
      lines.push(`মুঠ বাকী মাচুল: Rs. ${params.cycleDueBalance.toLocaleString('en-IN')}`);
    } else if (params.feePerCycle > 0) {
      lines.push(`১২ দিনীয়া চক্ৰৰ মাচুল: Rs. ${params.feePerCycle.toLocaleString('en-IN')}`);
    }
    lines.push(``, `অনুগ্ৰহ কৰি সোনকালে পৰিশোধ কৰক। যোগাযোগ: ${CENTER_INFO.phones.join(' / ')}`);
    return lines.join('\n');
  }

  if (lang === 'hi') {
    const lines = [
      `नमस्ते ${params.studentName} (${params.classLevel}),`,
      ``,
      `फीस रिमाइंडर (${CENTER_INFO.name}):`,
      `आपने 12 उपस्थिति दिनों के ${params.completedCycles} चक्र पूरे कर लिए हैं (वर्तमान अगला चक्र: ${params.currentCycleDays}/12 दिन)।`,
    ];
    if (breakdown) {
      lines.push(`प्रति विषय शुल्क: ${breakdown}`);
    }
    if (params.unpaidCycleCount && params.unpaidCycleCount > 0) {
      lines.push(`बकाया चक्रों की संख्या: ${params.unpaidCycleCount}`);
    }
    if (params.cycleDueBalance > 0) {
      lines.push(`कुल बकाया फीस: Rs. ${params.cycleDueBalance.toLocaleString('en-IN')}`);
    } else if (params.feePerCycle > 0) {
      lines.push(`12-दिन के चक्र की फीस: Rs. ${params.feePerCycle.toLocaleString('en-IN')}`);
    }
    lines.push(``, `कृपया शीघ्र भुगतान करें। संपर्क: ${CENTER_INFO.phones.join(' / ')}`);
    return lines.join('\n');
  }

  const lines = [
    `Namaste ${params.studentName} (${params.classLevel}),`,
    ``,
    `Fee reminder from ${CENTER_INFO.name}:`,
    `You have completed ${params.completedCycles} cycle(s) of 12 Present days (Current next cycle: ${params.currentCycleDays}/12 days).`,
  ];
  if (breakdown) {
    lines.push(`Per-Subject Fee: ${breakdown}`);
  }
  if (params.unpaidCycleCount && params.unpaidCycleCount > 0) {
    lines.push(`Pending unpaid cycle(s): ${params.unpaidCycleCount}`);
  }
  if (params.cycleDueBalance > 0) {
    lines.push(`Total Pending Balance (incl. carry-forward): Rs. ${params.cycleDueBalance.toLocaleString('en-IN')}`);
  } else if (params.feePerCycle > 0) {
    lines.push(`12-Day Cycle Fee: Rs. ${params.feePerCycle.toLocaleString('en-IN')}`);
  }
  lines.push(``, `Kindly pay at your earliest convenience. Contact: ${CENTER_INFO.phones.join(' / ')}`);
  return lines.join('\n');
}

export function buildAnnouncementShareMessage(params: {
  studentName?: string;
  title: string;
  message: string;
  language?: MessageLanguage;
}): string {
  const lang = params.language ?? 'en';
  if (lang === 'as') {
    const greeting = params.studentName ? `প্ৰিয় ${params.studentName},` : 'প্ৰিয় ছাত্ৰ-ছাত্ৰী,';
    return `${greeting}\n\n[ধনুষ টিউচন চেণ্টাৰ ঘোষণা]\n${params.title}\n\n${params.message}\n\n- ${CENTER_INFO.shortName}`;
  }
  if (lang === 'hi') {
    const greeting = params.studentName ? `प्रिय ${params.studentName},` : 'प्रिय छात्र,';
    return `${greeting}\n\n[धनुष ट्यूशन सेंटर घोषणा]\n${params.title}\n\n${params.message}\n\n- ${CENTER_INFO.shortName}`;
  }
  const greeting = params.studentName ? `Dear ${params.studentName},` : 'Dear Student,';
  return `${greeting}\n\n[${CENTER_INFO.name} Announcement]\n${params.title}\n\n${params.message}\n\n- ${CENTER_INFO.shortName}`;
}

export function buildFacultyContactMessage(
  name: string,
  language: MessageLanguage = 'en',
): string {
  if (language === 'as') {
    return `নমস্কাৰ ${name}, মই ধনুষ টিউচন চেণ্টাৰৰ পৰা আপোনাৰ সৈতে যোগাযোগ কৰিছো।`;
  }
  if (language === 'hi') {
    return `नमस्ते ${name}, मैं धनुष ट्यूशन सेंटर से आपसे संपर्क कर रहा/रही हूँ।`;
  }
  return `Namaste ${name}, I am contacting you from Dhanush Tuition Center.`;
}

export type ClassStatusNoticeType = 'cancelled' | 'no_class' | 'holiday';

export function buildClassStatusNoticeMessage(params: {
  studentName?: string;
  noticeType: ClassStatusNoticeType;
  dateFormatted: string;
  endDateFormatted?: string | null;
  classLevel?: string;
  classTime?: string | null;
  reason?: string;
  language?: MessageLanguage;
}): string {
  const lang = params.language ?? 'en';
  const dateRange =
    params.endDateFormatted && params.endDateFormatted !== params.dateFormatted
      ? `${params.dateFormatted} to ${params.endDateFormatted}`
      : params.dateFormatted;

  if (lang === 'hi') {
    const typeLabel =
      params.noticeType === 'holiday'
        ? 'अवकाश (छुट्टी)'
        : params.noticeType === 'no_class'
          ? 'आज कक्षा नहीं होगी'
          : 'कक्षा रद्द (Class Cancelled)';
    const lines = [
      params.studentName ? `प्रिय ${params.studentName},` : 'प्रिय छात्र एवं अभिभावक,',
      ``,
      `📢 *${CENTER_INFO.name} — आवश्यक सूचना*`,
      `सूचना: *${typeLabel}*`,
      `दिनांक: ${dateRange}`,
    ];
    if (params.classLevel && params.classLevel !== 'all') lines.push(`कक्षा: ${params.classLevel}`);
    if (params.classTime && params.classTime !== 'all') lines.push(`समय: ${params.classTime}`);
    if (params.reason?.trim()) lines.push(`कारण: ${params.reason.trim()}`);
    lines.push(``, `कृपया घर पर नियमित रिवीजन करते रहें। धन्यवाद!`, `- ${CENTER_INFO.shortName} (${CENTER_INFO.phones[0]})`);
    return lines.join('\n');
  }

  if (lang === 'as') {
    const typeLabel =
      params.noticeType === 'holiday'
        ? 'বন্ধ (ছুটী)'
        : params.noticeType === 'no_class'
          ? 'আজি শ্ৰেণী নহয়'
          : 'শ্ৰেণী বাতিল (Class Cancelled)';
    const lines = [
      params.studentName ? `প্ৰিয় ${params.studentName},` : 'প্ৰিয় ছাত্ৰ-ছাত্ৰী আৰু অভিভাৱক,',
      ``,
      `📢 *${CENTER_INFO.name} — জৰুৰী জাননী*`,
      `জাননী: *${typeLabel}*`,
      `তাৰিখ: ${dateRange}`,
    ];
    if (params.classLevel && params.classLevel !== 'all') lines.push(`শ্ৰেণী: ${params.classLevel}`);
    if (params.classTime && params.classTime !== 'all') lines.push(`সময়: ${params.classTime}`);
    if (params.reason?.trim()) lines.push(`কাৰণ: ${params.reason.trim()}`);
    lines.push(``, `অনুগ্ৰহ কৰি ঘৰত নিয়মীয়াকৈ পঢ়া-শুনা কৰিব। ধন্যবাদ!`, `- ${CENTER_INFO.shortName} (${CENTER_INFO.phones[0]})`);
    return lines.join('\n');
  }

  const typeLabel =
    params.noticeType === 'holiday'
      ? 'Holiday Notice'
      : params.noticeType === 'no_class'
        ? 'No Class Notice'
        : 'Class Cancelled';
  const lines = [
    params.studentName ? `Dear ${params.studentName},` : 'Dear Student & Parent,',
    ``,
    `📢 *${CENTER_INFO.name} — Important Notice*`,
    `Status: *${typeLabel}*`,
    `Date: ${dateRange}`,
  ];
  if (params.classLevel && params.classLevel !== 'all') lines.push(`Class: ${params.classLevel}`);
  if (params.classTime && params.classTime !== 'all') lines.push(`Time Slot: ${params.classTime}`);
  if (params.reason?.trim()) lines.push(`Reason: ${params.reason.trim()}`);
  lines.push(``, `Please revise your chapters at home. Thank you!`, `- ${CENTER_INFO.shortName} (${CENTER_INFO.phones[0]})`);
  return lines.join('\n');
}

