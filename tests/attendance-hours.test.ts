import { describe, it, expect } from "vitest";
import { DEFAULT_ATTENDANCE_POLICY, computeAttendanceFlags, hoursFor } from "@/lib/attendance/policy";

const policy = DEFAULT_ATTENDANCE_POLICY;
// 2026-12-08 is a Tuesday, 2026-12-12 a Saturday. Times are IST.
const tue = "2026-12-08";
const sat = "2026-12-12";
const at = (day: string, hhmm: string) => `${day}T${hhmm}:00+05:30`;

describe("office hours", () => {
  it("Monday-Friday 9:15-6:00, Saturday 10:00-5:00", () => {
    expect(hoursFor(tue, policy)).toEqual({ start: "09:15", end: "18:00" });
    expect(hoursFor(sat, policy)).toEqual({ start: "10:00", end: "17:00" });
    expect(hoursFor("2026-12-07", policy).start).toBe("09:15"); // Monday
    expect(hoursFor("2026-12-11", policy).end).toBe("18:00"); // Friday
  });
});

describe("check-in / check-out labels", () => {
  it("early check-in is before the start time", () => {
    const f = computeAttendanceFlags(tue, at(tue, "09:00"), null, policy);
    expect(f.isEarlyIn).toBe(true);
    expect(f.earlyInMinutes).toBe(15);
    expect(f.isLate).toBe(false);
  });
  it("on time and inside the grace period carry no label", () => {
    expect(computeAttendanceFlags(tue, at(tue, "09:15"), null, policy)).toMatchObject({ isEarlyIn: false, isLate: false });
    expect(computeAttendanceFlags(tue, at(tue, "09:22"), null, policy)).toMatchObject({ isEarlyIn: false, isLate: false });
  });
  it("late check-in is after the start time plus grace", () => {
    const f = computeAttendanceFlags(tue, at(tue, "09:45"), null, policy);
    expect(f.isLate).toBe(true);
    expect(f.lateMinutes).toBe(20);
  });
  it("leaving before 6 is an early check-out, after 6 a late check-out", () => {
    const early = computeAttendanceFlags(tue, null, at(tue, "17:30"), policy);
    expect(early).toMatchObject({ isEarlyOut: true, earlyMinutes: 30, isLateOut: false });
    const late = computeAttendanceFlags(tue, null, at(tue, "19:10"), policy);
    expect(late).toMatchObject({ isLateOut: true, lateOutMinutes: 70, isEarlyOut: false });
    expect(computeAttendanceFlags(tue, null, at(tue, "18:00"), policy)).toMatchObject({ isEarlyOut: false, isLateOut: false });
  });
  it("Saturday is judged against 10:00-5:00", () => {
    expect(computeAttendanceFlags(sat, at(sat, "09:50"), at(sat, "16:30"), policy)).toMatchObject({ isEarlyIn: true, isEarlyOut: true });
    expect(computeAttendanceFlags(sat, at(sat, "10:30"), at(sat, "17:40"), policy)).toMatchObject({ isLate: true, isLateOut: true });
    // 9:30 is on time on a weekday and early on Saturday.
    expect(computeAttendanceFlags(sat, at(sat, "09:30"), null, policy).isEarlyIn).toBe(true);
    expect(computeAttendanceFlags(tue, at(tue, "09:30"), null, policy).isEarlyIn).toBe(false);
  });
});
