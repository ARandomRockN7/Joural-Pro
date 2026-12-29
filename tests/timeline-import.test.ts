import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { detectTimelineExport, looksLikeTimeline, parseCoords, parseTimelineExport } from "../lib/import/timeline";
import { parseCurrentEventsWikitext, wikipediaDayTitle } from "../lib/world-events";
import { formatLocalClock } from "../lib/time";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function loadJson(name: string) {
  return JSON.parse(readFileSync(join(root, "samples", name), "utf8"));
}

describe("Timeline export parsing", () => {
  const date = "2026-06-18";
  const timeZone = "America/Los_Angeles";

  it("parses Android semanticSegments and keeps only the selected local day", () => {
    const raw = loadJson("timeline-export.json");
    expect(looksLikeTimeline(raw)).toBe(true);
    const result = parseTimelineExport(raw, { date, timeZone });
    expect(result.format).toBe("android-semantic-segments");
    expect(result.records.map((record) => record.place)).toEqual([
      "Home",
      "Walking trip",
      "Visit",
      "Driving trip",
      "Work",
    ]);
    expect(result.filteredOut).toBe(2);
    const studio = result.records.find((record) => record.place === "Visit")!;
    expect(formatLocalClock(new Date(studio.start!), timeZone)).toBe("8:57 a.m.");
    expect(studio.lat).toBeCloseTo(34.0489, 4);
    expect(studio.lon).toBeCloseTo(-118.2518, 4);
    expect(result.records.every((record) => record.source === "maps-timeline")).toBe(true);
  });

  it("parses an iPhone array export with geo coordinates and overnight overlap", () => {
    const raw = loadJson("timeline-iphone.json");
    expect(looksLikeTimeline(raw)).toBe(true);
    const result = parseTimelineExport(raw, { date, timeZone });
    expect(result.format).toBe("iphone-array");
    expect(result.records.some((record) => record.place === "Home")).toBe(true);
    expect(result.records.some((record) => record.place === "Walking trip")).toBe(true);
    expect(result.records.some((record) => record.place === "Visit")).toBe(true);
    expect(result.records.some((record) => record.id.includes("Next") || record.place === "Visit" && record.start?.startsWith("2026-06-19"))).toBe(false);
    const visit = result.records.find((record) => record.place === "Visit")!;
    expect(visit.lat).toBeCloseTo(34.0489, 4);
    expect(visit.lon).toBeCloseTo(-118.2518, 4);
  });

  it("parses older timelineObjects with E7 coordinates and place names", () => {
    const raw = loadJson("timeline-objects.json");
    const result = parseTimelineExport(raw, { date, timeZone });
    expect(result.format).toBe("timeline-objects");
    expect(result.records.map((record) => record.place)).toEqual(["Walking trip", "Paper Studio"]);
    const studio = result.records.find((record) => record.place === "Paper Studio")!;
    expect(studio.lat).toBeCloseTo(34.0489, 4);
    expect(formatLocalClock(new Date(studio.start!), timeZone)).toBe("8:57 a.m.");
  });

  it("unwraps unsigned E7 coordinates and still asks for clarification on unknown files", () => {
    const wrappedLon = -1182437000 + 2 ** 32;
    expect(parseCoords({ latitudeE7: 340522000, longitudeE7: wrappedLon })).toEqual({
      lat: 34.0522,
      lon: -118.2437,
    });
    const unknown = detectTimelineExport({ mystery: true });
    expect(unknown.records).toHaveLength(0);
    expect(unknown.issues[0].message.toLowerCase()).toContain("unknown");
  });
});

describe("Wikipedia current events parsing", () => {
  it("builds the dated portal title and keeps only event sentences", () => {
    expect(wikipediaDayTitle("2026-06-18")).toBe("Portal:Current_events/2026_June_18");
    const events = parseCurrentEventsWikitext(`
'''Politics and elections'''
*[[2026 Labour Party leadership crisis]]
**Former mayor is elected after winning a by-election. [https://example.com/story (Example News)]
`);
    expect(events).toHaveLength(1);
    expect(events[0].text).toContain("Former mayor is elected");
    expect(events[0].sources).toContain("Example News");
  });
});
