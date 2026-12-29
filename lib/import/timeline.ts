import { fingerprint } from "../fingerprint";
import { dayWindow, hasExplicitOffset, overlapsDay } from "../time";
import type { ImportIssue, ImportResult, JournalRecord } from "../types";

const SOURCE = "maps-timeline" as const;

export type TimelineFormat =
  | "android-semantic-segments"
  | "iphone-array"
  | "timeline-objects"
  | "raw-locations";

export function looksLikeTimeline(raw: unknown): boolean {
  return detectTimelineFormat(raw) !== null;
}

export function detectTimelineFormat(raw: unknown): TimelineFormat | null {
  if (Array.isArray(raw)) {
    return looksLikeSegmentArray(raw) ? "iphone-array" : null;
  }
  if (!raw || typeof raw !== "object") return null;
  const doc = raw as Record<string, unknown>;
  if (Array.isArray(doc.semanticSegments)) return "android-semantic-segments";
  if (Array.isArray(doc.timelineObjects)) return "timeline-objects";
  if (Array.isArray(doc.locations)) return "raw-locations";
  return null;
}

export function detectTimelineExport(raw: unknown): ImportResult {
  return parseTimelineExport(raw, { date: "1970-01-01", timeZone: "UTC", filterToDay: false });
}

export function parseTimelineExport(
  raw: unknown,
  options: { date: string; timeZone: string; filterToDay?: boolean },
): ImportResult {
  const format = detectTimelineFormat(raw);
  if (!format) {
    return unknown();
  }
  if (format === "raw-locations") {
    return {
      records: [],
      issues: [
        {
          code: "timeline_raw_locations",
          message:
            "This file has raw location points, not Timeline visits and trips. Export Timeline from Google Maps on the phone, then import that file. You can add a place label by hand without GPS.",
          needsClarification: true,
        },
      ],
      filteredOut: 0,
      source: SOURCE,
      format,
    };
  }

  const parsed =
    format === "timeline-objects"
      ? parseTimelineObjects((raw as { timelineObjects: unknown[] }).timelineObjects)
      : parseSegments(format === "android-semantic-segments" ? (raw as { semanticSegments: unknown[] }).semanticSegments : (raw as unknown[]));

  const issues = [...parsed.issues];
  const window = dayWindow(options.date, options.timeZone);
  const records: JournalRecord[] = [];
  let filteredOut = 0;
  for (const record of parsed.records) {
    if (options.filterToDay !== false && !record.uncertainTimestamp && !overlapsDay(record, window)) {
      filteredOut += 1;
      continue;
    }
    records.push(record);
  }

  if (parsed.records.length === 0) {
    issues.push({
      code: "timeline_empty",
      message:
        "This Timeline export has no visits or trips. Timeline may have been off on the phone. You can add a place label by hand.",
      needsClarification: true,
    });
  } else if (records.length === 0 && options.filterToDay !== false) {
    issues.push({
      code: "timeline_empty_day",
      message:
        "This Timeline file has no visits or trips on the selected day. Other days were left out in this browser. You can add a place label by hand.",
    });
  } else {
    issues.push({
      code: "timeline_parsed",
      message:
        "Timeline visits and trips for this day are shown as editable place labels. Coordinates stayed on this device and were not sent to Google. Phone exports usually have no place names, so edit the labels if needed.",
    });
  }

  return {
    records,
    issues,
    filteredOut,
    source: SOURCE,
    format,
  };
}

function parseSegments(segments: unknown[]): { records: JournalRecord[]; issues: ImportIssue[] } {
  const records: JournalRecord[] = [];
  const issues: ImportIssue[] = [];
  segments.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const segment = item as Record<string, unknown>;
    const start = asTime(segment.startTime);
    const end = asTime(segment.endTime);
    if (segment.visit && typeof segment.visit === "object") {
      records.push(visitFromSegment(segment.visit as Record<string, unknown>, start, end, index, segment));
      return;
    }
    if (segment.activity && typeof segment.activity === "object") {
      records.push(tripFromSegment(segment.activity as Record<string, unknown>, start, end, index, segment));
      return;
    }
    if (!start && (segment.visit || segment.activity)) {
      issues.push({
        code: "undated",
        message: "A Timeline visit or trip has no time. Assign a time or leave it out of the day.",
        needsClarification: true,
      });
    }
  });
  return { records, issues };
}

