import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { parseNormalizedJson } from "../lib/import/json";
import { reconstructDay } from "../lib/reconstruct";

describe("association measurements", () => {
  it("prints suggested clusters for the supplied examples", () => {
    const ordinary = reconstructDay({
      date: "2026-06-18",
      timeZone: "America/Los_Angeles",
      incoming: parseNormalizedJson(JSON.parse(readFileSync("samples/ordinary-day.json", "utf8")), {
        date: "2026-06-18",
        timeZone: "America/Los_Angeles",
        source: "demo",
      }).records,
    });
    const clock = reconstructDay({
      date: "2026-11-01",
      timeZone: "America/Los_Angeles",
      incoming: parseNormalizedJson(JSON.parse(readFileSync("samples/clock-change.json", "utf8")), {
        date: "2026-11-01",
        timeZone: "America/Los_Angeles",
        source: "demo",
      }).records,
    });
    console.log("ordinary associations", JSON.stringify(ordinary.associations));
    console.log("clock associations", JSON.stringify(clock.associations));
    expect(ordinary.associations.some((item) => item.recordIds.includes("cal-1") && item.recordIds.includes("photo-1"))).toBe(true);
    expect(clock.associations.every((item) => !item.recordIds.includes("c1"))).toBe(true);
    expect(clock.associations.some((item) => item.recordIds.includes("p1") && item.recordIds.includes("p2"))).toBe(false);
  });
});
