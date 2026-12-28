import type { ImportResult } from "../types";

export function detectTimelineExport(raw: unknown): ImportResult {
  if (!raw || typeof raw !== "object") {
    return unknown();
  }
  const doc = raw as Record<string, unknown>;
  if (Array.isArray(doc.timelineObjects) || Array.isArray(doc.semanticSegments) || Array.isArray(doc.locations)) {
    return {
      records: [],
      issues: [
        {
          code: "timeline_unparsed_variant",
          message:
            "This looks like a Google Maps Timeline export, but this release only stores the file for review. Confirm the export variant before records are placed on the day. You can add a place label by hand without GPS.",
          needsClarification: true,
        },
      ],
      filteredOut: 0,
      source: "maps-timeline",
      format: "google-maps-timeline-detected",
    };
  }
  return unknown();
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
    source: "maps-timeline",
  };
}

export function looksLikeTimeline(raw: unknown): boolean {
  if (!raw || typeof raw !== "object") return false;
  const doc = raw as Record<string, unknown>;
  return Array.isArray(doc.timelineObjects) || Array.isArray(doc.semanticSegments) || Array.isArray(doc.locations);
}
