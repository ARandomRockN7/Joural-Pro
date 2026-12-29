import { recordInstant } from "./time";
import type { Association, JournalRecord } from "./types";

const WINDOW_MS = 90 * 60 * 1000;

function placeKey(record: JournalRecord): string {
  return (record.place || "").trim().toLowerCase();
}

export function suggestAssociations(records: JournalRecord[]): Association[] {
  const visible = records.filter((record) => !record.hidden && !record.cancelled && !record.uncertainTimestamp);
  const used = new Set<string>();
  const associations: Association[] = [];

  for (const seed of visible) {
    if (used.has(seed.id)) continue;
    const seedTime = recordInstant(seed)?.getTime();
    if (seedTime == null) continue;
    const cluster = [seed];
    for (const other of visible) {
      if (other.id === seed.id || used.has(other.id)) continue;
      const otherTime = recordInstant(other)?.getTime();
      if (otherTime == null) continue;
      const close = Math.abs(otherTime - seedTime) <= WINDOW_MS;
      const samePlace = Boolean(placeKey(seed) && placeKey(seed) === placeKey(other));
      const relatedTypes = new Set([seed.type, other.type]);
      const voiceNearby = relatedTypes.has("voice") && close;
      if (close && (samePlace || voiceNearby)) {
        cluster.push(other);
      }
    }
    if (cluster.length < 2) continue;
    for (const item of cluster) used.add(item.id);
    const ids = cluster.map((item) => item.id).sort();
    associations.push({
      id: `assoc:${ids.join("+")}`,
      recordIds: ids,
      kind: "suggested",
    });
  }
  return associations;
}

export function associationLabel(association: Association): string {
  if (association.kind === "confirmed") return "Confirmed association";
  if (association.kind === "direct") return "Direct evidence";
  return "Suggested association — sources stay distinct";
}

export function evidenceNote(record: JournalRecord): string {
  if (record.type === "calendar") {
    return record.cancelled
      ? "Cancelled plan. Available as supporting context only; not attendance."
      : "Calendar event: a plan, not proof of attendance.";
  }
  if (record.type === "photo") {
    return "Photo: nearby capture. It does not prove who was there or what occurred.";
  }
  if (record.type === "visit") {
    return record.accuracy === "approximate"
      ? "Visit estimate. Duration and place stay editable."
      : "Visit record.";
  }
  if (record.type === "trip") {
    return "Trip estimate from Timeline. The place label stays editable.";
  }
  if (record.type === "task") {
    return record.status === "completed" && record.completedAt
      ? "Task completion with an explicit completion time."
      : "Planned task. No completion evidence.";
  }
  if (record.type === "voice") {
    return "Dictation in the writer's words.";
  }
  return "Source record.";
}
