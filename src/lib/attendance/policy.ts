/**
 * Attendance policy + helpers (client-safe — pure data/functions).
 */

export const ATTENDANCE_STATUS_LABELS: Record<string, string> = {
  present: "Present",
  absent: "Absent",
  half_day: "Half day",
  week_off: "Week Off",
  holiday: "Holiday",
  on_leave: "On Leave",
};

/** Short cell label for the monthly grid. */
export const ATTENDANCE_STATUS_SHORT: Record<string, string> = {
  present: "P",
  absent: "A",
  half_day: "½",
  week_off: "WO",
  holiday: "H",
  on_leave: "L",
};

export const ATTENDANCE_STATUS_TONE: Record<string, string> = {
  present: "bg-emerald-50 text-emerald-700",
  absent: "bg-rose-50 text-rose-700",
  half_day: "bg-amber-50 text-amber-700",
  week_off: "bg-slate-100 text-slate-500",
  holiday: "bg-violet-50 text-violet-700",
  on_leave: "bg-blue-50 text-blue-700",
};

/** Default weekly off = Sunday (0). Tunable later via firm settings. */
export function isWeekOff(d: Date): boolean {
  return d.getDay() === 0;
}

/** Work-hours policy used to flag late-in / early-out + half days. */
export type AttendancePolicy = {
  workStart: string; // "HH:MM" — Monday to Friday
  workEnd: string; // "HH:MM" — Monday to Friday
  /** Saturday has its own hours. */
  satStart: string;
  satEnd: string;
  graceMinutes: number;
  halfDayMinutes: number;
  fullDayMinutes: number;
  weekOffDays: number[];
};

export const DEFAULT_ATTENDANCE_POLICY: AttendancePolicy = {
  workStart: "09:15",
  workEnd: "18:00",
  satStart: "10:00",
  satEnd: "17:00",
  graceMinutes: 10,
  halfDayMinutes: 240,
  fullDayMinutes: 480,
  weekOffDays: [0],
};

/** Is weekday `dow` (0=Sun) a weekly off under this policy? */
export function isWeekOffDow(dow: number, weekOffDays: number[]): boolean {
  return (weekOffDays ?? [0]).includes(dow);
}

/** The office hours for one calendar day: Saturday has its own, every other day uses the weekday hours. */
export function hoursFor(attendanceDate: string, policy: Pick<AttendancePolicy, "workStart" | "workEnd" | "satStart" | "satEnd">): { start: string; end: string } {
  const dow = new Date(`${attendanceDate}T00:00:00Z`).getUTCDay();
  return dow === 6
    ? { start: policy.satStart || policy.workStart, end: policy.satEnd || policy.workEnd }
    : { start: policy.workStart, end: policy.workEnd };
}

export type AttendanceFlags = {
  /** In after the start time plus the grace period. */
  isLate: boolean;
  lateMinutes: number;
  /** In before the start time. */
  isEarlyIn: boolean;
  earlyInMinutes: number;
  /** Out before the end time. */
  isEarlyOut: boolean;
  earlyMinutes: number;
  /** Out after the end time. */
  isLateOut: boolean;
  lateOutMinutes: number;
};

/**
 * Time flags for one day: late in, early in, early out and late out. Wall times are interpreted in IST
 * (+05:30) — this is an India product, so the explicit offset keeps the result
 * independent of the server's timezone. Monday-Friday and Saturday have their own hours (hoursFor).
 * Only "late in" gets the grace period; early in / early out / late out are against the exact time.
 */
export function computeAttendanceFlags(
  attendanceDate: string, // "YYYY-MM-DD"
  clockInAt: Date | string | null | undefined,
  clockOutAt: Date | string | null | undefined,
  policy: AttendancePolicy
): AttendanceFlags {
  const inAt = clockInAt ? new Date(clockInAt) : null;
  const outAt = clockOutAt ? new Date(clockOutAt) : null;
  const grace = (policy.graceMinutes ?? 0) * 60000;
  const hours = hoursFor(attendanceDate, policy);
  const expectedStart = new Date(`${attendanceDate}T${hours.start}:00+05:30`);
  const expectedEnd = new Date(`${attendanceDate}T${hours.end}:00+05:30`);

  let isLate = false;
  let lateMinutes = 0;
  if (inAt && !isNaN(expectedStart.getTime())) {
    const over = inAt.getTime() - (expectedStart.getTime() + grace);
    if (over > 0) {
      isLate = true;
      lateMinutes = Math.round(over / 60000);
    }
  }

  let isEarlyIn = false;
  let earlyInMinutes = 0;
  if (inAt && !isNaN(expectedStart.getTime())) {
    const ahead = expectedStart.getTime() - inAt.getTime();
    if (ahead >= 60000) {
      isEarlyIn = true;
      earlyInMinutes = Math.round(ahead / 60000);
    }
  }

  let isEarlyOut = false;
  let earlyMinutes = 0;
  let isLateOut = false;
  let lateOutMinutes = 0;
  if (outAt && !isNaN(expectedEnd.getTime())) {
    const diff = expectedEnd.getTime() - outAt.getTime();
    if (diff >= 60000) {
      isEarlyOut = true;
      earlyMinutes = Math.round(diff / 60000);
    } else if (diff <= -60000) {
      isLateOut = true;
      lateOutMinutes = Math.round(-diff / 60000);
    }
  }
  return { isLate, lateMinutes, isEarlyIn, earlyInMinutes, isEarlyOut, earlyMinutes, isLateOut, lateOutMinutes };
}

/** Worked minutes between clock-in and clock-out (clamped ≥ 0). */
export function minutesBetween(clockIn: Date, clockOut: Date): number {
  const ms = clockOut.getTime() - clockIn.getTime();
  return ms > 0 ? Math.round(ms / 60000) : 0;
}

/** "4h 32m" / "—" from minutes. */
export function fmtMinutes(min: number | null | undefined): string {
  if (min == null || min <= 0) return "—";
  const h = Math.floor(min / 60);
  const m = min % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}
