import { formatLocalClock, formatOffset, offsetMinutes, parseInstant, recordInstant } from "./time";
import type { JournalRecord } from "./types";

const GENERIC_LABELS = new Set([
  "Visit",
  "Walking trip",
  "Driving trip",
  "Trip",
  "Unnamed visit",
  "Searched address",
  "Saved place",
]);

export function isGenericLabel(value?: string): boolean {
  return !value || GENERIC_LABELS.has(value.trim());
}

export function isUnnamedVisit(record: JournalRecord): boolean {
  return record.type === "visit" && isGenericLabel(record.place) && isGenericLabel(record.title);
}

export function displayTitle(record?: JournalRecord): string {
  if (!record) return "Item";
  if (record.type === "voice") return record.title || "Voice note";
  if (isUnnamedVisit(record)) return "Unnamed visit";
  return record.title || record.caption || record.text || record.place || record.mediaName || record.id;
}

export function shortLabel(record?: JournalRecord): string {
  if (!record) return "Item";
  if (record.type === "voice") return "Voice note";
  if (isUnnamedVisit(record)) return "Unnamed visit";
  return record.title || record.caption || record.place || record.mediaName || typeLabel(record);
}

export function typeLabel(record: JournalRecord): string {
  if (record.type === "calendar") return record.cancelled ? "Cancelled plan" : "Plan";
  if (record.type === "visit") return "Visit";
  if (record.type === "trip") return "Trip";
  if (record.type === "photo") return "Photo";
  if (record.type === "voice") return "Voice";
  if (record.type === "task") return record.status === "completed" ? "Completed task" : "Planned task";
  if (record.type === "audio") return "Audio";
  return "Note";
}

export function cardWhen(record: JournalRecord, timeZone: string, showOffset: boolean): string {
  if (record.allDayDate) return "All day";
  const instant = recordInstant(record);
  if (!instant) return "Time needs clarification";
  const start = formatLocalClock(instant, timeZone);
  const endInstant = parseInstant(record.end);
  let clock = start;
  if (endInstant && (record.type === "visit" || record.type === "trip") && endInstant.getTime() !== instant.getTime()) {
    clock = compactRange(instant, endInstant, timeZone);
  }
  if (showOffset || record.missingOffset) {
    return `${clock} · ${formatOffset(offsetMinutes(instant, timeZone))}`;
  }
  return clock;
}

function compactRange(start: Date, end: Date, timeZone: string): string {
  const startClock = formatLocalClock(start, timeZone);
  const endClock = formatLocalClock(end, timeZone);
  const startPeriod = startClock.slice(-4);
  const endPeriod = endClock.slice(-4);
  if (startPeriod === endPeriod) {
    return `${startClock.replace(` ${startPeriod}`, "")}–${endClock}`;
  }
  return `${startClock}–${endClock}`;
}

export function durationLabel(record: JournalRecord): string {
  if (record.durationMinutes && record.durationMinutes > 0) {
    return `${record.durationMinutes} min`;
  }
  const start = parseInstant(record.start) || recordInstant(record);
  const end = parseInstant(record.end);
  if (!start || !end) return "";
  const minutes = Math.max(0, Math.round((end.getTime() - start.getTime()) / 60000));
  return minutes > 0 ? `${minutes} min` : "";
}

export function formatDayHeading(date: string): string {
  const [year, month, day] = date.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day)).toLocaleDateString("en-US", {
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}

export function handoffLine(record: JournalRecord, timeZone: string, showOffset: boolean): string {
  const when = cardWhen(record, timeZone, showOffset);
  if (record.type === "voice") {
    const text = (record.cleanedText || record.text || "").trim();
    return text ? `${when} — ${text}` : `${when} — Voice note`;
  }
  if (record.type === "photo") {
    return `${when} — ${record.caption || record.mediaName || "Photo"}`;
  }
  if (record.type === "calendar") {
    const title = record.title || "event";
    return record.cancelled ? `${when} — Cancelled plan: ${title}` : `${when} — ${title}`;
  }
  if (record.type === "visit") {
    return isUnnamedVisit(record) ? `${when} — Unnamed visit` : `${when} — ${record.place || displayTitle(record)}`;
  }
  if (record.type === "trip") {
    const trip = record.place || record.title || "Trip";
    return `${when} — ${trip}`;
  }
  if (record.type === "task") {
    return `${when} — ${record.title || "Task"}`;
  }
  return `${when} — ${displayTitle(record)}`;
}
