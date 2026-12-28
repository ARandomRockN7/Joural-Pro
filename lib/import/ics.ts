import { fingerprint } from "../fingerprint";
import { dayWindow, overlapsDay } from "../time";
import type { ImportResult, JournalRecord } from "../types";

function unfold(ics: string): string {
  return ics.replace(/\r\n/g, "\n").replace(/\n[ \t]/g, "");
}

function parseIcsDate(value: string, params: string): { iso?: string; allDayDate?: string; missingOffset: boolean } {
  if (params.includes("VALUE=DATE") || /^\d{8}$/.test(value)) {
    const y = value.slice(0, 4);
    const m = value.slice(4, 6);
    const d = value.slice(6, 8);
    return { allDayDate: `${y}-${m}-${d}`, missingOffset: false };
  }
  if (value.endsWith("Z") && /^\d{8}T\d{6}Z$/.test(value)) {
    const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(9, 11)}:${value.slice(11, 13)}:${value.slice(13, 15)}Z`;
    return { iso, missingOffset: false };
  }
  if (/^\d{8}T\d{6}$/.test(value)) {
    const iso = `${value.slice(0, 4)}-${value.slice(4, 6)}-${value.slice(6, 8)}T${value.slice(9, 11)}:${value.slice(11, 13)}:${value.slice(13, 15)}`;
    return { iso, missingOffset: true };
  }
  return { missingOffset: true };
}

export function parseIcs(
  text: string,
  options: { date: string; timeZone: string; filterToDay?: boolean },
): ImportResult {
  const issues: ImportResult["issues"] = [];
  if (!/BEGIN:VCALENDAR/i.test(text)) {
    return {
      records: [],
      issues: [
        {
          code: "unknown_schema",
          message: "This file is not a calendar (.ics) export. Choose a VCALENDAR file.",
          needsClarification: true,
        },
      ],
      filteredOut: 0,
      source: "calendar-file",
    };
  }
  const window = dayWindow(options.date, options.timeZone);
  const blocks = unfold(text).split("BEGIN:VEVENT").slice(1);
  const records: JournalRecord[] = [];
  let filteredOut = 0;

  for (const block of blocks) {
    const body = block.split("END:VEVENT")[0] ?? "";
    const lines = body.split("\n").map((line) => line.trim()).filter(Boolean);
    const fields: Record<string, { params: string; value: string }> = {};
    for (const line of lines) {
      const idx = line.indexOf(":");
      if (idx < 0) continue;
      const left = line.slice(0, idx);
      const value = line.slice(idx + 1);
      const [name, ...paramParts] = left.split(";");
      fields[name.toUpperCase()] = { params: paramParts.join(";").toUpperCase(), value };
    }
    const uid = fields.UID?.value || fingerprint([fields.SUMMARY?.value, fields.DTSTART?.value]);
    const startRaw = fields.DTSTART;
    const endRaw = fields.DTEND;
    if (!startRaw) {
      issues.push({
        code: "undated",
        message: `Calendar event ${uid} has no start time and needs clarification.`,
        recordId: uid,
        needsClarification: true,
      });
      continue;
    }
    const start = parseIcsDate(startRaw.value, startRaw.params);
    const end = endRaw ? parseIcsDate(endRaw.value, endRaw.params) : { missingOffset: false };
    const status = fields.STATUS?.value?.toLowerCase();
    const record: JournalRecord = {
      id: uid,
      type: "calendar",
      source: "calendar-file",
      fingerprint: fingerprint(["ics", uid, startRaw.value, endRaw?.value, fields.SUMMARY?.value]),
      original: fields,
      title: fields.SUMMARY?.value,
      place: fields.LOCATION?.value,
      status: status === "cancelled" ? "cancelled" : status || "scheduled",
      start: start.iso,
      end: end.iso,
      allDayDate: start.allDayDate,
      originalOffset: start.iso?.endsWith("Z") ? "Z" : null,
      missingOffset: start.missingOffset,
      uncertainTimestamp: false,
      cancelled: status === "cancelled",
    };
    if (start.missingOffset) {
      issues.push({
        code: "missing_offset",
        message: `Event ${record.title || uid} has a local time without an offset. Confirm the zone.`,
        recordId: uid,
        needsClarification: true,
      });
    }
    if (options.filterToDay !== false) {
      const include = record.allDayDate
        ? record.allDayDate === options.date
        : overlapsDay(record, window);
      if (!include) {
        filteredOut += 1;
        continue;
      }
    }
    records.push(record);
  }

  return { records, issues, filteredOut, source: "calendar-file", format: "ics" };
}
