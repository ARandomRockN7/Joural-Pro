import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/cursor/stores/self/media";
const PREFIX = process.env.SHOT_PREFIX || "assist2";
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
  return page;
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
    const first = document.querySelector("[data-record]");
    const assoc = document.querySelector("[data-association]");
    const world = document.querySelector("[data-testid=world-events], [data-testid=world-events-toggle]");
    const copy = [...document.querySelectorAll("button")].find((b) => /Copy/.test(b.textContent || "") && b.getBoundingClientRect().height > 0);
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), height: Math.round(r.height), inView: r.top >= 0 && r.bottom > 0 && r.top < window.innerHeight - 70 };
    };
    const cards = [...document.querySelectorAll(".timeline .card.compact, .timeline .card")].map((el) => Math.round(el.getBoundingClientRect().height));
    return {
      first: box(first),
      assoc: box(assoc),
      world: box(world),
      copy: box(copy),
      cardHeights: cards,
      titles: [...document.querySelectorAll(".card h3")].map((el) => el.textContent),
    };
  });
}

const desktop = await fresh(1280, 900);
await shot(desktop, "desktop-empty");
await clickText(desktop, "Phone Timeline export");
await new Promise((r) => setTimeout(r, 250));
await shot(desktop, "desktop-help");
const helpOpen = await desktop.$eval("[data-testid=timeline-help]", (el) => getComputedStyle(el).display !== "none" && (el.textContent || "").includes("Export Timeline data"));
check("phone timeline help available", helpOpen, "help panel opened");
await clickText(desktop, "Phone Timeline export");

await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 800));
await shot(desktop, "desktop-ordinary");
const ordinary = await layout(desktop);
check("ordinary first card in view", Boolean(ordinary.first?.inView), JSON.stringify(ordinary.first));
check("ordinary grouping reachable without burying first card", Boolean(ordinary.assoc?.inView) && Boolean(ordinary.first?.inView) && (ordinary.assoc?.top ?? 999) < (ordinary.first?.top ?? 0), JSON.stringify({ assoc: ordinary.assoc, first: ordinary.first }));
check("ordinary world events control in view", Boolean(ordinary.world?.inView), JSON.stringify(ordinary.world));
check("ordinary cards scan faster", (ordinary.cardHeights[0] ?? 999) < 110, JSON.stringify(ordinary.cardHeights));
const ordinaryText = await desktop.$eval("[data-testid=timeline]", (el) => el.textContent || "");
check("ordinary times not duplicated with offsets", /8:57/.test(ordinaryText) && !ordinaryText.includes("UTC-07:00"), ordinaryText.slice(0, 220));

await desktop.click("[data-testid=world-events-toggle]");
await desktop.waitForSelector("[data-testid=world-events]");
await new Promise((r) => setTimeout(r, 300));
await shot(desktop, "desktop-world-events");
const world = await desktop.$eval("[data-testid=world-events]", (el) => el.textContent || "");
check("world events present", /World events/.test(world) && world.length > 20, world.slice(0, 180));
await desktop.click("[data-testid=world-events-toggle]");