function parseTimelineObjects(objects: unknown[]): { records: JournalRecord[]; issues: ImportIssue[] } {
  const records: JournalRecord[] = [];
  const issues: ImportIssue[] = [];
  objects.forEach((item, index) => {
    if (!item || typeof item !== "object") return;
    const row = item as Record<string, unknown>;
    if (row.placeVisit && typeof row.placeVisit === "object") {
      const visit = row.placeVisit as Record<string, unknown>;
      const duration = asObject(visit.duration);
      const start = asTime(duration?.startTimestamp) || asTime(duration?.startTimestampMs);
      const end = asTime(duration?.endTimestamp) || asTime(duration?.endTimestampMs);
      const location = asObject(visit.location);
      const coords = parseCoords(location);
      const name = typeof location?.name === "string" && location.name.trim() ? location.name.trim() : visitLabel(location);
      records.push(
        makeRecord({
          id: `timeline-visit-${index}-${start || "undated"}`,
          type: "visit",
          title: name,
          place: name,
          start,
          end,
          lat: coords?.lat,
          lon: coords?.lon,
          original: row,
        }),
      );
      return;
    }
    if (row.activitySegment && typeof row.activitySegment === "object") {
      const activity = row.activitySegment as Record<string, unknown>;
      const duration = asObject(activity.duration);
      const start = asTime(duration?.startTimestamp) || asTime(duration?.startTimestampMs);
      const end = asTime(duration?.endTimestamp) || asTime(duration?.endTimestampMs);
      const coords = parseCoords(asObject(activity.startLocation));
      const label = tripLabel(typeof activity.activityType === "string" ? activity.activityType : undefined);
      records.push(
        makeRecord({
          id: `timeline-trip-${index}-${start || "undated"}`,
          type: "trip",
          title: label,
          place: label,
          start,
          end,
          lat: coords?.lat,
          lon: coords?.lon,
          original: row,
        }),
      );
    }
  });
  return { records, issues };
}

function visitFromSegment(
  visit: Record<string, unknown>,
  start: string | undefined,
  end: string | undefined,
  index: number,
  original: unknown,
): JournalRecord {
  const candidate = asObject(visit.topCandidate) ?? visit;
  const coords = parseCoords(candidate.placeLocation ?? candidate);
  const label = visitLabel(candidate);
  return makeRecord({
    id: `timeline-visit-${index}-${start || "undated"}`,
    type: "visit",
    title: label,
    place: label,
    start,
    end,
    lat: coords?.lat,
    lon: coords?.lon,
    original,
  });
}

function tripFromSegment(
  activity: Record<string, unknown>,
  start: string | undefined,
  end: string | undefined,
  index: number,
  original: unknown,
): JournalRecord {
  const candidate = asObject(activity.topCandidate);
  const type = typeof candidate?.type === "string" ? candidate.type : typeof activity.activityType === "string" ? activity.activityType : undefined;
  const coords = parseCoords(activity.start);
  const label = tripLabel(type);
  return makeRecord({
    id: `timeline-trip-${index}-${start || "undated"}`,
    type: "trip",
    title: label,
    place: label,
    start,
    end,
    lat: coords?.lat,
    lon: coords?.lon,
    original,
  });
}

function makeRecord(input: {
  id: string;
  type: "visit" | "trip";
  title: string;
  place: string;
  start?: string;
  end?: string;
  lat?: number;
  lon?: number;
  original: unknown;
}): JournalRecord {
  const instant = input.start;
  const missingOffset = Boolean(instant) && !hasExplicitOffset(instant);
  const uncertainTimestamp = !instant;
  return {
    id: input.id,
    type: input.type,
    source: SOURCE,
    fingerprint: fingerprint([SOURCE, input.id, input.type, input.start, input.end, input.place]),
    original: input.original,
    title: input.title,
    place: input.place,
    start: input.start,
    end: input.end,
    originalOffset: instant && hasExplicitOffset(instant) ? offsetSuffix(instant) : null,
    missingOffset,
    uncertainTimestamp,
    timestampNote: "Timeline estimate from the phone export. Duration and place stay editable.",
    cancelled: false,
    lat: input.lat,
    lon: input.lon,
    accuracy: "approximate",
    durationMinutes:
      input.start && input.end ? Math.max(0, Math.round((Date.parse(input.end) - Date.parse(input.start)) / 60000)) : undefined,
  };
}

function visitLabel(candidate: Record<string, unknown> | null | undefined): string {
  const semantic = typeof candidate?.semanticType === "string" ? candidate.semanticType : "";
  switch (semantic.toUpperCase().replaceAll(" ", "_")) {
    case "HOME":
    case "INFERRED_HOME":
      return "Home";
    case "WORK":
    case "INFERRED_WORK":
      return "Work";
    case "SEARCHED_ADDRESS":
      return "Searched address";
    case "ALIASED_LOCATION":
      return "Saved place";
    default:
      return "Visit";
  }
}

