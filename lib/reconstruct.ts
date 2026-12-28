import { applyCorrections, mergeRecords } from "./merge";
import { suggestAssociations } from "./group";
import { dayWindow, overlapsDay, recordInstant } from "./time";
import type { Association, Correction, DayDraft, JournalRecord } from "./types";

export function recordsForDay(records: JournalRecord[], date: string, timeZone: string): JournalRecord[] {
  const window = dayWindow(date, timeZone);
  return records.filter((record) => record.uncertainTimestamp || overlapsDay(record, window));
}

export function activeTimeline(records: JournalRecord[]): JournalRecord[] {
  return records
    .filter((record) => !record.hidden && !record.cancelled)
    .sort((a, b) => (recordInstant(a)?.getTime() ?? 0) - (recordInstant(b)?.getTime() ?? 0));
}

export function contextRecords(records: JournalRecord[]): JournalRecord[] {
  return records.filter((record) => record.cancelled || record.hidden);
}

export function reconstructDay(options: {
  date: string;
  timeZone: string;
  existing?: JournalRecord[];
  incoming: JournalRecord[];
  corrections?: Correction[];
  rejectedAssociationIds?: string[];
  confirmedAssociationIds?: string[];
}): {
  records: JournalRecord[];
  dayRecords: JournalRecord[];
  associations: Association[];
  windowHours: number;
} {
  const merged = mergeRecords(options.existing ?? [], options.incoming);
  const corrected = applyCorrections(merged, options.corrections ?? []);
  const dayRecords = recordsForDay(corrected, options.date, options.timeZone);
  const suggested = suggestAssociations(dayRecords.filter((record) => !record.cancelled));
  const rejected = new Set(options.rejectedAssociationIds ?? []);
  const confirmed = new Set(options.confirmedAssociationIds ?? []);
  const associations = suggested
    .filter((association) => !rejected.has(association.id))
    .map((association) =>
      confirmed.has(association.id) ? { ...association, kind: "confirmed" as const } : association,
    );
  return {
    records: corrected,
    dayRecords,
    associations,
    windowHours: dayWindow(options.date, options.timeZone).durationHours,
  };
}

export function emptyDraft(date: string, timeZone: string, storage: "session" | "cloud" = "session"): DayDraft {
  return {
    id: `${storage}:${date}:${timeZone}`,
    date,
    timeZone,
    records: [],
    associations: [],
    corrections: [],
    rejectedAssociationIds: [],
    confirmedAssociationIds: [],
    hiddenIds: [],
    selectedIds: [],
    outline: "",
    body: "",
    originalDictation: "",
    cleanedDictation: "",
    headings: [],
    callouts: [],
    entryDate: date,
    storage,
    updatedAt: new Date().toISOString(),
    rawAudioIds: [],
  };
}
