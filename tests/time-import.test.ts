import { describe, expect, it } from "vitest";
import { dayWindow } from "../lib/time";
import { parseIcs } from "../lib/import/ics";
import { cleanDictation } from "../lib/transcript";

describe("time windows", () => {
  it("computes each midnight separately", () => {
    const june = dayWindow("2026-06-18", "America/Los_Angeles");
    expect(june.startUtc).toBe("2026-06-18T07:00:00.000Z");
    expect(june.endUtc).toBe("2026-06-19T07:00:00.000Z");
    expect(june.durationHours).toBe(24);
  });
});

describe("ics parser details", () => {
  it("does not invent attendance for a cancelled event", () => {
    const result = parseIcs(
      `BEGIN:VCALENDAR
BEGIN:VEVENT
UID:x
DTSTART:20260618T190000Z
DTEND:20260618T193000Z
STATUS:CANCELLED
SUMMARY:Studio appointment
END:VEVENT
END:VCALENDAR`,
      { date: "2026-06-18", timeZone: "America/Los_Angeles" },
    );
    expect(result.records[0].cancelled).toBe(true);
    expect(result.records[0].status).toBe("cancelled");
  });
});

describe("dictation cleanup", () => {
  it("removes filler only", () => {
    expect(cleanDictation("I, um, looked at both sketches. I liked the quieter one. I still want to see it printed.").cleaned).toBe(
      "I looked at both sketches. I liked the quieter one. I still want to see it printed.",
    );
  });
});