function tripLabel(activityType: string | undefined): string {
  if (!activityType) return "Trip";
  const key = activityType.trim().toLowerCase().replaceAll("_", " ");
  const labels: Record<string, string> = {
    walking: "Walking trip",
    "on foot": "Walking trip",
    cycling: "Cycling trip",
    "in passenger vehicle": "Driving trip",
    driving: "Driving trip",
    motorcycling: "Motorcycle trip",
    "in bus": "Bus trip",
    "in subway": "Subway trip",
    "in train": "Train trip",
    "in tram": "Tram trip",
    "in ferry": "Ferry trip",
    flying: "Flight",
    sailing: "Sailing trip",
    skiing: "Skiing trip",
    running: "Running trip",
  };
  return labels[key] || `${titleCase(key)} trip`;
}

function titleCase(value: string): string {
  return value.replace(/\b\w/g, (letter) => letter.toUpperCase());
}

export function parseCoords(value: unknown): { lat: number; lon: number } | undefined {
  if (value == null) return undefined;
  if (typeof value === "string") return parseCoordString(value);
  if (typeof value !== "object") return undefined;
  const obj = value as Record<string, unknown>;
  if (typeof obj.latLng === "string") return parseCoordString(obj.latLng);
  if (obj.latLng && typeof obj.latLng === "object") return parseCoords(obj.latLng);
  if (typeof obj.placeLocation === "string" || (obj.placeLocation && typeof obj.placeLocation === "object")) {
    return parseCoords(obj.placeLocation);
  }
  const latE7 = firstNumber(obj.latitudeE7, obj.centerLatE7, obj.latE7);
  const lonE7 = firstNumber(obj.longitudeE7, obj.centerLngE7, obj.lngE7);
  if (latE7 != null && lonE7 != null) {
    return finitePair(fromE7(latE7, 90), fromE7(lonE7, 180));
  }
  const lat = firstNumber(obj.lat, obj.latitude);
  const lon = firstNumber(obj.lng, obj.lon, obj.longitude);
  if (lat != null && lon != null) return finitePair(lat, lon);
  return undefined;
}

function parseCoordString(value: string): { lat: number; lon: number } | undefined {
  const cleaned = value.trim().replace(/^geo:/i, "").replaceAll("°", "");
  const parts = cleaned.split(",").map((part) => part.trim());
  if (parts.length < 2) return undefined;
  return finitePair(Number(parts[0]), Number(parts[1]));
}

function fromE7(value: number, ceiling: number): number {
  let next = value;
  const limit = ceiling * 1e7;
  if (next > limit) next -= 2 ** 32;
  return next / 1e7;
}

function finitePair(lat: number, lon: number): { lat: number; lon: number } | undefined {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return undefined;
  if (Math.abs(lat) > 90 || Math.abs(lon) > 180) return undefined;
  return { lat, lon };
}

function looksLikeSegmentArray(raw: unknown[]): boolean {
  return raw.slice(0, 12).some((item) => {
    if (!item || typeof item !== "object") return false;
    const segment = item as Record<string, unknown>;
    return typeof segment.startTime === "string" && Boolean(segment.visit || segment.activity || segment.timelinePath);
  });
}

function asTime(value: unknown): string | undefined {
  if (typeof value === "string" && value.trim()) {
    if (/^\d+$/.test(value.trim())) return millisToIso(Number(value));
    return Number.isNaN(Date.parse(value)) ? undefined : value;
  }
  if (typeof value === "number" && Number.isFinite(value)) return millisToIso(value);
  return undefined;
}

function millisToIso(value: number): string | undefined {
  const ms = value < 1e12 ? value * 1000 : value;
  const date = new Date(ms);
  return Number.isNaN(date.getTime()) ? undefined : date.toISOString();
}

function offsetSuffix(value: string): string | null {
  if (value.endsWith("Z")) return "Z";
  const match = value.match(/[+-]\d{2}:?\d{2}$/);
  return match ? match[0] : null;
}

function asObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
}

function firstNumber(...values: unknown[]): number | undefined {
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) return value;
    if (typeof value === "string" && value.trim() && Number.isFinite(Number(value))) return Number(value);
  }
  return undefined;
}

function unknown(): ImportResult {
  return {
    records: [],
    issues: [
      {
        code: "unknown_schema",
        message:
          "Unknown location-history format. Export Timeline from Google Maps on the device, or add place labels manually. The file was not discarded.",
        needsClarification: true,
      },
    ],
    filteredOut: 0,
    source: SOURCE,
  };
}
