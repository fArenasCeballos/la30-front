import { describe, expect, it } from "vitest";
import {
  evaluateScheduleIsOpen,
  formatScheduleRange12h,
  formatTime12h,
  normalizeWeeklySchedule,
  WEEK_DAY_ORDER,
} from "../scheduleUtils";

function makeBogotaDate(isoBogotaWithoutOffset: string): Date {
  // America/Bogota es UTC-5 todo el año
  return new Date(`${isoBogotaWithoutOffset}-05:00`);
}

describe("scheduleUtils", () => {
  it("normalizes 7 days ordered Monday through Sunday", () => {
    const schedule = normalizeWeeklySchedule([
      { day_of_week: 0, is_open: false, open_time: "18:00:00", close_time: "23:00:00" },
      { day_of_week: 1, is_open: true, open_time: "17:00", close_time: "00:00" },
    ]);

    expect(schedule.map((d) => d.day_of_week)).toEqual([...WEEK_DAY_ORDER]);
    expect(schedule[0]).toEqual({
      day_of_week: 1,
      is_open: true,
      open_time: "17:00",
      close_time: "00:00",
    });
    expect(schedule[6]).toEqual({
      day_of_week: 0,
      is_open: false,
      open_time: "18:00",
      close_time: "23:00",
    });
  });

  it("formats 12h labels clearly including midnight", () => {
    expect(formatTime12h("17:00")).toBe("5:00 PM");
    expect(formatTime12h("00:00", { annotateMidnight: true })).toBe(
      "12:00 AM (Medianoche)",
    );
    expect(formatScheduleRange12h("17:00", "00:00")).toBe(
      "5:00 PM – 12:00 AM (Medianoche)",
    );
    expect(formatScheduleRange12h("16:00", "04:00")).toBe("4:00 PM – 4:00 AM");
    expect(formatScheduleRange12h("00:00", "00:00")).toBe("Abierto 24 horas");
  });

  it("handles 5:00 PM to 12:00 AM midnight schedule accurately in Bogota time", () => {
    const fiveToMidnight = normalizeWeeklySchedule(
      WEEK_DAY_ORDER.map((dow) => ({
        day_of_week: dow,
        is_open: true,
        open_time: "17:00",
        close_time: "00:00",
      })),
    );

    // 16:59 -> cerrado
    expect(
      evaluateScheduleIsOpen(fiveToMidnight, makeBogotaDate("2026-12-14T16:59:00")),
    ).toBe(false);
    // 17:00 -> abierto
    expect(
      evaluateScheduleIsOpen(fiveToMidnight, makeBogotaDate("2026-12-14T17:00:00")),
    ).toBe(true);
    // 23:59 -> abierto
    expect(
      evaluateScheduleIsOpen(fiveToMidnight, makeBogotaDate("2026-12-14T23:59:00")),
    ).toBe(true);
    // 00:00 medianoche exacto -> cerrado
    expect(
      evaluateScheduleIsOpen(fiveToMidnight, makeBogotaDate("2026-12-15T00:00:00")),
    ).toBe(false);
    // 02:00 AM -> cerrado
    expect(
      evaluateScheduleIsOpen(fiveToMidnight, makeBogotaDate("2026-12-15T02:00:00")),
    ).toBe(false);
  });

  it("handles overnight shifts across closed next calendar day correctly", () => {
    // Lunes (1) abierto 4PM-4AM, Martes (2) cerrado
    const schedule = normalizeWeeklySchedule([
      { day_of_week: 1, is_open: true, open_time: "16:00", close_time: "04:00" },
      { day_of_week: 2, is_open: false, open_time: "16:00", close_time: "04:00" },
      { day_of_week: 0, is_open: false, open_time: "16:00", close_time: "04:00" },
    ]);

    // Martes 2026-12-15 02:30 AM pertenece al turno del Lunes (2026-12-14)
    expect(
      evaluateScheduleIsOpen(schedule, makeBogotaDate("2026-12-15T02:30:00")),
    ).toBe(true);
    // Martes 2026-12-15 04:00 AM ya cerró el turno del Lunes
    expect(
      evaluateScheduleIsOpen(schedule, makeBogotaDate("2026-12-15T04:00:00")),
    ).toBe(false);
    // Martes 2026-12-15 18:00 PM está cerrado
    expect(
      evaluateScheduleIsOpen(schedule, makeBogotaDate("2026-12-15T18:00:00")),
    ).toBe(false);
    // Lunes 2026-12-14 02:00 AM debe estar cerrado porque Domingo estaba cerrado
    expect(
      evaluateScheduleIsOpen(schedule, makeBogotaDate("2026-12-14T02:00:00")),
    ).toBe(false);
  });
});
