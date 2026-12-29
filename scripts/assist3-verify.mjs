import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist3";
mkdirSync(OUT, { recursive: true });

const browser = await puppeteer.launch({
  executablePath: "/usr/bin/google-chrome",
  headless: "new",
  args: ["--no-sandbox", "--disable-gpu"],
});

const results = [];
const check = (name, pass, detail) => {
  results.push({ name, pass, detail });
  console.log(`${pass ? "PASS" : "FAIL"} ${name}: ${detail}`);
};

async function fresh(width, height) {
  const page = await browser.newPage();
  await page.setViewport({ width, height });
  await page.goto(BASE, { waitUntil: "networkidle0", timeout: 60000 });
  await page.evaluate(() => sessionStorage.clear());
  await page.reload({ waitUntil: "networkidle0", timeout: 60000 });
  await page.waitForFunction(() => !document.body.textContent?.includes("Checking sign-in"));
  const origin = new URL(BASE).origin;
  await page.browserContext().overridePermissions(origin, ["clipboard-read", "clipboard-write", "clipboard-sanitized-write"]);
  return page;
}

async function copiedHandoff(page) {
  const clickCopy = () =>
    page.evaluate(() => {
      const button = [...document.querySelectorAll("button")].find((item) => /Copy/.test(item.textContent || "") && item.getBoundingClientRect().height > 0);
      button?.click();
    });
  await clickCopy();
  await page.waitForFunction(() => /Copied|Copy failed|Name the unnamed visit/.test(document.body.textContent || ""), { timeout: 4000 }).catch(() => {});
  const needsName = await page.evaluate(
    () => /Name the unnamed visit/.test(document.body.textContent || "") && !/Copied selected notes/.test(document.body.textContent || ""),
  );
  if (needsName) {
    await clickCopy();
    await page.waitForFunction(() => /Copied|Copy failed/.test(document.body.textContent || ""), { timeout: 4000 }).catch(() => {});
  }
  return page.evaluate(async () => {
    try {
      return await navigator.clipboard.readText();
    } catch (error) {
      return `clipboard error: ${error}`;
    }
  });
}

async function clickText(page, text) {
  await page.evaluate((label) => {
    [...document.querySelectorAll("button")].find((b) => b.textContent?.includes(label))?.click();
  }, text);
}

async function shot(page, name) {
  await page.screenshot({ path: `${OUT}/${PREFIX}-${name}.png` });
}

async function layout(page) {
  return page.evaluate(() => {
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), inView: r.top >= 0 && r.bottom > 0 && r.top < window.innerHeight - 70 };
    };
    const assoc = document.querySelector("[data-association]");
    return {
      header: box(document.querySelector(".topbar")),
      toolbar: box(document.querySelector(".toolbar")),
      first: box(document.querySelector("[data-record]")),
      assoc: box(assoc),
      assocText: assoc?.textContent || "",
      chips: [...document.querySelectorAll(".assoc-chip")].map((el) => el.textContent),
      editPlace: [...document.querySelectorAll("button")].filter((b) => (b.textContent || "").trim() === "Edit place").length,
      copy: box([...document.querySelectorAll("button")].find((b) => /Copy/.test(b.textContent || "") && b.getBoundingClientRect().height > 0)),
      date: Boolean(document.querySelector("input[type=date]")),
      zone: Boolean(document.querySelector("select")),
    };
  });
}

const desktop = await fresh(1280, 900);
await shot(desktop, "desktop-empty");
await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 700));
await shot(desktop, "desktop-ordinary");
const ordinary = await layout(desktop);
check("desktop first card in view", Boolean(ordinary.first?.inView), JSON.stringify(ordinary.first));
check("desktop named cards have no Edit place", ordinary.editPlace === 0, String(ordinary.editPlace));
check("desktop nearby items identifiable", ["Review cover sketches", "Two pencil sketches", "Paper Studio", "Voice note"].every((item) => ordinary.chips.includes(item)), JSON.stringify(ordinary.chips));

