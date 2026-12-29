import type { DayDraft, ExportSelection, JournalRecord } from "./types";

const COORD = /-?\d{1,3}\.\d{3,}/;

export function buildExport(draft: DayDraft, selection: ExportSelection): string {
  const chosen = draft.records.filter((record) => selection.includeIds.includes(record.id) && !record.hidden);
  const lines: string[] = [];
  const heading = selection.format === "markdown" ? `# ${draft.entryDate}` : draft.entryDate;
  lines.push(heading);
  lines.push("");

  if (draft.body.trim()) {
    lines.push(draft.body.trim());
    lines.push("");
  } else if (chosen.length === 1 && chosen[0].type === "voice") {
    const voice = chosen[0].cleanedText || chosen[0].text || "";
    lines.push(voice);
    lines.push("");
  }

  for (const record of chosen) {
    if (record.type === "voice" && (draft.body.trim() || chosen.length === 1)) continue;
    const block = renderRecord(record, selection);
    if (block) {
      lines.push(block);
      lines.push("");
    }
  }

  if (selection.format === "markdown") {
    for (const callout of draft.callouts.filter(Boolean)) {
      lines.push(`> ${callout}`);
    }
  }

  const text = lines.join("\n").trim() + "\n";
  assertPrivate(text, selection, chosen);
  return text;
}

function renderRecord(record: JournalRecord, selection: ExportSelection): string {
  if (record.type === "voice") return record.cleanedText || record.text || "";
  if (record.type === "photo") {
    const caption = record.caption || record.mediaName || "Photo";
    return selection.format === "markdown" ? `- ${caption}` : caption;
  }
  if (record.type === "calendar") {
    return record.cancelled
      ? `Cancelled plan: ${record.title || "event"} (context only)`
      : `Plan: ${record.title || "event"}`;
  }
  if (record.type === "visit") return `Visit: ${record.place || "place"}`;
  if (record.type === "trip") return `Trip: ${record.place || record.title || "trip"}`;
  if (record.type === "task") return `${record.title || "Task"} (${record.status || "planned"})`;
  return record.title || record.text || "";
}

export function assertPrivate(text: string, selection: ExportSelection, records: JournalRecord[]): void {
  if (!selection.includeSourceIds) {
    for (const record of records) {
      if (record.id && text.includes(record.id) && /[a-z]+-\d+|@/.test(record.id)) {
        throw new Error(`Export leaked source id ${record.id}`);
      }
    }
  }
  if (!selection.includeCoordinates) {
    if (COORD.test(text) && records.some((record) => record.lat != null || record.lon != null)) {
      throw new Error("Export leaked coordinates");
    }
  }
}

export function exportContainsForbidden(text: string, forbidden: string[]): string[] {
  return forbidden.filter((item) => item && text.toLowerCase().includes(item.toLowerCase()));
}

export const REFLECTION_PROMPTS = [
  "What still feels unresolved?",
  "What do you want to remember about the quieter moments?",
];
