import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { parseNormalizedJson } from "../lib/import/json";
import { parseIcs } from "../lib/import/ics";
import { detectTimelineExport } from "../lib/import/timeline";
import { recordFromPhotoMeta } from "../lib/import/photo-meta";
import { reconstructDay, activeTimeline, contextRecords, emptyDraft } from "../lib/reconstruct";
import { cleanDictation } from "../lib/transcript";
import { buildExport, exportContainsForbidden, REFLECTION_PROMPTS } from "../lib/export";
import { dayWindow, formatLocalClock, formatOffset, offsetMinutes } from "../lib/time";
import { describeDayState, DEFAULT_SOURCES } from "../lib/connectors";
import { mergeRecords } from "../lib/merge";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadJson(name: string) {
  return JSON.parse(readFileSync(join(root, "samples", name), "utf8"));
}

function loadText(name: string) {
  return readFileSync(join(root, "samples", name), "utf8");
}

describe("1. Reconstruct a normal day", () => {
  const date = "2026-06-18";
  const timeZone = "America/Los_Angeles";
  const imported = parseNormalizedJson(loadJson("ordinary-day.json"), { date, timeZone, source: "demo" });
  const first = reconstructDay({ date, timeZone, incoming: imported.records });

  it("includes the visit, plan, photo and voice note and suggests an association", () => {
    const ids = first.dayRecords.map((record) => record.id);
    expect(ids).toEqual(expect.arrayContaining(["visit-1", "cal-1", "photo-1", "voice-1"]));
    const visit = first.dayRecords.find((record) => record.id === "visit-1")!;
    const plan = first.dayRecords.find((record) => record.id === "cal-1")!;
    const photo = first.dayRecords.find((record) => record.id === "photo-1")!;
    const voice = first.dayRecords.find((record) => record.id === "voice-1")!;
    expect(formatLocalClock(new Date(visit.start!), timeZone)).toBe("8:57 a.m.");
    expect(formatLocalClock(new Date(plan.start!), timeZone)).toBe("9:00 a.m.");
    expect(formatLocalClock(new Date(photo.at!), timeZone)).toBe("9:12 a.m.");
    expect(formatLocalClock(new Date(voice.at!), timeZone)).toBe("9:44 a.m.");
    expect(first.associations.length).toBeGreaterThan(0);
    expect(new Set(first.dayRecords.map((record) => record.id)).size).toBe(first.dayRecords.length);
  });

  it("keeps a rejected association after reimport on the open page", () => {
    const associationId = first.associations[0].id;
    const reimported = parseNormalizedJson(loadJson("ordinary-day.json"), { date, timeZone, source: "demo" });
    const again = reconstructDay({
      date,
      timeZone,
      existing: first.records,
      incoming: reimported.records,
      rejectedAssociationIds: [associationId],
    });
    expect(again.associations.find((item) => item.id === associationId)).toBeUndefined();
    expect(again.records.filter((record) => record.id === "photo-1")).toHaveLength(1);
  });

  it("treats planned vs completed tasks and the following midnight photo correctly", () => {
    const planned = first.dayRecords.find((record) => record.id === "task-1");
    const completed = first.dayRecords.find((record) => record.id === "task-2");
    const nextPhoto = first.dayRecords.find((record) => record.id === "photo-2");
    expect(planned?.status).toBe("planned");
    expect(planned?.completedAt).toBeUndefined();
    expect(completed?.completedAt).toBe("2026-06-19T01:05:00Z");
    expect(formatLocalClock(new Date(completed!.completedAt!), timeZone)).toBe("6:05 p.m.");
    expect(nextPhoto).toBeUndefined();
    const june19 = parseNormalizedJson(loadJson("ordinary-day.json"), {
      date: "2026-06-19",
      timeZone,
      source: "demo",
    });
    expect(june19.records.some((record) => record.id === "photo-2")).toBe(true);
  });

  it("cleans only the dictated text and preserves the unresolved choice", () => {
    const voice = first.dayRecords.find((record) => record.id === "voice-1")!;
    const { cleaned } = cleanDictation(voice.text!);
    expect(cleaned).toBe("I looked at both sketches. I liked the quieter one. I still want to see it printed.");
    expect(cleaned.toLowerCase()).not.toMatch(/attendee|order|lesson|meeting/);
  });

  it("exports only the selected entry without private fields", () => {
    const voice = first.dayRecords.find((record) => record.id === "voice-1")!;
    const { cleaned } = cleanDictation(voice.text!);
    const draft = emptyDraft(date, timeZone);
    draft.records = first.dayRecords.map((record) =>
      record.id === "voice-1" ? { ...record, cleanedText: cleaned } : record,
    );
    draft.body = cleaned;
    draft.entryDate = date;
    const exported = buildExport(draft, {
      includeIds: ["voice-1"],
      includeMedia: false,
      includeCoordinates: false,
      includeSourceIds: false,
      format: "markdown",
    });
    expect(exported).toContain(cleaned);
    expect(exported).toContain("June 18, 2026");
    const withVisit = buildExport(
      { ...draft, selectedIds: ["visit-1", "voice-1"] },
      {
        includeIds: ["visit-1", "voice-1"],
        includeMedia: false,
        includeCoordinates: false,
        includeSourceIds: false,
        format: "markdown",
      },
    );
    expect(withVisit).toContain(cleaned);
    expect(withVisit).toContain("Paper Studio");
    expect(withVisit).toContain("8:57");
    const leaked = exportContainsForbidden(exported, [
      "Two pencil sketches",
      "Paper Studio",
      "visit-1",
      "photo-1",
      "cal-1",
      "task-1",
      "Next day's sample",
      ...REFLECTION_PROMPTS,
    ]);
    expect(leaked).toEqual([]);
  });
});

