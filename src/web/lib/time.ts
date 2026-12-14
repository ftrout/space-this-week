// Dates and times in the visitor's own time zone and locale. NASA and JPL
// publish UTC; nothing on screen should make the visitor convert.

const fmt = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat(undefined, options);

const dateTime = fmt({
  weekday: 'short',
  day: 'numeric',
  month: 'short',
  hour: 'numeric',
  minute: '2-digit',
});
const day = fmt({ weekday: 'short', day: 'numeric', month: 'short' });
const weekdayShort = fmt({ weekday: 'short' });
const dayNumber = fmt({ day: 'numeric' });
const time = fmt({ hour: 'numeric', minute: '2-digit' });
const weekday = fmt({ weekday: 'long' });
const monthDay = fmt({ day: 'numeric', month: 'short' });
const monthYear = fmt({ month: 'long', year: 'numeric' });
const fullDate = fmt({ day: 'numeric', month: 'short', year: 'numeric' });

type When = number | string;
const at = (when: When): Date => new Date(when);

/** "Sun, Dec 13, 8:00 PM" */
export const formatDateTime = (when: When): string => dateTime.format(at(when));
/** "Sun, Dec 13" */
export const formatDay = (when: When): string => day.format(at(when));
/** "Sun" */
export const formatWeekdayShort = (when: When): string => weekdayShort.format(at(when));
/** "13" */
export const formatDayNumber = (when: When): string => dayNumber.format(at(when));
/** "8:00 PM" */
export const formatTime = (when: When): string => time.format(at(when));
/** "Sunday" */
export const formatWeekday = (when: When): string => weekday.format(at(when));

/** "Dec 13" */
export const formatMonthDay = (when: When): string => monthDay.format(at(when));
/** "January 2023" */
export const formatMonthYear = (when: When): string => monthYear.format(at(when));
/** "Dec 13, 2026" */
export const formatDate = (when: When): string => fullDate.format(at(when));

/** Short name of the visitor's time zone: "EST", "GMT+1". */
export function zoneName(when: When = Date.now()): string {
  const parts = fmt({ timeZoneName: 'short' }).formatToParts(at(when));
  return parts.find((p) => p.type === 'timeZoneName')?.value ?? 'local time';
}

const relative = new Intl.RelativeTimeFormat(undefined, { numeric: 'auto' });

/** "in 2 days", "3 hours ago", "in 20 minutes" */
export function relativeTime(target: When, nowMs: number): string {
  const minutes = (at(target).getTime() - nowMs) / 60_000;
  const abs = Math.abs(minutes);
  if (abs < 60) return relative.format(Math.round(minutes), 'minute');
  if (abs < 36 * 60) return relative.format(Math.round(minutes / 60), 'hour');
  // 36 hours or more is "2 days", never "yesterday" (Math.round(-1.5) is -1).
  const days = Math.max(2, Math.round(abs / 1440));
  return relative.format(Math.sign(minutes) * days, 'day');
}

/** JPL's 3-sigma time uncertainty in words: "8 minutes", "1 h 20 min", "3 days". */
export function formatUncertainty(minutes: number): string {
  if (minutes < 1) return 'under a minute';
  if (minutes < 60) return `${minutes} ${minutes === 1 ? 'minute' : 'minutes'}`;
  if (minutes < 1440) {
    const m = minutes % 60;
    return `${Math.floor(minutes / 60)} h${m ? ` ${m} min` : ''}`;
  }
  const days = Math.round(minutes / 1440);
  return `${days} ${days === 1 ? 'day' : 'days'}`;
}

// --- Calendar days ------------------------------------------------------------
// Some dates are not moments: "the picture for December 12" is the same day
// for everyone. They are formatted in UTC so no time zone can shift them.

const utc = (options: Intl.DateTimeFormatOptions) => fmt({ ...options, timeZone: 'UTC' });
const calendarDay = utc({ weekday: 'short', day: 'numeric', month: 'short' });
const calendarMonthDay = utc({ day: 'numeric', month: 'short' });
const calendarWeekday = utc({ weekday: 'long' });
const calendarWeekdayShort = utc({ weekday: 'short' });
const calendarDayNumber = utc({ day: 'numeric' });
const calendarLong = utc({ day: 'numeric', month: 'long', year: 'numeric' });
const calendarFull = utc({ day: 'numeric', month: 'short', year: 'numeric' });
const noonUtc = (date: string): Date => new Date(`${date}T12:00:00Z`);

/** "Sat, Dec 12" for the calendar day "2026-12-12". */
export const formatCalendarDay = (date: string): string => calendarDay.format(noonUtc(date));
/** "Dec 12" */
export const formatCalendarMonthDay = (date: string): string =>
  calendarMonthDay.format(noonUtc(date));
/** "Saturday" */
export const formatCalendarWeekday = (date: string): string =>
  calendarWeekday.format(noonUtc(date));
/** "Sat" */
export const formatCalendarWeekdayShort = (date: string): string =>
  calendarWeekdayShort.format(noonUtc(date));
/** "12" */
export const formatCalendarDayNumber = (date: string): string =>
  calendarDayNumber.format(noonUtc(date));
/** "June 16, 1995" */
export const formatCalendarLong = (date: string): string => calendarLong.format(noonUtc(date));
/** "Dec 12, 2026" */
export const formatCalendarDate = (date: string): string => calendarFull.format(noonUtc(date));

export interface ZonedClock {
  /** "6:01 AM" on the clocks of the zone. */
  time(ms: number): string;
  /** "today", "tomorrow" or "Monday", by the calendar of the zone. */
  dayWord(ms: number, nowMs: number): string;
}

/**
 * Clock times and day names in a place's own time zone (an IANA name), or in
 * the visitor's when the zone is null or unknown to this browser.
 */
export function zonedClock(zone: string | null): ZonedClock {
  const make = (locale: string | undefined, options: Intl.DateTimeFormatOptions) => {
    try {
      return new Intl.DateTimeFormat(locale, zone ? { ...options, timeZone: zone } : options);
    } catch {
      return new Intl.DateTimeFormat(locale, options);
    }
  };
  const clock = make(undefined, { hour: 'numeric', minute: '2-digit' });
  const longDay = make(undefined, { weekday: 'long' });
  // The calendar date in the zone, read field by field (not from a locale's
  // written form, which browsers may change), as a count of days.
  const calendar = make('en-US', { year: 'numeric', month: 'numeric', day: 'numeric' });
  const dayIndex = (ms: number): number => {
    const part = (type: Intl.DateTimeFormatPartTypes): number =>
      Number(calendar.formatToParts(ms).find((p) => p.type === type)!.value);
    return Math.round(Date.UTC(part('year'), part('month') - 1, part('day')) / 86_400_000);
  };
  return {
    time: (ms) => clock.format(ms),
    dayWord(ms, nowMs) {
      const days = dayIndex(ms) - dayIndex(nowMs);
      return days === 0 ? 'today' : days === 1 ? 'tomorrow' : longDay.format(ms);
    },
  };
}
