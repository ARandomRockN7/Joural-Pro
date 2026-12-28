import { fingerprint } from "../fingerprint";
import type { ImportIssue, JournalRecord } from "../types";

export interface PhotoMeta {
  name: string;
  capturedAt?: string;
  offset?: string | null;
  modifiedAt?: string;
  lat?: number;
  lon?: number;
}

export function recordFromPhotoMeta(meta: PhotoMeta, source: JournalRecord["source"] = "local-photos"): {
  record?: JournalRecord;
  issues: ImportIssue[];
} {
  const issues: ImportIssue[] = [];
  const captured = meta.capturedAt;
  const usedModified = !captured && Boolean(meta.modifiedAt);
  const instant = captured || meta.modifiedAt;
  const missingOffset = Boolean(instant) && !meta.offset && !(instant ?? "").endsWith("Z");
  if (!captured) {
    issues.push({
      code: "undated",
      message: `${meta.name} has no capture time. File modification time is not used as a silent date. Assign a time or leave it undated.`,
      needsClarification: true,
    });
  } else if (missingOffset) {
    issues.push({
      code: "missing_offset",
      message: `${meta.name} has a capture time without an offset. Confirm the time zone.`,
      needsClarification: true,
    });
  }
  const id = `photo:${meta.name}:${instant ?? "undated"}`;
  const record: JournalRecord = {
    id,
    type: "photo",
    source,
    fingerprint: fingerprint([source, meta.name, instant, meta.lat, meta.lon]),
    original: meta,
    caption: meta.name,
    mediaName: meta.name,
    at: captured ? applyOffset(captured, meta.offset) : undefined,
    originalOffset: meta.offset ?? null,
    missingOffset,
    uncertainTimestamp: !captured,
    timestampNote: usedModified
      ? "Capture time missing. Modification time was read after metadata and was not assigned automatically."
      : undefined,
    cancelled: false,
    lat: meta.lat,
    lon: meta.lon,
  };
  return { record, issues };
}

function applyOffset(captured: string, offset?: string | null): string {
  if (/Z$|[+-]\d{2}:?\d{2}$/.test(captured)) return captured;
  if (offset) return `${captured}${offset}`;
  return captured;
}
