export interface ScheduleDayRow {
  day_of_week: number; // 0 = Domingo, 1 = Lunes, ..., 6 = Sábado
  is_open: boolean;
  open_time: string; // HH:mm
  close_time: string; // HH:mm
}

export interface StoreScheduleStatus {
  store_id: string | null;
  configured: boolean;
  is_open: boolean;
  timezone: string;
  server_time_bogota: string | null;
  today_day_of_week: number;
  schedule: ScheduleDayRow[];
  today_exception?: {
    is_closed: boolean;
    open_time: string | null;
    close_time: string | null;
    reason: string | null;
  } | null;
}

export const DEFAULT_OPEN_TIME = "16:00";
export const DEFAULT_CLOSE_TIME = "04:00";

export const WEEK_DAY_ORDER = [1, 2, 3, 4, 5, 6, 0] as const;

export const DAY_LABELS_BY_DOW: Record<number, string> = {
  0: "Domingo",
  1: "Lunes",
  2: "Martes",
  3: "Miércoles",
  4: "Jueves",
  5: "Viernes",
  6: "Sábado",
};

export const SCHEDULE_PRESETS = [
  {
    id: "evening-midnight",
    label: "5:00 PM – 12:00 AM",
    openTime: "17:00",
    closeTime: "00:00",
  },
  {
    id: "pereira-night",
    label: "4:00 PM – 4:00 AM",
    openTime: "16:00",
    closeTime: "04:00",
  },
  {
    id: "afternoon-night",
    label: "12:00 PM – 11:00 PM",
    openTime: "12:00",
    closeTime: "23:00",
  },
] as const;

/**
 * Normaliza una cadena de tiempo a formato HH:mm (ej. "17:00:00" -> "17:00").
 */
export function normalizeTimeHHMM(
  value: string | null | undefined,
  fallback: string = DEFAULT_OPEN_TIME,
): string {
  if (!value) return fallback;
  const trimmed = value.trim();
  const match = /^(\d{1,2}):(\d{2})(?::\d{2})?$/.exec(trimmed);
  if (!match) return fallback;
  const hours = Number(match[1]);
  const mins = Number(match[2]);
  if (
    !Number.isInteger(hours) ||
    !Number.isInteger(mins) ||
    hours < 0 ||
    hours > 23 ||
    mins < 0 ||
    mins > 59
  ) {
    return fallback;
  }
  return `${String(hours).padStart(2, "0")}:${String(mins).padStart(2, "0")}`;
}

export function timeToMinutes(timeStr: string): number {
  const normalized = normalizeTimeHHMM(timeStr, "00:00");
  const [h, m] = normalized.split(":").map(Number);
  return h * 60 + m;
}

/**
 * Formatea HH:mm a formato 12 horas legible (ej. "17:00" -> "5:00 PM", "00:00" -> "12:00 AM").
 */
export function formatTime12h(
  timeStr: string,
  options?: { annotateMidnight?: boolean },
): string {
  const normalized = normalizeTimeHHMM(timeStr, "00:00");
  const [hour24, minute] = normalized.split(":").map(Number);
  const period = hour24 >= 12 ? "PM" : "AM";
  const hour12 = hour24 % 12 === 0 ? 12 : hour24 % 12;
  const base = `${hour12}:${String(minute).padStart(2, "0")} ${period}`;
  if (options?.annotateMidnight && hour24 === 0 && minute === 0) {
    return `${base} (Medianoche)`;
  }
  return base;
}

export function formatScheduleRange12h(
  openTime: string,
  closeTime: string,
): string {
  const normOpen = normalizeTimeHHMM(openTime, DEFAULT_OPEN_TIME);
  const normClose = normalizeTimeHHMM(closeTime, DEFAULT_CLOSE_TIME);
  if (normOpen === normClose) {
    return "Abierto 24 horas";
  }
  const openFormatted = formatTime12h(normOpen);
  const closeFormatted = formatTime12h(normClose, {
    annotateMidnight: normClose === "00:00",
  });
  return `${openFormatted} – ${closeFormatted}`;
}

export function isOvernightShift(openTime: string, closeTime: string): boolean {
  const openMin = timeToMinutes(openTime);
  const closeMin = timeToMinutes(closeTime);
  return openMin > closeMin && closeMin > 0;
}