describe("2. Test the clock change", () => {
  const date = "2026-11-01";
  const timeZone = "America/Los_Angeles";
  const imported = parseNormalizedJson(loadJson("clock-change.json"), { date, timeZone, source: "demo" });

  it("uses a 25-hour local day from 07:00 UTC to just before 08:00 UTC", () => {
    const window = dayWindow(date, timeZone);
    expect(window.startUtc).toBe("2026-11-01T07:00:00.000Z");
    expect(window.endUtc).toBe("2026-11-02T08:00:00.000Z");
    expect(window.durationHours).toBe(25);
  });

  it("applies each clock-change record rule", () => {
    const ids = imported.records.map((record) => record.id);
    expect(ids).not.toContain("p0");
    expect(ids).toContain("p1");
    expect(ids).toContain("p2");
    const p1 = imported.records.find((record) => record.id === "p1")!;
    const p2 = imported.records.find((record) => record.id === "p2")!;
    expect(formatLocalClock(new Date(p1.at!), timeZone)).toBe("1:30 a.m.");
    expect(formatLocalClock(new Date(p2.at!), timeZone)).toBe("1:30 a.m.");
    expect(formatOffset(offsetMinutes(new Date(p1.at!), timeZone))).toBe("UTC-07:00");
    expect(formatOffset(offsetMinutes(new Date(p2.at!), timeZone))).toBe("UTC-08:00");
    expect(p1.at! < p2.at!).toBe(true);
    const cancelled = imported.records.find((record) => record.id === "c1")!;
    expect(cancelled.cancelled).toBe(true);
    expect(activeTimeline(imported.records).some((record) => record.id === "c1")).toBe(false);
    expect(contextRecords(imported.records).some((record) => record.id === "c1")).toBe(true);
    const voice = imported.records.find((record) => record.id === "v1")!;
    expect(voice.text).toMatch(/unsure/);
    expect(voice.text).not.toMatch(/attended|successful pickup|picked up the notebook successfully/i);
    expect(ids).toContain("p3");
    expect(ids).not.toContain("p4");
  });

  it("keeps four active records and one cancelled record after two imports", () => {
    const once = parseNormalizedJson(loadJson("clock-change.json"), { date, timeZone, source: "demo" });
    const twice = mergeRecords(
      once.records,
      parseNormalizedJson(loadJson("clock-change.json"), { date, timeZone, source: "demo" }).records,
    );
    expect(activeTimeline(twice)).toHaveLength(4);
    expect(twice.filter((record) => record.cancelled)).toHaveLength(1);
  });

  it("exports v1 alone with uncertainty and no other records", () => {
    const voice = imported.records.find((record) => record.id === "v1")!;
    const draft = emptyDraft(date, timeZone);
    draft.records = imported.records;
    draft.body = voice.text!;
    const exported = buildExport(draft, {
      includeIds: ["v1"],
      includeMedia: false,
      includeCoordinates: false,
      includeSourceIds: false,
      format: "text",
    });
    expect(exported).toContain("I’m still unsure about the design.");
    expect(exported).not.toContain("Studio review");
    expect(exported).not.toContain("Blue notebook");
    expect(exported).not.toContain("Green notebook");
    expect(exported).not.toContain("Desk lamp");
    expect(exported.toLowerCase()).not.toContain("attended");
  });
});

