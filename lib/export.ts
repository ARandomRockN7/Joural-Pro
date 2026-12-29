import { cardWhen, formatDayHeading, handoffLine } from "./labels";
import { formatOffset, offsetMinutes, recordInstant } from "./time";
import type { DayDraft, ExportSelection, JournalRecord } from "./types";

const COORD = /-?\d{1,3}\.\d{3,}/;

export function buildExport(draft: DayDraft, selection: ExportSelection): string {
  const chosen = draft.records
    .filter((record) => selection.includeIds.includes(record.id) && !record.hidden)
    .sort((a, b) => (recordInstant(a)?.getTime() ?? 0) - (recordInstant(b)?.getTime() ?? 0));
  const lines: string[] = [];
  const headingDate = formatDayHeading(draft.entryDate);
  lines.push(selection.format === "markdown" ? `# ${headingDate}` : headingDate);
  lines.push("");

  const body = draft.body.trim();
  if (body) {
    lines.push(body);
    lines.push("");
  } else if (chosen.length === 1 && chosen[0].type === "voice") {
    const voice = chosen[0].cleanedText || chosen[0].text || "";
    lines.push(voice);
    lines.push("");
  }

  const showOffset = dayHasMixedOffsets(chosen, draft.timeZone);
  for (const record of chosen) {
    if (record.type === "voice") {
      const voice = (record.cleanedText || record.text || "").trim();
      if (body && voice && body.includes(voice)) continue;
      if (!body && chosen.length === 1) continue;
    }
    const block = renderRecord(record, selection, draft.timeZone, showOffset);
    if (block) lines.push(block);
  }
  if (chosen.length) lines.push("");

  if (selection.format === "markdown") {
    for (const callout of draft.callouts.filter(Boolean)) {
      lines.push(`> ${callout}`);
    }
  }

  const text = lines.join("\n").trim() + "\n";
  assertPrivate(text, selection, chosen);
  return text;
}

function renderRecord(
  record: JournalRecord,
  selection: ExportSelection,
  timeZone: string,
  showOffset: boolean,
): string {
  const line = handoffLine(record, timeZone, showOffset);
  if (record.type === "voice") return record.cleanedText || record.text || line;
  return selection.format === "markdown" ? `- ${line}` : line;
}

function dayHasMixedOffsets(records: JournalRecord[], timeZone: string): boolean {
  const offsets = new Set(
    records
      .map((record) => recordInstant(record))
      .filter((instant): instant is Date => Boolean(instant))
      .map((instant) => formatOffset(offsetMinutes(instant, timeZone))),
  );
  return offsets.size > 1 || records.some((record) => record.missingOffset);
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