await desktop.click("[data-record='visit-1'] .title-rename");
await desktop.waitForSelector("[data-record='visit-1'] .place-edit input");
await desktop.$eval("[data-record='visit-1'] .place-edit input", (el) => {
  el.focus();
  el.value = "";
});
await desktop.type("[data-record='visit-1'] .place-edit input", "Paper Studio loft");
await desktop.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await shot(desktop, "desktop-renamed");
const renamed = await desktop.$eval("[data-record='visit-1']", (el) => el.textContent || "");
check("desktop visit rename still works", /Paper Studio loft/.test(renamed), renamed);

await desktop.evaluate(() => {
  [...document.querySelectorAll("[data-record='visit-1'] button, [data-record='voice-1'] button")]
    .filter((b) => b.textContent === "Include")
    .forEach((b) => b.click());
});
await desktop.focus("[data-testid=editor]");
await desktop.keyboard.type("Need the quieter sketch printed.", { delay: 3 });
await clickText(desktop, "Preview Markdown");
await desktop.waitForSelector("[data-testid=export-preview]");
await shot(desktop, "desktop-write-export");

const clock = await fresh(1280, 900);
await clickText(clock, "Samples");
await clickText(clock, "Load clock-change day");
await clock.waitForSelector("[data-record='p1']");
await new Promise((r) => setTimeout(r, 400));
await shot(clock, "desktop-clock");
const clocks = await clock.$$eval("[data-record='p1'], [data-record='p2']", (els) => els.map((el) => el.textContent || ""));
check("clock offsets distinguish 1:30 photos", clocks[0] !== clocks[1] && clocks.every((text) => text.includes("1:30") && /UTC-0[78]/.test(text)), clocks.join(" || "));

const timeline = await fresh(1280, 900);
await clickText(timeline, "Samples");
await clickText(timeline, "Load Timeline sample");
await timeline.waitForSelector("[data-record]");
await new Promise((r) => setTimeout(r, 800));
await shot(timeline, "desktop-timeline");
const timelineLayout = await layout(timeline);
check("timeline named cards have no Edit place", timelineLayout.editPlace === 0, String(timelineLayout.editPlace));
await timeline.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Home" || title === "Unnamed visit") {
      [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
    }
  }
});
await timeline.focus("[data-testid=editor]");
await timeline.keyboard.type("Walked from home, then stopped without a place name.", { delay: 3 });
await clickText(timeline, "Preview Markdown");
await timeline.waitForSelector("[data-testid=export-preview]");
await shot(timeline, "desktop-timeline-handoff");
const timelineExport = await timeline.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check(
  "timeline handoff keeps scratch, named place, and unnamed visit",
  timelineExport.includes("Walked from home, then stopped without a place name.") &&
    timelineExport.includes("Home") &&
    timelineExport.includes("Unnamed visit") &&
    /8:12/.test(timelineExport) &&
    /8:57/.test(timelineExport) &&
    !/34\.04|-118\.25/.test(timelineExport),
  timelineExport,
);
const timelineCopied = await copiedHandoff(timeline);
check(
  "copied timeline handoff matches preview",
  timelineCopied.includes("Walked from home, then stopped without a place name.") &&
    timelineCopied.includes("Home") &&
    timelineCopied.includes("Unnamed visit") &&
    /8:12/.test(timelineCopied) &&
    /8:57/.test(timelineCopied) &&
    !/34\.04|-118\.25/.test(timelineCopied),
  timelineCopied,
);

await timeline.click(".card.unnamed input");
await timeline.type(".card.unnamed input", "Neighborhood studio");
await timeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 250));
await clickText(timeline, "Preview Markdown");
await new Promise((r) => setTimeout(r, 200));
const namedExport = await timeline.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check("named timeline visit replaces Unnamed visit in handoff", namedExport.includes("Neighborhood studio") && !namedExport.includes("Unnamed visit"), namedExport);
await shot(timeline, "desktop-timeline-named-handoff");

await timeline.click("[data-testid=world-events-toggle]");
await timeline.waitForSelector("[data-testid=world-events]");
await shot(timeline, "desktop-world-events");
const world = await timeline.$eval("[data-testid=world-events]", (el) => el.textContent || "");
check("world events present", /World events/.test(world) && world.length > 20, world.slice(0, 160));