await desktop.evaluate(() => {
  const visit = document.querySelector("[data-record='visit-1']");
  [...(visit?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
  const voice = document.querySelector("[data-record='voice-1']");
  [...(voice?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await desktop.focus("[data-testid=editor]");
await desktop.keyboard.type("Need the quieter sketch printed.", { delay: 4 });
await clickText(desktop, "Preview Markdown");
await desktop.waitForSelector("[data-testid=export-preview]");
await shot(desktop, "desktop-write-export");
const exportBox = await layout(desktop);
check("desktop handoff visible without hunting", Boolean(exportBox.copy?.inView), JSON.stringify(exportBox.copy));
const exportText = await desktop.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check("handoff keeps scratch notes and included items", exportText.includes("Need the quieter sketch printed.") && exportText.includes("Paper Studio") && /looked at both sketches/.test(exportText), exportText);
const includedList = await desktop.$eval(".handoff-included", (el) => el.textContent || "");
check("included items listed in handoff", /Paper Studio/.test(includedList) && /Voice note/.test(includedList), includedList);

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
await new Promise((r) => setTimeout(r, 900));
await shot(timeline, "desktop-timeline");
const timelineLayout = await layout(timeline);
const timelineText = await timeline.$eval("[data-testid=timeline]", (el) => el.textContent || "");
check("timeline sample shows named places", /Home/.test(timelineText) && /Work/.test(timelineText), timelineText.slice(0, 240));
check("unnamed visit is not titled Visit", timelineLayout.titles.includes("Unnamed visit") && !timelineLayout.titles.includes("Visit"), JSON.stringify(timelineLayout.titles));
check("unnamed visit offers naming", /Name this place/.test(timelineText) && /8:57/.test(timelineText), timelineText.slice(0, 280));
await timeline.evaluate(() => {
  const unnamed = [...document.querySelectorAll(".card.unnamed input")][0];
  if (unnamed) {
    unnamed.focus();
    unnamed.value = "";
  }
});
await timeline.type(".card.unnamed input", "Neighborhood studio");
await timeline.keyboard.press("Tab");
await new Promise((r) => setTimeout(r, 300));
await shot(timeline, "desktop-timeline-named");
const namedText = await timeline.$eval("[data-testid=timeline]", (el) => el.textContent || "");
check("named visit keeps the new place", /Neighborhood studio/.test(namedText), namedText.slice(0, 280));

const mobile = await fresh(390, 844);
await shot(mobile, "mobile-empty");
await clickText(mobile, "Samples");
await new Promise((r) => setTimeout(r, 200));
await shot(mobile, "mobile-samples");
await clickText(mobile, "Load ordinary day");
await mobile.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 500));
await shot(mobile, "mobile-ordinary");
const mobileOrdinary = await layout(mobile);
check("mobile first card reachable", Boolean(mobileOrdinary.first?.inView) && (mobileOrdinary.first?.top ?? 999) < 400, JSON.stringify(mobileOrdinary));
check("mobile grouping reachable", Boolean(mobileOrdinary.assoc?.inView), JSON.stringify(mobileOrdinary.assoc));
check("mobile world events control reachable", Boolean(mobileOrdinary.world?.inView), JSON.stringify(mobileOrdinary.world));
check("mobile handoff action reachable", Boolean(mobileOrdinary.copy?.inView), JSON.stringify(mobileOrdinary.copy));

await mobile.click("[data-testid=world-events-toggle]");
await mobile.waitForSelector("[data-testid=world-events]");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-world-events");
await mobile.click("[data-testid=world-events-toggle]");

await mobile.evaluate(() => {
  const card = document.querySelector("[data-record='visit-1']");
  [...(card?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-write");
const mobileWrite = await layout(mobile);
check("mobile write handoff in view", Boolean(mobileWrite.copy?.inView), JSON.stringify(mobileWrite.copy));
await mobile.focus("[data-testid=editor]");
await mobile.keyboard.type("Phone scratch note.", { delay: 4 });
await clickText(mobile, "Preview Markdown");
await mobile.waitForSelector("[data-testid=export-preview]");
await shot(mobile, "mobile-export");
const mobileExport = await mobile.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check("mobile handoff includes scratch and visit", mobileExport.includes("Phone scratch note.") && mobileExport.includes("Paper Studio"), mobileExport);

const mobileClock = await fresh(390, 844);
await clickText(mobileClock, "Samples");
await clickText(mobileClock, "Load clock-change day");
await mobileClock.waitForSelector("[data-record='p1']");
await new Promise((r) => setTimeout(r, 400));
await shot(mobileClock, "mobile-clock");

const mobileTimeline = await fresh(390, 844);
await clickText(mobileTimeline, "Samples");
await clickText(mobileTimeline, "Load Timeline sample");
await mobileTimeline.waitForSelector("[data-record]");
await new Promise((r) => setTimeout(r, 800));
await shot(mobileTimeline, "mobile-timeline");
const mobileTimelineLayout = await layout(mobileTimeline);
check("mobile unnamed visit visible", mobileTimelineLayout.titles.includes("Unnamed visit"), JSON.stringify(mobileTimelineLayout.titles));

const mobileHelp = await fresh(390, 844);
await clickText(mobileHelp, "Phone Timeline export");
await new Promise((r) => setTimeout(r, 250));
await shot(mobileHelp, "mobile-help");

writeFileSync(`${OUT}/${PREFIX}-results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
