import type { JournalRecord } from "./types";

export function mergeRecords(existing: JournalRecord[], incoming: JournalRecord[]): JournalRecord[] {
  const byFingerprint = new Map<string, JournalRecord>();
  const byId = new Map<string, JournalRecord>();
  for (const record of existing) {
    byFingerprint.set(record.fingerprint, record);
    byId.set(`${record.source}:${record.id}`, record);
  }
  const merged = [...existing];
  for (const record of incoming) {
    const key = `${record.source}:${record.id}`;
    if (byFingerprint.has(record.fingerprint) || byId.has(key)) {
      continue;
    }
    merged.push(record);
    byFingerprint.set(record.fingerprint, record);
    byId.set(key, record);
  }
  return merged;
}

export function applyCorrections(
  records: JournalRecord[],
  corrections: Array<{ recordId: string; place?: string; title?: string; durationMinutes?: number; at?: string; start?: string; end?: string }>,
): JournalRecord[] {
  const map = new Map(corrections.map((item) => [item.recordId, item]));
  return records.map((record) => {
    const correction = map.get(record.id);
    if (!correction) return record;
    return {
      ...record,
      place: correction.place ?? record.place,
      title: correction.title ?? record.title,
      durationMinutes: correction.durationMinutes ?? record.durationMinutes,
      at: correction.at ?? record.at,
      start: correction.start ?? record.start,
      end: correction.end ?? record.end,
      uncertainTimestamp: correction.at || correction.start ? false : record.uncertainTimestamp,
    };
  });
}
