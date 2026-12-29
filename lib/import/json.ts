import { fingerprint } from "../fingerprint";
import { hasExplicitOffset, overlapsDay, dayWindow } from "../time";
import type { ImportIssue, ImportResult, JournalRecord, RecordType, SourceId } from "../types";

const TYPES = new Set(["calendar", "visit", "trip", "photo", "voice", "task", "note", "audio"]);

function asType(value: unknown): RecordType | null {
  return typeof value === "string" && TYPES.has(value) ? (value as RecordType) : null;
}

export function parseNormalizedJson(
  raw: unknown,
  options: { date: string; timeZone: string; source?: SourceId; filterToDay?: boolean },
): ImportResult {
  const issues: ImportIssue[] = [];
  const source = options.source ?? "local-json";
  if (!raw || typeof raw !== "object") {
    return {
      records: [],
      issues: [
        {
          code: "unknown_schema",
          message:
            "This file is not a recognized journal JSON export. Choose a file with a records array, or pick another format.",
          needsClarification: true,
        },
      ],
      filteredOut: 0,
      source,
    };
  }
  const doc = raw as Record<string, unknown>;
  if (!Array.isArray(doc.records)) {
    return {
      records: [],
      issues: [
        {
          code: "unknown_schema",
          message:
            "Unknown JSON schema. Expected a records array with typed items. Records were kept unimported until you choose a supported format.",
          needsClarification: true,
        },
      ],
      filteredOut: 0,
      source,
    };
  }

  const window = dayWindow(options.date, options.timeZone);
  const records: JournalRecord[] = [];
  let filteredOut = 0;

  for (const item of doc.records) {
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const type = asType(row.type);
    const id = typeof row.id === "string" ? row.id : "";
    if (!type || !id) {
      issues.push({
        code: "invalid_record",
        message: "A record is missing an id or a supported type and needs clarification.",
        needsClarification: true,
      });
      continue;
    }
    const start = typeof row.start === "string" ? row.start : undefined;
    const end = typeof row.end === "string" ? row.end : undefined;
    const at = typeof row.at === "string" ? row.at : undefined;
    const completedAt = typeof row.completedAt === "string" ? row.completedAt : undefined;
    const instant = completedAt || at || start;
    const missingOffset = Boolean(instant) && !hasExplicitOffset(instant);
    const uncertainTimestamp = !instant;
    if (missingOffset) {
      issues.push({
        code: "missing_offset",
        message: `Record ${id} has a timestamp without a UTC offset. Confirm the time zone before placing it.`,
        recordId: id,
        needsClarification: true,
      });
    }
    if (uncertainTimestamp) {
      issues.push({
        code: "undated",
        message: `Record ${id} has no capture time. Assign a time or leave it out of the day.`,
        recordId: id,
        needsClarification: true,
      });
    }
    const status = typeof row.status === "string" ? row.status : undefined;
    const record: JournalRecord = {
      id,
      type,
      source,
      fingerprint: fingerprint([
        source,
        id,
        type,
        instant,
        typeof row.title === "string" ? row.title : "",
        typeof row.text === "string" ? row.text : "",
        typeof row.caption === "string" ? row.caption : "",
      ]),
      original: row,
      title: typeof row.title === "string" ? row.title : undefined,
      text: typeof row.text === "string" ? row.text : undefined,
      caption: typeof row.caption === "string" ? row.caption : undefined,
      place: typeof row.place === "string" ? row.place : undefined,
      status,
      start,
      end,
      at,
      completedAt,
      originalOffset: instant && hasExplicitOffset(instant) ? instant.slice(-6) : null,
      missingOffset,
      uncertainTimestamp,
      cancelled: status === "cancelled",
      lat: typeof row.lat === "number" ? row.lat : undefined,
      lon: typeof row.lon === "number" ? row.lon : undefined,
      accuracy: typeof row.accuracy === "string" ? row.accuracy : undefined,
      durationMinutes:
        start && end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 60000)) : undefined,
    };
    if (options.filterToDay !== false && !uncertainTimestamp && !overlapsDay(record, window)) {
      filteredOut += 1;
      continue;
    }
    records.push(record);
  }

  return { records, issues, filteredOut, source, format: "normalized-journal-json" };
}

export function looksLikeNormalizedJson(raw: unknown): boolean {
  return Boolean(raw && typeof raw === "object" && Array.isArray((raw as { records?: unknown }).records));
}