const mobile = await fresh(390, 844);
await shot(mobile, "mobile-empty");
await clickText(mobile, "Samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await shot(mobile, "mobile-ordinary");
const mobileOrdinary = await layout(mobile);
check("mobile day controls stay available", mobileOrdinary.date && mobileOrdinary.zone, JSON.stringify({ date: mobileOrdinary.date, zone: mobileOrdinary.zone }));
check("mobile header gives the day more of the first screen", (mobileOrdinary.header?.height ?? 999) < 130 && (mobileOrdinary.toolbar?.height ?? 999) < 70 && (mobileOrdinary.first?.top ?? 999) < 520 && mobileOrdinary.first?.inView, JSON.stringify(mobileOrdinary));
check("mobile first card reachable", Boolean(mobileOrdinary.first?.inView), JSON.stringify(mobileOrdinary.first));
check("mobile nearby items identifiable", ["Review cover sketches", "Two pencil sketches", "Paper Studio", "Voice note"].every((item) => mobileOrdinary.chips.includes(item)), JSON.stringify(mobileOrdinary.chips));
check("mobile nearby confirm and reject usable", /Confirm/.test(mobileOrdinary.assocText) && /Reject/.test(mobileOrdinary.assocText) && Boolean(mobileOrdinary.assoc?.inView), mobileOrdinary.assocText);
check("mobile named cards have no Edit place", mobileOrdinary.editPlace === 0, String(mobileOrdinary.editPlace));
check("mobile handoff action reachable", Boolean(mobileOrdinary.copy?.inView), JSON.stringify(mobileOrdinary.copy));

await mobile.evaluate(() => {
  const card = document.querySelector("[data-record='visit-1']");
  [...(card?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 250));
await shot(mobile, "mobile-write");

const mobileTimeline = await fresh(390, 844);
await clickText(mobileTimeline, "Samples");
await clickText(mobileTimeline, "Load Timeline sample");
await mobileTimeline.waitForSelector("[data-record]");
await new Promise((r) => setTimeout(r, 700));
await shot(mobileTimeline, "mobile-timeline");
const mobileTimelineLayout = await layout(mobileTimeline);
check("mobile unnamed visit still nameable", /Name this place/.test(await mobileTimeline.$eval("[data-testid=timeline]", (el) => el.textContent || "")), JSON.stringify(mobileTimelineLayout));
check("mobile timeline named cards have no Edit place", mobileTimelineLayout.editPlace === 0, String(mobileTimelineLayout.editPlace));

await mobileTimeline.evaluate(() => {
  for (const card of document.querySelectorAll("[data-record]")) {
    const title = card.querySelector("h3, .title-rename")?.textContent || "";
    if (title === "Home" || title === "Unnamed visit") {
      [...card.querySelectorAll("button")].find((b) => b.textContent === "Include")?.click();
    }
  }
});
await clickText(mobileTimeline, "Write");
await mobileTimeline.focus("[data-testid=editor]");
await mobileTimeline.keyboard.type("Phone Timeline scratch note.", { delay: 3 });
await clickText(mobileTimeline, "Preview Markdown");
await mobileTimeline.waitForSelector("[data-testid=export-preview]");
await shot(mobileTimeline, "mobile-timeline-handoff");
const mobileTimelineExport = await mobileTimeline.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check(
  "mobile timeline handoff keeps scratch, Home, and unnamed visit",
  mobileTimelineExport.includes("Phone Timeline scratch note.") && mobileTimelineExport.includes("Home") && mobileTimelineExport.includes("Unnamed visit"),
  mobileTimelineExport,
);
const mobileTimelineCopied = await copiedHandoff(mobileTimeline);
check(
  "copied mobile timeline handoff keeps scratch, Home, and unnamed visit",
  mobileTimelineCopied.includes("Phone Timeline scratch note.") && mobileTimelineCopied.includes("Home") && mobileTimelineCopied.includes("Unnamed visit") && !/34\.04|-118\.25/.test(mobileTimelineCopied),
  mobileTimelineCopied,
);

const mobileClock = await fresh(390, 844);
await clickText(mobileClock, "Samples");
await clickText(mobileClock, "Load clock-change day");
await mobileClock.waitForSelector("[data-record='p1']");
await new Promise((r) => setTimeout(r, 350));
await shot(mobileClock, "mobile-clock");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
