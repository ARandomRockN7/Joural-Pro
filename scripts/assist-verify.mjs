import puppeteer from "puppeteer-core";
import { mkdirSync, writeFileSync } from "node:fs";

const BASE = process.env.APP_URL || "http://127.0.0.1:3000";
const OUT = process.env.SHOT_DIR || "/tmp/assist-shots";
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
  await page.screenshot({ path: `${OUT}/${name}.png` });
}

async function layout(page) {
  return page.evaluate(() => {
    const first = document.querySelector("[data-record]");
    const handoff = document.querySelector(".handoff-bar, .pane-handoff");
    const copy = [...document.querySelectorAll("button")].find((b) => /Copy/.test(b.textContent || ""));
    const box = (el) => {
      if (!el) return null;
      const r = el.getBoundingClientRect();
      return { top: Math.round(r.top), bottom: Math.round(r.bottom), inView: r.top >= 0 && r.top < window.innerHeight - 70 };
    };
    return {
      first: box(first),
      handoff: box(handoff),
      copy: box(copy),
      preview: Boolean(document.querySelector("[data-testid=import-preview]")),
      helpVisible: getComputedStyle(document.querySelector("[data-testid=timeline-help]")).display !== "none",
    };
  });
}

const desktop = await fresh(1280, 900);
await shot(desktop, "desktop-empty");
const empty = await layout(desktop);
check("desktop empty help stays closed", empty.helpVisible === false, JSON.stringify(empty));
check("desktop empty has no import preview", empty.preview === false, JSON.stringify(empty));

await clickText(desktop, "Phone Timeline export");
await new Promise((r) => setTimeout(r, 250));
await shot(desktop, "desktop-help");
const helpOpen = await desktop.$eval("[data-testid=timeline-help]", (el) => getComputedStyle(el).display !== "none" && (el.textContent || "").includes("Export Timeline data"));
check("phone timeline help available", helpOpen, "help panel opened");
await clickText(desktop, "Phone Timeline export");

await clickText(desktop, "Samples");
await clickText(desktop, "Load ordinary day");
await desktop.waitForSelector("[data-record='visit-1']");
await new Promise((r) => setTimeout(r, 700));
await shot(desktop, "desktop-ordinary");
const ordinary = await layout(desktop);
check("ordinary import skips blocking preview", ordinary.preview === false, JSON.stringify(ordinary));
check("ordinary first card in view", Boolean(ordinary.first?.inView), JSON.stringify(ordinary.first));
const ordinaryText = await desktop.$eval("[data-testid=timeline]", (el) => el.textContent || "");
check("ordinary times not duplicated with offsets", /8:57/.test(ordinaryText) && !ordinaryText.includes("UTC-07:00"), ordinaryText.slice(0, 220));

await desktop.evaluate(() => {
  const card = document.querySelector("[data-record='voice-1']");
  [...(card?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await desktop.focus("[data-testid=editor]");
await desktop.keyboard.type("Scratch note for Day One.", { delay: 4 });
await clickText(desktop, "Preview Markdown");
await desktop.waitForSelector("[data-testid=export-preview]");
await shot(desktop, "desktop-write-export");
const exportBox = await layout(desktop);
check("desktop handoff visible without hunting", Boolean(exportBox.handoff?.inView || exportBox.copy?.inView), JSON.stringify(exportBox));
const exportText = await desktop.$eval("[data-testid=export-preview]", (el) => el.textContent || "");
check("writing included in handoff", exportText.includes("Scratch note for Day One."), exportText);

await desktop.click("[data-testid=world-events-toggle]").catch(async () => {
  await desktop.evaluate(() => document.querySelector(".timeline-pane")?.scrollTo(0, 9999));
});
await new Promise((r) => setTimeout(r, 400));
await shot(desktop, "desktop-ordinary-places-events");
const world = await desktop.evaluate(() => document.querySelector("[data-testid=world-events], [data-testid=world-events-toggle]")?.textContent || document.body.textContent || "");
check("world events present", /World events/.test(world) && world.length > 12, world.slice(0, 180));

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
const timelineText = await timeline.$eval("[data-testid=timeline]", (el) => el.textContent || "");
check("timeline sample shows visits", /Home/.test(timelineText) && /Work/.test(timelineText), timelineText.slice(0, 200));
await timeline.evaluate(() => document.querySelector(".timeline-pane")?.scrollTo(0, 9999));
await new Promise((r) => setTimeout(r, 500));
await shot(timeline, "desktop-world-events");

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
check("mobile handoff action reachable", Boolean(mobileOrdinary.copy?.inView), JSON.stringify(mobileOrdinary.copy));
check("mobile ordinary has no blocking preview", mobileOrdinary.preview === false, JSON.stringify(mobileOrdinary));

await mobile.evaluate(() => {
  const card = document.querySelector("[data-record='visit-1']");
  [...(card?.querySelectorAll("button") ?? [])].find((b) => b.textContent === "Include")?.click();
});
await clickText(mobile, "Write");
await new Promise((r) => setTimeout(r, 300));
await shot(mobile, "mobile-write");
const mobileWrite = await layout(mobile);
check("mobile write handoff in view", Boolean(mobileWrite.copy?.inView), JSON.stringify(mobileWrite));
await mobile.focus("[data-testid=editor]");
await mobile.keyboard.type("Phone scratch note.", { delay: 4 });
await clickText(mobile, "Preview Markdown");
await mobile.waitForSelector("[data-testid=export-preview]");
await shot(mobile, "mobile-export");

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
await mobileTimeline.evaluate(() => document.querySelector(".timeline-pane")?.scrollTo(0, 9999));
await new Promise((r) => setTimeout(r, 400));
await shot(mobileTimeline, "mobile-world-events");

await clickText(mobile, "Phone Timeline export").catch(() => {});
const mobileHelp = await fresh(390, 844);
await clickText(mobileHelp, "Phone Timeline export");
await new Promise((r) => setTimeout(r, 250));
await shot(mobileHelp, "mobile-help");

writeFileSync(`${OUT}/results.json`, JSON.stringify(results, null, 2));
await browser.close();
if (results.some((item) => !item.pass)) process.exit(1);