/**
 * Garantiza un arreglo completo de 7 días ordenado de Lunes a Domingo.
 */
export function normalizeWeeklySchedule(
  rows?: Partial<ScheduleDayRow>[] | null,
): ScheduleDayRow[] {
  const byDow = new Map<number, ScheduleDayRow>();

  for (const row of rows || []) {
    if (
      typeof row.day_of_week === "number" &&
      row.day_of_week >= 0 &&
      row.day_of_week <= 6
    ) {
      byDow.set(row.day_of_week, {
        day_of_week: row.day_of_week,
        is_open: row.is_open ?? true,
        open_time: normalizeTimeHHMM(row.open_time, DEFAULT_OPEN_TIME),
        close_time: normalizeTimeHHMM(row.close_time, DEFAULT_CLOSE_TIME),
      });
    }
  }

  return WEEK_DAY_ORDER.map((dow) => {
    return (
      byDow.get(dow) ?? {
        day_of_week: dow,
        is_open: true,
        open_time: DEFAULT_OPEN_TIME,
        close_time: DEFAULT_CLOSE_TIME,
      }
    );
  });
}

/**
 * Extrae día de la semana (0..6) y minutos desde medianoche en hora oficial de Colombia.
 */
export function getBogotaClockParts(referenceDate: Date = new Date()): {
  dayOfWeek: number;
  minutesSinceMidnight: number;
  formattedTimeHHMM: string;
} {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/Bogota",
    weekday: "short",
    hour: "2-digit",
    minute: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(referenceDate);
  const weekdayMap: Record<string, number> = {
    Sun: 0,
    Mon: 1,
    Tue: 2,
    Wed: 3,
    Thu: 4,
    Fri: 5,
    Sat: 6,
  };

  let weekdayStr = "Mon";
  let hour = 0;
  let minute = 0;

  for (const part of parts) {
    if (part.type === "weekday") weekdayStr = part.value;
    if (part.type === "hour") {
      const h = Number(part.value);
      hour = h === 24 ? 0 : h;
    }
    if (part.type === "minute") minute = Number(part.value);
  }

  return {
    dayOfWeek: weekdayMap[weekdayStr] ?? 0,
    minutesSinceMidnight: hour * 60 + minute,
    formattedTimeHHMM: `${String(hour).padStart(2, "0")}:${String(minute).padStart(2, "0")}`,
  };
}

/**
 * Replica exactamente la lógica de is_store_currently_open de PostgreSQL
 * soportando turnos hasta medianoche (17:00 - 00:00) y madrugada (16:00 - 04:00).
 */
export function evaluateScheduleIsOpen(
  schedule: ScheduleDayRow[],
  referenceDate: Date = new Date(),
): boolean {
  const normalized = normalizeWeeklySchedule(schedule);
  const { dayOfWeek, minutesSinceMidnight } = getBogotaClockParts(referenceDate);
  const yesterdayDow = (dayOfWeek + 6) % 7;

  const todayRule = normalized.find((d) => d.day_of_week === dayOfWeek);
  const yesterdayRule = normalized.find((d) => d.day_of_week === yesterdayDow);

  // 1. Evaluar tramo del día calendario actual
  if (todayRule?.is_open) {
    const openMin = timeToMinutes(todayRule.open_time);
    const closeMin = timeToMinutes(todayRule.close_time);

    if (openMin === closeMin) {
      return true;
    }
    if (openMin > closeMin) {
      if (minutesSinceMidnight >= openMin) {
        return true;
      }
    } else {
      if (
        minutesSinceMidnight >= openMin &&
        (minutesSinceMidnight < closeMin || closeMin >= 23 * 60 + 59)
      ) {
        return true;
      }
    }
  }

  // 2. Evaluar madrugada heredada del día anterior (si cierra después de las 00:00)
  if (yesterdayRule?.is_open) {
    const yOpenMin = timeToMinutes(yesterdayRule.open_time);
    const yCloseMin = timeToMinutes(yesterdayRule.close_time);

    if (yOpenMin > yCloseMin && yCloseMin > 0 && minutesSinceMidnight < yCloseMin) {
      return true;
    }
  }

  return false;
}
