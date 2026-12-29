import type { DayWindow, JournalRecord } from "./types";

const PARTS: Intl.DateTimeFormatOptions = {
  year: "numeric",
  month: "2-digit",
  day: "2-digit",
  hour: "2-digit",
  minute: "2-digit",
  second: "2-digit",
  hourCycle: "h23",
};

export function addCalendarDays(date: string, days: number): string {
  const [y, m, d] = date.split("-").map(Number);
  const utc = new Date(Date.UTC(y, m - 1, d + days));
  return utc.toISOString().slice(0, 10);
}

export function zonedParts(instant: Date, timeZone: string) {
  const fmt = new Intl.DateTimeFormat("en-US", { ...PARTS, timeZone });
  const bag: Record<string, string> = {};
  for (const part of fmt.formatToParts(instant)) {
    if (part.type !== "literal") bag[part.type] = part.value;
  }
  return {
    year: Number(bag.year),
    month: Number(bag.month),
    day: Number(bag.day),
    hour: Number(bag.hour),
    minute: Number(bag.minute),
    second: Number(bag.second),
    date: `${bag.year}-${bag.month}-${bag.day}`,
  };
}

export function offsetMinutes(instant: Date, timeZone: string): number {
  const parts = zonedParts(instant, timeZone);
  const asUtc = Date.UTC(
    parts.year,
    parts.month - 1,
    parts.day,
    parts.hour,
    parts.minute,
    parts.second,
  );
  return Math.round((asUtc - instant.getTime()) / 60000);
}

export function formatOffset(minutes: number): string {
  const sign = minutes >= 0 ? "+" : "-";
  const abs = Math.abs(minutes);
  const hh = String(Math.floor(abs / 60)).padStart(2, "0");
  const mm = String(abs % 60).padStart(2, "0");
  return `UTC${sign}${hh}:${mm}`;
}

export function localMidnightUtc(date: string, timeZone: string): Date {
  const [y, m, d] = date.split("-").map(Number);
  const desired = Date.UTC(y, m - 1, d, 0, 0, 0);
  let instant = desired;
  for (let i = 0; i < 6; i += 1) {
    const parts = zonedParts(new Date(instant), timeZone);
    const asUtc = Date.UTC(
      parts.year,
      parts.month - 1,
      parts.day,
      parts.hour,
      parts.minute,
      parts.second,
    );
    const delta = desired - asUtc;
    if (delta === 0) return new Date(instant);
    instant += delta;
  }
  return new Date(instant);
}

export function dayWindow(date: string, timeZone: string): DayWindow {
  const start = localMidnightUtc(date, timeZone);
  const end = localMidnightUtc(addCalendarDays(date, 1), timeZone);
  return {
    date,
    timeZone,
    startUtc: start.toISOString(),
    endUtc: end.toISOString(),
    durationHours: (end.getTime() - start.getTime()) / 3600000,
  };
}

export function deviceLocalDate(now = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function deviceTimeZone(): string {
  return Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC";
}

export function parseInstant(value: string | undefined): Date | null {
  if (!value) return null;
  const ms = Date.parse(value);
  return Number.isNaN(ms) ? null : new Date(ms);
}

export function hasExplicitOffset(value: string | undefined): boolean {
  if (!value) return false;
  return /Z$|[+-]\d{2}:?\d{2}$/.test(value);
}

export function recordInstant(record: JournalRecord): Date | null {
  return (
    parseInstant(record.completedAt) ||
    parseInstant(record.at) ||
    parseInstant(record.start) ||
    null
  );
}

export function recordEnd(record: JournalRecord): Date | null {
  return parseInstant(record.end) || recordInstant(record);
}

export function inDay(instant: Date, window: DayWindow): boolean {
  const t = instant.getTime();
  return t >= Date.parse(window.startUtc) && t < Date.parse(window.endUtc);
}

export function overlapsDay(record: JournalRecord, window: DayWindow): boolean {
  if (record.allDayDate) {
    return record.allDayDate === window.date;
  }
  const start = parseInstant(record.start) || parseInstant(record.at) || parseInstant(record.completedAt);
  if (!start) return false;
  const end = parseInstant(record.end) || start;
  const dayStart = Date.parse(window.startUtc);
  const dayEnd = Date.parse(window.endUtc);
  if (record.type === "calendar" && record.end) {
    return start.getTime() < dayEnd && end.getTime() > dayStart;
  }
  if ((record.type === "visit" || record.type === "trip") && record.end) {
    return start.getTime() < dayEnd && end.getTime() > dayStart;
  }
  const point = recordInstant(record);
  return point ? inDay(point, window) : false;
}

export function formatLocalTime(instant: Date, timeZone: string): string {
  const parts = zonedParts(instant, timeZone);
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const ampm = parts.hour < 12 ? "a.m." : "p.m.";
  const minute = String(parts.minute).padStart(2, "0");
  const offset = formatOffset(offsetMinutes(instant, timeZone)).replace("UTC", "UTC");
  return `${hour12}:${minute} ${ampm} (${offset})`;
}

export function formatLocalClock(instant: Date, timeZone: string): string {
  const parts = zonedParts(instant, timeZone);
  const hour12 = parts.hour % 12 === 0 ? 12 : parts.hour % 12;
  const ampm = parts.hour < 12 ? "a.m." : "p.m.";
  return `${hour12}:${String(parts.minute).padStart(2, "0")} ${ampm}`;
}