describe("3. Read an actual calendar format", () => {
  const date = "2026-06-18";
  const timeZone = "America/Los_Angeles";
  const ics = loadText("sample.ics");

  it("includes the overnight overlap and the all-day reminder, and keeps the cancelled appointment out of the active timeline", () => {
    const imported = parseIcs(ics, { date, timeZone });
    const titles = imported.records.map((record) => record.title);
    expect(titles).toContain("Late sketch session");
    expect(titles).toContain("Check print samples");
    const cancelled = imported.records.find((record) => record.title === "Studio appointment");
    expect(cancelled?.cancelled).toBe(true);
    expect(activeTimeline(imported.records).some((record) => record.title === "Studio appointment")).toBe(false);
    const overlap = imported.records.find((record) => record.title === "Late sketch session")!;
    expect(overlap.start).toBe("2026-06-18T06:45:00Z");
    expect(overlap.end).toBe("2026-06-18T07:15:00Z");
  });

  it("makes reimport safe", () => {
    const first = parseIcs(ics, { date, timeZone }).records;
    const second = mergeRecords(first, parseIcs(ics, { date, timeZone }).records);
    expect(second).toHaveLength(first.length);
  });
});

describe("4. Privacy and resilience", () => {
  it("distinguishes unavailable sources from an empty day", () => {
    const off = DEFAULT_SOURCES.map((source) =>
      source.id === "local-photos" ? { ...source, enabled: false, state: "unavailable" as const } : source,
    );
    const unavailable = describeDayState({ recordCount: 0, sources: off });
    const empty = describeDayState({
      recordCount: 0,
      sources: DEFAULT_SOURCES.map((source) => ({ ...source, state: "empty" as const })),
    });
    expect(unavailable.message.toLowerCase()).toContain("unavailable");
    expect(empty.message).toBe("No records for this day.");
    expect(unavailable.kind).not.toBe(empty.kind);
  });

  it("asks for clarification on an undated photo and an unknown export", () => {
    const photo = recordFromPhotoMeta({ name: "undated.jpg", modifiedAt: "2026-06-18T20:00:00Z" });
    expect(photo.record?.uncertainTimestamp).toBe(true);
    expect(photo.record?.at).toBeUndefined();
    expect(photo.issues.some((issue) => issue.needsClarification)).toBe(true);
    const unknown = parseNormalizedJson({ hello: "world" }, { date: "2026-06-18", timeZone: "UTC" });
    expect(unknown.records).toHaveLength(0);
    expect(unknown.issues[0].needsClarification).toBe(true);
    const timeline = detectTimelineExport({ mystery: true });
    expect(timeline.issues[0].message.toLowerCase()).toContain("unknown");
  });
});
