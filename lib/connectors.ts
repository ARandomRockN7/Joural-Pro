import type { SourceStatus } from "./types";

export const FOLLOW_ON_SOURCES = new Set(["outlook", "google-photos", "notion"]);

export const DEFAULT_SOURCES: SourceStatus[] = [
  { id: "demo", label: "Synthetic samples", enabled: true, state: "ready", detail: "Demo records stay separate from personal imports." },
  { id: "local-json", label: "Local JSON", enabled: true, state: "ready", detail: "Normalized journal JSON stays on this device until you save a cloud draft." },
  { id: "local-photos", label: "Local photos", enabled: true, state: "ready", detail: "Selected photos only. The library is not searched." },
  { id: "calendar-file", label: "Calendar file", enabled: true, state: "ready", detail: "ICS import works when calendar sign-in is unavailable." },
  { id: "maps-timeline", label: "Maps Timeline export", enabled: true, state: "ready", detail: "Phone export is filtered to this day in the browser. Coordinates stay on this device." },
  { id: "paste", label: "Typed or pasted text", enabled: true, state: "ready", detail: "Plain text fallback." },
  { id: "dictation", label: "Microphone / audio", enabled: true, state: "ready", detail: "Permission, upload, or typed fallback." },
  { id: "outlook", label: "Outlook calendar", enabled: false, state: "unavailable", detail: "Follow-on. Delegated read-only Graph is not configured." },
  { id: "google-photos", label: "Google Photos", enabled: false, state: "unavailable", detail: "Follow-on. Picker is not configured. Local uploads remain available." },
  { id: "notion", label: "Notion", enabled: false, state: "unavailable", detail: "Follow-on. Scoped records are not connected." },
];

export function describeDayState(options: {
  recordCount: number;
  sources: SourceStatus[];
}): { kind: "empty" | "unavailable" | "partial" | "ready"; message: string } {
  const working = options.sources.filter((source) => !FOLLOW_ON_SOURCES.has(source.id));
  const unavailable = working.filter((source) => !source.enabled || source.state === "unavailable");
  const loading = working.filter((source) => source.state === "loading");
  if (loading.length) {
    return { kind: "partial", message: "Some sources are still loading. Available evidence is shown now." };
  }
  if (options.recordCount === 0 && unavailable.length) {
    return {
      kind: "unavailable",
      message: "A source is unavailable. This is not the same as a day with no records.",
    };
  }
  if (options.recordCount === 0) {
    return { kind: "empty", message: "No records for this day." };
  }
  if (unavailable.length) {
    return { kind: "partial", message: "Partial day: some sources are unavailable. Other records stay available." };
  }
  return { kind: "ready", message: "Timeline ready." };
}
