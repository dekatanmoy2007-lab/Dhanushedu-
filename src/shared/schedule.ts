const SHORT_DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'] as const;
const FULL_DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'] as const;

const DAY_TOKEN_MAP: Record<string, number> = {
  sun: 0,
  sunday: 0,
  su: 0,
  mon: 1,
  monday: 1,
  mo: 1,
  tue: 2,
  tues: 2,
  tuesday: 2,
  tu: 2,
  wed: 3,
  weds: 3,
  wednesday: 3,
  we: 3,
  thu: 4,
  thur: 4,
  thurs: 4,
  thursday: 4,
  th: 4,
  fri: 5,
  friday: 5,
  fr: 5,
  sat: 6,
  saturday: 6,
  sa: 6,
};

export interface WeekdayInfo {
  index: number; // 0 = Sun, 1 = Mon, ..., 6 = Sat
  short: (typeof SHORT_DAYS)[number];
  full: (typeof FULL_DAYS)[number];
}

export function getWeekdayInfo(dateStr: string): WeekdayInfo | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(dateStr ?? '').trim());
  if (!m) return null;
  const year = Number(m[1]);
  const month = Number(m[2]);
  const day = Number(m[3]);
  if (!year || !month || !day) return null;
  const dt = new Date(Date.UTC(year, month - 1, day, 12));
  const index = dt.getUTCDay();
  return {
    index,
    short: SHORT_DAYS[index],
    full: FULL_DAYS[index],
  };
}

/**
 * Parses a free-form student schedule string like:
 * - "Mon, Wed, Fri"
 * - "Tue & Thu & Sat"
 * - "MWF" or "TTS"
 * - "Mon - Fri" / "Monday to Saturday"
 * - "Daily" / "Everyday" / "All Days"
 *
 * Returns a Set of weekday indices (0-6), or null if no day restriction is set/recognized.
 */
export function parseScheduledDays(classDays: string | null | undefined): Set<number> | null {
  const raw = String(classDays ?? '').trim();
  if (!raw) return null;

  const lower = raw.toLowerCase();

  // Check "daily" / "everyday" / "all days" / "7 days"
  if (
    /\b(daily|everyday|every\s*day|all\s*days|all\s*week|7\s*days|regular)\b/.test(lower)
  ) {
    return new Set([0, 1, 2, 3, 4, 5, 6]);
  }

  const days = new Set<number>();

  // Common compact shorthand tokens
  const compact = lower.replace(/[^a-z]/g, '');
  if (compact === 'mwf') return new Set([1, 3, 5]);
  if (compact === 'tts' || compact === 'tthsat') return new Set([2, 4, 6]);
  if (compact === 'tth') return new Set([2, 4]);
  if (compact === 'ss' || compact === 'satsun' || compact === 'weekend' || compact === 'weekends') {
    return new Set([0, 6]);
  }
  if (compact === 'weekdays' || compact === 'weekday') {
    return new Set([1, 2, 3, 4, 5]);
  }

  // Handle ranges like "Mon-Fri", "Monday - Saturday", "Mon to Wed"
  const rangeRegex = /\b(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\s*(?:-|–|—|to)\s*(sun(?:day)?|mon(?:day)?|tue(?:s|sday)?|wed(?:nesday)?|thu(?:r|rs|rsday)?|fri(?:day)?|sat(?:urday)?)\b/gi;
  let rangeMatch: RegExpExecArray | null;
  while ((rangeMatch = rangeRegex.exec(lower)) !== null) {
    const startIdx = DAY_TOKEN_MAP[rangeMatch[1].toLowerCase()];
    const endIdx = DAY_TOKEN_MAP[rangeMatch[2].toLowerCase()];
    if (startIdx !== undefined && endIdx !== undefined) {
      let cur = startIdx;
      for (let i = 0; i < 7; i++) {
        days.add(cur);
        if (cur === endIdx) break;
        cur = (cur + 1) % 7;
      }
    }
  }

  // Individual day tokens separated by comma, slash, ampersand, space, plus, pipe
  const tokens = lower.split(/[,/&+|;\s()-]+/).filter(Boolean);
  for (const tok of tokens) {
    if (tok === 'mwf') {
      days.add(1);
      days.add(3);
      days.add(5);
      continue;
    }
    if (tok === 'tts') {
      days.add(2);
      days.add(4);
      days.add(6);
      continue;
    }
    if (tok === 'weekdays' || tok === 'weekday') {
      [1, 2, 3, 4, 5].forEach((d) => days.add(d));
      continue;
    }
    if (tok === 'weekends' || tok === 'weekend') {
      [0, 6].forEach((d) => days.add(d));
      continue;
    }
    const idx = DAY_TOKEN_MAP[tok];
    if (idx !== undefined) days.add(idx);
  }

  return days.size > 0 ? days : null;
}

/**
 * Returns true if the student is allowed/scheduled on the given YYYY-MM-DD date.
 * - If student has NO classDays assigned (or unparseable), returns true so unassigned students remain visible.
 * - If student has classDays assigned (e.g. "Mon, Wed, Fri"), returns true ONLY on those weekdays.
 */
export function isStudentScheduledOnDate(
  classDays: string | null | undefined,
  dateStr: string,
): boolean {
  const scheduled = parseScheduledDays(classDays);
  if (!scheduled) return true;
  const info = getWeekdayInfo(dateStr);
  if (!info) return true;
  return scheduled.has(info.index);
}
